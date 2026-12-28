import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, AppState, Linking, Platform, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import Svg, { Line, Polyline, Rect } from 'react-native-svg';
import { fetchMarket, fetchNews, translateUrl } from './src/api';
import { buildQuote, priceAlerts, SESSION_NAME } from './src/quote';
import { addLot, importHoldings, parseHolding, summarize } from './src/portfolio';
import { upcoming } from './src/events';
import { askPermission, canNotify, load, notify, save, scheduleEventReminders } from './src/device';
import { formatLocal } from './src/time';

const WEB = Platform.OS === 'web';
const DEFAULTS = { symbols: ['NVDA', 'AAPL', 'TSLA', 'MSFT', 'VOO'], threshold: 5, redUp: true, feed: 'sip', priceAlert: false, eventAlert: false, sellRate: 0, fxNow: null };
// 用 ETF 代表大盤，免費資料沒有指數本身
const INDEXES = { SPY: '標普500', QQQ: '那斯達克100', DIA: '道瓊' };

const C = { bg: '#0E1320', card: '#171E2E', line: '#2A344C', text: '#E8ECF4', dim: '#A3AEC4', blue: '#8CC2FF', yellow: '#FFD27A', red: '#FF8585', green: '#4FD1A1' };

const color = (v, redUp) => (v == null ? C.dim : (v >= 0) === redUp ? C.red : C.green);
const pctText = (v) => (v == null ? '—' : `${v >= 0 ? '▲ +' : '▼ '}${v.toFixed(2)}%`);

function Button({ label, on, onPress, style }) {
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ selected: !!on }} onPress={onPress}
      style={[s.button, on && s.buttonOn, style]}>
      <Text style={[s.buttonText, on && { color: C.bg }]}>{label}</Text>
    </Pressable>
  );
}

function Cell({ label, value, redUp }) {
  return (
    <View style={{ flex: 1 }}>
      <Text style={s.dim}>{label}</Text>
      <Text style={s.price}>{value ? value.price.toFixed(2) : '—'}</Text>
      <Text style={{ color: color(value?.pct, redUp), fontSize: 13 }}>{pctText(value?.pct)}</Text>
    </View>
  );
}

function Level({ level, detail }) {
  if (!level) return <Text style={s.dim}>價位：歷史資料不足，無法判斷</Text>;
  const tone = level.label === '偏高' ? C.yellow : level.label === '偏低' ? C.blue : C.text;
  return (
    <View style={{ marginTop: 8 }}>
      <Text style={{ color: tone, fontSize: 15, fontWeight: '700' }}>價位：{level.label}</Text>
      <Text style={s.dim}>正常區間 {level.low.toFixed(2)} – {level.high.toFixed(2)}</Text>
      {detail && <Text style={s.dim}>依過去 {level.days} 個交易日收盤價計算（平均 {level.mean.toFixed(2)}）。偏低不代表便宜或會漲，偏高也不代表會跌。</Text>}
    </View>
  );
}

function Chart({ quote }) {
  const W = 320, H = 120;
  const prices = quote.points.map((p) => p.price).concat(quote.prevClose ?? []);
  const min = Math.min(...prices), max = Math.max(...prices), span = max - min || 1;
  const x = (m) => ((m - 240) / 960) * W;
  const y = (p) => H - 6 - ((p - min) / span) * (H - 12);
  return (
    <View accessible accessibilityLabel="盤前、盤中、盤後走勢圖" style={{ marginTop: 10 }}>
      <Svg width="100%" height={H} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none">
        <Rect x={0} y={0} width={x(570)} height={H} fill="#222B42" />
        <Rect x={x(quote.close)} y={0} width={W - x(quote.close)} height={H} fill="#222B42" />
        {quote.prevClose != null && <Line x1={0} x2={W} y1={y(quote.prevClose)} y2={y(quote.prevClose)} stroke="#8793AD" strokeDasharray="4 4" />}
        <Polyline points={quote.points.map((p) => `${x(p.minutes)},${y(p.price)}`).join(' ')} fill="none" stroke={C.blue} strokeWidth={2} />
      </Svg>
      <Text style={s.dim}>深色＝盤前與盤後・虛線＝前一日收盤</Text>
    </View>
  );
}

function Quotes({ settings, quotes, error, loading, hasKeys, refresh, goSettings }) {
  const [open, setOpen] = useState(null);
  if (!hasKeys) {
    return (
      <View style={s.card}>
        <Text style={s.h2}>還沒有行情金鑰</Text>
        <Text style={s.body}>到 alpaca.markets 免費註冊，產生 API Key 和 Secret，貼到設定頁，就能看到盤前、盤中、盤後價格。</Text>
        <Button label="前往設定" onPress={goSettings} />
      </View>
    );
  }
  return (
    <>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {Object.entries(INDEXES).map(([sym, name]) => {
          const q = quotes[sym];
          const now = q?.[q.session];
          return (
            <View key={sym} style={[s.card, { flex: 1, padding: 10 }]}>
              <Text style={s.dim}>{name}</Text>
              <Text style={s.price}>{now ? now.price.toFixed(2) : '—'}</Text>
              <Text style={{ color: color(now?.pct, settings.redUp), fontSize: 12 }}>{pctText(now?.pct)}</Text>
              <Text style={s.dim}>{sym}{q ? `・${SESSION_NAME[q.session]}` : ''}</Text>
            </View>
          );
        })}
      </View>
      {!!error && <Text style={s.error}>{error}</Text>}
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <Text style={[s.dim, { flex: 1 }]}>{settings.feed === 'sip' ? '全市場資料，延遲約 15 分鐘' : 'IEX 單一交易所即時資料，時段與成交量較少'}</Text>
        {loading ? <ActivityIndicator color={C.blue} style={{ width: 90 }} /> : <Button label="重新整理" onPress={refresh} />}
      </View>
      {settings.symbols.map((sym) => {
        const q = quotes[sym];
        return (
          <Pressable key={sym} accessibilityRole="button" onPress={() => setOpen(open === sym ? null : sym)} style={s.card}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <Text style={s.symbol}>{sym}</Text>
              {Math.abs(q?.[q.session]?.pct ?? 0) >= settings.threshold && <Text style={{ color: C.yellow, fontWeight: '700' }}>波動超過 {settings.threshold}%</Text>}
              <Text style={s.dim}>{q ? `${SESSION_NAME[q.session]}・${formatLocal(new Date(q.asOf))}` : '尚無資料'}</Text>
            </View>
            <View style={{ flexDirection: 'row', marginTop: 8 }}>
              <Cell label="盤前" value={q?.pre} redUp={settings.redUp} />
              <Cell label={q?.after ? '盤中收盤' : '盤中'} value={q?.reg} redUp={settings.redUp} />
              <Cell label="盤後" value={q?.after} redUp={settings.redUp} />
            </View>
            {q && <Level level={q.level} detail={open === sym} />}
            {open === sym && q && <Chart quote={q} />}
          </Pressable>
        );
      })}
    </>
  );
}

const money = (v) => (v == null ? '—' : `$${v.toFixed(2)}`);
const gainText = (v, pct, unit = '$') => (v == null ? '—' : `${v >= 0 ? '▲ 賺' : '▼ 賠'} ${unit}${Math.abs(v).toFixed(unit === '$' ? 2 : 0)}（${pct >= 0 ? '+' : ''}${pct.toFixed(2)}%）`);
const EMPTY = { symbol: '', shares: '', cost: '', fees: '', fx: '' };

function Portfolio({ holdings, saveHoldings, quotes, settings, update, hasKeys }) {
  const [form, setForm] = useState(EMPTY);
  const [editing, setEditing] = useState(null);
  const [rates, setRates] = useState({ sellRate: String(settings.sellRate || ''), fxNow: String(settings.fxNow || '') });
  const [message, setMessage] = useState('');
  const [bulk, setBulk] = useState('');
  const { redUp } = settings;
  const total = summarize(holdings, quotes, settings);
  const input = (label, value, onChangeText, keyboardType = 'decimal-pad') => (
    <View>
      <Text style={s.dim}>{label}</Text>
      <TextInput accessibilityLabel={label} autoCapitalize="characters" autoCorrect={false} keyboardType={keyboardType}
        value={value} onChangeText={onChangeText} style={s.input} />
    </View>
  );
  const field = (key, label, keyboardType) => input(label, form[key], (v) => setForm({ ...form, [key]: v }), keyboardType);
  const reset = () => { setForm(EMPTY); setEditing(null); };
  const submit = () => {
    const lot = parseHolding(form.symbol, form.shares, form.cost, form.fees, form.fx);
    if (!lot) return setMessage('請確認代號；股數和股價要大於 0，費用和匯率不能是負數。');
    const old = holdings.find((x) => x.symbol === (editing ?? lot.symbol));
    const rest = holdings.filter((x) => x.symbol !== lot.symbol && x.symbol !== editing);
    if (rest.length >= 20) return setMessage('最多記錄 20 支股票。');
    const next = editing ? lot : addLot(old, lot);
    saveHoldings([...rest, next]);
    reset();
    setMessage(!editing && old ? `${next.symbol} 加買完成：共 ${+next.shares.toFixed(4)} 股，平均股價 ${money(next.cost)}。` : `${next.symbol} 已儲存。`);
  };
  const runImport = () => {
    const { list, imported, skipped } = importHoldings(holdings, bulk);
    if (imported.length) saveHoldings(list);
    if (!skipped.length) setBulk('');
    setMessage(`已匯入 ${imported.length} 支。${skipped.length ? `未匯入：${skipped.join('、')}（請確認每行都有代號、股數、平均股價）` : ''}`);
  };
  const saveRates = () => {
    const sellRate = Number(rates.sellRate || 0);
    const fxNow = rates.fxNow.trim() ? Number(rates.fxNow) : null;
    if (!(sellRate >= 0 && sellRate < 100) || (fxNow !== null && !(fxNow > 0))) return setMessage('請確認賣出費率和匯率。');
    update({ sellRate, fxNow });
    setMessage('費率與匯率已儲存。');
  };
  const edit = (r) => {
    setEditing(r.symbol);
    setForm({ symbol: r.symbol, shares: String(r.shares), cost: String(r.cost), fees: String(r.fees), fx: String(r.fx ?? '') });
    setMessage('');
  };
  return (
    <>
      {!hasKeys && <Text style={s.error}>先到設定頁填入行情金鑰，才能算出市值和賺賠。</Text>}
      {!!message && <Text style={{ color: C.yellow }}>{message}</Text>}
      {holdings.length > 0 && (
        <View style={s.card}>
          <Text style={s.dim}>持股總市值</Text>
          <Text style={[s.h2, { fontSize: 24 }]}>{total.pct == null ? '—' : money(total.value)}</Text>
          <Text style={{ color: color(total.pct == null ? null : total.gain, redUp) }}>{total.pct == null ? '尚無報價' : gainText(total.gain, total.pct)}</Text>
          {total.twdGain != null && <Text style={{ color: color(total.twdGain, redUp) }}>台幣：{gainText(total.twdGain, total.twdPct, 'NT$')}</Text>}
          {total.missing > 0 && <Text style={s.dim}>有 {total.missing} 支沒有報價，未計入合計。</Text>}
        </View>
      )}
      {total.rows.map((r) => (
        <View key={r.symbol} style={s.card}>
          <Text style={s.symbol}>{r.symbol}</Text>
          <Text style={[s.h2, { marginTop: 4 }]}>平均股價 {money(r.cost)}</Text>
          <Text style={s.body}>{+r.shares.toFixed(4)} 股・現價 {money(r.price)}</Text>
          <Text style={s.dim}>含買入費用每股成本 {money(r.unitCost)}・投入 {money(r.paid)}</Text>
          <Text style={s.body}>市值 {money(r.value)}</Text>
          {r.sellCost > 0 && <Text style={s.dim}>預估賣出費用 {money(r.sellCost)}</Text>}
          <Text style={{ color: color(r.gain, redUp) }}>{gainText(r.gain, r.pct)}</Text>
          {r.twdGain != null && <Text style={{ color: color(r.twdGain, redUp) }}>台幣：{gainText(r.twdGain, r.twdPct, 'NT$')}</Text>}
          <View style={s.row}>
            <Button label="加買" onPress={() => { setEditing(null); setForm({ ...EMPTY, symbol: r.symbol }); setMessage(`請在下方填入這次加買的 ${r.symbol}。`); }} />
            <Button label="修改" onPress={() => edit(r)} />
            <Button label="刪除" onPress={() => { saveHoldings(holdings.filter((x) => x.symbol !== r.symbol)); if (editing === r.symbol) reset(); }} />
          </View>
        </View>
      ))}
      <View style={s.card}>
        <Text style={s.h2}>{editing ? `修改 ${editing}（覆蓋原紀錄）` : '買進或加買'}</Text>
        {field('symbol', '股票代號', 'default')}
        {field('shares', editing ? '總股數' : '這次買的股數')}
        {field('cost', editing ? '平均股價 (美元)' : '這次成交價 (美元)')}
        {field('fees', '手續費與稅 (美元，可不填)')}
        {field('fx', '買入匯率 (台幣，可不填)')}
        <Button label={editing ? '儲存修改' : '儲存這筆買進'} onPress={submit} />
        {!!editing && <Button label="取消修改" onPress={reset} />}
        <Text style={s.dim}>同一支股票再買一次，會自動合併並重算平均股價。</Text>
      </View>
      <View style={s.card}>
        <Text style={s.h2}>批次匯入</Text>
        <Text style={s.dim}>每行一支：代號 股數 平均股價，用空格分開。同代號會覆蓋原紀錄。</Text>
        <TextInput accessibilityLabel="批次匯入內容" multiline autoCapitalize="characters" autoCorrect={false} value={bulk}
          onChangeText={setBulk} style={[s.input, { minHeight: 140, textAlignVertical: 'top' }]} />
        <Button label="匯入" onPress={runImport} />
        {!!message && <Text style={{ color: C.yellow }}>{message}</Text>}
      </View>
      <View style={s.card}>
        <Text style={s.h2}>賣出費用與目前匯率</Text>
        {input('預估賣出手續費與稅 (%)', rates.sellRate, (v) => setRates({ ...rates, sellRate: v }))}
        {input('目前匯率 (1 美元 = 幾元台幣)', rates.fxNow, (v) => setRates({ ...rates, fxNow: v }))}
        <Button label="儲存費率與匯率" onPress={saveRates} />
        <Text style={s.dim}>費率和匯率請依你的券商與銀行填寫，匯率不會自動更新。不含股利和所得稅，以券商對帳單為準。</Text>
      </View>
    </>
  );
}

function News({ news, loading, refresh, hasKeys }) {
  const [group, setGroup] = useState('全部');
  const items = news.items.filter((n) => group === '全部' || n.group === group);
  return (
    <>
      <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
        {['全部', '政策', '企業'].map((g) => <Button key={g} label={g} on={g === group} onPress={() => setGroup(g)} />)}
        <View style={{ flex: 1 }} />
        {loading ? <ActivityIndicator color={C.blue} /> : <Button label="更新" onPress={refresh} />}
      </View>
      {news.failed.length > 0 && <Text style={s.error}>讀取失敗：{news.failed.join('、')}</Text>}
      {!hasKeys && <Text style={s.dim}>填入行情金鑰後，會加上 NVDA、TSLA、波克夏的公司新聞。</Text>}
      {items.map((n) => (
        <View key={n.source + n.url} style={s.card}>
          <Text style={{ color: C.yellow, fontSize: 12 }}>{n.official ? '官方' : '媒體'}・{n.source}{n.time ? `・${formatLocal(new Date(n.time))}` : ''}</Text>
          <Text style={[s.body, { fontWeight: '700' }]}>{n.title}</Text>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Button label="看原文" onPress={() => Linking.openURL(n.url)} />
            <Button label="機器翻譯" onPress={() => Linking.openURL(translateUrl(n.url))} />
          </View>
        </View>
      ))}
    </>
  );
}

function Calendar() {
  const list = upcoming().slice(0, 15);
  return (
    <>
      <Text style={s.dim}>時間已換算成這支手機的時區。</Text>
      {list.length === 0 && <Text style={s.body}>行事曆已過期，需要更新日期。</Text>}
      {list.map((e) => (
        <View key={e.id} style={s.card}>
          <Text style={{ color: C.yellow }}>{formatLocal(e.date)}</Text>
          <Text style={s.symbol}>{e.name}</Text>
          <Text style={s.body}>{e.why}</Text>
          {!e.official && <Text style={s.dim}>日期來自第三方整理，請以官方公告為準</Text>}
        </View>
      ))}
    </>
  );
}

function Settings({ settings, keys, update, saveKeys }) {
  const [id, setId] = useState(keys.id);
  const [secret, setSecret] = useState(keys.secret);
  const [symbols, setSymbols] = useState(settings.symbols.join(', '));
  const [message, setMessage] = useState('');

  const toggleAlert = async (field, value) => {
    if (value && !(await askPermission())) {
      setMessage(canNotify ? '手機沒有允許通知，請到系統設定開啟。' : '這個測試環境不支援通知。Android 需要打包成獨立 App。');
      return;
    }
    update({ [field]: value });
    if (field === 'eventAlert') {
      const n = await scheduleEventReminders(value);
      setMessage(value ? `已排定 ${n} 個大事提醒。` : '大事提醒已關閉。');
    }
  };
  const saveSymbols = () => {
    const list = [...new Set(symbols.toUpperCase().split(/[\s,，、]+/).filter((x) => /^[A-Z]{1,5}(\.[A-Z])?$/.test(x)))].slice(0, 20);
    if (!list.length) return setMessage('請輸入至少一個美股代號。');
    setSymbols(list.join(', '));
    update({ symbols: list });
    setMessage('自選股已儲存。');
  };

  return (
    <>
      {!!message && <Text style={{ color: C.yellow }}>{message}</Text>}
      <View style={s.card}>
        <Text style={s.h2}>行情金鑰 (Alpaca)</Text>
        <Text style={s.dim}>只存在這支手機。請勿傳給任何人。</Text>
        <TextInput accessibilityLabel="API Key" placeholder="API Key" placeholderTextColor={C.dim} autoCapitalize="none" autoCorrect={false} value={id} onChangeText={setId} style={s.input} />
        <TextInput accessibilityLabel="Secret Key" placeholder="Secret Key" placeholderTextColor={C.dim} autoCapitalize="none" autoCorrect={false} secureTextEntry value={secret} onChangeText={setSecret} style={s.input} />
        <Button label="儲存金鑰" onPress={() => { saveKeys({ id: id.trim(), secret: secret.trim() }); setMessage('金鑰已儲存。'); }} />
      </View>
      <View style={s.card}>
        <Text style={s.h2}>自選股</Text>
        <TextInput accessibilityLabel="自選股代號" autoCapitalize="characters" autoCorrect={false} value={symbols} onChangeText={setSymbols} style={s.input} />
        <Button label="儲存自選股" onPress={saveSymbols} />
      </View>
      {WEB ? (
      <View style={s.card}>
        <Text style={s.h2}>提醒</Text>
        <Text style={s.body}>把大事加進行事曆，公布前 1 小時由行事曆提醒。</Text>
        <Button label="加到行事曆" onPress={() => window.location.assign('events.ics')} />
        <Text style={[s.body, { marginTop: 8 }]}>股價波動超過此幅度時，在行情頁標示：</Text>
        <View style={s.row}>
          {[3, 5, 10].map((t) => <Button key={t} label={`${t}%`} on={settings.threshold === t} onPress={() => update({ threshold: t })} />)}
        </View>
        <Text style={s.dim}>網頁版沒有股價推播通知。</Text>
      </View>
      ) : (
      <View style={s.card}>
        <Text style={s.h2}>提醒</Text>
        <View style={s.row}>
          <Text style={[s.body, { flex: 1 }]}>大事公布前 1 小時通知</Text>
          <Switch accessibilityLabel="大事提醒" value={settings.eventAlert} onValueChange={(v) => toggleAlert('eventAlert', v)} />
        </View>
        <View style={s.row}>
          <Text style={[s.body, { flex: 1 }]}>股價大幅變動通知</Text>
          <Switch accessibilityLabel="股價提醒" value={settings.priceAlert} onValueChange={(v) => toggleAlert('priceAlert', v)} />
        </View>
        <View style={s.row}>
          {[3, 5, 10].map((t) => <Button key={t} label={`${t}%`} on={settings.threshold === t} onPress={() => update({ threshold: t })} />)}
        </View>
        <Text style={s.dim}>股價提醒只在 App 開著時檢查（每分鐘一次）。App 關閉後不會通知。</Text>
      </View>
      )}
      <View style={s.card}>
        <Text style={s.h2}>顯示與資料</Text>
        <View style={s.row}>
          <Button label="紅漲綠跌" on={settings.redUp} onPress={() => update({ redUp: true })} />
          <Button label="綠漲紅跌" on={!settings.redUp} onPress={() => update({ redUp: false })} />
        </View>
        <View style={s.row}>
          <Button label="全市場(延遲)" on={settings.feed === 'sip'} onPress={() => update({ feed: 'sip' })} />
          <Button label="IEX 即時" on={settings.feed === 'iex'} onPress={() => update({ feed: 'iex' })} />
        </View>
      </View>
    </>
  );
}

const TABS = ['行情', '持股', '消息', '大事', '設定'];

export default function App() {
  const [tab, setTab] = useState('行情');
  const [ready, setReady] = useState(false);
  const [settings, setSettings] = useState(DEFAULTS);
  const [keys, setKeys] = useState({ id: '', secret: '' });
  const [quotes, setQuotes] = useState({});
  const [holdings, setHoldings] = useState([]);
  const [news, setNews] = useState({ items: [], failed: [] });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [newsLoading, setNewsLoading] = useState(false);
  const run = useRef(0);
  const sent = useRef([]);
  const hasKeys = !!(keys.id && keys.secret);

  useEffect(() => {
    (async () => {
      const [stored, k, ids, held] = await Promise.all([load('settings', {}), load('keys', { id: '', secret: '' }), load('sent', []), load('holdings', [])]);
      setHoldings(held);
      const merged = { ...DEFAULTS, ...stored };
      setSettings(merged);
      setKeys(k);
      sent.current = ids;
      setReady(true);
      if (merged.eventAlert) scheduleEventReminders(true).catch(() => {});
    })();
  }, []);

  const refresh = useCallback(async () => {
    if (!hasKeys) return;
    const mine = ++run.current;
    setLoading(true);
    try {
      const all = [...new Set([...settings.symbols, ...holdings.map((h) => h.symbol), ...Object.keys(INDEXES)])];
      const { daily, intraday } = await fetchMarket(keys, all, settings.feed);
      if (mine !== run.current) return;
      const next = Object.fromEntries(all.map((sym) => [sym, buildQuote(daily[sym], intraday[sym])]));
      setQuotes(next);
      setError('');
      if (settings.priceAlert) {
        const watched = Object.fromEntries(settings.symbols.map((sym) => [sym, next[sym]]));
        // 只提醒今天的資料，避免假日重複通知舊行情
        const fresh = Object.fromEntries(Object.entries(watched).filter(([, q]) => q && Date.now() - Date.parse(q.asOf) < 3600000));
        for (const a of priceAlerts(fresh, settings.threshold, sent.current)) {
          await notify(a.title, a.body);
          sent.current = [...sent.current, a.id].slice(-40);
          await save('sent', sent.current);
        }
      }
    } catch (e) {
      if (mine === run.current) setError(`行情更新失敗：${e.message}${WEB && e.name === 'TypeError' ? '。可能是網路問題，或行情服務不接受網頁直接連線' : ''}`);
    } finally {
      if (mine === run.current) setLoading(false);
    }
  }, [keys, hasKeys, settings.symbols, settings.feed, settings.priceAlert, settings.threshold, holdings]);

  const refreshNews = useCallback(async () => {
    setNewsLoading(true);
    setNews(await fetchNews(keys, WEB));
    setNewsLoading(false);
  }, [keys]);

  useEffect(() => {
    if (!ready) return undefined;
    refresh();
    const timer = setInterval(() => AppState.currentState === 'active' && refresh(), 60000);
    const sub = AppState.addEventListener('change', (state) => state === 'active' && refresh());
    return () => { clearInterval(timer); sub.remove(); };
  }, [ready, refresh]);

  useEffect(() => { if (ready) refreshNews(); }, [ready, refreshNews]);

  const update = (patch) => setSettings((old) => {
    const next = { ...old, ...patch };
    save('settings', next);
    return next;
  });
  const saveHoldings = (list) => { setHoldings(list); save('holdings', list); };
  const saveKeys = (k) => { setKeys(k); setQuotes({}); setError(''); save('keys', k); };

  return (
    <SafeAreaProvider>
      <SafeAreaView style={s.screen}>
        <StatusBar style="light" />
        <Text style={s.title}>美股新手看盤</Text>
        {!ready ? <ActivityIndicator color={C.blue} /> : (
          <ScrollView key={tab} contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
            {tab === '行情' && <Quotes settings={settings} quotes={quotes} error={error} loading={loading} hasKeys={hasKeys} refresh={refresh} goSettings={() => setTab('設定')} />}
            {tab === '持股' && <Portfolio holdings={holdings} saveHoldings={saveHoldings} quotes={quotes} settings={settings} update={update} hasKeys={hasKeys} />}
            {tab === '消息' && <News news={news} loading={newsLoading} refresh={refreshNews} hasKeys={hasKeys} />}
            {tab === '大事' && <Calendar />}
            {tab === '設定' && <Settings settings={settings} keys={keys} update={update} saveKeys={saveKeys} />}
          </ScrollView>
        )}
        <View style={s.tabs}>
          {TABS.map((t) => <Button key={t} label={t} on={t === tab} onPress={() => setTab(t)} style={{ flex: 1 }} />)}
        </View>
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: C.bg, width: '100%', maxWidth: 760, alignSelf: 'center' },
  title: { color: C.text, fontSize: 22, fontWeight: '700', paddingHorizontal: 16, paddingVertical: 10 },
  content: { padding: 12, gap: 10 },
  card: { backgroundColor: C.card, borderRadius: 12, padding: 14, gap: 4 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 6 },
  h2: { color: C.text, fontSize: 17, fontWeight: '700' },
  symbol: { color: C.blue, fontSize: 17, fontWeight: '700' },
  price: { color: C.text, fontSize: 16, fontWeight: '700' },
  body: { color: C.text, fontSize: 15, lineHeight: 22 },
  dim: { color: C.dim, fontSize: 12 },
  error: { color: C.yellow },
  input: { color: C.text, borderWidth: 1, borderColor: C.line, borderRadius: 8, padding: 12, marginVertical: 4 },
  button: { minHeight: 44, minWidth: 56, paddingHorizontal: 14, borderRadius: 8, borderWidth: 1, borderColor: C.line, alignItems: 'center', justifyContent: 'center', marginTop: 4 },
  buttonOn: { backgroundColor: C.blue, borderColor: C.blue },
  buttonText: { color: C.text, fontSize: 14 },
  tabs: { flexDirection: 'row', gap: 6, paddingHorizontal: 10, paddingBottom: 6, borderTopWidth: 1, borderTopColor: C.line, paddingTop: 2 },
});
