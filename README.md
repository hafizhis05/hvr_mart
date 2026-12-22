# HVR Mart 3D — Pemodelan Stock and Flow System Dynamics

Aplikasi simulasi 3D interaktif berbasis browser yang memodelkan **pengelolaan persediaan barang** pada miniatur arsitektur *cutaway* **Toko HVR Mart** menggunakan pendekatan **System Dynamics**. Transaksi penjualan yang dikonfirmasi pengguna mengurangi stok etalase dan mencatat kasir; aplikasi tidak mencatat nominal pembayaran atau membuat transaksi otomatis.

## Fitur Utama

- **100% Prosedural Low Poly Three.js**: Seluruh bangunan putih–hijau dengan papan nama **HVR MART**, area penjualan dan kasir, sekat gudang berkaca atas, jalan truk, parkir, rak, produk, truk pemasok, truk retur/pemusnahan, dan model karyawan dibuat prosedural.
- **Aliran stok yang terhubung ke event simulasi**: Jalur hijau mengikuti event restock dari gudang ke rak; jalur sian menghubungkan rak ke kasir saat transaksi penjualan berhasil. Meja POS dan animasi kasir aktif hanya untuk event transaksi yang mencatat kasir.
- **4 Karyawan Operasional + 1 Kasir**:
  - **K1 — Budi (Biru, Penerimaan Barang)**: Menunggu truk di area penerimaan, hanya bergerak setelah status `READY_TO_UNLOAD`, membongkar kardus satu per satu dari akses samping truk ke *Area Penerimaan Barang*.
  - **K2 — Andi (Hijau, Restock Rak)**: Memindahkan barang dari *Gudang Stok Normal* ke rak etalase kosong/menipis.
  - **K3 — Sari (Oranye, Pemeriksaan Kedaluwarsa & Rusak)**: Memeriksa tanggal produk dan kondisi kemasan, memisahkan barang bermasalah ke rak *BARANG KEDALUWARSA / EXPIRED GOODS* dan *BARANG RUSAK / SALAH KIRIM*.
  - **K5 — Rina (Merah bata, Retur & Pemusnahan)**: Menyortir barang kedaluwarsa, membawa produk yang dapat diretur ke truk khusus, atau merusak kemasan produk yang harus dimusnahkan sebelum memuatnya.
  - **K4 — SITI (Kasir)**: Melayani transaksi yang dikonfirmasi, memindai produk, mencatat barang keluar, dan berubah status menjadi *Sedang Bekerja* selama animasi checkout.
- **Siklus Kedatangan Truk Berurutan (State Machine)**:
  - `WAITING_FOR_TRUCK` → `TRUCK_ARRIVING` → `TRUCK_PARKED` (indikator **`TRUK TIBA`**) → `DOOR_OPENING` → `READY_TO_UNLOAD` → `UNLOADING` → `UNLOADING_COMPLETED` → `DOOR_CLOSING` → `TRUCK_DEPARTING` → `WAITING_FOR_TRUCK`.
  - Sebelum truk datang, area bongkar muat kosong. Stok baru bertambah **hanya saat kardus selesai diletakkan** di *Area Penerimaan Barang* (tidak bertambah saat truk baru tiba).
- **Truk Retur & Pemusnahan Terpisah**: Truk oranye menggunakan jalan belakang yang tersambung ke jalan silang, dengan siklus `Menunggu` → `Datang` → `Memuat` → `Berangkat`. Muatan retur dan pemusnahan ditampilkan terpisah. Panggilan otomatis aktif saat area kedaluwarsa mencapai 320 dari kapasitas 400 unit; stok berkurang hanya setelah pemuatan selesai.
- **3 Area Gudang Terpisah**:
  - *Gudang Stok Normal* (Hijau)
  - *Barang Kedaluwarsa / Expired Goods* (Oranye)
  - *Barang Rusak / Salah Kirim / Damaged / Wrong Delivery* (Ungu)
  - **Area Kedaluwarsa**: Kapasitas 400 unit; kelebihan dicatat dalam antrean dan masuk ke area saat ruang tersedia. Retur dan pemusnahan mengikuti status yang dapat diatur per produk.
  - **4 Variabel Stok & Persamaan System Dynamics (`src/simulation/systemDynamics.ts`)**:
  - `StokNormalGudang = StokGudangSebelumnya + BarangMasukLayak - Restock`
  - `StokNormalEtalase = StokEtalaseSebelumnya + Restock - BarangKedaluwarsa - BarangRusak`
  - `StokKedaluwarsa(t) = StokKedaluwarsa(t-1) + Masuk Gudang/Etalase/Antrean - Retur - Pemusnahan`
  - `Antrean(t) = Antrean(t-1) + Expired tidak tertampung - Antrean masuk area`
  - `StokRusak = StokRusakSebelumnya + BarangRusak / SalahKirim`
  - `Total Stok Normal = StokNormalGudang + StokNormalEtalase`
  - `Total Stok Fisik = Total Stok Normal + StokKedaluwarsa + AntreanKedaluwarsa + StokRusak`
- **Riwayat dan Grafik Flow**: Retur serta pemusnahan dicatat dengan waktu simulasi, produk, jumlah, dan jenis tindakan; keduanya tersedia sebagai flow terpisah pada halaman *Stock and Flow* dan *Grafik Persediaan*.
- **Antarmuka Putih–Biru Minimalis & 9 Menu Navigasi**: *Dashboard*, *Simulasi 3D*, *Karyawan (5)*, *Data Persediaan*, *Barang Keluar (Kasir)*, *Stock and Flow*, *Grafik Persediaan*, *Riwayat Simulasi*, dan *Informasi Sistem* (termasuk ekspor `.glb`).

## Menjalankan Aplikasi

```bash
npm install
npm run dev
npm test
npm run lint
npm run build
```
