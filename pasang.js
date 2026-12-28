import { SIZE, lettering, picture } from './game/js/lukis.js';

// Web app address of the Apps Script in alat/form-banner. Empty means the form is closed.
const TUJUAN = 'https://script.google.com/macros/s/AKfycbzNgU9wL40UDqkFMXYghEe2QQtDwhgPLQB-ftkziA_s-sUqcALuNQxIDbZwnHinuoRp/exec';

const $ = id => document.getElementById(id), form = $('form'), pics = {};
const CAT = [['Krem', '#fff4d6', '#7a1f12'], ['Hijau', '#0f5b49', '#ffe7a3'], ['Merah', '#b3201b', '#fff6df'], ['Kuning', '#ffc02e', '#3a1408'], ['Biru', '#1d4fa0', '#ffffff'], ['Ungu', '#5a2a6b', '#ffe6b8']];
$('cat').innerHTML = CAT.map(([n, b, f], i) => `<label><input type="radio" name="warna" value="${i}"${i ? '' : ' checked'}><span style="background:${b};color:${f}">${n}</span></label>`).join('');

const iso = (d, plus = 0) => { d = new Date(d); d.setDate(d.getDate() + plus); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
$('mulai').min = $('mulai').value = iso(Date.now()); $('mulai').max = iso(Date.now(), 60);

const val = id => $(id).value.trim().replace(/\s+/g, ' '), byImage = () => form.jenis.value === 'gambar', paint = () => CAT[+form.warna.value];
function draw() {
  const [, warna, tinta] = paint(), a = { nama: val('nama') || 'Nama usaha', teks: val('teks'), kontak: val('kontak'), alamat: val('alamat'), warna, tinta };
  for (const k in SIZE) { const x = $('c-' + k).getContext('2d'); byImage() && pics[k] ? picture(x, ...SIZE[k], pics[k], warna) : lettering(x, ...SIZE[k], a, pics.foto); }
}
async function load(k) {
  const f = $(k).files[0]; pics[k] = null; fail(k, '');
  if (f) try { if (f.size > 15e6) throw 0; pics[k] = await createImageBitmap(f); } catch { $(k).value = ''; fail(k, 'Gambarnya ga bisa dibuka. Pakai JPG, PNG, atau WebP di bawah 15 MB.'); }
  draw();
}
function fail(id, text) { $(id + '-e').textContent = text; $(id).toggleAttribute('aria-invalid', !!text); if (text) $(id).setAttribute('aria-invalid', 'true'); return !text; }
const RULES = {
  nama: () => val('nama').length < 2 && 'Tulis nama usahanya.',
  papan: () => byImage() && !pics.papan && 'Pilih gambar buat papannya.',
  mulai: () => (!$('mulai').value || $('mulai').value < $('mulai').min || $('mulai').value > $('mulai').max) && 'Pilih tanggal dari hari ini sampai 60 hari ke depan.',
  wa: () => !/^\+?\d{9,15}$/.test(val('wa').replace(/[ -]/g, '')) && 'Tulis nomor yang aktif, misalnya diawali 08 atau +62.',
  setuju: () => !$('setuju').checked && 'Centang dulu kalau setuju.',
};
// the photo is cropped to a square here, so the game downloads a small file
const square = img => { const c = document.createElement('canvas'), s = Math.min(img.width, img.height); c.width = c.height = 480; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, 480, 480); x.drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, 480, 480); return c.toDataURL('image/jpeg', .84).split(',')[1]; };
const jpeg = k => $('c-' + k).toDataURL('image/jpeg', .86).split(',')[1];

form.addEventListener('input', e => { if (RULES[e.target.id] && $(e.target.id + '-e')?.textContent) fail(e.target.id, RULES[e.target.id]() || ''); $('gambar').hidden = !byImage(); draw(); });
for (const k of [...Object.keys(SIZE), 'foto']) $(k).addEventListener('change', () => load(k));
form.addEventListener('submit', async e => {
  e.preventDefault(); const bad = Object.keys(RULES).filter(id => !fail(id, RULES[id]() || '')); if (bad.length) { $(bad[0]).focus(); return; }
  if (!TUJUAN) { $('kabar').textContent = 'Formnya belum dibuka, jadi belum ada yang terkirim.'; return; }
  const b = $('kirim'), [, warna, tinta] = paint(); draw(); b.disabled = true; b.textContent = 'Mengirim...'; $('kabar').textContent = '';
  const data = { nama: val('nama'), teks: val('teks'), kontak: val('kontak'), alamat: val('alamat'), warna, tinta, mulai: $('mulai').value, lama: +$('lama').value, wa: val('wa'), situs: $('situs').value };
  if (pics.foto) data.foto = square(pics.foto);
  if (byImage()) { data.papan = jpeg('papan'); if (pics.spanduk) data.spanduk = jpeg('spanduk'); }
  try { // text/plain keeps this a simple request; Apps Script cannot answer a CORS preflight
    const r = await fetch(TUJUAN, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(data), signal: AbortSignal.timeout(45000) }), j = await r.json();
    if (!j.ok) throw new Error(j.pesan); $('isi').hidden = true; $('beres').hidden = false; $('beres').focus(); scrollTo(0, 0);
  } catch (err) { $('kabar').textContent = err instanceof SyntaxError || err.name === 'TypeError' || err.name === 'TimeoutError' || !err.message ? 'Belum terkirim. Cek internet lu, lalu tekan Kirim banner lagi.' : err.message; }
  b.disabled = false; b.textContent = 'Kirim banner';
});

if (!TUJUAN) $('tutup').hidden = false;
$('gambar').hidden = !byImage(); draw();
Promise.all([document.fonts.load('400 40px "Lilita One"'), document.fonts.load('700 40px "Baloo 2"')]).then(draw, () => { });
