// Paints a roadside board or a road banner on a canvas. Shared by the game and by the form page, so the preview is what players see.
export const SIZE = { papan: [1024, 512], spanduk: [1024, 256] };
function fit(x, text, w, size) { do x.font = `400 ${size}px "Lilita One",Impact,sans-serif`; while (x.measureText(text).width > w && (size -= 3) > 20); return size; }
// The most even split over two lines, for long names on the tall board.
function halves(t) { const w = t.split(' '); let best = [t], d = 1e9; for (let i = 1; i < w.length; i++) { const a = w.slice(0, i).join(' '), b = w.slice(i).join(' '), q = Math.abs(a.length - b.length); if (q < d) { d = q; best = [a, b]; } } return best; }
export function lettering(x, W, H, a) {
  const bg = a.warna ?? '#fff4d6', fg = a.tinta ?? '#7a1f12', wideOne = H < 300, rows = !wideOne && a.nama.length > 12 ? halves(a.nama) : [a.nama], small = [a.teks, a.kontak].filter(Boolean);
  x.fillStyle = bg; x.fillRect(0, 0, W, H); x.strokeStyle = fg; x.lineWidth = 8; x.strokeRect(18, 18, W - 36, H - 36); x.fillStyle = fg; x.textAlign = 'center'; x.textBaseline = 'middle';
  const sizes = rows.map(r => fit(x, r, W - 110, wideOne ? 118 : rows.length > 1 ? 142 : 180)), big = Math.min(...sizes), sm = wideOne ? 50 : 60, line = wideOne ? [small.join(', ')].filter(Boolean) : small;
  let y = (H - rows.length * big - line.length * sm * 1.2) / 2; x.font = `400 ${big}px "Lilita One",Impact,sans-serif`; for (const r of rows) { x.fillText(r, W / 2, y + big * .54); y += big; }
  for (const l of line) { let s = sm; do x.font = `700 ${s}px "Baloo 2",Arial,sans-serif`; while (x.measureText(l).width > W - 100 && (s -= 2) > 18); x.fillText(l, W / 2, y + sm * .72); y += sm * 1.2; }
}
export function picture(x, W, H, img, bg = '#ffffff') { const s = Math.min(W / img.width, H / img.height), w = img.width * s, h = img.height * s; x.fillStyle = bg; x.fillRect(0, 0, W, H); x.drawImage(img, (W - w) / 2, (H - h) / 2, w, h); }
