// 美東時間換算。依美國夏令時間規則自行計算，不依賴手機的 Intl 支援。
const nthSunday = (year, month, n) => {
  const first = new Date(Date.UTC(year, month, 1)).getUTCDay();
  return 1 + ((7 - first) % 7) + (n - 1) * 7;
};

export function etOffsetHours(date) {
  const y = date.getUTCFullYear();
  const start = Date.UTC(y, 2, nthSunday(y, 2, 2), 7); // 3 月第二個週日 02:00 EST
  const end = Date.UTC(y, 10, nthSunday(y, 10, 1), 6); // 11 月第一個週日 02:00 EDT
  return date.getTime() >= start && date.getTime() < end ? -4 : -5;
}

export function toET(date) {
  const d = new Date(date.getTime() + etOffsetHours(date) * 3600000);
  return { day: d.toISOString().slice(0, 10), minutes: d.getUTCHours() * 60 + d.getUTCMinutes() };
}

export function fromET(day, hhmm) {
  const guess = new Date(`${day}T${hhmm}:00Z`);
  return new Date(guess.getTime() - etOffsetHours(new Date(guess.getTime() + 5 * 3600000)) * 3600000);
}

export function formatLocal(date) {
  const p = (n) => String(n).padStart(2, '0');
  return `${date.getMonth() + 1}/${date.getDate()} (${'日一二三四五六'[date.getDay()]}) ${p(date.getHours())}:${p(date.getMinutes())}`;
}
