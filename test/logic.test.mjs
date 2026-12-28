import test from 'node:test';
import assert from 'node:assert/strict';
import { etOffsetHours, fromET, toET } from '../src/time.js';
import { buildQuote, priceAlerts, priceLevel } from '../src/quote.js';
import { addLot, importHoldings, parseHolding, summarize } from '../src/portfolio.js';
import { parseRss } from '../src/api.js';
import { EVENTS } from '../src/events.js';

test('美東時間與夏令時間', () => {
  assert.equal(etOffsetHours(new Date('2027-01-15T12:00:00Z')), -5);
  assert.equal(etOffsetHours(new Date('2027-07-15T12:00:00Z')), -4);
  assert.equal(fromET('2027-01-13', '08:30').toISOString(), '2027-01-13T13:30:00.000Z');
  assert.equal(fromET('2027-03-17', '14:00').toISOString(), '2027-03-17T18:00:00.000Z');
  assert.deepEqual(toET(new Date('2027-01-05T01:00:00Z')), { day: '2027-01-04', minutes: 1200 });
});

const bar = (day, hhmm, c) => ({ t: fromET(day, hhmm).toISOString(), c });
const daily = [bar('2027-01-04', '00:00', 100), bar('2027-01-05', '00:00', 110)];

test('三個時段的價格與漲跌幅', () => {
  const q = buildQuote(daily, [bar('2027-01-05', '08:00', 102), bar('2027-01-05', '15:55', 109), bar('2027-01-05', '17:00', 121)]);
  assert.equal(q.session, 'after');
  assert.equal(q.pre.price, 102);
  assert.ok(Math.abs(q.pre.pct - 2) < 1e-9);
  assert.equal(q.reg.price, 110);
  assert.ok(Math.abs(q.after.pct - 10) < 1e-9);
});

test('只有盤前時，不沿用昨天的盤中與盤後', () => {
  const q = buildQuote(daily, [bar('2027-01-04', '17:00', 101), bar('2027-01-05', '08:00', 95)]);
  assert.equal(q.session, 'pre');
  assert.equal(q.reg, null);
  assert.equal(q.after, null);
  assert.equal(q.prevClose, 100);
  assert.equal(buildQuote(daily, []), null);
});

test('提醒超過門檻且只發一次', () => {
  const q = { day: '2027-01-05', session: 'after', after: { price: 121, pct: 10 } };
  const [a] = priceAlerts({ NVDA: q }, 5, []);
  assert.match(a.title, /NVDA 盤後上漲 10.0%/);
  assert.equal(priceAlerts({ NVDA: q }, 5, [a.id]).length, 0);
  assert.equal(priceAlerts({ NVDA: q }, 20, []).length, 0);
});

test('RSS 解析', () => {
  const xml = '\uFEFF<?xml version="1.0"?><rss><channel><item><title><![CDATA[Speech A & B]]></title><link><![CDATA[https://example.gov/a]]></link><pubDate>Tue, 05 Jan 2027 15:00:00 GMT</pubDate></item></channel></rss>';
  assert.deepEqual(parseRss(xml), [{ title: 'Speech A & B', url: 'https://example.gov/a', time: Date.parse('2027-01-05T15:00:00Z') }]);
});

test('行事曆依時間排序', () => {
  assert.ok(EVENTS.every((e, i) => !i || EVENTS[i - 1].date <= e.date));
});

test('價位偏高、正常、偏低', () => {
  // 120 天，收盤價在 90 與 110 之間交替：平均 100、標準差 10
  const history = Array.from({ length: 120 }, (_, i) => ({ t: new Date(Date.UTC(2026, 0, 1 + i, 5)).toISOString(), c: i % 2 ? 110 : 90 }));
  assert.equal(priceLevel(history, 111, '2027-01-05').label, '偏高');
  assert.equal(priceLevel(history, 100, '2027-01-05').label, '正常');
  assert.equal(priceLevel(history, 89, '2027-01-05').label, '偏低');
  assert.equal(priceLevel(history.slice(1), 100, '2027-01-05'), null);
});

test('持股市值與賺賠', () => {
  assert.deepEqual(parseHolding(' nvda ', '2.5', '1,000'), { symbol: 'NVDA', shares: 2.5, cost: 1000, fees: 0, fx: null });
  assert.equal(parseHolding('NVDA', '0', '10'), null);
  assert.equal(parseHolding('NVDA', 'abc', '10'), null);
  const t = summarize([{ symbol: 'A', shares: 10, cost: 100 }, { symbol: 'B', shares: 1, cost: 5 }], { A: { reg: { price: 110 } } });
  assert.equal(t.value, 1100);
  assert.equal(t.gain, 100);
  assert.ok(Math.abs(t.pct - 10) < 1e-9);
  assert.equal(t.missing, 1);
});

test('加買自動算平均股價', () => {
  const a = parseHolding('NVDA', '10', '90', '1', '30');
  const b = parseHolding('NVDA', '10', '110', '1', '32');
  const h = addLot(a, b);
  assert.equal(h.shares, 20);
  assert.equal(h.cost, 100);
  assert.equal(h.fees, 2);
  assert.ok(Math.abs(h.fx - (901 * 30 + 1101 * 32) / 2002) < 1e-9);
  assert.equal(addLot(a, { ...b, fx: null }).fx, null);
  assert.equal(parseHolding('NVDA', '1', '1', '-1'), null);
});

test('手續費、稅與匯率算進賺賠', () => {
  const held = [{ symbol: 'A', shares: 10, cost: 100, fees: 5, fx: 30 }];
  const t = summarize(held, { A: { reg: { price: 110 } } }, { sellRate: 1, fxNow: 31 });
  assert.equal(t.rows[0].unitCost, 100.5);
  assert.ok(Math.abs(t.gain - (1100 - 11 - 1005)) < 1e-9);
  assert.ok(Math.abs(t.twdGain - (1089 * 31 - 1005 * 30)) < 1e-9);
  assert.equal(summarize(held, { A: { reg: { price: 110 } } }).twdGain, null);
});

test('批次匯入持股', () => {
  const r = importHoldings([], 'AAA 1.5 100\n\nBBB 20 1,200.5\nCCC 3\n');
  assert.deepEqual(r.imported, ['AAA', 'BBB']);
  assert.deepEqual(r.skipped, ['CCC']);
  assert.equal(r.list[1].cost, 1200.5);
  assert.equal(importHoldings(r.list, 'AAA 2 90').list[0].shares, 2);
});
