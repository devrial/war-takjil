# Menyiapkan form banner

Sekali pasang. Butuh akun Google dan akun GitHub pemilik repo ini.

## 1. Buat lembarnya

1. Buka [sheets.new](https://sheets.new), beri nama `Banner War takjil`.
2. Buka menu **Ekstensi > Apps Script**.
3. Hapus isi yang ada, tempel seluruh isi `Kode.gs`, lalu simpan.
4. Muat ulang halaman Sheets. Menu **Banner** muncul di atas.
5. Klik **Banner > 1. Siapkan lembar**. Google meminta izin dan bilang aplikasinya belum diverifikasi, karena skripnya buatan sendiri. Pilih **Lanjutan**, lalu lanjutkan ke proyeknya. Setelah memberi izin, klik menu itu sekali lagi kalau lembarnya belum muncul.

## 2. Buat token GitHub

1. Buka [github.com/settings/personal-access-tokens/new](https://github.com/settings/personal-access-tokens/new).
2. **Repository access**: pilih **Only select repositories**, lalu `war-takjil` saja.
3. **Permissions > Contents**: pilih **Read and write**. Yang lain dibiarkan.
4. Buat tokennya, salin, lalu tempel lewat menu **Banner > 2. Simpan token GitHub** di Sheets.

Token ini bisa mengubah isi repo. Jangan dikirim ke siapa pun dan jangan ditulis di file. Kalau masa berlakunya habis, buat yang baru dan simpan lewat menu yang sama. Lembarnya juga jangan dibagikan, karena berisi nomor WhatsApp orang.

## 3. Buka formnya

1. Di Apps Script, klik **Terapkan > Deployment baru**, pilih jenis **Aplikasi web**.
2. **Jalankan sebagai**: saya. **Yang memiliki akses**: siapa saja.
3. Salin alamat yang berakhiran `/exec`.
4. Tempel di `pasang.js`, baris `const TUJUAN = ''`, lalu push.

Kalau `Kode.gs` diubah nanti, pakai **Kelola deployment > Edit > Versi baru** supaya alamatnya tetap sama.

## Pemakaian sehari-hari

- Kiriman baru masuk sebagai baris baru dan ada email pemberitahuan.
- Buka link gambarnya kalau ada, cek isinya, lalu centang kolom **Tayang**. Banner tampil di game beberapa menit kemudian.
- Hapus centangnya untuk menurunkan banner.
- Ubah kolom **Sampai** (tahun-bulan-tanggal) untuk memperpanjang.
- Banner yang lewat tanggal hilang sendiri.
