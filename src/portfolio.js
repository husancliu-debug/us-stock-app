// holdings: [{ symbol, shares, cost, fees, fx }]
// cost: 每股平均成交價 (美元，不含費用)；fees: 累計買入手續費與稅 (美元)
// fx: 買入時平均匯率 (1 美元 = 幾元台幣)，沒填為 null
const num = (v) => Number(String(v ?? '').replace(/,/g, '').trim());

export function parseHolding(symbol, shares, cost, fees = '', fx = '') {
  const s = symbol.trim().toUpperCase();
  const n = num(shares);
  const c = num(cost);
  const f = num(fees);
  const rate = String(fx).trim() ? num(fx) : null;
  if (!/^[A-Z]{1,5}(\.[A-Z])?$/.test(s) || !(n > 0) || !(c > 0) || !(f >= 0) || (rate !== null && !(rate > 0))) return null;
  if (!Number.isFinite(n + c + f + (rate ?? 0))) return null;
  return { symbol: s, shares: n, cost: c, fees: f, fx: rate };
}

// 加買：股數相加，股價依股數加權平均，匯率依投入美元加權平均
export function addLot(old, lot) {
  if (!old) return lot;
  const shares = old.shares + lot.shares;
  const oldUsd = old.shares * old.cost + (old.fees ?? 0);
  const lotUsd = lot.shares * lot.cost + lot.fees;
  return {
    symbol: lot.symbol,
    shares,
    cost: (old.shares * old.cost + lot.shares * lot.cost) / shares,
    fees: (old.fees ?? 0) + lot.fees,
    fx: old.fx && lot.fx ? (oldUsd * old.fx + lotUsd * lot.fx) / (oldUsd + lotUsd) : null,
  };
}

// sellRate: 預估賣出手續費與稅 (%)；fxNow: 目前匯率
export function summarize(holdings, quotes, { sellRate = 0, fxNow = null } = {}) {
  const rows = holdings.map((h) => {
    const q = quotes[h.symbol];
    const price = q ? (q.after ?? q.reg ?? q.pre)?.price ?? null : null;
    const paid = h.cost * h.shares + (h.fees ?? 0);
    const value = price == null ? null : price * h.shares;
    const sellCost = value == null ? null : value * (sellRate / 100);
    const net = value == null ? null : value - sellCost;
    const gain = net == null ? null : net - paid;
    const twdGain = net != null && h.fx && fxNow ? net * fxNow - paid * h.fx : null;
    return {
      ...h, fees: h.fees ?? 0, price, value, sellCost, paid, gain, twdGain,
      unitCost: paid / h.shares,
      pct: gain == null ? null : (gain / paid) * 100,
      twdPct: twdGain == null ? null : (twdGain / (paid * h.fx)) * 100,
    };
  });
  // 合計只計算有報價的股票
  const priced = rows.filter((r) => r.value != null);
  const sum = (list, f) => list.reduce((a, r) => a + f(r), 0);
  const paid = sum(priced, (r) => r.paid);
  const value = sum(priced, (r) => r.value);
  const gain = sum(priced, (r) => r.gain);
  // 台幣合計需要每一支都有匯率
  const allFx = priced.length > 0 && priced.every((r) => r.twdGain != null);
  const twdGain = allFx ? sum(priced, (r) => r.twdGain) : null;
  return {
    rows, paid, value, gain,
    pct: paid ? (gain / paid) * 100 : null,
    twdGain,
    twdPct: allFx ? (twdGain / sum(priced, (r) => r.paid * r.fx)) * 100 : null,
    missing: rows.length - priced.length,
  };
}

// 每行：代號 股數 平均股價。同代號以匯入內容覆蓋，重複匯入不會加倍。
export function importHoldings(holdings, text) {
  const map = new Map(holdings.map((h) => [h.symbol, h]));
  const imported = [];
  const skipped = [];
  for (const line of text.split('\n').map((l) => l.trim()).filter(Boolean)) {
    const parts = line.split(/[\s，、]+/);
    const h = parts.length === 3 ? parseHolding(...parts) : null;
    if (!h || (!map.has(h.symbol) && map.size >= 20)) {
      skipped.push(parts[0]);
      continue;
    }
    map.set(h.symbol, h);
    imported.push(h.symbol);
  }
  return { list: [...map.values()], imported, skipped };
}
