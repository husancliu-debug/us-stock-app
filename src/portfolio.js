// holdings: [{ symbol, shares, cost }]，cost 為每股平均買入價 (美元)
export function parseHolding(symbol, shares, cost) {
  const s = symbol.trim().toUpperCase();
  const n = Number(String(shares).replace(/,/g, ''));
  const c = Number(String(cost).replace(/,/g, ''));
  if (!/^[A-Z]{1,5}(\.[A-Z])?$/.test(s) || !(n > 0) || !(c > 0) || !Number.isFinite(n + c)) return null;
  return { symbol: s, shares: n, cost: c };
}

export function summarize(holdings, quotes) {
  const rows = holdings.map((h) => {
    const q = quotes[h.symbol];
    const price = q ? (q.after ?? q.reg ?? q.pre)?.price ?? null : null;
    const value = price == null ? null : price * h.shares;
    const paid = h.cost * h.shares;
    return { ...h, price, value, paid, gain: value == null ? null : value - paid, pct: price == null ? null : (price / h.cost - 1) * 100 };
  });
  // 合計只計算有報價的股票
  const priced = rows.filter((r) => r.value != null);
  const paid = priced.reduce((a, r) => a + r.paid, 0);
  const value = priced.reduce((a, r) => a + r.value, 0);
  return { rows, paid, value, gain: value - paid, pct: paid ? (value / paid - 1) * 100 : null, missing: rows.length - priced.length };
}
