import {
  ActivityEntry,
  AggregateMetrics,
  FlowEventType,
  HistoryPoint,
  InboundReceiptInput,
  InboundRecord,
  NewProductInput,
  OutboundRecord,
  ProductConfig,
  ProductId,
  ProductState,
  ReceiptCondition,
  ShipmentOrder,
  ShortageAlert,
  SimulationEvent,
  SimulationParameters,
  SimulationSnapshot,
  StockBatch,
  StockLocation,
  StockStatus,
  TimePeriod,
  TruckCratePayload,
  WasteTruckManifestItem,
  WarehouseCapacityInfo,
} from '../types/inventory';
import {
  DEFAULT_CATEGORIES,
  DEFAULT_PRODUCTS,
  FIXTURE_LABELS,
  pickFixtureForCategory,
} from './productCatalog';

export const DEFAULT_PARAMS: SimulationParameters = {
  autoRestock: true,
  autoDelivery: true,
  expiryMultiplier: 0.7,
  damageMultiplier: 0.6,
  wrongDeliveryRate: 0.1,
  defaultDeliveryQty: 24,
  defaultRestockQty: 12,
};

export const DEFAULT_WAREHOUSE_CAPACITY = 2000;
export const RACK_CAPACITY_STEP = 500;
export const DEFAULT_EXPIRED_CAPACITY = 400;
export const DEFAULT_DAMAGED_CAPACITY = 400;
const TICKS_PER_SIMULATION_DAY = 24;

function currentDateString(): string {
  return new Date().toISOString().slice(0, 10);
}

function getShelfLifeTicks(expiryDate: string | undefined, simulationStartDate: string, tick: number, fallback: number): number {
  if (!expiryDate) return Math.max(1, fallback);
  const start = Date.parse(`${simulationStartDate}T06:00:00Z`);
  const expires = Date.parse(`${expiryDate}T23:59:59Z`);
  if (!Number.isFinite(start) || !Number.isFinite(expires)) return Math.max(1, fallback);
  const remainingTicks = Math.ceil((expires - (start + tick * 60 * 60 * 1000)) / (60 * 60 * 1000));
  return Math.max(0, remainingTicks);
}

export function getTimeInfo(tick: number): {
  hari: number;
  jam: number;
  periode: TimePeriod;
  label: string;
} {
  const totalHours = 6 + tick;
  const hari = Math.floor(totalHours / 24) + 1;
  const jam = totalHours % 24;
  let periode: TimePeriod = 'Pagi';
  if (jam >= 11 && jam <= 15) periode = 'Siang';
  else if (jam >= 16 && jam <= 20) periode = 'Sore';
  else if (jam >= 21 || jam <= 5) periode = 'Malam';
  const hh = String(jam).padStart(2, '0');
  return { hari, jam, periode, label: `H${hari} ${hh}:00` };
}

function classifyStatus(value: number, safetyThreshold: number): StockStatus {
  if (value <= 0) return 'HABIS';
  if (value <= safetyThreshold) return 'MENIPIS';
  return 'NORMAL';
}

function normalizeProductConfig(cfg: ProductConfig): ProductConfig {
  const nearExpiryDays = cfg.nearExpiryDays;
  return {
    ...cfg,
    nearExpiryDays: Number.isFinite(nearExpiryDays) && (nearExpiryDays ?? -1) >= 0 ? Math.floor(nearExpiryDays!) : 30,
    canReturn: cfg.canReturn ?? ['Makanan', 'Minuman'].includes(cfg.kategori),
  };
}

export function isBatchExpired(batch: StockBatch): boolean {
  return batch.ageTicks >= batch.shelfLifeTicks;
}

export function isBatchNearExpiry(batch: StockBatch, nearExpiryDays: number): boolean {
  if (isBatchExpired(batch)) return false;
  return batch.shelfLifeTicks - batch.ageTicks <= Math.max(0, nearExpiryDays) * TICKS_PER_SIMULATION_DAY;
}

function sortBatchesFEFO(batches: StockBatch[]): void {
  batches.sort((a, b) => a.shelfLifeTicks - a.ageTicks - (b.shelfLifeTicks - b.ageTicks));
}

function slugifyId(name: string, existing: Set<string>): string {
  const base = name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '') || 'produk';
  let id = base;
  let n = 2;
  while (existing.has(id)) {
    id = `${base}_${n}`;
    n += 1;
  }
  return id;
}

function createInitialProductState(cfg: ProductConfig, simulationStartDate: string): ProductState {
  const config = normalizeProductConfig(cfg);
  const shelfLifeTicks = getShelfLifeTicks(config.expiryDate, simulationStartDate, 0, config.shelfLifeTicks);
  const safeShelfLifeTicks = Math.max(1, shelfLifeTicks);
  const oldest = Math.floor(config.initialEtalase * 0.35);
  const newer = config.initialEtalase - oldest;
  const batches: StockBatch[] = [];
  if (oldest > 0) {
    batches.push({
      qty: oldest,
      ageTicks: shelfLifeTicks <= 0 ? safeShelfLifeTicks : Math.floor(shelfLifeTicks * 0.68),
      shelfLifeTicks: safeShelfLifeTicks,
      expiryDate: config.expiryDate,
    });
  }
  if (newer > 0) {
    batches.push({
      qty: newer,
      ageTicks: shelfLifeTicks <= 0 ? safeShelfLifeTicks : Math.floor(shelfLifeTicks * 0.18),
      shelfLifeTicks: safeShelfLifeTicks,
      expiryDate: config.expiryDate,
    });
  }

  const warehouseBatches =
    config.initialGudang > 0
      ? [{
          qty: config.initialGudang,
          ageTicks: shelfLifeTicks <= 0 ? safeShelfLifeTicks : 0,
          shelfLifeTicks: safeShelfLifeTicks,
          expiryDate: config.expiryDate,
        }]
      : [];
  const stokNormal = config.initialGudang + config.initialEtalase;
  return {
    config,
    stokGudang: config.initialGudang,
    stokEtalase: config.initialEtalase,
    stokKedaluwarsa: 0,
    stokAntreanKedaluwarsa: 0,
    stokRusak: 0,
    stokTempatSampah: 0,
    stokNormal,
    stokFisik: stokNormal,
    totalMasukLayak: stokNormal,
    totalMasukRusak: 0,
    totalMasuk: stokNormal,
    totalRestock: config.initialEtalase,
    totalKeluar: 0,
    totalKedaluwarsa: 0,
    totalRusak: 0,
    totalRetur: 0,
    totalPemusnahan: 0,
    totalPembuangan: 0,
    totalSampahDiangkut: 0,
    statusEtalase: classifyStatus(config.initialEtalase, config.safetyStockEtalase),
    statusGudang: classifyStatus(config.initialGudang, config.ropGudang),
    warehouseBatches,
    batches,
    lastRestockSuccessTick: -10,
    lastOutOfStockTick: -10,
    lastExpiredTick: -10,
    lastDamagedTick: -10,
  };
}

function consumeBatchesFEFO(batches: StockBatch[], qty: number): StockBatch[] {
  let remaining = Math.max(0, Math.floor(qty));
  const consumed: StockBatch[] = [];
  sortBatchesFEFO(batches);
  for (let i = 0; i < batches.length && remaining > 0; ) {
    const batch = batches[i];
    if (isBatchExpired(batch)) {
      i += 1;
      continue;
    }
    const amount = Math.min(batch.qty, remaining);
    consumed.push({ ...batch, qty: amount });
    batch.qty -= amount;
    remaining -= amount;
    if (batch.qty <= 0) batches.splice(i, 1);
    else i += 1;
  }
  return consumed;
}

function removeExpiredBatches(batches: StockBatch[]): StockBatch[] {
  const expired: StockBatch[] = [];
  for (let i = batches.length - 1; i >= 0; i -= 1) {
    if (isBatchExpired(batches[i])) expired.push(...batches.splice(i, 1));
  }
  return expired;
}

function addBatches(target: StockBatch[], batches: StockBatch[]): void {
  target.push(...batches.map((batch) => ({ ...batch })));
}

function addFreshBatch(
  state: ProductState,
  qty: number,
  expiryDate?: string,
  target: 'warehouse' | 'shelf' = 'shelf',
  simulationStartDate = currentDateString(),
  tick = 0
): void {
  if (qty <= 0) return;
  const shelfLifeTicks = getShelfLifeTicks(
    expiryDate ?? state.config.expiryDate,
    simulationStartDate,
    tick,
    state.config.shelfLifeTicks
  );
  const batch = {
    qty,
    ageTicks: shelfLifeTicks <= 0 ? 1 : 0,
    shelfLifeTicks: Math.max(1, shelfLifeTicks),
    expiryDate: expiryDate ?? state.config.expiryDate,
  };
  (target === 'warehouse' ? state.warehouseBatches : state.batches).push(batch);
}

function addExpiredStock(
  products: Record<ProductId, ProductState>,
  productId: ProductId,
  qty: number,
  capacity: number
): number {
  if (qty <= 0) return 0;
  const p = products[productId];
  if (!p) return 0;
  const used = Object.values(products).reduce((total, product) => total + product.stokKedaluwarsa, 0);
  const areaQty = Math.min(qty, Math.max(0, capacity - used));
  p.stokKedaluwarsa += areaQty;
  p.stokAntreanKedaluwarsa += qty - areaQty;
  return areaQty;
}

function reconcileBatchQty(
  batches: StockBatch[],
  expectedQty: number,
  fallbackLife: number,
  expiryDate?: string
): StockBatch[] {
  const normalized = batches
    .filter((batch) => Number.isFinite(batch.qty) && batch.qty > 0)
    .map((batch) => ({
      ...batch,
      qty: Math.floor(batch.qty),
      ageTicks: Math.max(0, Number(batch.ageTicks) || 0),
      shelfLifeTicks: Math.max(1, Number(batch.shelfLifeTicks) || fallbackLife),
    }));
  const total = normalized.reduce((sum, batch) => sum + batch.qty, 0);
  if (total < expectedQty) {
    normalized.push({
      qty: expectedQty - total,
      ageTicks: 0,
      shelfLifeTicks: fallbackLife,
      expiryDate,
    });
  } else if (total > expectedQty) {
    let excess = total - expectedQty;
    normalized.sort((a, b) => b.shelfLifeTicks - b.ageTicks - (a.shelfLifeTicks - a.ageTicks));
    while (excess > 0 && normalized.length > 0) {
      const batch = normalized[0];
      const amount = Math.min(batch.qty, excess);
      batch.qty -= amount;
      excess -= amount;
      if (batch.qty === 0) normalized.shift();
    }
  }
  return normalized;
}

export function getUnexpiredBatchQty(batches: StockBatch[]): number {
  return batches.reduce((total, batch) => total + (isBatchExpired(batch) ? 0 : batch.qty), 0);
}

function moveExpiredBatchesToQuarantine(
  p: ProductState,
  batches: StockBatch[],
  products: Record<ProductId, ProductState>,
  capacity: number
): number {
  const expired = removeExpiredBatches(batches);
  const qty = expired.reduce((total, batch) => total + batch.qty, 0);
  if (qty <= 0) return 0;
  const areaQty = addExpiredStock(products, p.config.id, qty, capacity);
  p.totalKedaluwarsa += qty;
  return areaQty;
}

function recalcProduct(p: ProductState): void {
  p.stokGudang = Math.max(0, Math.round(p.stokGudang));
  p.stokEtalase = Math.max(0, Math.round(p.stokEtalase));
  p.stokKedaluwarsa = Math.max(0, Math.round(p.stokKedaluwarsa));
  p.stokRusak = Math.max(0, Math.round(p.stokRusak));
  p.stokTempatSampah = Math.max(0, Math.round(p.stokTempatSampah));
  p.stokNormal = p.stokGudang + p.stokEtalase;
  p.stokAntreanKedaluwarsa = Math.max(0, Math.round(p.stokAntreanKedaluwarsa));
  p.stokFisik = p.stokNormal + p.stokKedaluwarsa + p.stokAntreanKedaluwarsa + p.stokRusak + p.stokTempatSampah;
  p.statusEtalase = classifyStatus(p.stokEtalase, p.config.safetyStockEtalase);
  p.statusGudang = classifyStatus(p.stokGudang, p.config.ropGudang);
}

function computeAggregate(ids: ProductId[], products: Record<ProductId, ProductState>): AggregateMetrics {
  const agg: AggregateMetrics = {
    totalJenisProduk: ids.length,
    stokGudang: 0,
    stokEtalase: 0,
    stokKedaluwarsa: 0,
    stokAntreanKedaluwarsa: 0,
    stokRusak: 0,
    stokTempatSampah: 0,
    stokNormal: 0,
    stokFisik: 0,
    totalMasukLayak: 0,
    totalMasukRusak: 0,
    totalMasuk: 0,
    totalRestock: 0,
    totalKeluar: 0,
    totalKedaluwarsa: 0,
    totalRusak: 0,
    totalRetur: 0,
    totalPemusnahan: 0,
    totalPembuangan: 0,
    totalSampahDiangkut: 0,
    produkMenipis: 0,
    produkHabis: 0,
  };
  for (const id of ids) {
    const p = products[id];
    if (!p) continue;
    agg.stokGudang += p.stokGudang;
    agg.stokEtalase += p.stokEtalase;
    agg.stokKedaluwarsa += p.stokKedaluwarsa;
    agg.stokAntreanKedaluwarsa += p.stokAntreanKedaluwarsa;
    agg.stokRusak += p.stokRusak;
    agg.stokTempatSampah += p.stokTempatSampah;
    agg.stokNormal += p.stokNormal;
    agg.stokFisik += p.stokFisik;
    agg.totalMasukLayak += p.totalMasukLayak;
    agg.totalMasukRusak += p.totalMasukRusak;
    agg.totalMasuk += p.totalMasuk;
    agg.totalRestock += p.totalRestock;
    agg.totalKeluar += p.totalKeluar;
    agg.totalKedaluwarsa += p.totalKedaluwarsa;
    agg.totalRusak += p.totalRusak;
    agg.totalRetur += p.totalRetur;
    agg.totalPemusnahan += p.totalPemusnahan;
    agg.totalPembuangan += p.totalPembuangan;
    agg.totalSampahDiangkut += p.totalSampahDiangkut;
    if (p.statusEtalase === 'HABIS') agg.produkHabis += 1;
    else if (p.statusEtalase === 'MENIPIS') agg.produkMenipis += 1;
  }
  return agg;
}

export interface PersistedEngineState {
  version: number;
  tick: number;
  simulationStartDate: string;
  seq: number;
  productIds: ProductId[];
  categories: string[];
  products: Record<ProductId, ProductState>;
  history: HistoryPoint[];
  logs: ActivityEntry[];
  outboundHistory: OutboundRecord[];
  inboundHistory: InboundRecord[];
  params: SimulationParameters;
  warehouseMaxCapacity: number;
  extraRacks: number;
  expiredCapacity: number;
  damagedCapacity: number;
  shortageAlerts: ShortageAlert[];
  autoDeliveryCursor: number;
  lastAutoProductId: ProductId | null;
  expiredTruckCallActive: boolean;
  expiredTruckLoadQty: number;
  wasteTruckCallActive: boolean;
}

export interface TickResult {
  events: SimulationEvent[];
  logs: ActivityEntry[];
  historyPoint: HistoryPoint;
}

export interface ScheduleResult {
  ok: boolean;
  error?: string;
  requiresConfirmation?: boolean;
  availableSpace?: number;
  order?: ShipmentOrder;
}

export interface OutboundResult {
  ok: boolean;
  error?: string;
  record?: OutboundRecord;
  events: SimulationEvent[];
}

export interface InventoryActionResult {
  ok: boolean;
  error?: string;
  qty: number;
  events: SimulationEvent[];
}

export interface AddProductResult {
  ok: boolean;
  error?: string;
  product?: ProductState;
}

export class SystemDynamicsEngine {
  public tick = 0;
  public simulationStartDate = currentDateString();
  public productIds: ProductId[] = [];
  public categories: string[] = [];
  public products: Record<ProductId, ProductState> = {};
  public history: HistoryPoint[] = [];
  public logs: ActivityEntry[] = [];
  public outboundHistory: OutboundRecord[] = [];
  public inboundHistory: InboundRecord[] = [];
  public params: SimulationParameters = { ...DEFAULT_PARAMS };
  public pendingShipments: ShipmentOrder[] = [];
  public warehouseMaxCapacity = DEFAULT_WAREHOUSE_CAPACITY;
  public extraRacks = 0;
  public expiredCapacity = DEFAULT_EXPIRED_CAPACITY;
  public expiredTruckCallActive = false;
  public expiredTruckLoadQty = 0;
  public wasteTruckCallActive = false;
  public damagedCapacity = DEFAULT_DAMAGED_CAPACITY;
  public shortageAlerts = new Map<ProductId, ShortageAlert>();
  public alertMessage: string | null = null;
  private alertTTL = 0;
  private seq = 1;
  private autoDeliveryCursor = 0;
  private lastAutoProductId: ProductId | null = null;
  private seed = 20250601;

  constructor() {
    this.reset();
  }

  private rand(): number {
    this.seed = (this.seed * 1664525 + 1013904223) >>> 0;
    return this.seed / 4294967296;
  }

  public reset(): void {
    this.tick = 0;
    this.simulationStartDate = currentDateString();
    this.seq = 1;
    this.seed = 20250601;
    this.alertMessage = null;
    this.alertTTL = 0;
    this.pendingShipments = [];
    this.outboundHistory = [];
    this.inboundHistory = [];
    this.shortageAlerts.clear();
    this.params = { ...DEFAULT_PARAMS };
    this.warehouseMaxCapacity = DEFAULT_WAREHOUSE_CAPACITY;
    this.extraRacks = 0;
    this.expiredCapacity = DEFAULT_EXPIRED_CAPACITY;
    this.expiredTruckCallActive = false;
    this.expiredTruckLoadQty = 0;
    this.wasteTruckCallActive = false;
    this.damagedCapacity = DEFAULT_DAMAGED_CAPACITY;
    this.autoDeliveryCursor = 0;
    this.lastAutoProductId = null;

    this.categories = [...DEFAULT_CATEGORIES];
    this.productIds = [];
    this.products = {};
    for (const cfg of DEFAULT_PRODUCTS) {
      this.productIds.push(cfg.id);
      this.products[cfg.id] = createInitialProductState(cfg, this.simulationStartDate);
    }

    const agg = computeAggregate(this.productIds, this.products);
    const t = getTimeInfo(0);
    this.history = [
      {
        tick: 0,
        label: t.label,
        stokGudang: agg.stokGudang,
        stokEtalase: agg.stokEtalase,
        stokNormal: agg.stokNormal,
        stokKedaluwarsa: 0,
        stokAntreanKedaluwarsa: 0,
        stokRusak: 0,
        stokTempatSampah: 0,
        stokFisik: agg.stokFisik,
        barangMasukTick: 0,
        restockTick: 0,
        barangKeluarTick: 0,
        kedaluwarsaTick: 0,
        rusakTick: 0,
        returTick: 0,
        pembuanganTick: 0,
        sampahDiangkutTick: 0,
        totalMasukLayak: agg.totalMasukLayak,
        totalMasuk: agg.totalMasuk,
        totalRestock: agg.totalRestock,
        totalKeluar: 0,
        totalKedaluwarsa: 0,
        totalRusak: 0,
        totalRetur: 0,
        totalPembuangan: 0,
        totalSampahDiangkut: 0,
      },
    ];
    this.logs = [
      {
        id: this.seq++,
        tick: 0,
        waktuSimulasi: t.label,
        type: 'SISTEM',
        qty: agg.stokFisik,
        pesan: `Simulasi HVR Mart dimulai (${this.productIds.length} jenis produk, kapasitas gudang ${this.warehouseMaxCapacity} unit, 5 karyawan operasional dan 1 kasir aktif). Pencatatan barang keluar dilakukan manual lewat menu Kasir.`,
      },
    ];
  }

  public getCapacityInfo(): WarehouseCapacityInfo {
    const agg = computeAggregate(this.productIds, this.products);
    const usedUnits = agg.stokGudang;
    const availableUnits = Math.max(0, this.warehouseMaxCapacity - usedUnits);
    const percentUsed =
      this.warehouseMaxCapacity > 0
        ? Math.min(100, Math.round((usedUnits / this.warehouseMaxCapacity) * 1000) / 10)
        : 0;
    return {
      maxCapacity: this.warehouseMaxCapacity,
      usedUnits,
      availableUnits,
      percentUsed,
      extraRacks: this.extraRacks,
      nearFull: percentUsed >= 85 && percentUsed < 100,
      full: usedUnits >= this.warehouseMaxCapacity,
      expiredCapacity: this.expiredCapacity,
      expiredUsed: agg.stokKedaluwarsa,
      expiredQueued: agg.stokAntreanKedaluwarsa,
      expiredTruckCallActive: this.expiredTruckCallActive,
      wasteTruckCallActive: this.wasteTruckCallActive,
      damagedCapacity: this.damagedCapacity,
      damagedUsed: agg.stokRusak,
    };
  }

  public setWarehouseCapacity(newMax: number): { ok: boolean; error?: string } {
    const val = Math.round(newMax);
    if (!Number.isFinite(val) || val < 100) {
      return { ok: false, error: 'Kapasitas gudang minimal 100 unit.' };
    }
    const used = computeAggregate(this.productIds, this.products).stokGudang;
    if (val < used) {
      return {
        ok: false,
        error: `Kapasitas baru (${val} unit) tidak boleh lebih kecil dari stok tersimpan saat ini (${used} unit).`,
      };
    }
    this.warehouseMaxCapacity = val;
    this.addLog('SISTEM', undefined, val, `Kapasitas maksimal gudang diperbarui menjadi ${val} unit.`);
    return { ok: true };
  }

  public addWarehouseRack(): WarehouseCapacityInfo {
    this.extraRacks += 1;
    this.warehouseMaxCapacity += RACK_CAPACITY_STEP;
    this.addLog(
      'SISTEM',
      undefined,
      RACK_CAPACITY_STEP,
      `Rak penyimpanan baru ditambahkan (+${RACK_CAPACITY_STEP} unit). Kapasitas gudang kini ${this.warehouseMaxCapacity} unit.`
    );
    return this.getCapacityInfo();
  }

  public addCategory(name: string): string {
    const clean = name.trim();
    if (!clean) return this.categories[0] ?? 'Makanan';
    const existing = this.categories.find((c) => c.toLowerCase() === clean.toLowerCase());
    if (existing) return existing;
    this.categories.push(clean);
    return clean;
  }

  public addProduct(input: NewProductInput): AddProductResult {
    const nama = input.nama.trim();
    if (!nama) return { ok: false, error: 'Nama produk wajib diisi.' };
    if (input.shelfLifeDays !== undefined &&
      (!Number.isSafeInteger(input.shelfLifeDays) || input.shelfLifeDays < 1 || input.shelfLifeDays > 3650)) {
      return { ok: false, error: 'Masa simpan harus antara 1 dan 3650 hari.' };
    }
    if (input.nearExpiryDays !== undefined &&
      (!Number.isSafeInteger(input.nearExpiryDays) || input.nearExpiryDays < 0 || input.nearExpiryDays > 3650)) {
      return { ok: false, error: 'Batas hampir kedaluwarsa harus antara 0 dan 3650 hari.' };
    }
    if (this.productIds.some((id) => this.products[id].config.nama.toLowerCase() === nama.toLowerCase())) {
      return { ok: false, error: `Produk "${nama}" sudah terdaftar di katalog.` };
    }

    const kategori = this.addCategory(input.kategori || 'Makanan');
    const satuan = (input.satuan || 'unit').trim();
    const stokAwal = Math.max(0, Math.round(input.stokAwal || 0));
    const stokMin = Math.max(1, Math.round(input.stokMinimum || 10));
    const kapasitas = Math.max(stokAwal, stokMin * 2, Math.round(input.kapasitasPenyimpanan || 100));

    const cap = this.getCapacityInfo();
    if (stokAwal > cap.availableUnits) {
      return {
        ok: false,
        error: `Stok awal (${stokAwal} unit) melebihi ruang gudang tersedia (${cap.availableUnits} unit). Tambahkan kapasitas rak terlebih dahulu.`,
      };
    }

    const id = slugifyId(nama, new Set(this.productIds));
    const fixtureId = pickFixtureForCategory(kategori);
    const colorPool = ['#0284c7', '#15803d', '#d97706', '#dc2626', '#7c3aed', '#0d9488'];
    const color = colorPool[this.productIds.length % colorPool.length];

    const cfg: ProductConfig = {
      id,
      fixtureId,
      nama,
      namaRak: FIXTURE_LABELS[fixtureId],
      kategori,
      satuan,
      warnaUtama: color,
      warnaAksen: '#e2e8f0',
      initialGudang: stokAwal,
      initialEtalase: 0,
      maxGudang: kapasitas,
      maxEtalase: Math.max(20, Math.min(40, Math.ceil(stokMin * 2.5))),
      safetyStockEtalase: stokMin,
      ropGudang: Math.max(5, Math.ceil(stokMin * 1.2)),
      reorderQty: Math.max(12, Math.ceil(kapasitas * 0.25)),
      shelfLifeTicks: Math.max(1, Math.floor(input.shelfLifeDays ?? 365)) * 24,
      nearExpiryDays: Math.max(0, Math.floor(input.nearExpiryDays ?? 30)),
      canReturn: input.canReturn ?? ['Makanan', 'Minuman'].includes(kategori),
      expiryDate: input.expiryDate || undefined,
      damageRate: 0.06,
      wrongDeliveryRate: 0.06,
      deskripsi: (input.deskripsi || `Produk baru kategori ${kategori}.`).trim(),
      isCustom: true,
    };

    const st = createInitialProductState(cfg, this.simulationStartDate);
    // Keep initial etalase 0, initial stock placed in warehouse
    st.stokGudang = stokAwal;
    st.stokEtalase = 0;
    st.totalRestock = 0;
    st.batches = [];
    st.warehouseBatches = stokAwal > 0
      ? [{ qty: stokAwal, ageTicks: 0, shelfLifeTicks: cfg.shelfLifeTicks, expiryDate: cfg.expiryDate }]
      : [];
    recalcProduct(st);

    this.productIds.push(id);
    this.products[id] = st;

    // Keep latest history synced
    this.syncLatestHistoryTotals();
    this.addLog(
      'SISTEM',
      id,
      stokAwal,
      `Produk baru "${nama}" (${kategori}) ditambahkan ke katalog dengan stok awal gudang ${stokAwal} ${satuan}.`
    );
    return { ok: true, product: st };
  }

  public updateProductConfig(
    productId: ProductId,
    config: { canReturn?: boolean; nearExpiryDays?: number }
  ): { ok: boolean; error?: string } {
    const product = this.products[productId];
    if (!product) return { ok: false, error: 'Produk tidak ditemukan.' };
    if (config.nearExpiryDays !== undefined &&
      (!Number.isSafeInteger(config.nearExpiryDays) || config.nearExpiryDays < 0 || config.nearExpiryDays > 3650)) {
      return { ok: false, error: 'Batas hampir kedaluwarsa harus antara 0 dan 3650 hari.' };
    }
    if (config.canReturn !== undefined) product.config.canReturn = config.canReturn;
    if (config.nearExpiryDays !== undefined) product.config.nearExpiryDays = config.nearExpiryDays;
    this.addLog('SISTEM', productId, config.nearExpiryDays ?? 0, `Aturan expired ${product.config.nama} diperbarui.`);
    return { ok: true };
  }

  public completeExpiredTruckCall(): void {
    this.expiredTruckCallActive = false;
    this.expiredTruckLoadQty = 0;
    if (this.getReturnableExpiredQty() > 0) {
      this.expiredTruckCallActive = true;
      this.addLog('SISTEM', undefined, this.getReturnableExpiredQty(),
        'Truk retur berikutnya dipanggil untuk melanjutkan pengangkutan stok retur yang tersisa.');
      return;
    }
    this.updateExpiredTruckCall();
  }

  public commitExpiredTruckLoad(
    productId: ProductId,
    requestedQty: number,
    source: 'expired' | 'damaged' = 'expired'
  ): InventoryActionResult {
    const events: SimulationEvent[] = [];
    const product = this.products[productId];
    if (!product) return { ok: false, error: 'Produk tidak ditemukan.', qty: 0, events };
    if (!this.expiredTruckCallActive) {
      return { ok: false, error: 'Belum ada panggilan truk retur yang aktif.', qty: 0, events };
    }
    if (source === 'expired') {
      const canReturn = product.config.canReturn ?? ['Makanan', 'Minuman'].includes(product.config.kategori);
      if (!canReturn) {
        return { ok: false, error: 'Produk ini tidak memenuhi syarat retur dan harus ditangani K6.', qty: 0, events };
      }
    }
    const availableQty = source === 'damaged' ? product.stokRusak : product.stokKedaluwarsa;
    if (!Number.isSafeInteger(requestedQty) || requestedQty <= 0 || requestedQty > availableQty) {
      const stockLabel = source === 'damaged' ? 'barang rusak/salah kirim' : 'stok expired';
      return { ok: false, error: `Jumlah muatan melebihi ${stockLabel} yang tersedia.`, qty: 0, events };
    }
    if (this.expiredTruckLoadQty + requestedQty > 100) {
      return { ok: false, error: 'Kapasitas satu perjalanan truk retur maksimal 100 unit.', qty: 0, events };
    }
    if (source === 'damaged') product.stokRusak -= requestedQty;
    else product.stokKedaluwarsa -= requestedQty;
    this.expiredTruckLoadQty += requestedQty;
    product.totalRetur += requestedQty;
    recalcProduct(product);
    this.promoteExpiredQueue();
    this.recordManualFlowToLatestHistory('returTick', requestedQty);
    this.addLog(
      'RETUR_KE_SUPPLIER',
      productId,
      requestedQty,
      `${requestedQty} unit ${product.config.nama} selesai dipindahkan K5 dari ${
        source === 'damaged' ? 'area rusak/salah kirim' : 'area kedaluwarsa'
      } ke truk retur.`
    );
    this.emit(events, 'RETUR_KE_SUPPLIER', productId, requestedQty, 'Retur ke Supplier', '#0f766e');
    return { ok: true, qty: requestedQty, events };
  }

  public commitExpiredWasteDisposal(productId: ProductId, requestedQty: number): InventoryActionResult {
    const events: SimulationEvent[] = [];
    const product = this.products[productId];
    if (!product) return { ok: false, error: 'Produk tidak ditemukan.', qty: 0, events };
    const canReturn = product.config.canReturn ?? ['Makanan', 'Minuman'].includes(product.config.kategori);
    if (canReturn) {
      return { ok: false, error: 'Produk ini memenuhi syarat retur dan harus ditangani K5.', qty: 0, events };
    }
    if (!Number.isSafeInteger(requestedQty) || requestedQty <= 0 || requestedQty > product.stokKedaluwarsa) {
      return { ok: false, error: 'Jumlah pembuangan melebihi stok expired yang tersedia di area.', qty: 0, events };
    }

    product.stokKedaluwarsa -= requestedQty;
    product.stokTempatSampah += requestedQty;
    product.totalPembuangan += requestedQty;
    product.totalPemusnahan += requestedQty;
    recalcProduct(product);
    this.promoteExpiredQueue();
    this.recordManualFlowToLatestHistory('pembuanganTick', requestedQty);
    this.updateWasteTruckCall();
    this.addLog(
      'PEMBUANGAN_KE_TEMPAT_SAMPAH',
      productId,
      requestedQty,
      `K6 selesai merusak kemasan dan memindahkan ${requestedQty} unit ${product.config.nama} ke tempat sampah.`
    );
    this.emit(events, 'PEMBUANGAN_KE_TEMPAT_SAMPAH', productId, requestedQty, 'Ke Tempat Sampah', '#b91c1c');
    return { ok: true, qty: requestedQty, events };
  }

  public getWasteTruckManifest(): WasteTruckManifestItem[] {
    return this.productIds
      .map((productId) => this.products[productId])
      .filter((product) => product.stokTempatSampah > 0)
      .map((product) => ({
        productId: product.config.id,
        productName: product.config.nama,
        qty: product.stokTempatSampah,
      }));
  }

  public commitWasteTruckLoad(manifest: WasteTruckManifestItem[]): InventoryActionResult {
    const events: SimulationEvent[] = [];
    if (!this.wasteTruckCallActive) {
      return { ok: false, error: 'Belum ada panggilan truk sampah yang aktif.', qty: 0, events };
    }
    if (!Array.isArray(manifest) || manifest.length === 0) {
      return { ok: false, error: 'Tidak ada stok tempat sampah untuk diangkut.', qty: 0, events };
    }
    const seen = new Set<ProductId>();
    let totalQty = 0;
    for (const item of manifest) {
      const product = this.products[item.productId];
      if (
        !product ||
        seen.has(item.productId) ||
        !Number.isSafeInteger(item.qty) ||
        item.qty <= 0 ||
        item.qty > product.stokTempatSampah
      ) {
        return { ok: false, error: 'Manifest truk sampah tidak valid atau stok telah berubah.', qty: 0, events };
      }
      seen.add(item.productId);
      totalQty += item.qty;
    }

    for (const item of manifest) {
      const product = this.products[item.productId];
      product.stokTempatSampah -= item.qty;
      product.totalSampahDiangkut += item.qty;
      recalcProduct(product);
      this.addLog(
        'PENGANGKUTAN_SAMPAH',
        item.productId,
        item.qty,
        `Truk Sampah selesai mengangkut ${item.qty} unit ${product.config.nama} dari tempat sampah.`
      );
      this.emit(events, 'PENGANGKUTAN_SAMPAH', item.productId, item.qty, 'Diangkut Truk Sampah', '#15803d');
    }
    this.recordManualFlowToLatestHistory('sampahDiangkutTick', totalQty);
    return { ok: true, qty: totalQty, events };
  }

  public completeWasteTruckCall(): void {
    this.wasteTruckCallActive = false;
    this.updateWasteTruckCall();
  }

  public getReturnableExpiredQty(): number {
    return this.productIds.reduce((total, productId) => {
      const product = this.products[productId];
      const canReturn = product.config.canReturn ?? ['Makanan', 'Minuman'].includes(product.config.kategori);
      return total + (canReturn ? product.stokKedaluwarsa : 0) + product.stokRusak;
    }, 0);
  }

  private updateExpiredTruckCall(): void {
    const returnableQty = this.getReturnableExpiredQty();
    if (!this.expiredTruckCallActive && returnableQty >= 100) {
      this.expiredTruckCallActive = true;
      this.expiredTruckLoadQty = 0;
      this.addLog('SISTEM', undefined, returnableQty,
        'Truk Retur dipanggil otomatis: stok retur mencapai 100 unit.');
    }
  }

  private updateWasteTruckCall(): void {
    const wasteQty = computeAggregate(this.productIds, this.products).stokTempatSampah;
    if (!this.wasteTruckCallActive && wasteQty >= 100) {
      this.wasteTruckCallActive = true;
      this.addLog('SISTEM', undefined, wasteQty,
        'Truk Sampah dipanggil otomatis: stok tempat sampah mencapai 100 unit.');
    }
  }

  private promoteExpiredQueue(): void {
    let room = Math.max(0, this.expiredCapacity - computeAggregate(this.productIds, this.products).stokKedaluwarsa);
    for (const id of this.productIds) {
      if (room <= 0) break;
      const product = this.products[id];
      const moved = Math.min(room, product.stokAntreanKedaluwarsa);
      product.stokAntreanKedaluwarsa -= moved;
      product.stokKedaluwarsa += moved;
      room -= moved;
      recalcProduct(product);
    }
    this.updateExpiredTruckCall();
  }

  private addLog(
    type: FlowEventType,
    productId: ProductId | undefined,
    qty: number,
    pesan: string
  ): ActivityEntry {
    const t = getTimeInfo(this.tick);
    const entry: ActivityEntry = {
      id: this.seq++,
      tick: this.tick,
      waktuSimulasi: t.label,
      type,
      productId,
      productName: productId ? this.products[productId]?.config.nama : undefined,
      qty,
      pesan,
    };
    this.logs.unshift(entry);
    if (this.logs.length > 120) this.logs.pop();
    return entry;
  }

  private emit(
    events: SimulationEvent[],
    type: FlowEventType,
    productId: ProductId | undefined,
    qty: number,
    label: string,
    color: string,
    sourceLocation?: StockLocation,
    cashierName?: string
  ): void {
    const p = productId ? this.products[productId] : undefined;
    events.push({
      id: this.seq++,
      tick: this.tick,
      type,
      productId,
      productName: p?.config.nama,
      fixtureId: p?.config.fixtureId,
      qty,
      label,
      color,
      sourceLocation,
      cashierName,
    });
  }

  private setShortageAlert(productId: ProductId, neededQty: number, availableQty: number): boolean {
    const p = this.products[productId];
    if (!p) return false;
    const isNew = !this.shortageAlerts.has(productId);
    const msg = `STOK GUDANG TIDAK MENCUKUPI · Produk: ${p.config.nama} · Kebutuhan restock: ${neededQty} ${p.config.satuan} · Stok tersedia: ${availableQty} ${p.config.satuan}`;
    this.shortageAlerts.set(productId, {
      productId,
      productName: p.config.nama,
      neededQty,
      availableQty,
      message: msg,
      tick: this.tick,
    });
    this.alertMessage = msg;
    this.alertTTL = 4;
    return isNew;
  }

  private clearShortageAlert(productId: ProductId): void {
    if (this.shortageAlerts.delete(productId)) {
      const next = Array.from(this.shortageAlerts.values())[0];
      this.alertMessage = next ? next.message : null;
      if (!next) this.alertTTL = 0;
    }
  }

  private syncLatestHistoryTotals(): void {
    const last = this.history[this.history.length - 1];
    if (!last) return;
    const agg = computeAggregate(this.productIds, this.products);
    last.stokGudang = agg.stokGudang;
    last.stokEtalase = agg.stokEtalase;
    last.stokNormal = agg.stokNormal;
    last.stokKedaluwarsa = agg.stokKedaluwarsa;
    last.stokAntreanKedaluwarsa = agg.stokAntreanKedaluwarsa;
    last.stokRusak = agg.stokRusak;
    last.stokTempatSampah = agg.stokTempatSampah;
    last.stokFisik = agg.stokFisik;
    last.totalMasukLayak = agg.totalMasukLayak;
    last.totalMasuk = agg.totalMasuk;
    last.totalRestock = agg.totalRestock;
    last.totalKeluar = agg.totalKeluar;
    last.totalKedaluwarsa = agg.totalKedaluwarsa;
    last.totalRusak = agg.totalRusak;
    last.totalRetur = agg.totalRetur;
    last.totalPembuangan = agg.totalPembuangan;
    last.totalSampahDiangkut = agg.totalSampahDiangkut;
  }

  private recordManualFlowToLatestHistory(
    field:
      | 'barangMasukTick'
      | 'restockTick'
      | 'barangKeluarTick'
      | 'kedaluwarsaTick'
      | 'rusakTick'
      | 'returTick'
      | 'pembuanganTick'
      | 'sampahDiangkutTick',
    qty: number
  ): void {
    const last = this.history[this.history.length - 1];
    if (!last) return;
    last[field] += qty;
    this.syncLatestHistoryTotals();
  }

  private buildCrates(
    productId: ProductId,
    productName: string,
    goodQty: number,
    badQty: number,
    condition: ReceiptCondition,
    expiryDate?: string,
    note?: string
  ): TruckCratePayload[] {
    const total = goodQty + badQty;
    if (total <= 0) return [];
    const crateCount = Math.min(6, Math.max(1, Math.ceil(total / 8)));
    const crates: TruckCratePayload[] = [];
    let remGood = goodQty;
    let remBad = badQty;
    for (let i = 0; i < crateCount; i++) {
      const slotsLeft = crateCount - i;
      const g = i === crateCount - 1 ? remGood : Math.floor(remGood / slotsLeft);
      const b = i === crateCount - 1 ? remBad : Math.floor(remBad / slotsLeft);
      remGood -= g;
      remBad -= b;
      if (g + b > 0) {
        crates.push({
          productId,
          productName,
          goodQty: g,
          badQty: b,
          condition,
          expiryDate,
          note,
        });
      }
    }
    return crates;
  }

  /**
   * Schedule a shipment from the user's "Penerimaan Barang dari Truk" form.
   * Does NOT add stock immediately — stock is committed ONLY when K1 places crates in Area Penerimaan!
   */
  public scheduleShipmentFromForm(input: InboundReceiptInput): ScheduleResult {
    const p = this.products[input.productId];
    if (!p) return { ok: false, error: 'Produk tidak ditemukan dalam katalog.' };
    const qty = input.qty;
    if (!Number.isSafeInteger(qty) || qty <= 0) {
      return { ok: false, error: 'Jumlah barang yang diterima harus berupa bilangan bulat lebih dari 0.' };
    }

    const cap = this.getCapacityInfo();
    if (input.condition === 'NORMAL') {
      // Reserve check against current stock + already queued normal units
      const queuedNormal = this.pendingShipments
        .filter((s) => s.condition === 'NORMAL')
        .reduce((acc, s) => acc + s.totalQty, 0);
      const effectiveAvailable = Math.max(0, cap.availableUnits - queuedNormal);
      if (qty > effectiveAvailable && !input.forceOverrideCapacity) {
        return {
          ok: false,
          requiresConfirmation: true,
          availableSpace: effectiveAvailable,
          error: `Kapasitas gudang tidak mencukupi! Ruang tersedia: ${effectiveAvailable} unit, jumlah masuk: ${qty} unit. Tambah rak gudang atau konfirmasi tetap terima.`,
        };
      }
    }

    const goodQty = input.condition === 'NORMAL' ? qty : 0;
    const badQty = input.condition === 'NORMAL' ? 0 : qty;
    const crates = this.buildCrates(
      p.config.id,
      p.config.nama,
      goodQty,
      badQty,
      input.condition,
      input.expiryDate || p.config.expiryDate,
      input.note
    );

    const order: ShipmentOrder = {
      id: this.seq++,
      productId: p.config.id,
      productName: p.config.nama,
      kategori: p.config.kategori,
      totalQty: qty,
      condition: input.condition,
      expiryDate: input.expiryDate || p.config.expiryDate,
      note: input.note,
      source: 'Formulir Penerimaan',
      crates,
    };

    this.pendingShipments.push(order);
    const condLabel =
      input.condition === 'NORMAL' ? 'Normal / Layak' : input.condition === 'RUSAK' ? 'Rusak' : 'Salah Kirim';
    this.addLog(
      'SISTEM',
      p.config.id,
      qty,
      `Jadwal truk dikonfirmasi: ${qty} ${p.config.satuan} ${p.config.nama} (${condLabel}). Menunggu truk tiba & dibongkar Karyawan 1.`
    );
    return { ok: true, order };
  }

  /**
   * Automatic shipment scheduler — rotates through ALL catalog products without repeating back-to-back!
   */
  public scheduleShipment(
    productId: ProductId,
    requestedQty: number,
    source = 'Jadwal Otomatis'
  ): ShipmentOrder | null {
    const p = this.products[productId];
    if (!p) return null;
    const qty = Math.max(1, Math.round(requestedQty));

    const cap = this.getCapacityInfo();
    if (cap.availableUnits <= 0) return null;

    const boundedQty = Math.min(qty, cap.availableUnits);
    const wrongChance = Math.min(0.4, (this.params.wrongDeliveryRate + p.config.wrongDeliveryRate) * 0.5);
    const badQty = this.rand() < wrongChance ? Math.max(1, Math.min(boundedQty, Math.ceil(boundedQty * 0.15))) : 0;
    const goodQty = boundedQty - badQty;
    const condition: ReceiptCondition = goodQty > 0 ? 'NORMAL' : 'SALAH_KIRIM';

    const crates = this.buildCrates(
      p.config.id,
      p.config.nama,
      goodQty,
      badQty,
      condition,
      p.config.expiryDate,
      source
    );
    if (crates.length === 0) return null;

    const order: ShipmentOrder = {
      id: this.seq++,
      productId: p.config.id,
      productName: p.config.nama,
      kategori: p.config.kategori,
      totalQty: boundedQty,
      condition,
      expiryDate: p.config.expiryDate,
      note: source,
      source,
      crates,
    };
    this.pendingShipments.push(order);
    return order;
  }

  public shiftNextShipment(): ShipmentOrder | null {
    return this.pendingShipments.shift() ?? null;
  }

  /**
   * Commit one unloaded crate when Karyawan 1 physically puts it down in Area Penerimaan Barang.
   */
  public commitReceivedCrate(crate: TruckCratePayload): SimulationEvent[] {
    const events: SimulationEvent[] = [];
    const p = this.products[crate.productId];
    if (!p) return events;

    const cap = this.getCapacityInfo();
    const goodQty = Math.max(0, Math.min(crate.goodQty, Math.max(0, crate.goodQty)));
    const badQty = Math.max(0, crate.badQty);

    if (goodQty > 0) {
      // Allow slight override only if user explicitly confirmed; otherwise record up to remaining room
      p.stokGudang += goodQty;
      addFreshBatch(p, goodQty, crate.expiryDate, 'warehouse', this.simulationStartDate, this.tick);
      p.totalMasukLayak += goodQty;
      p.totalMasuk += goodQty;
      if (crate.expiryDate) {
        p.config.expiryDate = crate.expiryDate;
      }
      recalcProduct(p);
      this.recordManualFlowToLatestHistory('barangMasukTick', goodQty);
      this.emit(events, 'BARANG_MASUK', p.config.id, goodQty, `+${goodQty} ${p.config.nama}`, '#2563eb');
      this.addLog(
        'BARANG_MASUK',
        p.config.id,
        goodQty,
        `Karyawan 1 meletakkan ${goodQty} ${p.config.satuan} ${p.config.nama} (Normal/Layak) ke Gudang Stok Normal.`
      );
      if (cap.usedUnits + goodQty > this.warehouseMaxCapacity) {
        this.warehouseMaxCapacity = cap.usedUnits + goodQty;
      }
      // Clear shortage alert if product now has warehouse stock
      if (p.stokGudang > 0) {
        const alert = this.shortageAlerts.get(p.config.id);
        if (!alert || p.stokGudang >= alert.neededQty) {
          this.clearShortageAlert(p.config.id);
        } else {
          // Update remaining available amount
          this.setShortageAlert(p.config.id, alert.neededQty, p.stokGudang);
        }
      }
    }

    if (badQty > 0) {
      p.stokRusak += badQty;
      p.totalMasukRusak += badQty;
      p.totalMasuk += badQty;
      p.totalRusak += badQty;
      p.lastDamagedTick = this.tick;
      recalcProduct(p);
      this.recordManualFlowToLatestHistory('rusakTick', badQty);
      const isWrong = crate.condition === 'SALAH_KIRIM';
      this.emit(
        events,
        isWrong ? 'SALAH_KIRIM' : 'RUSAK',
        p.config.id,
        badQty,
        isWrong ? `SALAH KIRIM (${p.config.nama})` : `RUSAK (${p.config.nama})`,
        '#7c3aed'
      );
      this.addLog(
        isWrong ? 'SALAH_KIRIM' : 'RUSAK',
        p.config.id,
        badQty,
        `Karyawan 3 memisahkan ${badQty} ${p.config.satuan} ${p.config.nama} (${isWrong ? 'Salah Kirim' : 'Rusak'}) ke Gudang Barang Rusak.`
      );
    }

    if (goodQty + badQty > 0) {
      const t = getTimeInfo(this.tick);
      this.inboundHistory.unshift({
        id: this.seq++,
        tick: this.tick,
        waktuSimulasi: t.label,
        tanggal: new Date().toISOString().slice(0, 16).replace('T', ' '),
        productId: p.config.id,
        productName: p.config.nama,
        kategori: p.config.kategori,
        qty: goodQty + badQty,
        condition: crate.condition,
        expiryDate: crate.expiryDate,
        note: crate.note,
        status: 'DITERIMA',
      });
      if (this.inboundHistory.length > 100) this.inboundHistory.pop();
    }

    return events;
  }

  /**
   * Direct inbound helper (used in unit tests).
   */
  public applyBarangMasuk(productId: ProductId, requestedQty: number, source = 'Manual'): SimulationEvent[] {
    const p = this.products[productId];
    if (!p) return [];
    const qty = Math.max(0, Math.round(requestedQty));
    if (qty <= 0) return [];
    return this.commitReceivedCrate({
      productId,
      productName: p.config.nama,
      goodQty: qty,
      badQty: 0,
      condition: 'NORMAL',
      expiryDate: p.config.expiryDate,
      note: source,
    });
  }

  /**
   * Flow 2: Restock (Gudang Stok Normal -> Etalase Normal).
   * Never exceeds available stokGudang!
   */
  public applyRestock(productId: ProductId, requestedQty: number, source = 'Manual'): InventoryActionResult {
    const events: SimulationEvent[] = [];
    const p = this.products[productId];
    if (!p) return { ok: false, error: 'Produk tidak ditemukan.', qty: 0, events };
    if (!Number.isSafeInteger(requestedQty) || requestedQty <= 0) {
      return { ok: false, error: 'Jumlah restock harus berupa bilangan bulat lebih dari 0.', qty: 0, events };
    }

    const room = Math.max(0, p.config.maxEtalase - p.stokEtalase);
    const available = getUnexpiredBatchQty(p.warehouseBatches);
    if (requestedQty > available) {
      return {
        ok: false,
        error: `Stok layak gudang ${p.config.nama} tidak cukup. Tersedia ${available} ${p.config.satuan}, diminta ${requestedQty}.`,
        qty: 0,
        events,
      };
    }
    if (requestedQty > room) {
      return {
        ok: false,
        error: `Kapasitas etalase ${p.config.nama} tidak cukup. Ruang tersedia ${room} ${p.config.satuan}, diminta ${requestedQty}.`,
        qty: 0,
        events,
      };
    }

    const qty = requestedQty;
    const movedBatches = consumeBatchesFEFO(p.warehouseBatches, qty);
    addBatches(p.batches, movedBatches);
    p.stokGudang -= qty;
    p.stokEtalase += qty;
    p.totalRestock += qty;
    p.lastRestockSuccessTick = this.tick;
    recalcProduct(p);
    this.recordManualFlowToLatestHistory('restockTick', qty);

    this.emit(events, 'RESTOCK_BERHASIL', productId, qty, `Restock ${p.config.nama}`, '#16a34a');
    this.addLog(
      'RESTOCK_BERHASIL',
      productId,
      qty,
      `[${source}] Karyawan 2 merestock ${qty} ${p.config.satuan} ${p.config.nama} dari Gudang Normal ke ${p.config.namaRak}.`
    );

    this.clearShortageAlert(productId);

    return { ok: true, qty, events };
  }

  /**
   * Flow Out (Kasir — Transaksi Penjualan).
   * STRICTLY decrements stokEtalase ONLY. Never touches stokGudang, stokKedaluwarsa, or stokRusak!
   */
  public recordOutbound(
    productId: ProductId,
    qty: number,
    tanggalWaktu?: string,
    note?: string,
    cashierName?: string
  ): OutboundResult {
    const events: SimulationEvent[] = [];
    const p = this.products[productId];
    if (!p) return { ok: false, error: 'Produk tidak ditemukan.', events };

    const amount = qty;
    if (!Number.isSafeInteger(amount) || amount <= 0) {
      return { ok: false, error: 'Jumlah barang keluar harus berupa bilangan bulat lebih dari 0.', events };
    }

    const sellableQty = getUnexpiredBatchQty(p.batches);
    if (amount > sellableQty) {
      return {
        ok: false,
        error: `Stok layak etalase ${p.config.nama} tidak mencukupi! Tersedia: ${sellableQty} ${p.config.satuan}, diminta: ${amount} ${p.config.satuan}. Barang kedaluwarsa tidak dapat dijual.`,
        events,
      };
    }

    const assignedCashier = cashierName?.trim();
    if (!assignedCashier) {
      return { ok: false, error: 'Petugas kasir belum tersedia.', events };
    }

    const before = p.stokEtalase;
    consumeBatchesFEFO(p.batches, amount);
    p.stokEtalase -= amount;
    p.totalKeluar += amount;
    recalcProduct(p);
    const after = p.stokEtalase;

    const t = getTimeInfo(this.tick);
    const rec: OutboundRecord = {
      id: this.seq++,
      tick: this.tick,
      waktuSimulasi: t.label,
      tanggalWaktu: tanggalWaktu || new Date().toISOString().slice(0, 16).replace('T', ' '),
      productId: p.config.id,
      productName: p.config.nama,
      kategori: p.config.kategori,
      satuan: p.config.satuan,
      qty: amount,
      etalaseBefore: before,
      etalaseAfter: after,
      cashierName: assignedCashier,
      note: note?.trim() || undefined,
    };

    this.outboundHistory.unshift(rec);
    if (this.outboundHistory.length > 150) this.outboundHistory.pop();

    this.recordManualFlowToLatestHistory('barangKeluarTick', amount);
    this.emit(
      events,
      'BARANG_KELUAR',
      p.config.id,
      amount,
      `Penjualan -${amount} ${p.config.nama} · Kasir ${assignedCashier}`,
      '#0891b2',
      undefined,
      assignedCashier
    );
    this.addLog(
      'BARANG_KELUAR',
      p.config.id,
      amount,
      `Kasir ${assignedCashier} melayani penjualan ${amount} ${p.config.satuan} ${p.config.nama} (Etalase: ${before} → ${after}).`
    );

    if (p.stokEtalase === 0) {
      p.lastOutOfStockTick = this.tick;
      this.emit(events, 'STOK_HABIS', p.config.id, 0, 'STOK HABIS', '#dc2626');
    }

    return { ok: true, record: rec, events };
  }

  /**
   * Flow 3: Barang Kedaluwarsa -> Gudang Barang Kedaluwarsa (Oranye)
   */
  public applyKedaluwarsa(
    productId: ProductId,
    requestedQty: number,
    source = 'Manual',
    sourceLocation: StockLocation = 'etalase'
  ): InventoryActionResult {
    const events: SimulationEvent[] = [];
    const p = this.products[productId];
    if (!p) return { ok: false, error: 'Produk tidak ditemukan.', qty: 0, events };
    if (!Number.isSafeInteger(requestedQty) || requestedQty <= 0) {
      return { ok: false, error: 'Jumlah barang kedaluwarsa harus berupa bilangan bulat lebih dari 0.', qty: 0, events };
    }

    const available = sourceLocation === 'gudang' ? p.stokGudang : p.stokEtalase;
    if (requestedQty > available) {
      return {
        ok: false,
        error: `Stok ${sourceLocation} ${p.config.nama} tidak cukup. Tersedia ${available} ${p.config.satuan}, diminta ${requestedQty}.`,
        qty: 0,
        events,
      };
    }
    const sourceBatches = sourceLocation === 'gudang' ? p.warehouseBatches : p.batches;
    if (getUnexpiredBatchQty(sourceBatches) < requestedQty) {
      return { ok: false, error: 'Data batch stok tidak konsisten atau barang sudah kedaluwarsa.', qty: 0, events };
    }
    consumeBatchesFEFO(sourceBatches, requestedQty);

    const qty = requestedQty;
    if (sourceLocation === 'gudang') p.stokGudang -= qty;
    else p.stokEtalase -= qty;
    const areaQty = addExpiredStock(this.products, productId, qty, this.expiredCapacity);
    p.totalKedaluwarsa += qty;
    p.lastExpiredTick = this.tick;
    recalcProduct(p);
    this.updateExpiredTruckCall();
    this.recordManualFlowToLatestHistory('kedaluwarsaTick', qty);
    this.emit(events, 'KEDALUWARSA', productId, qty, `Expired ${p.config.nama}`, '#ea580c', sourceLocation);
    this.addLog(
      'KEDALUWARSA',
      productId,
      qty,
      `[${source}] Karyawan 3 memisahkan ${qty} ${p.config.satuan} ${p.config.nama} kedaluwarsa dari ${sourceLocation === 'gudang' ? 'Gudang Stok Normal' : 'Etalase'}; ${areaQty} unit masuk area dan ${qty - areaQty} unit masuk antrean.`
    );

    if (sourceLocation === 'etalase' && p.stokEtalase === 0) {
      p.lastOutOfStockTick = this.tick;
      this.emit(events, 'STOK_HABIS', productId, 0, 'STOK HABIS', '#dc2626');
    }
    return { ok: true, qty, events };
  }

  /**
   * Flow 4: Barang Rusak / Salah Kirim dari Etalase -> Gudang Barang Rusak (Ungu)
   */
  public applyRusak(
    productId: ProductId,
    requestedQty: number,
    source = 'Manual',
    sourceLocation: StockLocation = 'etalase'
  ): InventoryActionResult {
    const events: SimulationEvent[] = [];
    const p = this.products[productId];
    if (!p) return { ok: false, error: 'Produk tidak ditemukan.', qty: 0, events };
    if (!Number.isSafeInteger(requestedQty) || requestedQty <= 0) {
      return { ok: false, error: 'Jumlah barang rusak harus berupa bilangan bulat lebih dari 0.', qty: 0, events };
    }

    const available = sourceLocation === 'gudang' ? p.stokGudang : p.stokEtalase;
    if (requestedQty > available) {
      return {
        ok: false,
        error: `Stok ${sourceLocation} ${p.config.nama} tidak cukup. Tersedia ${available} ${p.config.satuan}, diminta ${requestedQty}.`,
        qty: 0,
        events,
      };
    }
    if (this.getCapacityInfo().damagedUsed + requestedQty > this.damagedCapacity) {
      return { ok: false, error: 'Kapasitas area barang rusak tidak cukup.', qty: 0, events };
    }
    const sourceBatches = sourceLocation === 'gudang' ? p.warehouseBatches : p.batches;
    if (getUnexpiredBatchQty(sourceBatches) < requestedQty) {
      return { ok: false, error: 'Data batch stok tidak konsisten atau barang sudah kedaluwarsa.', qty: 0, events };
    }
    consumeBatchesFEFO(sourceBatches, requestedQty);

    const qty = requestedQty;
    if (sourceLocation === 'gudang') p.stokGudang -= qty;
    else p.stokEtalase -= qty;
    p.stokRusak += qty;
    p.totalRusak += qty;
    p.lastDamagedTick = this.tick;
    recalcProduct(p);
    this.updateExpiredTruckCall();
    this.recordManualFlowToLatestHistory('rusakTick', qty);
    this.emit(events, 'RUSAK', productId, qty, `Rusak ${p.config.nama}`, '#7c3aed', sourceLocation);
    this.addLog(
      'RUSAK',
      productId,
      qty,
      `[${source}] Karyawan 3 memisahkan ${qty} ${p.config.satuan} ${p.config.nama} rusak dari ${sourceLocation === 'gudang' ? 'Gudang Stok Normal' : 'Etalase'} ke Gudang Barang Rusak.`
    );

    if (sourceLocation === 'etalase' && p.stokEtalase === 0) {
      p.lastOutOfStockTick = this.tick;
      this.emit(events, 'STOK_HABIS', p.config.id, 0, 'STOK HABIS', '#dc2626');
    }
    return { ok: true, qty, events };
  }

  /**
   * Advance simulation by 1 tick:
   * - ZERO automatic barang keluar (Kasir is strictly manual!)
   * - Non-repeating auto-delivery across ALL catalog products
   * - Deduplicated shortage alerts (no spamming!)
   */
  public step(): TickResult {
    this.tick += 1;
    const t = getTimeInfo(this.tick);
    const events: SimulationEvent[] = [];
    const newLogs: ActivityEntry[] = [];

    if (this.alertTTL > 0) {
      this.alertTTL -= 1;
      if (this.alertTTL <= 0 && this.shortageAlerts.size === 0) {
        this.alertMessage = null;
      }
    }

    let restockTick = 0;
    let kedaluwarsaTick = 0;
    let rusakTick = 0;
    this.promoteExpiredQueue();

    // Schedule at most 1 automatic shipment per tick, rotating cleanly without repeating!
    if (this.params.autoDelivery && this.pendingShipments.length < 2 && this.productIds.length > 0) {
      for (let offset = 0; offset < this.productIds.length; offset++) {
        const idx = (this.autoDeliveryCursor + offset) % this.productIds.length;
        const id = this.productIds[idx];
        const p = this.products[id];
        if (!p) continue;
        if (this.productIds.length > 1 && id === this.lastAutoProductId) continue;
        if (
          p.stokGudang <= p.config.ropGudang &&
          !this.pendingShipments.some((s) => s.productId === id)
        ) {
          const order = this.scheduleShipment(id, p.config.reorderQty, 'Jadwal Otomatis');
          if (order) {
            this.lastAutoProductId = id;
            this.autoDeliveryCursor = (idx + 1) % this.productIds.length;
            break;
          }
        }
      }
    }

    for (const id of this.productIds) {
      const p = this.products[id];
      const cfg = p.config;
      const prevEtalase = p.stokEtalase;
      const ageStep = Math.max(0.25, 0.75 * this.params.expiryMultiplier);
      for (const batch of [...p.warehouseBatches, ...p.batches]) batch.ageTicks += ageStep;

      const expiredWarehouseQty = p.warehouseBatches
        .filter(isBatchExpired)
        .reduce((total, batch) => total + batch.qty, 0);
      const expiredShelfQty = p.batches
        .filter(isBatchExpired)
        .reduce((total, batch) => total + batch.qty, 0);
      if (expiredWarehouseQty > 0) {
        moveExpiredBatchesToQuarantine(p, p.warehouseBatches, this.products, this.expiredCapacity);
        p.stokGudang -= expiredWarehouseQty;
      }
      if (expiredShelfQty > 0) {
        moveExpiredBatchesToQuarantine(p, p.batches, this.products, this.expiredCapacity);
        p.stokEtalase -= expiredShelfQty;
      }
      const barangKedaluwarsa = expiredWarehouseQty + expiredShelfQty;
      if (barangKedaluwarsa > 0) {
        p.lastExpiredTick = this.tick;
        kedaluwarsaTick += barangKedaluwarsa;
        this.emit(events, 'KEDALUWARSA', id, barangKedaluwarsa, `Expired ${cfg.nama}`, '#ea580c');
        newLogs.push(
          this.addLog(
            'KEDALUWARSA',
            id,
            barangKedaluwarsa,
            `Karyawan 3 memisahkan ${barangKedaluwarsa} ${cfg.satuan} ${cfg.nama} dari stok normal; kelebihan kapasitas tetap tercatat dalam antrean expired.`
          )
        );
      }

      // 1. FEFO restock: move the earliest-expiring unexpired batches first.
      let restock = 0;
      if (this.params.autoRestock && (p.stokEtalase <= cfg.safetyStockEtalase || p.stokEtalase === 0)) {
        const need = Math.max(0, cfg.maxEtalase - p.stokEtalase);
        const available = getUnexpiredBatchQty(p.warehouseBatches);
        if (available <= 0) {
          const isNew = this.setShortageAlert(id, need, 0);
          if (isNew) {
            const msg = this.shortageAlerts.get(id)!.message;
            this.emit(events, 'STOK_GUDANG_KURANG', id, 0, 'STOK GUDANG KURANG', '#dc2626');
            newLogs.push(this.addLog('STOK_GUDANG_KURANG', id, need, msg));
          }
        } else {
          restock = Math.min(need, available, p.stokGudang);
          if (available >= need) {
            this.clearShortageAlert(id);
          } else {
            const isNew = this.setShortageAlert(id, need, available);
            if (isNew) {
              newLogs.push(this.addLog('STOK_GUDANG_KURANG', id, need, this.shortageAlerts.get(id)!.message));
            }
          }
        }
      }

      const movedBatches = consumeBatchesFEFO(p.warehouseBatches, restock);
      addBatches(p.batches, movedBatches);
      p.stokGudang -= restock;
      p.stokEtalase += restock;
      p.totalRestock += restock;
      const dmgRoll = this.rand() < Math.min(0.25, cfg.damageRate * 0.25 * this.params.damageMultiplier) ? 1 : 0;
      const barangRusakEtalase = Math.min(dmgRoll, getUnexpiredBatchQty(p.batches));
      if (barangRusakEtalase > 0) {
        consumeBatchesFEFO(p.batches, barangRusakEtalase);
        p.stokEtalase -= barangRusakEtalase;
        p.stokRusak += barangRusakEtalase;
      }
      p.totalRusak += barangRusakEtalase;

      recalcProduct(p);

      restockTick += restock;
      rusakTick += barangRusakEtalase;

      if (restock > 0) {
        p.lastRestockSuccessTick = this.tick;
        this.emit(events, 'RESTOCK_BERHASIL', id, restock, `Restock ${cfg.nama}`, '#16a34a');
        newLogs.push(
          this.addLog(
            'RESTOCK_BERHASIL',
            id,
            restock,
            `Karyawan 2 merestock ${restock} ${cfg.satuan} ${cfg.nama} dari Gudang Normal ke ${cfg.namaRak}.`
          )
        );
      }

      if (barangRusakEtalase > 0) {
        p.lastDamagedTick = this.tick;
        this.emit(events, 'RUSAK', id, barangRusakEtalase, `Rusak ${cfg.nama}`, '#7c3aed');
        newLogs.push(
          this.addLog(
            'RUSAK',
            id,
            barangRusakEtalase,
            `Karyawan 3 menemukan ${barangRusakEtalase} ${cfg.satuan} ${cfg.nama} rusak kemasan → Gudang Barang Rusak.`
          )
        );
      }

      if (p.stokEtalase === 0 && prevEtalase > 0) {
        p.lastOutOfStockTick = this.tick;
        this.emit(events, 'STOK_HABIS', id, 0, `Habis: ${cfg.nama}`, '#dc2626');
        newLogs.push(this.addLog('STOK_HABIS', id, 0, `${cfg.nama} di etalase habis! Prioritas restock Karyawan 2.`));
      }
    }

    this.updateExpiredTruckCall();
    const agg = computeAggregate(this.productIds, this.products);
    const point: HistoryPoint = {
      tick: this.tick,
      label: t.label,
      stokGudang: agg.stokGudang,
      stokEtalase: agg.stokEtalase,
      stokNormal: agg.stokNormal,
      stokKedaluwarsa: agg.stokKedaluwarsa,
      stokAntreanKedaluwarsa: agg.stokAntreanKedaluwarsa,
      stokRusak: agg.stokRusak,
      stokTempatSampah: agg.stokTempatSampah,
      stokFisik: agg.stokFisik,
      barangMasukTick: 0,
      restockTick,
      barangKeluarTick: 0,
      kedaluwarsaTick,
      rusakTick,
      returTick: 0,
      pembuanganTick: 0,
      sampahDiangkutTick: 0,
      totalMasukLayak: agg.totalMasukLayak,
      totalMasuk: agg.totalMasuk,
      totalRestock: agg.totalRestock,
      totalKeluar: agg.totalKeluar,
      totalKedaluwarsa: agg.totalKedaluwarsa,
      totalRusak: agg.totalRusak,
      totalRetur: agg.totalRetur,
      totalPembuangan: agg.totalPembuangan,
      totalSampahDiangkut: agg.totalSampahDiangkut,
    };
    this.history.push(point);
    if (this.history.length > 90) this.history.shift();

    return { events, logs: newLogs, historyPoint: point };
  }

  public serialize(): PersistedEngineState {
    return {
      version: 5,
      tick: this.tick,
      simulationStartDate: this.simulationStartDate,
      seq: this.seq,
      productIds: [...this.productIds],
      categories: [...this.categories],
      products: JSON.parse(JSON.stringify(this.products)),
      history: this.history.slice(-90),
      logs: this.logs.slice(0, 120),
      outboundHistory: this.outboundHistory.slice(0, 150),
      inboundHistory: this.inboundHistory.slice(0, 100),
      params: { ...this.params },
      warehouseMaxCapacity: this.warehouseMaxCapacity,
      extraRacks: this.extraRacks,
      expiredCapacity: this.expiredCapacity,
      damagedCapacity: this.damagedCapacity,
      shortageAlerts: Array.from(this.shortageAlerts.values()),
      autoDeliveryCursor: this.autoDeliveryCursor,
      lastAutoProductId: this.lastAutoProductId,
      expiredTruckCallActive: this.expiredTruckCallActive,
      expiredTruckLoadQty: this.expiredTruckLoadQty,
      wasteTruckCallActive: this.wasteTruckCallActive,
    };
  }

  public hydrate(data: Partial<PersistedEngineState>): boolean {
    if (!data || (data.version !== 2 && data.version !== 3 && data.version !== 4 && data.version !== 5) || !Array.isArray(data.productIds) || !data.products) {
      return false;
    }
    if (data.productIds.length === 0) return false;
    this.expiredCapacity = DEFAULT_EXPIRED_CAPACITY;
    this.tick = Number(data.tick) || 0;
    const simulatedDaysElapsed = Math.floor((6 + this.tick) / 24);
    const inferredStartDate = new Date(Date.now() - simulatedDaysElapsed * 24 * 60 * 60 * 1000)
      .toISOString()
      .slice(0, 10);
    this.simulationStartDate = data.simulationStartDate || inferredStartDate;
    this.seq = Number(data.seq) || 1;
    this.productIds = [...data.productIds];
    this.categories = Array.isArray(data.categories) && data.categories.length > 0 ? [...data.categories] : [...DEFAULT_CATEGORIES];
    this.products = {};
    let expiredAreaAssigned = 0;
    for (const id of this.productIds) {
      const saved = data.products[id];
      if (!saved) continue;
      const p = saved;
      p.config = normalizeProductConfig(p.config);
      if (data.version === 2) {
        p.config.shelfLifeTicks = Math.max(1, p.config.shelfLifeTicks) * 24;
        p.batches = (Array.isArray(p.batches) ? p.batches : []).map((batch) => ({
          ...batch,
          ageTicks: Math.max(0, Number(batch.ageTicks) || 0) * 24,
          shelfLifeTicks: Math.max(1, Number(batch.shelfLifeTicks) || p.config.shelfLifeTicks / 24) * 24,
        }));
      }
      p.stokGudang = Math.max(0, Math.floor(Number(p.stokGudang) || 0));
      p.stokEtalase = Math.max(0, Math.floor(Number(p.stokEtalase) || 0));
      p.stokKedaluwarsa = Math.max(0, Math.floor(Number(p.stokKedaluwarsa) || 0));
      p.stokAntreanKedaluwarsa = Math.max(0, Math.floor(Number(p.stokAntreanKedaluwarsa) || 0));
      p.stokRusak = Math.max(0, Math.floor(Number(p.stokRusak) || 0));
      p.stokTempatSampah = Math.max(0, Math.floor(Number(p.stokTempatSampah) || 0));
      p.warehouseBatches = data.version >= 3 && Array.isArray(p.warehouseBatches)
        ? p.warehouseBatches
        : p.stokGudang > 0
          ? [{ qty: p.stokGudang, ageTicks: 0, shelfLifeTicks: p.config.shelfLifeTicks, expiryDate: p.config.expiryDate }]
          : [];
      p.warehouseBatches = reconcileBatchQty(
        p.warehouseBatches,
        p.stokGudang,
        p.config.shelfLifeTicks,
        p.config.expiryDate
      );
      p.batches = reconcileBatchQty(
        Array.isArray(p.batches) ? p.batches : [],
        p.stokEtalase,
        p.config.shelfLifeTicks,
        p.config.expiryDate
      );
      p.totalKeluar = Number(p.totalKeluar) || 0;
      p.totalKedaluwarsa = Number(p.totalKedaluwarsa) || 0;
      p.totalRusak = Number(p.totalRusak) || 0;
      p.totalRetur = Math.max(0, Math.floor(Number(p.totalRetur) || 0));
      p.totalPemusnahan = Math.max(0, Math.floor(Number(p.totalPemusnahan) || 0));
      p.totalPembuangan = Math.max(0, Math.floor(Number(p.totalPembuangan) || 0));
      p.totalSampahDiangkut = Math.max(0, Math.floor(Number(p.totalSampahDiangkut) || 0));
      const areaQty = Math.min(p.stokKedaluwarsa, Math.max(0, this.expiredCapacity - expiredAreaAssigned));
      p.stokAntreanKedaluwarsa += p.stokKedaluwarsa - areaQty;
      p.stokKedaluwarsa = areaQty;
      expiredAreaAssigned += areaQty;
      recalcProduct(p);
      this.products[id] = p;
    }
    this.productIds = this.productIds.filter((id) => Boolean(this.products[id]));
    if (this.productIds.length === 0) return false;
    for (const id of this.productIds) {
      const p = this.products[id];
      const expiredWarehouseQty = p.warehouseBatches.filter(isBatchExpired).reduce((sum, batch) => sum + batch.qty, 0);
      const expiredShelfQty = p.batches.filter(isBatchExpired).reduce((sum, batch) => sum + batch.qty, 0);
      if (expiredWarehouseQty > 0) {
        moveExpiredBatchesToQuarantine(p, p.warehouseBatches, this.products, DEFAULT_EXPIRED_CAPACITY);
        p.stokGudang -= expiredWarehouseQty;
      }
      if (expiredShelfQty > 0) {
        moveExpiredBatchesToQuarantine(p, p.batches, this.products, DEFAULT_EXPIRED_CAPACITY);
        p.stokEtalase -= expiredShelfQty;
      }
      recalcProduct(p);
    }
    this.history = Array.isArray(data.history) && data.history.length > 0
      ? data.history.map((point) => ({
          ...point,
          stokAntreanKedaluwarsa: Number(point.stokAntreanKedaluwarsa) || 0,
          stokTempatSampah: Number(point.stokTempatSampah) || 0,
          returTick: Number(point.returTick) || 0,
          pembuanganTick: Number(point.pembuanganTick) || 0,
          sampahDiangkutTick: Number(point.sampahDiangkutTick) || 0,
          totalRetur: Number(point.totalRetur) || 0,
          totalPembuangan: Number(point.totalPembuangan) || 0,
          totalSampahDiangkut: Number(point.totalSampahDiangkut) || 0,
        }))
      : [];
    this.logs = Array.isArray(data.logs) ? data.logs : [];
    this.outboundHistory = Array.isArray(data.outboundHistory) ? data.outboundHistory : [];
    this.inboundHistory = Array.isArray(data.inboundHistory) ? data.inboundHistory : [];
    this.params = { ...DEFAULT_PARAMS, ...(data.params ?? {}) };
    this.warehouseMaxCapacity = Number(data.warehouseMaxCapacity) || DEFAULT_WAREHOUSE_CAPACITY;
    this.extraRacks = Number(data.extraRacks) || 0;
    this.expiredCapacity = DEFAULT_EXPIRED_CAPACITY;
    this.damagedCapacity = Number(data.damagedCapacity) || DEFAULT_DAMAGED_CAPACITY;
    this.autoDeliveryCursor = Number(data.autoDeliveryCursor) || 0;
    this.lastAutoProductId = data.lastAutoProductId ?? null;
    this.expiredTruckCallActive = Boolean(data.expiredTruckCallActive) && this.getReturnableExpiredQty() > 0;
    this.expiredTruckLoadQty = this.expiredTruckCallActive
      ? Math.min(100, Math.max(0, Math.floor(Number(data.expiredTruckLoadQty) || 0)))
      : 0;
    this.wasteTruckCallActive = Boolean(data.wasteTruckCallActive);
    this.shortageAlerts.clear();
    if (Array.isArray(data.shortageAlerts)) {
      for (const a of data.shortageAlerts) {
        if (this.products[a.productId]) this.shortageAlerts.set(a.productId, a);
      }
    }
    const firstAlert = Array.from(this.shortageAlerts.values())[0];
    this.alertMessage = firstAlert ? firstAlert.message : null;
    if (this.history.length === 0) {
      const agg = computeAggregate(this.productIds, this.products);
      const t = getTimeInfo(this.tick);
      this.history = [
        {
          tick: this.tick,
          label: t.label,
          stokGudang: agg.stokGudang,
          stokEtalase: agg.stokEtalase,
          stokNormal: agg.stokNormal,
          stokKedaluwarsa: agg.stokKedaluwarsa,
          stokAntreanKedaluwarsa: agg.stokAntreanKedaluwarsa,
          stokRusak: agg.stokRusak,
          stokTempatSampah: agg.stokTempatSampah,
          stokFisik: agg.stokFisik,
          barangMasukTick: 0,
          restockTick: 0,
          barangKeluarTick: 0,
          kedaluwarsaTick: 0,
          rusakTick: 0,
          returTick: 0,
          pembuanganTick: 0,
          sampahDiangkutTick: 0,
          totalMasukLayak: agg.totalMasukLayak,
          totalMasuk: agg.totalMasuk,
          totalRestock: agg.totalRestock,
          totalKeluar: agg.totalKeluar,
          totalKedaluwarsa: agg.totalKedaluwarsa,
          totalRusak: agg.totalRusak,
          totalRetur: agg.totalRetur,
          totalPembuangan: agg.totalPembuangan,
          totalSampahDiangkut: agg.totalSampahDiangkut,
        },
      ];
    }
    this.syncLatestHistoryTotals();
    this.updateExpiredTruckCall();
    this.updateWasteTruckCall();
    return true;
  }

  public snapshot(
    running: boolean,
    paused: boolean,
    speed: number,
    selectedId: SimulationSnapshot['selectedId']
  ): SimulationSnapshot {
    const t = getTimeInfo(this.tick);
    const clonedProducts: Record<ProductId, ProductState> = {};
    for (const id of this.productIds) {
      const p = this.products[id];
      clonedProducts[id] = {
        ...p,
        config: { ...p.config },
        warehouseBatches: p.warehouseBatches.map((b) => ({ ...b })),
        batches: p.batches.map((b) => ({ ...b })),
      };
    }
    return {
      tick: this.tick,
      hari: t.hari,
      jam: t.jam,
      periode: t.periode,
      waktuLabel: t.label,
      running,
      paused,
      speed,
      productIds: [...this.productIds],
      categories: [...this.categories],
      products: clonedProducts,
      aggregate: computeAggregate(this.productIds, this.products),
      capacity: this.getCapacityInfo(),
      shortageAlerts: Array.from(this.shortageAlerts.values()),
      outboundHistory: this.outboundHistory.slice(),
      inboundHistory: this.inboundHistory.slice(),
      history: this.history.slice(),
      logs: this.logs.slice(0, 100),
      params: { ...this.params },
      expiredTruckCallActive: this.expiredTruckCallActive,
      wasteTruckCallActive: this.wasteTruckCallActive,
      selectedId,
      alertMessage: this.alertMessage,
    };
  }
}
