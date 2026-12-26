/**
 * Penerima form banner War takjil.
 * Form di pasang.html mengirim ke doPost. Baris yang dicentang di kolom Tayang disalin ke game/papan/ di GitHub.
 * Cara memasangnya ada di PANDUAN.md. Token GitHub disimpan lewat menu Banner, jangan ditulis di file ini.
 */
var REPO = 'devrial/war-takjil', CABANG = 'main', FOLDER = 'game/papan/', ZONA = 'Asia/Jakarta', LEMBAR = 'Banner';
var KOLOM = ['Tayang', 'Status', 'Nama usaha', 'Tulisan', 'Kontak di banner', 'WhatsApp', 'Mulai', 'Minggu', 'Sampai', 'Warna', 'Warna huruf', 'Gambar papan', 'Gambar spanduk', 'Masuk', 'Kode'];
var K = {}; KOLOM.forEach(function (n, i) { K[n] = i; });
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
function doGet() { return json_({ ok: true, pesan: 'Penerima banner aktif.' }); }

function doPost(e) {
  try { return json_(terima_(e)); }
  catch (err) { console.error(err); return json_({ ok: false, pesan: 'Servernya lagi bermasalah. Coba lagi nanti.' }); }
}

function terima_(e) {
  var teks = e && e.postData && e.postData.contents || '', d;
  if (teks.length > 2500000) return tolak_('Gambarnya terlalu besar.');
  try { d = JSON.parse(teks); } catch (x) { return tolak_('Isian form ga terbaca.'); }
  if (!d || typeof d !== 'object') return tolak_('Isian form ga terbaca.');
  if (d.situs) return { ok: true }; // kolom jebakan, cuma diisi bot
  var nama = rapi_(d.nama, 24), wa = rapi_(d.wa, 18).replace(/[ -]/g, ''), mulai = String(d.mulai || ''), lama = Number(d.lama);
  if (nama.length < 2) return tolak_('Tulis nama usahanya.');
  if (!/^\+?\d{9,15}$/.test(wa)) return tolak_('Nomor WhatsApp-nya belum benar.');
  if (!/^\d{4}-\d\d-\d\d$/.test(mulai) || mulai < tambah_(hari_(), -1) || mulai > tambah_(hari_(), 62)) return tolak_('Tanggal mulainya di luar jadwal.');
  if ([1, 2, 4].indexOf(lama) < 0) return tolak_('Pilih lamanya 1, 2, atau 4 minggu.');
  if (!warna_(d.warna) || !warna_(d.tinta)) return tolak_('Pilih warnanya dulu.');
  var gambar = {}; ['papan', 'spanduk'].forEach(function (k) { if (d[k]) gambar[k] = jpeg_(d[k]); });
  if (gambar.papan === null || gambar.spanduk === null) return tolak_('Gambarnya ga bisa dipakai. Coba gambar lain.');

  var kunci = LockService.getScriptLock(); kunci.waitLock(20000);
  try {
    var c = CacheService.getScriptCache(), n = Number(c.get('masuk') || 0); if (n >= MAKS_10_MENIT) return tolak_('Lagi banyak yang mengirim. Coba lagi 10 menit lagi.');
    var s = lembar_(), antre = s.getDataRange().getValues().filter(function (r) { return r[K.Status] === 'Menunggu dicek'; }).length;
    if (antre >= MAKS_ANTRE) return tolak_('Antreannya lagi penuh. Coba lagi beberapa hari lagi.');
    c.put('masuk', String(n + 1), 600);
    var kode = Utilities.getUuid().slice(0, 8), link = {};
    for (var k in gambar) link[k] = folder_().createFile(Utilities.newBlob(gambar[k], 'image/jpeg', kode + '-' + k + '.jpg')).getUrl();
    var baris = [false, 'Menunggu dicek', aman_(nama), aman_(rapi_(d.teks, 32)), aman_(rapi_(d.kontak, 28)), "'" + wa, "'" + mulai, lama, '', d.warna, d.tinta, link.papan || '', link.spanduk || '', new Date(), "'" + kode];
    var no = s.getLastRow() + 1; s.getRange(no, 1, 1, baris.length).setValues([baris]); s.getRange(no, 1).insertCheckboxes();
    s.getRange(no, K.Warna + 1).setBackground(d.warna).setFontColor(d.tinta);
  } finally { kunci.releaseLock(); }
  try { MailApp.sendEmail(Session.getEffectiveUser().getEmail(), 'Banner baru: ' + nama, 'Ada kiriman banner dari ' + nama + '.\nCek lalu centang kolom Tayang kalau cocok:\n' + SpreadsheetApp.getActive().getUrl()); } catch (x) { console.warn(x); }
  return { ok: true };
}

/* ---------- menyalin yang dicentang ke game ---------- */
function saatDiubah(e) {
  var r = e.range, a = r.getColumn(), z = r.getLastColumn(); if (r.getSheet().getName() !== LEMBAR || r.getLastRow() < 2) return;
  if ([K.Tayang, K['Nama usaha'], K.Tulisan, K['Kontak di banner'], K.Mulai, K.Minggu, K.Sampai].some(function (k) { return k + 1 >= a && k + 1 <= z; })) kirimUlang();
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
      if (t) a.teks = t; if (h) a.kontak = h; if (r[K['Gambar papan']]) a.papan = kode + '-papan.jpg'; if (r[K['Gambar spanduk']]) a.spanduk = kode + '-spanduk.jpg';
      tayang.push(a); status.push([i + 1, mulai > kini ? 'Terjadwal ' + mulai : 'Tayang sampai ' + sampai]);
    }
    for (var c = 0; ; c++) try { salin_(tayang); break; } catch (e) { if (c > 1 || !/^GitHub (409|422)/.test(e.message)) throw e; Utilities.sleep(1500); }
    status.forEach(function (q) { s.getRange(q[0], K.Status + 1).setValue(q[1]); });
  } finally { kunci.releaseLock(); }
}

// Satu commit berisi daftar baru, gambar baru, dan penghapusan gambar yang sudah selesai.
function salin_(tayang) {
  var kepala = gh_('get', '/git/ref/heads/' + CABANG).object.sha, induk = gh_('get', '/git/commits/' + kepala), ada = {}, pohon = [], pakai = {};
  gh_('get', '/contents/' + FOLDER.slice(0, -1) + '?ref=' + kepala).forEach(function (f) { ada[f.name] = f; });
  var lama = {}; if (ada['daftar.json']) lama = JSON.parse(Utilities.newBlob(Utilities.base64Decode(gh_('get', '/git/blobs/' + ada['daftar.json'].sha).content.replace(/\s/g, ''))).getDataAsString('UTF-8'));
  var baru = Object.assign({}, lama, { iklan: (lama.iklan || []).filter(function (a) { return !a.id; }).concat(tayang) }); // baris tanpa id ditulis tangan, dibiarkan
  tayang.forEach(function (a) { ['papan', 'spanduk'].forEach(function (k) {
    if (!a[k]) return; pakai[a[k]] = 1; if (ada[a[k]]) return;
    var it = folder_().getFilesByName(a[k]); if (!it.hasNext()) throw new Error('Gambar ' + a[k] + ' ga ada di Drive.');
    pohon.push({ path: FOLDER + a[k], mode: '100644', type: 'blob', sha: gh_('post', '/git/blobs', { content: Utilities.base64Encode(it.next().getBlob().getBytes()), encoding: 'base64' }).sha });
  }); });
  for (var n in ada) if (/^[0-9a-f]{8}-(papan|spanduk)\.jpg$/.test(n) && !pakai[n]) pohon.push({ path: FOLDER + n, mode: '100644', type: 'blob', sha: null });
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
function lembar_() { var s = SpreadsheetApp.getActive().getSheetByName(LEMBAR); if (!s) throw new Error('Lembar ' + LEMBAR + ' belum disiapkan.'); return s; }
function folder_() {
  var p = PropertiesService.getScriptProperties(), id = p.getProperty('FOLDER'); if (id) return DriveApp.getFolderById(id);
  var f = DriveApp.createFolder('Banner War takjil'); p.setProperty('FOLDER', f.getId()); return f;
}
function json_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
function tolak_(p) { return { ok: false, pesan: p }; }
function rapi_(t, n) { return String(t == null ? '' : t).replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n); }
function aman_(t) { return /^[=+\-@']/.test(t) ? "'" + t : t; } // tanpa ini, isian yang diawali = dijalankan sebagai rumus
function warna_(w) { return /^#[0-9a-f]{6}$/i.test(String(w)); }
function hari_() { return Utilities.formatDate(new Date(), ZONA, 'yyyy-MM-dd'); }
function tambah_(t, n) { var d = new Date(t + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
function tgl_(v) { if (v instanceof Date) return Utilities.formatDate(v, SpreadsheetApp.getActive().getSpreadsheetTimeZone(), 'yyyy-MM-dd'); v = String(v || '').trim(); return /^\d{4}-\d\d-\d\d$/.test(v) ? v : ''; }
function jpeg_(b) { try { var y = Utilities.base64Decode(String(b)); return y.length < MAKS_GAMBAR && (y[0] & 255) === 255 && (y[1] & 255) === 216 && (y[2] & 255) === 255 ? y : null; } catch (e) { return null; } }
