import { toET } from './time';

const OPEN = 570; // 09:30
const PRE_OPEN = 240; // 04:00
const AFTER_END = 1200; // 20:00
// 提早 13:00 收盤的日子，每年需更新
const EARLY_CLOSE = { '2026-12-24': 780, '2027-11-26': 780 };

const pct = (price, base) => (price != null && base ? (price / base - 1) * 100 : null);

// daily: 日 K；intraday: 5 分 K（含盤前盤後）。兩者皆由舊到新。
export function buildQuote(daily, intraday) {
  if (!intraday?.length) return null;
  const bars = intraday.map((b) => ({ ...b, et: toET(new Date(b.t)) }))
    .filter((b) => b.et.minutes >= PRE_OPEN && b.et.minutes < AFTER_END);
  if (!bars.length) return null;
  const day = bars[bars.length - 1].et.day;
  const today = bars.filter((b) => b.et.day === day);
  const close = EARLY_CLOSE[day] ?? 960;
  const last = (from, to) => today.filter((b) => b.et.minutes >= from && b.et.minutes < to).pop();

  const dated = (daily ?? []).map((b) => ({ ...b, day: toET(new Date(b.t)).day }));
  const prevClose = dated.filter((b) => b.day < day).pop()?.c ?? null;
  const todayDaily = dated.find((b) => b.day === day);

  const preBar = last(PRE_OPEN, OPEN);
  const regBar = last(OPEN, close);
  const afterBar = last(close, AFTER_END);
  // 收盤後以日 K 的收盤價為準
  const regPrice = afterBar && todayDaily ? todayDaily.c : regBar?.c ?? null;

  const pre = preBar ? { price: preBar.c, pct: pct(preBar.c, prevClose) } : null;
  const reg = regPrice != null ? { price: regPrice, pct: pct(regPrice, prevClose) } : null;
  const after = afterBar ? { price: afterBar.c, pct: pct(afterBar.c, regPrice ?? prevClose) } : null;
  const session = after ? 'after' : reg ? 'reg' : 'pre';

  return {
    day, prevClose, pre, reg, after, session,
    level: priceLevel(daily, (after ?? reg ?? pre)?.price, day),
    asOf: today[today.length - 1].t,
    points: today.map((b) => ({ minutes: b.et.minutes, price: b.c })),
    close,
  };
}

// 正常區間＝過去一年收盤價的平均 ± 1 個標準差。只反映相對自身歷史的高低，不是估值。
export function priceLevel(daily, price, day) {
  const closes = (daily ?? []).filter((b) => toET(new Date(b.t)).day < day).slice(-252).map((b) => b.c);
  if (closes.length < 120 || price == null) return null;
  const mean = closes.reduce((a, b) => a + b, 0) / closes.length;
  const sd = Math.sqrt(closes.reduce((a, b) => a + (b - mean) ** 2, 0) / closes.length);
  const low = mean - sd;
  const high = mean + sd;
  return { label: price > high ? '偏高' : price < low ? '偏低' : '正常', low, high, mean, days: closes.length };
}

export const SESSION_NAME = { pre: '盤前', reg: '盤中', after: '盤後' };

export function priceAlerts(quotes, threshold, sent) {
  const out = [];
  for (const [symbol, q] of Object.entries(quotes)) {
    const now = q?.[q.session];
    if (!now || now.pct == null || Math.abs(now.pct) < threshold) continue;
    const id = `${symbol}|${q.day}|${q.session}`;
    if (sent.includes(id)) continue;
    out.push({
      id,
      title: `${symbol} ${SESSION_NAME[q.session]}${now.pct >= 0 ? '上漲' : '下跌'} ${Math.abs(now.pct).toFixed(1)}%`,
      body: `價格 ${now.price.toFixed(2)}。先查消息，不要急著下單。`,
    });
  }
  return out;
}
