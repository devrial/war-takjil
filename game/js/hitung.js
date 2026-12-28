// Counts plays and banner passes. Only totals are sent: no name, no device id, no location.
// Same address as TUJUAN in pasang.js. Test runs (localhost, automated browsers) are never counted.
const TUJUAN = 'https://script.google.com/macros/s/AKfycbzNgU9wL40UDqkFMXYghEe2QQtDwhgPLQB-ftkziA_s-sUqcALuNQxIDbZwnHinuoRp/exec';
const live = location.hostname === 'devrial.github.io' && !navigator.webdriver, START = 100;
let main = {}, papan = {}, counted = false;

export const runStart = () => { counted = false; };
// a run counts once the player is 100 m in, so quick restarts are left out
export function tally(dist, map, chunks, CH) {
  if (!counted && dist >= START) { counted = true; main[map] = (main[map] || 0) + 1; }
  const a = Math.floor(dist / CH); for (const i of [a - 1, a]) { const u = chunks.get(i)?.userData; if (u?.ad && dist >= i * CH + u.ad.z) { papan[u.ad.id] = (papan[u.ad.id] || 0) + 1; u.ad = null; } }
}
export const waiting = () => ({ main, papan });
export function send() {
  if (!live || !(Object.keys(main).length || Object.keys(papan).length)) return;
  try { if (navigator.sendBeacon(TUJUAN, new Blob([JSON.stringify({ hitung: 1, main, papan })], { type: 'text/plain' }))) { main = {}; papan = {}; } } catch (e) { console.warn('Hitungan belum terkirim', e); }
}
document.addEventListener('visibilitychange', () => { if (document.hidden) send(); }); addEventListener('pagehide', send);
