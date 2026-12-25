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

## Isi folder

- `index.html`, `style.css`: halaman website
- `media/`: video demo dan gambar, semuanya diambil dari dalam game
- `game/index.html`: tampilan dan menu game
- `game/js/main.js`: aturan main, kamera, skor, budget
- `game/js/rivals.js`: perilaku empat saingan
- `game/js/people.js`: gerakan semua tokoh, ransel, helm, dan tokoh cadangan
- `game/js/human.js`: pemuat model pemain dan saingan
- `game/js/vehicles.js`: bentuk mobil dan angkot
- `game/aset/`: model, tekstur, dan gerakan lari dari [Microsoft Rocketbox](https://github.com/microsoft/Microsoft-Rocketbox) (lisensi MIT, warnanya diubah). Teks lisensinya ada di `game/aset/LICENSE-rocketbox.md`
- `game/aset/permukaan/`: foto permukaan dari Poly Haven (lisensi CC0, diperkecil dan warnanya diubah): [asphalt_02](https://polyhaven.com/a/asphalt_02), [pavement_03](https://polyhaven.com/a/pavement_03), [painted_plaster_wall](https://polyhaven.com/a/painted_plaster_wall), [roof_09](https://polyhaven.com/a/roof_09)
- `game/js/props.js`: takjil, lapak, rintangan, rumah
- `game/js/gfx.js`: tekstur, langit, pantulan, efek layar
- `game/js/audio.js`: musik dan efek suara
