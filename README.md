# War takjil

Game lari 3D di browser. Pulang kantor, rebutan takjil sama empat saingan, belanja jangan sampai lewat budget, lalu sampai rumah sebelum adzan maghrib.

Ada dua map: Sore (kantor, pasar takjil, rumah) dan Sahur (kampung malam, warung sahur, rumah sebelum imsak). Map Sahur kebuka setelah sampai rumah di map Sore.

![Suasana pasar takjil di dalam game](media/hero.webp)

Video demo: [media/demo.mp4](media/demo.mp4)

## Menjalankan di laptop

Game memakai ES modules, jadi harus dibuka lewat server lokal, bukan klik dua kali file HTML-nya.

```
python -m http.server 8000
```

Lalu buka `http://localhost:8000`. Game-nya ada di `http://localhost:8000/game/`.

Butuh internet, karena three.js dan font diambil dari CDN.

## Kontrol

| Aksi | Laptop | HP |
| --- | --- | --- |
| Pindah jalur, menyenggol | panah kiri dan kanan, atau A dan D | usap ke samping |
| Lompat | panah atas, W, atau spasi | usap ke atas |
| Meluncur | panah bawah atau S | usap ke bawah |
| Jeda | P atau Esc | tombol Jeda |

## Memasang banner iklan

Di jalan ada dua tempat banner: papan di pinggir kanan dan spanduk di atas jalan. Isinya diatur dari `game/papan/daftar.json`, tanpa mengubah kode. Simpan gambarnya di folder `game/papan/`, lalu tambahkan ke daftar:

```json
{
  "kontak": "DM Instagram @akunmu",
  "iklan": [
    { "nama": "Nama Usaha", "papan": "usaha-papan.webp", "spanduk": "usaha-spanduk.webp", "sampai": "2027-03-19" },
    { "nama": "Nama Usaha Lain", "teks": "Katering buka puasa", "kontak": "WA 08xx", "warna": "#0f5b49", "tinta": "#ffe7a3" }
  ]
}
```

- Ukuran gambar: papan 1024 x 512, spanduk 1024 x 256. Format WebP, JPG, atau PNG.
- `foto` (kotak, 480 x 480) dan `alamat` boleh kosong. Fotonya tampil di samping tulisan, dan semuanya muncul di layar hasil.
- Tanpa gambar, game menulis `nama`, `teks`, `kontak`, dan `alamat` sendiri dengan warna latar `warna` dan warna huruf `tinta`.
- `mulai` dan `sampai` (tahun-bulan-tanggal) boleh dikosongkan. Lewat tanggal `sampai`, banner hilang sendiri.
- `"map": "sore"` atau `"map": "sahur"` membatasi banner ke satu map. `"papan"`, `"spanduk"`, `"gerobak"`, atau `"plang"` yang diisi `false` mematikan tempat itu.
- Gerobak dan papan rendah di tengah jalan (`plang`) memakai tulisan dan `foto`, bukan gambar papan. Kalau daftarnya kosong, tulisannya kembali ke bawaan game.
- Banner tampil bergiliran, dan urutan awalnya diacak setiap main.
- Kalau daftarnya kosong, sebagian tempat menampilkan tulisan "Pasang banner di sini" ditambah `kontak` paling atas.

Form buat pemilik usaha ada di `pasang.html`. Isiannya masuk ke Google Sheets, dan skrip di `alat/form-banner/` mengirim yang sudah dicentang ke `game/papan/`. Cara menyiapkannya ada di `alat/form-banner/PANDUAN.md`.

## Isi folder

- `index.html`, `style.css`: halaman website
- `ikon/`: ikon untuk tab browser dan layar utama HP
- `media/`: video demo dan gambar, semuanya diambil dari dalam game
- `game/index.html`: tampilan dan menu game
- `game/js/main.js`: aturan main, kamera, skor, budget
- `game/js/rivals.js`: perilaku empat saingan
- `game/js/people.js`: gerakan semua tokoh, ransel, helm, dan tokoh cadangan
- `game/js/human.js`: pemuat model pemain dan saingan
- `game/js/warga.js`: orang di pinggir jalan, versi ringan dari enam tokoh game dengan warna baju berbeda (`orang.bin` dan `orang.webp` di `game/aset/`)
- `game/js/vehicles.js`: bentuk mobil, angkot, motor, dan truk
- `game/aset/`: model, tekstur, dan gerakan lari dari [Microsoft Rocketbox](https://github.com/microsoft/Microsoft-Rocketbox) (lisensi MIT, warnanya diubah). Teks lisensinya ada di `game/aset/LICENSE-rocketbox.md`
- `game/aset/permukaan/`: foto permukaan dari Poly Haven (lisensi CC0, diperkecil dan warnanya diubah): [asphalt_02](https://polyhaven.com/a/asphalt_02), [pavement_03](https://polyhaven.com/a/pavement_03), [painted_plaster_wall](https://polyhaven.com/a/painted_plaster_wall), [roof_09](https://polyhaven.com/a/roof_09)
- `game/js/props.js`: takjil, lapak, rintangan, rumah
- `game/js/papan.js`: papan dan spanduk iklan, isinya dari `game/papan/daftar.json`
- `game/js/lukis.js`: penggambar banner, dipakai game dan halaman form
- `game/js/gfx.js`: tekstur, langit, pantulan, efek layar
- `game/js/audio.js`: musik dan efek suara
- `pasang.html`, `pasang.js`: halaman form pasang banner
- `game/js/hitung.js`: penghitung jumlah main dan banner yang dilewati. Cuma jumlah yang dikirim, tanpa data pemain
- `alat/form-banner/`: skrip Google Sheets untuk form itu dan panduannya
