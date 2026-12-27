// 部署時執行：產生 dist/news.json 與 dist/events.ics
import { mkdirSync, writeFileSync } from 'node:fs';
import { FEEDS, fetchFeed } from '../src/api.js';
import { EVENTS } from '../src/events.js';

mkdirSync('dist', { recursive: true });
const results = await Promise.allSettled(FEEDS.map(fetchFeed));
const failed = FEEDS.filter((_, i) => results[i].status === 'rejected').map((f) => f.name);
const items = results.flatMap((r) => r.value ?? []).sort((a, b) => b.time - a.time);
writeFileSync('dist/news.json', JSON.stringify({ items, failed }));
console.log(`消息 ${items.length} 則`, failed.length ? `失敗：${failed.join('、')}` : '');

const stamp = (d) => d.toISOString().replace(/[-:]|\.\d{3}/g, '');
const esc = (t) => t.replace(/([,;\\])/g, '\\$1');
const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//us-stock-app//ZH', 'CALSCALE:GREGORIAN'];
for (const e of EVENTS.filter((x) => x.date > new Date())) {
  ics.push('BEGIN:VEVENT', `UID:${stamp(e.date)}@us-stock-app`, `DTSTAMP:${stamp(new Date())}`,
    `DTSTART:${stamp(e.date)}`, 'DURATION:PT30M', `SUMMARY:${esc(e.name)}`,
    `DESCRIPTION:${esc(e.why + (e.official ? '' : '（日期請以官方公告為準）'))}`,
    'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${esc(e.name)}`, 'TRIGGER:-PT1H', 'END:VALARM', 'END:VEVENT');
}
ics.push('END:VCALENDAR');
writeFileSync('dist/events.ics', ics.join('\r\n') + '\r\n');
