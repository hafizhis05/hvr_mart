export type ProductId = string;

export type FixtureId =
  | 'chiller_minuman'
  | 'rak_snack'
  | 'rak_mie'
  | 'rak_deterjen'
  | 'rak_susu'
  | 'rak_sikat_pasta'
  | 'freezer_eskrim'
  | 'freezer_nugget';

export type ZoneId =
  | 'receiving_dock'
  | 'warehouse_storage'
  | 'staging_restock'
  | 'damaged_zone'
  | 'expired_zone'
  | 'expired_loading_dock'
  | 'destruction_container'
  | 'staff_corridor';

export type SelectableId = FixtureId | ZoneId | 'delivery_truck' | 'expired_delivery_truck' | 'waste_truck';

export type StockStatus = 'NORMAL' | 'MENIPIS' | 'HABIS';

export type TimePeriod = 'Pagi' | 'Siang' | 'Sore' | 'Malam';

export type ReceiptCondition = 'NORMAL' | 'RUSAK' | 'SALAH_KIRIM';

export type StockLocation = 'gudang' | 'etalase';

export type FlowEventType =
  | 'BARANG_MASUK'
  | 'RESTOCK'
  | 'RESTOCK_BERHASIL'
  | 'BARANG_KELUAR'
  | 'STOK_GUDANG_KURANG'
  | 'STOK_HABIS'
  | 'KEDALUWARSA'
  | 'RUSAK'
  | 'SALAH_KIRIM'
  | 'RETUR_KE_SUPPLIER'
  | 'PEMUSNAHAN'
  | 'PEMBUANGAN_KE_TEMPAT_SAMPAH'
  | 'PENGANGKUTAN_SAMPAH'
  | 'PERINGATAN_ROP'
  | 'SISTEM';

export type NavSection =
  | 'dashboard'
  | 'visualisasi'
  | 'karyawan'
  | 'persediaan'
  | 'barang_keluar'
  | 'stock_flow'
  | 'grafik'
  | 'riwayat'
  | 'informasi';

export type CameraPreset = 'isometrik' | 'atas' | 'depan_truk' | 'interior' | 'gudang' | 'kasir' | 'reset';

export type StaffTeam = 'PENERIMAAN' | 'RESTOCK' | 'QC' | 'KASIR' | 'RETUR_PEMUSNAHAN' | 'PEMBUANGAN';

export type StaffWorkStatus =
  | 'Menunggu'
  | 'Menunggu truk'
  | 'Menunggu tugas'
  | 'Sedang bekerja'
  | 'Membawa barang'
  | 'Memeriksa produk'
  | 'Menyelesaikan tugas'
  | 'Merusak kemasan'
  | 'Memuat barang'
  | 'Petugas kasir belum tersedia';

export type TruckDeliveryState =
  | 'WAITING_FOR_TRUCK'
  | 'TRUCK_ARRIVING'
  | 'TRUCK_PARKED'
  | 'DOOR_OPENING'
  | 'READY_TO_UNLOAD'
  | 'UNLOADING'
  | 'UNLOADING_COMPLETED'
  | 'DOOR_CLOSING'
  | 'TRUCK_DEPARTING';

export interface TruckCratePayload {
  productId: ProductId;
  productName: string;
  goodQty: number;
  badQty: number;
  condition: ReceiptCondition;
  expiryDate?: string;
  note?: string;
}

export interface ShipmentOrder {
  id: number;
  productId: ProductId;
  productName: string;
  kategori: string;
  totalQty: number;
  condition: ReceiptCondition;
  expiryDate?: string;
  note?: string;
  source: string;
  crates: TruckCratePayload[];
}

export interface TruckStatusSnapshot {
  state: TruckDeliveryState;
  label: string;
  cratesInTruck: number;
  cratesDelivered: number;
  totalCrates: number;
  queuedShipments: number;
  currentProductName: string;
  currentCondition: ReceiptCondition | null;
}

export type ExpiredTruckState = 'WAITING' | 'ARRIVING' | 'LOADING' | 'DEPARTING';

export interface ExpiredTruckStatusSnapshot {
  state: ExpiredTruckState;
  label: string;
  returnQty: number;
  disposalQty: number;
}

export type WasteTruckState = 'WAITING' | 'ARRIVING' | 'LOADING' | 'DEPARTING';

export interface WasteTruckStatusSnapshot {
  state: WasteTruckState;
  label: string;
  loadQty: number;
}

export interface ExpiredTruckManifestItem {
  productId: ProductId;
  productName: string;
  qty: number;
  canReturn: boolean;
  source?: 'expired' | 'damaged';
}

export interface WasteTruckManifestItem {
  productId: ProductId;
  productName: string;
  qty: number;
}

export interface StaffStatusSnapshot {
  id: number;
  kode: string;
  nama: string;
  tim: StaffTeam;
  timLabel: string;
  peran: string;
  warna: string;
  status: StaffWorkStatus;
  aktivitas: string;
  lokasi: string;
}

export interface StockBatch {
  qty: number;
  ageTicks: number;
  shelfLifeTicks: number;
  expiryDate?: string;
}

export interface ProductConfig {
  id: ProductId;
  fixtureId: FixtureId;
  nama: string;
  namaRak: string;
  kategori: string;
  satuan: string;
  warnaUtama: string;
  warnaAksen: string;
  initialGudang: number;
  initialEtalase: number;
  maxGudang: number;
  maxEtalase: number;
  safetyStockEtalase: number;
  ropGudang: number;
  reorderQty: number;
  shelfLifeTicks: number;
  nearExpiryDays?: number;
  canReturn?: boolean;
  expiryDate?: string;
  damageRate: number;
  wrongDeliveryRate: number;
  deskripsi: string;
  isCustom?: boolean;
}

export interface NewProductInput {
  nama: string;
  kategori: string;
  satuan: string;
  stokAwal: number;
  stokMinimum: number;
  kapasitasPenyimpanan: number;
  expiryDate?: string;
  shelfLifeDays?: number;
  nearExpiryDays?: number;
  canReturn?: boolean;
  deskripsi?: string;
}

export interface InboundReceiptInput {
  productId: ProductId;
  qty: number;
  condition: ReceiptCondition;
  expiryDate?: string;
  note?: string;
  forceOverrideCapacity?: boolean;
}

export interface InboundRecord {
  id: number;
  tick: number;
  waktuSimulasi: string;
  tanggal: string;
  productId: ProductId;
  productName: string;
  kategori: string;
  qty: number;
  condition: ReceiptCondition;
  expiryDate?: string;
  note?: string;
  status: 'DIPROSES' | 'DITERIMA';
}

export interface OutboundRecord {
  id: number;
  tick: number;
  waktuSimulasi: string;
  tanggalWaktu: string;
  productId: ProductId;
  productName: string;
  kategori: string;
  satuan: string;
  qty: number;
  etalaseBefore: number;
  etalaseAfter: number;
  cashierName?: string;
  note?: string;
}

export interface ShortageAlert {
  productId: ProductId;
  productName: string;
  neededQty: number;
  availableQty: number;
  message: string;
  tick: number;
}

export interface WarehouseCapacityInfo {
  maxCapacity: number;
  usedUnits: number;
  availableUnits: number;
  percentUsed: number;
  extraRacks: number;
  nearFull: boolean;
  full: boolean;
  expiredCapacity: number;
  expiredUsed: number;
  expiredQueued: number;
  expiredTruckCallActive: boolean;
  wasteTruckCallActive: boolean;
  damagedCapacity: number;
  damagedUsed: number;
}

export interface ProductState {
  config: ProductConfig;
  stokGudang: number;
  stokEtalase: number;
  stokKedaluwarsa: number;
  stokRusak: number;
  stokAntreanKedaluwarsa: number;
  stokTempatSampah: number;
  stokNormal: number;
  stokFisik: number;
  totalMasukLayak: number;
  totalMasukRusak: number;
  totalMasuk: number;
  totalRestock: number;
  totalKeluar: number;
  totalKedaluwarsa: number;
  totalRusak: number;
  totalRetur: number;
  totalPemusnahan: number;
  totalPembuangan: number;
  totalSampahDiangkut: number;
  statusEtalase: StockStatus;
  statusGudang: StockStatus;
  warehouseBatches: StockBatch[];
  batches: StockBatch[];
  lastRestockSuccessTick: number;
  lastOutOfStockTick: number;
  lastExpiredTick: number;
  lastDamagedTick: number;
}

export interface AggregateMetrics {
  totalJenisProduk: number;
  stokGudang: number;
  stokEtalase: number;
  stokKedaluwarsa: number;
  stokRusak: number;
  stokTempatSampah: number;
  stokAntreanKedaluwarsa: number;
  stokNormal: number;
  stokFisik: number;
  totalMasukLayak: number;
  totalMasukRusak: number;
  totalMasuk: number;
  totalRestock: number;
  totalKeluar: number;
  totalKedaluwarsa: number;
  totalRusak: number;
  totalRetur: number;
  totalPemusnahan: number;
  totalPembuangan: number;
  totalSampahDiangkut: number;
  produkMenipis: number;
  produkHabis: number;
}

export interface HistoryPoint {
  tick: number;
  label: string;
  stokGudang: number;
  stokEtalase: number;
  stokNormal: number;
  stokKedaluwarsa: number;
  stokAntreanKedaluwarsa: number;
  stokRusak: number;
  stokTempatSampah: number;
  stokFisik: number;
  barangMasukTick: number;
  restockTick: number;
  barangKeluarTick: number;
  kedaluwarsaTick: number;
  rusakTick: number;
  returTick: number;
  pembuanganTick: number;
  sampahDiangkutTick: number;
  totalMasukLayak: number;
  totalMasuk: number;
  totalRestock: number;
  totalKeluar: number;
  totalKedaluwarsa: number;
  totalRusak: number;
  totalRetur: number;
  totalPembuangan: number;
  totalSampahDiangkut: number;
}

export interface ActivityEntry {
  id: number;
  tick: number;
  waktuSimulasi: string;
  type: FlowEventType;
  productId?: ProductId;
  productName?: string;
  qty: number;
  pesan: string;
}

export interface SimulationEvent {
  id: number;
  tick: number;
  type: FlowEventType;
  productId?: ProductId;
  productName?: string;
  fixtureId?: FixtureId;
  qty: number;
  label: string;
  color: string;
  sourceLocation?: StockLocation;
  cashierName?: string;
}

export interface SimulationParameters {
  autoRestock: boolean;
  autoDelivery: boolean;
  expiryMultiplier: number;
  damageMultiplier: number;
  wrongDeliveryRate: number;
  defaultDeliveryQty: number;
  defaultRestockQty: number;
}

export interface SimulationSnapshot {
  tick: number;
  hari: number;
  jam: number;
  periode: TimePeriod;
  waktuLabel: string;
  running: boolean;
  paused: boolean;
  speed: number;
  productIds: ProductId[];
  categories: string[];
  products: Record<ProductId, ProductState>;
  aggregate: AggregateMetrics;
  capacity: WarehouseCapacityInfo;
  shortageAlerts: ShortageAlert[];
  outboundHistory: OutboundRecord[];
  inboundHistory: InboundRecord[];
  history: HistoryPoint[];
  logs: ActivityEntry[];
  params: SimulationParameters;
  expiredTruckCallActive: boolean;
  wasteTruckCallActive: boolean;
  selectedId: SelectableId | null;
  alertMessage: string | null;
}

export interface ZoneInfo {
  id: ZoneId;
  nama: string;
  deskripsi: string;
  warna: string;
  metricLabel: string;
}
