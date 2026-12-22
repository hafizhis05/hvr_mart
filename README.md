# HVR Mart 3D — Pemodelan Stock and Flow System Dynamics

Aplikasi simulasi 3D interaktif berbasis browser yang memodelkan **pengelolaan persediaan barang** pada miniatur arsitektur *cutaway* **Toko HVR Mart** menggunakan pendekatan **System Dynamics**. Transaksi penjualan yang dikonfirmasi pengguna mengurangi stok etalase dan mencatat kasir; aplikasi tidak mencatat nominal pembayaran atau membuat transaksi otomatis.

## Fitur Utama

- **100% Prosedural Low Poly Three.js**: Seluruh bangunan putih–hijau dengan papan nama **HVR MART**, area penjualan dan kasir, sekat gudang berkaca atas, jalan truk, parkir, rak, produk, truk pemasok, truk retur, truk sampah, dan model karyawan dibuat prosedural.
- **Aliran stok yang terhubung ke event simulasi**: Jalur hijau mengikuti event restock dari gudang ke rak; jalur sian menghubungkan rak ke kasir saat transaksi penjualan berhasil. Meja POS dan animasi kasir aktif hanya untuk event transaksi yang mencatat kasir.
- **5 Karyawan Operasional + 1 Kasir (6 karyawan)**:
  - **K1 — Budi (Biru, Penerimaan Barang)**: Menunggu truk di area penerimaan, hanya bergerak setelah status `READY_TO_UNLOAD`, membongkar kardus satu per satu dari akses samping truk ke *Area Penerimaan Barang*.
  - **K2 — Andi (Hijau, Restock Rak)**: Memindahkan barang dari *Gudang Stok Normal* ke rak etalase kosong/menipis.
  - **K3 — Sari (Oranye, Pemeriksaan Kedaluwarsa & Rusak)**: Memeriksa tanggal produk dan kondisi kemasan, memisahkan barang bermasalah ke rak *BARANG KEDALUWARSA / EXPIRED GOODS* dan *BARANG RUSAK / SALAH KIRIM*.
  - **K5 — Rina (Merah bata, Retur)**: Membawa produk kedaluwarsa yang dapat diretur ke truk retur.
  - **K6 — Dewi (Merah tua, Pembuangan)**: Membawa produk kedaluwarsa yang tidak dapat diretur ke tempat sampah, merusak kemasannya, lalu menambah stok sampah setelah pemindahan selesai.
  - **K4 — SITI (Kasir)**: Melayani transaksi yang dikonfirmasi, memindai produk, mencatat barang keluar, dan berubah status menjadi *Sedang Bekerja* selama animasi checkout.
- **Siklus Kedatangan Truk Berurutan (State Machine)**:
  - `WAITING_FOR_TRUCK` → `TRUCK_ARRIVING` → `TRUCK_PARKED` (indikator **`TRUK TIBA`**) → `DOOR_OPENING` → `READY_TO_UNLOAD` → `UNLOADING` → `UNLOADING_COMPLETED` → `DOOR_CLOSING` → `TRUCK_DEPARTING` → `WAITING_FOR_TRUCK`.
  - Sebelum truk datang, area bongkar muat kosong. Stok baru bertambah **hanya saat kardus selesai diletakkan** di *Area Penerimaan Barang* (tidak bertambah saat truk baru tiba).
- **Truk Retur dan Truk Sampah Terpisah**: Truk retur oranye dipanggil saat produk kedaluwarsa yang dapat diretur mencapai 100 unit. K5 memindahkan maksimal 100 unit per perjalanan; sisa muatan diproses pada panggilan berikutnya. K6 menangani produk yang tidak dapat diretur. Truk sampah hijau memiliki jalur sendiri dan dipanggil saat tempat sampah mencapai 100 unit. Siklus masing-masing kendaraan adalah `Menunggu` → `Datang` → `Mengangkut` → `Berangkat`.
- **3 Area Gudang Terpisah**:
  - *Gudang Stok Normal* (Hijau)
  - *Barang Kedaluwarsa / Expired Goods* (Oranye)
  - *Barang Rusak / Salah Kirim / Damaged / Wrong Delivery* (Ungu)
  - **Area Kedaluwarsa**: Kapasitas 400 unit; kelebihan dicatat dalam antrean dan masuk ke area saat ruang tersedia. Retur mengikuti kelayakan per produk; barang yang tidak dapat diretur dipindahkan ke tempat sampah.
  - **Stok dan Persamaan System Dynamics (`src/simulation/systemDynamics.ts`)**:
  - `StokNormalGudang = StokGudangSebelumnya + BarangMasukLayak - Restock`
  - `StokNormalEtalase = StokEtalaseSebelumnya + Restock - BarangKedaluwarsa - BarangRusak`
  - `StokKedaluwarsa(t) = StokKedaluwarsa(t-1) + Masuk Gudang/Etalase/Antrean - Retur - Pembuangan`
  - `StokTempatSampah(t) = StokTempatSampah(t-1) + Pembuangan - DiangkutTrukSampah`
  - `Antrean(t) = Antrean(t-1) + Expired tidak tertampung - Antrean masuk area`
  - `StokRusak = StokRusakSebelumnya + BarangRusak / SalahKirim`
  - `Total Stok Normal = StokNormalGudang + StokNormalEtalase`
  - `Total Stok Fisik = Total Stok Normal + StokKedaluwarsa + AntreanKedaluwarsa + StokRusak + StokTempatSampah`
- **Riwayat dan Grafik Flow**: Retur ke supplier, pembuangan ke tempat sampah, dan pengangkutan sampah dicatat dengan waktu simulasi, produk, jumlah, dan jenis tindakan. Stok tempat sampah serta flow baru tersedia pada halaman *Stock and Flow*, *Grafik Persediaan*, dan *Riwayat Simulasi*.
- **Antarmuka Putih–Biru Minimalis & 9 Menu Navigasi**: *Dashboard*, *Simulasi 3D*, *Karyawan (6)*, *Data Persediaan*, *Barang Keluar (Kasir)*, *Stock and Flow*, *Grafik Persediaan*, *Riwayat Simulasi*, dan *Informasi Sistem* (termasuk ekspor `.glb`).

## Menjalankan Aplikasi

```bash
npm install
npm run dev
npm test
npm run lint
npm run build
```
