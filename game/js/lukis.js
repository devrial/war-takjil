// Paints a roadside board or a road banner on a canvas. Shared by the game and by the form page, so the preview is what players see.
export const SIZE = { papan: [1024, 512], spanduk: [1024, 256] };
function fit(x, text, w, size) { do x.font = `400 ${size}px "Lilita One",Impact,sans-serif`; while (x.measureText(text).width > w && (size -= 3) > 20); return size; }
// The most even split over two lines, for long names on the tall board.
function halves(t) { const w = t.split(' '); let best = [t], d = 1e9; for (let i = 1; i < w.length; i++) { const a = w.slice(0, i).join(' '), b = w.slice(i).join(' '), q = Math.abs(a.length - b.length); if (q < d) { d = q; best = [a, b]; } } return best; }
// img is an optional photo: it takes the left side and the text moves to the right of it.
export function lettering(x, W, H, a, img) {
  const bg = a.warna ?? '#fff4d6', fg = a.tinta ?? '#7a1f12', wideOne = H < 300, pw = img ? Math.min(H - 72, W * .38) : 0, X = pw ? pw + 44 : 0, cx = X + (W - X) / 2 - (pw ? 9 : 0), room = W - X - (pw ? 60 : 110);
  const rows = !wideOne && a.nama.length > 12 ? halves(a.nama) : [a.nama], small = [a.teks, a.kontak].filter(Boolean), line = wideOne ? [small.join(', ')].filter(Boolean) : small;
  if (!wideOne && a.alamat) line.push(...(a.alamat.length > 22 ? halves(a.alamat) : [a.alamat]));
  x.fillStyle = bg; x.fillRect(0, 0, W, H); x.strokeStyle = fg; x.lineWidth = 8; x.strokeRect(18, 18, W - 36, H - 36);
  if (pw) { const h = H - 72, k = Math.max(pw / img.width, h / img.height), w = pw / k, q = h / k; x.drawImage(img, (img.width - w) / 2, (img.height - q) / 2, w, q, 36, 36, pw, h); }
  x.fillStyle = fg; x.textAlign = 'center'; x.textBaseline = 'middle';
  let big = Math.min(...rows.map(r => fit(x, r, room, wideOne ? 118 : rows.length > 1 ? 142 : 180))), sm = wideOne ? 50 : 60; const tall = rows.length * big + line.length * sm * 1.2, k = Math.min(1, (H - 56) / tall); big *= k; sm *= k;
  let y = (H - tall * k) / 2; x.font = `400 ${big}px "Lilita One",Impact,sans-serif`; for (const r of rows) { x.fillText(r, cx, y + big * .54); y += big; }
  for (const l of line) { let s = sm; do x.font = `700 ${s}px "Baloo 2",Arial,sans-serif`; while (x.measureText(l).width > room + 10 && (s -= 2) > 18); x.fillText(l, cx, y + sm * .72); y += sm * 1.2; }
}
export function picture(x, W, H, img, bg = '#ffffff') { const s = Math.min(W / img.width, H / img.height), w = img.width * s, h = img.height * s; x.fillStyle = bg; x.fillRect(0, 0, W, H); x.drawImage(img, (W - w) / 2, (H - h) / 2, w, h); }
