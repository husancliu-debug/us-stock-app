import { XMLParser } from 'fast-xml-parser';

const BASE = 'https://data.alpaca.markets';

async function request(url, options) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const res = await fetch(url, { ...options, signal: controller.signal });
    if (!res.ok) {
      if (res.status === 401 || res.status === 403) throw new Error(`金鑰無效或方案權限不足 (${res.status})`);
      throw new Error(`連線失敗 (${res.status})`);
    }
    return res;
  } finally {
    clearTimeout(timer);
  }
}

const auth = (keys) => ({ headers: { 'APCA-API-KEY-ID': keys.id, 'APCA-API-SECRET-KEY': keys.secret } });

async function bars(keys, symbols, timeframe, daysBack, feed) {
  const params = {
    symbols: symbols.join(','), timeframe, feed, adjustment: 'split', limit: '10000',
    start: new Date(Date.now() - daysBack * 86400000).toISOString(),
  };
  // 免費方案查完整市場 (sip) 必須避開最近 15 分鐘
  if (feed === 'sip') params.end = new Date(Date.now() - 16 * 60000).toISOString();
  const all = {};
  let token = null;
  do {
    const query = new URLSearchParams(token ? { ...params, page_token: token } : params);
    const json = await (await request(`${BASE}/v2/stocks/bars?${query}`, auth(keys))).json();
    for (const [s, list] of Object.entries(json.bars ?? {})) all[s] = (all[s] ?? []).concat(list);
    token = json.next_page_token;
  } while (token);
  return all;
}

export async function fetchMarket(keys, symbols, feed) {
  const [daily, intraday] = await Promise.all([
    bars(keys, symbols, '1Day', 400, feed),
    bars(keys, symbols, '5Min', 5, feed),
  ]);
  return { daily, intraday };
}

const text = (v) => String(typeof v === 'object' && v ? v['#text'] ?? '' : v ?? '').trim();

export function parseRss(xml) {
  const doc = new XMLParser({ ignoreAttributes: true }).parse(xml.replace(/^\uFEFF/, ''));
  const items = [].concat(doc?.rss?.channel?.item ?? []);
  return items.map((i) => ({ title: text(i.title), url: text(i.link), time: Date.parse(text(i.pubDate)) || 0 }))
    .filter((i) => i.title && /^https:\/\//.test(i.url));
}

export const FEEDS = [
  { name: '聯準會 利率政策', group: '政策', url: 'https://www.federalreserve.gov/feeds/press_monetary.xml' },
  { name: '聯準會 官員演說', group: '政策', url: 'https://www.federalreserve.gov/feeds/speeches.xml' },
  { name: '白宮', group: '政策', url: 'https://www.whitehouse.gov/news/feed/' },
];

export async function fetchFeed(feed) {
  const xml = await (await request(feed.url)).text();
  const items = parseRss(xml);
  if (!items.length) throw new Error('沒有讀到內容');
  return items.slice(0, 10).map((i) => ({ ...i, source: feed.name, group: feed.group, official: true }));
}

async function fetchCompanyNews(keys) {
  const url = `${BASE}/v1beta1/news?symbols=NVDA,TSLA,BRK.B&limit=20&sort=desc`;
  const json = await (await request(url, auth(keys))).json();
  return (json.news ?? []).map((n) => ({
    title: n.headline, url: n.url, time: Date.parse(n.created_at) || 0,
    source: `${n.source}・${(n.symbols ?? []).slice(0, 3).join(' ')}`, group: '企業', official: false,
  })).filter((n) => /^https:\/\//.test(n.url ?? ''));
}

// 網頁版讀不到官方 RSS (CORS)，改讀部署時抓好的 news.json
async function fetchSnapshot() {
  return (await request(`news.json?t=${Date.now()}`)).json();
}

export async function fetchNews(keys, web = false) {
  let snapshotFailed = [];
  const jobs = web
    ? [['官方消息', fetchSnapshot().then((j) => { snapshotFailed = j.failed; return j.items; })]]
    : FEEDS.map((f) => [f.name, fetchFeed(f)]);
  if (keys.id && keys.secret) jobs.push(['公司新聞', fetchCompanyNews(keys)]);
  const results = await Promise.allSettled(jobs.map((j) => j[1]));
  return {
    items: results.flatMap((r) => (r.status === 'fulfilled' ? r.value : [])).sort((a, b) => b.time - a.time),
    failed: jobs.filter((_, i) => results[i].status === 'rejected').map((j) => j[0]).concat(snapshotFailed),
  };
}

export const translateUrl = (url) =>
  `https://translate.google.com/translate?sl=en&tl=zh-TW&u=${encodeURIComponent(url)}`;
