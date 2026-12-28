/**
 * Penerima form banner War takjil.
 * Form di pasang.html mengirim ke doPost. Baris yang dicentang di kolom Tayang disalin ke game/papan/ di GitHub.
 * Cara memasangnya ada di PANDUAN.md. Token GitHub disimpan lewat menu Banner, jangan ditulis di file ini.
 */
var REPO = 'devrial/war-takjil', CABANG = 'main', FOLDER = 'game/papan/', ZONA = 'Asia/Jakarta', LEMBAR = 'Banner';
var ANGKA = { main: ['Angka main', ['Tanggal', 'Dimainkan', 'Map Sore', 'Map Sahur', 'Banner dilewati']], banner: ['Angka banner', ['Tanggal', 'Nama usaha', 'Kode', 'Dilewati', 'Papan & spanduk', 'Gerobak', 'Papan rendah']], rekap: ['Rekap banner', ['Nama usaha', 'Kode', '7 hari terakhir', 'Total', 'Diperbarui', 'Papan & spanduk', 'Gerobak', 'Papan rendah']] };
var KOLOM = ['Tayang', 'Status', 'Nama usaha', 'Tulisan', 'Kontak di banner', 'WhatsApp', 'Mulai', 'Minggu', 'Sampai', 'Warna', 'Warna huruf', 'Gambar papan', 'Gambar spanduk', 'Masuk', 'Kode', 'Alamat', 'Foto', 'Sudah bayar'];
var K = {}; KOLOM.forEach(function (n, i) { K[n] = i; });
var GAMBAR = ['papan', 'spanduk', 'foto'];
var MAKS_ANTRE = 200, MAKS_10_MENIT = 20, MAKS_GAMBAR = 600000;

function onOpen() {
  SpreadsheetApp.getUi().createMenu('Banner')
    .addItem('1. Siapkan lembar', 'siapkan').addItem('2. Simpan token GitHub', 'simpanToken').addItem('3. Cek sambungan ke game', 'cek')
    .addSeparator().addItem('Kirim ulang ke game', 'kirimUlang').addToUi();
}

function siapkan() {
  var b = SpreadsheetApp.getActive(), s = b.getSheetByName(LEMBAR) || b.insertSheet(LEMBAR);
  s.getRange(1, 1, 1, KOLOM.length).setValues([KOLOM]).setFontWeight('bold'); s.setFrozenRows(1);
  ScriptApp.getProjectTriggers().forEach(function (t) { ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('saatDiubah').forSpreadsheet(b).onEdit().create();
  ScriptApp.newTrigger('kirim').timeBased().everyDays(1).atHour(1).inTimezone(ZONA).create();
  folder_(); b.toast('Lembar siap dipakai.');
}

function simpanToken() {
  var ui = SpreadsheetApp.getUi(), r = ui.prompt('Tempel token GitHub', 'Token ini cuma disimpan di skrip lu.', ui.ButtonSet.OK_CANCEL);
  if (r.getSelectedButton() !== ui.Button.OK || !r.getResponseText().trim()) return;
  PropertiesService.getScriptProperties().setProperty('TOKEN', r.getResponseText().trim()); cek();
}

function cek() {
  var ui = SpreadsheetApp.getUi();
  try { var r = gh_('get', ''); ui.alert(r.permissions && r.permissions.push ? 'Tersambung ke ' + REPO + '.' : 'Tokennya terbaca, tapi belum boleh menulis. Beri izin Contents: Read and write.'); }
  catch (e) { ui.alert('Belum tersambung: ' + e.message); }
}

/* ---------- menerima kiriman ---------- */
function doGet() { return json_({ ok: true, pesan: 'Penerima banner aktif.', versi: 5 }); }

function doPost(e) {
  try { return json_(terima_(e)); }
  catch (err) { console.error(err); return json_({ ok: false, pesan: 'Servernya lagi bermasalah. Coba lagi nanti.' }); }
}

function terima_(e) {
  var teks = e && e.postData && e.postData.contents || '', d;
  if (teks.length > 2500000) return tolak_('Gambarnya terlalu besar.');
  try { d = JSON.parse(teks); } catch (x) { return tolak_('Isian form ga terbaca.'); }
  if (!d || typeof d !== 'object') return tolak_('Isian form ga terbaca.');
  if (d.hitung) return catat_(d);
  if (d.situs) return { ok: true }; // kolom jebakan, cuma diisi bot
  var nama = rapi_(d.nama, 24), wa = rapi_(d.wa, 18).replace(/[ -]/g, ''), mulai = String(d.mulai || ''), lama = Number(d.lama);
  if (nama.length < 2) return tolak_('Tulis nama usahanya.');
  if (!/^\+?\d{9,15}$/.test(wa)) return tolak_('Nomor WhatsApp-nya belum benar.');
  if (!/^\d{4}-\d\d-\d\d$/.test(mulai) || mulai < tambah_(hari_(), -1) || mulai > tambah_(hari_(), 62)) return tolak_('Tanggal mulainya di luar jadwal.');
  if ([1, 2, 4].indexOf(lama) < 0) return tolak_('Pilih lamanya 1, 2, atau 4 minggu.');
  if (!warna_(d.warna) || !warna_(d.tinta)) return tolak_('Pilih warnanya dulu.');
  var gambar = {}; GAMBAR.forEach(function (k) { if (d[k]) gambar[k] = jpeg_(d[k]); });
  if (GAMBAR.some(function (k) { return gambar[k] === null; })) return tolak_('Gambarnya ga bisa dipakai. Coba gambar lain.');

  var kunci = LockService.getScriptLock(); kunci.waitLock(20000);
  try {
    var c = CacheService.getScriptCache(), n = Number(c.get('masuk') || 0); if (n >= MAKS_10_MENIT) return tolak_('Lagi banyak yang mengirim. Coba lagi 10 menit lagi.');
    var s = lembar_(), antre = s.getDataRange().getValues().filter(function (r) { return r[K.Status] === 'Menunggu dicek'; }).length;
    if (antre >= MAKS_ANTRE) return tolak_('Antreannya lagi penuh. Coba lagi beberapa hari lagi.');
    c.put('masuk', String(n + 1), 600);
    var kode = Utilities.getUuid().slice(0, 8), link = {};
    for (var k in gambar) link[k] = folder_().createFile(Utilities.newBlob(gambar[k], 'image/jpeg', kode + '-' + k + '.jpg')).getUrl();
    var baris = [false, 'Menunggu dicek', aman_(nama), aman_(rapi_(d.teks, 32)), aman_(rapi_(d.kontak, 28)), "'" + wa, "'" + mulai, lama, '', d.warna, d.tinta, link.papan || '', link.spanduk || '', new Date(), "'" + kode, aman_(rapi_(d.alamat, 40)), gambar.foto ? link.foto : '', false];
    var no = s.getLastRow() + 1; s.getRange(no, 1, 1, baris.length).setValues([baris]); s.getRange(no, 1).insertCheckboxes(); s.getRange(no, K['Sudah bayar'] + 1).insertCheckboxes();
    s.getRange(no, K.Warna + 1).setBackground(d.warna).setFontColor(d.tinta);
    SpreadsheetApp.flush();
  } finally { kunci.releaseLock(); }
  try { MailApp.sendEmail(Session.getEffectiveUser().getEmail(), 'Banner baru: ' + nama, 'Ada kiriman banner dari ' + nama + '.\nCek lalu centang kolom Tayang kalau cocok:\n' + SpreadsheetApp.getActive().getUrl()); } catch (x) { console.warn(x); }
  return { ok: true };
}

/* ---------- angka main dan banner ---------- */
function catat_(d) {
  var m = d.main || {}, jenis = [d.papan || {}, d.gerobak || {}, d.plang || {}], semua = {}, sore = angka_(m.sore, 50), sahur = angka_(m.sahur, 50), nama = {}, baris = [], jumlah = 0, kini = hari_();
  var kunci = LockService.getScriptLock(); if (!kunci.tryLock(10000)) return { ok: false };
  try {
    lembar_().getDataRange().getValues().slice(1).forEach(function (r) { nama[String(r[K.Kode])] = String(r[K['Nama usaha']]); });
    jenis.forEach(function (j) { for (var k in j) semua[k] = 1; });
    for (var k in semua) if (/^[0-9a-f]{8}$/.test(k) && nama.hasOwnProperty(k)) { // cuma kode yang ada di lembar Banner
      var per = jenis.map(function (j) { return angka_(j[k], 500); }), n = per[0] + per[1] + per[2]; if (n) { baris.push([k, n].concat(per)); jumlah += n; }
    }
    if (!sore && !sahur && !jumlah) return { ok: true };
    var a = angkaLembar_('main'), no = cariBaris_(a, kini), lama = no ? a.getRange(no, 2, 1, 4).getValues()[0] : [0, 0, 0, 0];
    a.getRange(no || a.getLastRow() + 1, 1, 1, 5).setValues([["'" + kini, lama[0] + sore + sahur, lama[1] + sore, lama[2] + sahur, lama[3] + jumlah]]);
    if (baris.length) {
      var b = angkaLembar_('banner');
      baris.forEach(function (q) { var i = cariBaris_(b, kini, q[0]), ada = i ? rinci_(b.getRange(i, 4, 1, 4).getValues()[0]) : [0, 0, 0, 0]; b.getRange(i || b.getLastRow() + 1, 1, 1, 7).setValues([["'" + kini, aman_(nama[q[0]]), "'" + q[0]].concat(ada.map(function (v, x) { return v + q[x + 1]; }))]); });
      var c = CacheService.getScriptCache(); if (!c.get('rekap')) { c.put('rekap', '1', 300); rekap_(); } // paling sering tiap 5 menit
    }
    SpreadsheetApp.flush();
  } finally { kunci.releaseLock(); }
  return { ok: true };
}
function angka_(v, maks) { v = Math.floor(Number(v)); return v > 0 ? Math.min(v, maks) : 0; }
function angkaLembar_(k) {
  var b = SpreadsheetApp.getActive(), s = b.getSheetByName(ANGKA[k][0]), n = ANGKA[k][1].length; if (s && s.getRange(1, n).getValue()) return s; // judul kolom dilengkapi kalau lembarnya masih versi lama
  s = s || b.insertSheet(ANGKA[k][0], b.getSheets().length); s.getRange(1, 1, 1, ANGKA[k][1].length).setValues([ANGKA[k][1]]).setFontWeight('bold'); s.setFrozenRows(1); return s;
}
// Baris hari ini selalu ada di ujung bawah, jadi cukup dicari di 300 baris terakhir.
function cariBaris_(s, tgl, kode) {
  var akhir = s.getLastRow(); if (akhir < 2) return 0; var awal = Math.max(2, akhir - 299), v = s.getRange(awal, 1, akhir - awal + 1, 3).getValues();
  for (var i = v.length - 1; i >= 0; i--) if (tgl_(v[i][0]) === tgl && (!kode || String(v[i][2]) === kode)) return awal + i;
  return 0;
}
// Baris lama belum punya rincian: semuanya papan dan spanduk.
function rinci_(r) { var v = [0, 1, 2, 3].map(function (i) { return Number(r[i]) || 0; }); if (v[0] && !(v[1] + v[2] + v[3])) v[1] = v[0]; return v; }
function rekap_() {
  var isi = angkaLembar_('banner').getDataRange().getValues().slice(1), batas = tambah_(hari_(), -6), per = {}, urut = [];
  isi.forEach(function (r) { var k = String(r[2]); if (!per[k]) { per[k] = [r[1], "'" + k, 0, 0, new Date(), 0, 0, 0]; urut.push(k); } var v = rinci_(r.slice(3)), n = v[0]; for (var i = 1; i < 4; i++) per[k][4 + i] += v[i]; per[k][0] = aman_(String(r[1])); per[k][3] += n; if (tgl_(r[0]) >= batas) per[k][2] += n; });
  if (urut.length) angkaLembar_('rekap').getRange(2, 1, urut.length, 8).setValues(urut.map(function (k) { return per[k]; }));
}

/* ---------- menyalin yang dicentang ke game ---------- */
function saatDiubah(e) {
  var r = e.range, a = r.getColumn(), z = r.getLastColumn(); if (r.getSheet().getName() !== LEMBAR || r.getLastRow() < 2) return;
  if ([K.Tayang, K['Nama usaha'], K.Tulisan, K['Kontak di banner'], K.Alamat, K.Mulai, K.Minggu, K.Sampai].some(function (k) { return k + 1 >= a && k + 1 <= z; })) kirimUlang();
}

function kirimUlang() {
  try { kirim(); SpreadsheetApp.getActive().toast('Game sudah diperbarui. Tampilnya beberapa menit lagi.'); }
  catch (e) { SpreadsheetApp.getActive().toast('Belum terkirim ke game: ' + e.message, 'Banner', 20); throw e; }
}

function kirim() {
  var kunci = LockService.getScriptLock(); kunci.waitLock(60000);
  try {
    var s = lembar_(), isi = s.getDataRange().getValues(), kini = hari_(), tayang = [], status = [];
    for (var i = 1; i < isi.length; i++) {
      var r = isi[i], kode = String(r[K.Kode]); if (!/^[0-9a-f]{8}$/.test(kode)) continue;
      if (r[K.Tayang] !== true) { if (r[K.Status] !== 'Menunggu dicek') status.push([i + 1, 'Ga ditayangkan']); continue; }
      var mulai = tgl_(r[K.Mulai]), sampai = tgl_(r[K.Sampai]);
      if (!sampai) { // baru disetujui: masa tayang dihitung penuh sejak hari ini atau tanggal pilihannya
        if (!mulai || mulai < kini) mulai = kini; sampai = tambah_(mulai, 7 * (Number(r[K.Minggu]) || 1) - 1);
        s.getRange(i + 1, K.Mulai + 1).setValue("'" + mulai); s.getRange(i + 1, K.Sampai + 1).setValue("'" + sampai);
      }
      if (sampai < kini) { status.push([i + 1, 'Selesai']); continue; }
      var a = { id: kode, nama: rapi_(r[K['Nama usaha']], 24), warna: r[K.Warna], tinta: r[K['Warna huruf']], mulai: mulai, sampai: sampai }, t = rapi_(r[K.Tulisan], 32), h = rapi_(r[K['Kontak di banner']], 28);
      if (t) a.teks = t; if (h) a.kontak = h; var l = rapi_(r[K.Alamat], 40); if (l) a.alamat = l; if (r[K.Foto]) a.foto = kode + '-foto.jpg'; if (r[K['Gambar papan']]) a.papan = kode + '-papan.jpg'; if (r[K['Gambar spanduk']]) a.spanduk = kode + '-spanduk.jpg';
      tayang.push(a); status.push([i + 1, mulai > kini ? 'Terjadwal ' + mulai : 'Tayang sampai ' + sampai]);
    }
    for (var c = 0; ; c++) try { salin_(tayang); break; } catch (e) { if (c > 1 || !/^GitHub (409|422)/.test(e.message)) throw e; Utilities.sleep(1500); }
    status.forEach(function (q) { s.getRange(q[0], K.Status + 1).setValue(q[1]); });
    if (SpreadsheetApp.getActive().getSheetByName(ANGKA.banner[0])) try { rekap_(); } catch (e) { console.warn(e); } // banner sudah terkirim, jangan dianggap gagal
  } finally { kunci.releaseLock(); }
}

// Satu commit berisi daftar baru, gambar baru, dan penghapusan gambar yang sudah selesai.
function salin_(tayang) {
  var kepala = gh_('get', '/git/ref/heads/' + CABANG).object.sha, induk = gh_('get', '/git/commits/' + kepala), ada = {}, pohon = [], pakai = {};
  gh_('get', '/contents/' + FOLDER.slice(0, -1) + '?ref=' + kepala).forEach(function (f) { ada[f.name] = f; });
  var lama = {}; if (ada['daftar.json']) lama = JSON.parse(Utilities.newBlob(Utilities.base64Decode(gh_('get', '/git/blobs/' + ada['daftar.json'].sha).content.replace(/\s/g, ''))).getDataAsString('UTF-8'));
  var baru = Object.assign({}, lama, { iklan: (lama.iklan || []).filter(function (a) { return !a.id; }).concat(tayang) }); // baris tanpa id ditulis tangan, dibiarkan
  tayang.forEach(function (a) { GAMBAR.forEach(function (k) {
    if (!a[k]) return; pakai[a[k]] = 1; if (ada[a[k]]) return;
    var it = folder_().getFilesByName(a[k]); if (!it.hasNext()) throw new Error('Gambar ' + a[k] + ' ga ada di Drive.');
    pohon.push({ path: FOLDER + a[k], mode: '100644', type: 'blob', sha: gh_('post', '/git/blobs', { content: Utilities.base64Encode(it.next().getBlob().getBytes()), encoding: 'base64' }).sha });
  }); });
  for (var n in ada) if (/^[0-9a-f]{8}-(papan|spanduk|foto)\.jpg$/.test(n) && !pakai[n]) pohon.push({ path: FOLDER + n, mode: '100644', type: 'blob', sha: null });
  if (JSON.stringify(baru) !== JSON.stringify(lama)) pohon.push({ path: FOLDER + 'daftar.json', mode: '100644', type: 'blob', content: JSON.stringify(baru, null, 2) + '\n' });
  if (!pohon.length) return;
  var t = gh_('post', '/git/trees', { base_tree: induk.tree.sha, tree: pohon });
  var k = gh_('post', '/git/commits', { message: 'Perbarui banner di map', tree: t.sha, parents: [kepala], author: { name: induk.author.name, email: induk.author.email } });
  gh_('patch', '/git/refs/heads/' + CABANG, { sha: k.sha });
}

/* ---------- alat bantu ---------- */
function gh_(cara, jalur, isi) {
  var token = PropertiesService.getScriptProperties().getProperty('TOKEN'); if (!token) throw new Error('Token GitHub belum disimpan.');
  var o = { method: cara, muteHttpExceptions: true, headers: { Authorization: 'Bearer ' + token, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' } };
  if (isi) { o.contentType = 'application/json'; o.payload = JSON.stringify(isi); }
  var r = UrlFetchApp.fetch('https://api.github.com/repos/' + REPO + jalur, o), k = r.getResponseCode();
  if (k >= 300) throw new Error('GitHub ' + k + (k === 401 ? ', tokennya salah atau kedaluwarsa' : k === 403 || k === 404 ? ', tokennya belum punya izin' : ''));
  return JSON.parse(r.getContentText());
}
function lembar_() { var s = SpreadsheetApp.getActive().getSheetByName(LEMBAR); if (!s) throw new Error('Lembar ' + LEMBAR + ' belum disiapkan.');
  if (!s.getRange(1, KOLOM.length).getValue()) { // kolom baru ditambah di ujung kanan
    s.getRange(1, 1, 1, KOLOM.length).setValues([KOLOM]).setFontWeight('bold');
    if (s.getLastRow() > 1) s.getRange(2, K['Sudah bayar'] + 1, s.getLastRow() - 1).insertCheckboxes(); // cuma catatan, ga menahan Tayang
  }
  return s; }
function folder_() {
  var p = PropertiesService.getScriptProperties(), id = p.getProperty('FOLDER'); if (id) return DriveApp.getFolderById(id);
  var f = DriveApp.createFolder('Banner War takjil'); p.setProperty('FOLDER', f.getId()); return f;
}
function json_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
function tolak_(p) { return { ok: false, pesan: p }; }
function rapi_(t, n) { return String(t == null ? '' : t).replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n); }
function aman_(t) { return /^[=+\-@'\d]/.test(t) ? "'" + t : t; } // isian berawalan = ga dijalankan sebagai rumus, dan nomor berawalan 0 ga kehilangan nolnya
function warna_(w) { return /^#[0-9a-f]{6}$/i.test(String(w)); }
function hari_() { return Utilities.formatDate(new Date(), ZONA, 'yyyy-MM-dd'); }
function tambah_(t, n) { var d = new Date(t + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
function tgl_(v) { if (v instanceof Date) return Utilities.formatDate(v, SpreadsheetApp.getActive().getSpreadsheetTimeZone(), 'yyyy-MM-dd'); v = String(v || '').trim(); return /^\d{4}-\d\d-\d\d$/.test(v) ? v : ''; }
function jpeg_(b) { try { var y = Utilities.base64Decode(String(b)); return y.length < MAKS_GAMBAR && (y[0] & 255) === 255 && (y[1] & 255) === 216 && (y[2] & 255) === 255 ? y : null; } catch (e) { return null; } }
