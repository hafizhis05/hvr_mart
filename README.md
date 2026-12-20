# HVR Mart 3D — Pemodelan Stock and Flow System Dynamics

Aplikasi simulasi 3D interaktif berbasis browser yang memodelkan **pengelolaan persediaan barang** pada miniatur arsitektur *cutaway* **Toko HVR Mart** menggunakan pendekatan **System Dynamics** — **tanpa sistem penjualan, POS, kasir, pembayaran, atau pelanggan**.

## Fitur Utama

- **100% Prosedural Low Poly Three.js**: Seluruh bangunan putih–hijau, sekat gudang berkaca atas, jalan truk, parkir, rak, produk, truk pemasok dengan muatan kardus terlihat, dan **tepat 3 karyawan** dibuat prosedural.
- **Tepat 3 Karyawan Operasional**:
  - **K1 — Budi (Biru, Penerimaan Barang)**: Menunggu truk di area penerimaan, hanya bergerak setelah status `READY_TO_UNLOAD`, membongkar kardus satu per satu dari dalam truk ke *Area Penerimaan Barang*.
  - **K2 — Andi (Hijau, Restock Rak)**: Memindahkan barang dari *Gudang Stok Normal* ke rak etalase kosong/menipis.
  - **K3 — Sari (Oranye, Pemeriksaan Kedaluwarsa & Rusak)**: Memeriksa tanggal produk dan kondisi kemasan, memisahkan barang bermasalah ke rak *BARANG KEDALUWARSA / EXPIRED GOODS* dan *BARANG RUSAK / SALAH KIRIM*.
- **Siklus Kedatangan Truk Berurutan (State Machine)**:
  - `WAITING_FOR_TRUCK` → `TRUCK_ARRIVING` → `TRUCK_PARKED` (indikator **`TRUK TIBA`**) → `DOOR_OPENING` → `READY_TO_UNLOAD` → `UNLOADING` → `UNLOADING_COMPLETED` → `DOOR_CLOSING` → `TRUCK_DEPARTING` → `WAITING_FOR_TRUCK`.
  - Sebelum truk datang, area bongkar muat kosong. Stok baru bertambah **hanya saat kardus selesai diletakkan** di *Area Penerimaan Barang* (tidak bertambah saat truk baru tiba).
- **3 Area Gudang Terpisah**:
  - *Gudang Stok Normal* (Hijau)
  - *Barang Kedaluwarsa / Expired Goods* (Oranye)
  - *Barang Rusak / Salah Kirim / Damaged / Wrong Delivery* (Ungu)
- **4 Variabel Stok & Persamaan System Dynamics (`src/simulation/systemDynamics.ts`)**:
  - `StokNormalGudang = StokGudangSebelumnya + BarangMasukLayak - Restock`
  - `StokNormalEtalase = StokEtalaseSebelumnya + Restock - BarangKedaluwarsa - BarangRusak`
  - `StokKedaluwarsa = StokKedaluwarsaSebelumnya + BarangKedaluwarsa`
  - `StokRusak = StokRusakSebelumnya + BarangRusak / SalahKirim`
  - `Total Stok Normal = StokNormalGudang + StokNormalEtalase`
  - `Total Stok Fisik = Total Stok Normal + StokKedaluwarsa + StokRusak`
- **Antarmuka Putih–Hijau & 8 Menu Navigasi**: *Dashboard*, *Simulasi 3D*, *Karyawan (3)*, *Data Persediaan*, *Stock and Flow*, *Grafik Persediaan*, *Riwayat Simulasi*, dan *Informasi Sistem* (termasuk ekspor `.glb`).

## Menjalankan Aplikasi

```bash
npm install
npm run dev
npm run build
```
