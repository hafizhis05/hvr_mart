import {
  FixtureId,
  InboundReceiptInput,
  NewProductInput,
  ProductId,
  SelectableId,
  SimulationEvent,
  SimulationParameters,
  SimulationSnapshot,
  StockLocation,
  ExpiredTruckManifestItem,
  TruckCratePayload,
  WasteTruckManifestItem,
} from '../types/inventory';
import { FIXTURE_TO_DEFAULT_PRODUCT } from '../simulation/productCatalog';
import { CASHIER_PROFILE } from '../simulation/staffCatalog';
import {
  AddProductResult,
  InventoryActionResult,
  OutboundResult,
  PersistedEngineState,
  ScheduleResult,
  SystemDynamicsEngine,
} from '../simulation/systemDynamics';

const STORAGE_KEY = 'hvr_mart_sd_state_v2';

type StateListener = (snapshot: SimulationSnapshot) => void;
type EventListener = (events: SimulationEvent[]) => void;

export class SimulationStore {
  private engine: SystemDynamicsEngine;
  private running = false;
  private paused = true;
  private speed = 1;
  private selectedId: SelectableId | null = null;
  private tickAccumSec = 0;
  private stateListeners = new Set<StateListener>();
  private eventListeners = new Set<EventListener>();
  private roundRobinIdx = 0;

  constructor() {
    this.engine = new SystemDynamicsEngine();
    this.loadFromStorage();
  }

  private loadFromStorage(): void {
    try {
      if (typeof window === 'undefined' || !window.localStorage) return;
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as Partial<PersistedEngineState>;
      this.engine.hydrate(parsed);
    } catch {
      // Ignore corrupt storage and use fresh defaults
    }
  }

  private saveToStorage(): void {
    try {
      if (typeof window === 'undefined' || !window.localStorage) return;
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(this.engine.serialize()));
    } catch {
      // Ignore storage quota errors
    }
  }

  public subscribe(listener: StateListener): () => void {
    this.stateListeners.add(listener);
    listener(this.getSnapshot());
    return () => this.stateListeners.delete(listener);
  }

  public onEvents(listener: EventListener): () => void {
    this.eventListeners.add(listener);
    return () => this.eventListeners.delete(listener);
  }

  public getSnapshot(): SimulationSnapshot {
    return this.engine.snapshot(this.running, this.paused, this.speed, this.selectedId);
  }

  public getClockFraction(): number {
    const interval = 4.2 / Math.max(0.25, this.speed);
    return Math.min(1, Math.max(0, this.tickAccumSec / interval));
  }

  private notifyState(persist = true): void {
    if (persist) this.saveToStorage();
    const snap = this.getSnapshot();
    this.stateListeners.forEach((fn) => fn(snap));
  }

  private emitEvents(events: SimulationEvent[]): void {
    if (events.length === 0) return;
    this.eventListeners.forEach((fn) => fn(events));
  }

  public advanceClock(deltaSec: number): void {
    if (!this.running || this.paused) return;
    const interval = 4.2 / Math.max(0.25, this.speed);
    this.tickAccumSec += deltaSec;
    if (this.tickAccumSec >= interval) {
      this.tickAccumSec -= interval;
      const result = this.engine.step();
      this.emitEvents(result.events);
      this.notifyState(true);
    }
  }

  public play(): void {
    this.running = true;
    this.paused = false;
    this.notifyState(false);
  }

  public pause(): void {
    this.paused = true;
    this.notifyState(false);
  }

  public resume(): void {
    this.running = true;
    this.paused = false;
    this.notifyState(false);
  }

  public togglePlayPause(): void {
    if (this.paused || !this.running) this.resume();
    else this.pause();
  }

  public setSpeed(speed: number): void {
    this.speed = Math.min(3, Math.max(0.5, speed));
    this.notifyState(false);
  }

  public reset(): void {
    this.tickAccumSec = 0;
    this.running = false;
    this.paused = true;
    this.selectedId = null;
    this.roundRobinIdx = 0;
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.removeItem(STORAGE_KEY);
      }
    } catch {
      // ignore
    }
    this.engine.reset();
    this.notifyState(true);
  }

  public selectObject(id: SelectableId | null): void {
    this.selectedId = id;
    this.notifyState(false);
  }

  public updateParams(partial: Partial<SimulationParameters>): void {
    this.engine.params = { ...this.engine.params, ...partial };
    this.notifyState(true);
  }

  public addProduct(input: NewProductInput): AddProductResult {
    const res = this.engine.addProduct(input);
    if (res.ok) this.notifyState(true);
    return res;
  }

  public updateProductConfig(
    productId: ProductId,
    config: { canReturn?: boolean; nearExpiryDays?: number }
  ): { ok: boolean; error?: string } {
    const result = this.engine.updateProductConfig(productId, config);
    if (result.ok) this.notifyState(true);
    return result;
  }

  public setWarehouseCapacity(newMax: number): { ok: boolean; error?: string } {
    const res = this.engine.setWarehouseCapacity(newMax);
    if (res.ok) this.notifyState(true);
    return res;
  }

  public addWarehouseRack(): void {
    this.engine.addWarehouseRack();
    this.notifyState(true);
  }

  public scheduleShipmentFromForm(input: InboundReceiptInput): ScheduleResult {
    const res = this.engine.scheduleShipmentFromForm(input);
    if (res.ok) this.notifyState(true);
    return res;
  }

  public recordOutbound(
    productId: ProductId,
    qty: number,
    tanggalWaktu?: string,
    note?: string
  ): OutboundResult {
    if (!CASHIER_PROFILE?.nama.trim()) {
      return { ok: false, error: 'Petugas kasir belum tersedia.', events: [] };
    }
    const res = this.engine.recordOutbound(productId, qty, tanggalWaktu, note, CASHIER_PROFILE.nama);
    if (res.ok) {
      this.emitEvents(res.events);
      this.notifyState(true);
    }
    return res;
  }

  private pickTargetProduct(productId?: ProductId, requireEtalase = false): ProductId {
    if (productId && this.engine.products[productId]) return productId;
    if (this.selectedId && this.selectedId in FIXTURE_TO_DEFAULT_PRODUCT) {
      const def = FIXTURE_TO_DEFAULT_PRODUCT[this.selectedId as FixtureId];
      if (this.engine.products[def]) return def;
    }
    const ids = this.engine.productIds;
    for (let i = 0; i < ids.length; i++) {
      const idx = (this.roundRobinIdx + i) % ids.length;
      const id = ids[idx];
      const p = this.engine.products[id];
      if (p && (!requireEtalase || p.stokEtalase > 0)) {
        this.roundRobinIdx = (idx + 1) % ids.length;
        return id;
      }
    }
    return ids[0];
  }

  public shiftNextShipment() {
    return this.engine.shiftNextShipment();
  }

  public getExpiredTruckManifest(): ExpiredTruckManifestItem[] {
    let remaining = Math.max(0, 100 - this.engine.expiredTruckLoadQty);
    const products = this.engine.productIds
      .map((productId) => this.engine.products[productId])
      .sort((a, b) => a.config.nama.localeCompare(b.config.nama));
    const manifest: ExpiredTruckManifestItem[] = [];
    for (const source of ['expired', 'damaged'] as const) {
      for (const product of products) {
        if (remaining === 0) break;
        const canReturn = product.config.canReturn ?? ['Makanan', 'Minuman'].includes(product.config.kategori);
        if (source === 'expired' && !canReturn) continue;
        const availableQty = source === 'damaged' ? product.stokRusak : product.stokKedaluwarsa;
        if (availableQty <= 0) continue;
        const qty = Math.min(availableQty, remaining);
        manifest.push({
          productId: product.config.id,
          productName: product.config.nama,
          qty,
          canReturn: true,
          source,
        });
        remaining -= qty;
      }
    }
    return manifest;
  }

  public getExpiredWasteManifest(): ExpiredTruckManifestItem[] {
    return this.engine.productIds
      .map((productId) => this.engine.products[productId])
      .filter((product) => {
        const canReturn = product.config.canReturn ?? ['Makanan', 'Minuman'].includes(product.config.kategori);
        return !canReturn && product.stokKedaluwarsa > 0;
      })
      .map((product) => ({
        productId: product.config.id,
        productName: product.config.nama,
        qty: product.stokKedaluwarsa,
        canReturn: false,
      }))
      .sort((a, b) => a.productName.localeCompare(b.productName));
  }

  public commitExpiredTruckLoad(productId: ProductId, qty: number, source: 'expired' | 'damaged' = 'expired') {
    const result = this.engine.commitExpiredTruckLoad(productId, qty, source);
    if (result.ok) {
      this.emitEvents(result.events);
      this.notifyState(true);
    }
    return result;
  }

  public completeExpiredTruckCall(): void {
    this.engine.completeExpiredTruckCall();
    this.notifyState(true);
  }

  public commitExpiredWasteDisposal(productId: ProductId, qty: number) {
    const result = this.engine.commitExpiredWasteDisposal(productId, qty);
    if (result.ok) {
      this.emitEvents(result.events);
      this.notifyState(true);
    }
    return result;
  }

  public getWasteTruckManifest(): WasteTruckManifestItem[] {
    return this.engine.getWasteTruckManifest();
  }

  public getWasteTruckCallActive(): boolean {
    return this.engine.wasteTruckCallActive;
  }

  public commitWasteTruckLoad(manifest: WasteTruckManifestItem[]) {
    const result = this.engine.commitWasteTruckLoad(manifest);
    if (result.ok) {
      this.emitEvents(result.events);
      this.notifyState(true);
    }
    return result;
  }

  public completeWasteTruckCall(): void {
    this.engine.completeWasteTruckCall();
    this.notifyState(true);
  }

  public getQueuedShipmentCount(): number {
    return this.engine.pendingShipments.length;
  }

  public commitReceivedCrate(crate: TruckCratePayload): void {
    const events = this.engine.commitReceivedCrate(crate);
    this.emitEvents(events);
    this.notifyState(true);
  }

  public triggerBarangMasuk(productId?: ProductId, qty?: number): void {
    const id = this.pickTargetProduct(productId, false);
    const amount = qty ?? this.engine.params.defaultDeliveryQty;
    this.engine.scheduleShipment(id, amount, 'Aksi Pengguna');
    this.notifyState(true);
  }

  public triggerRestock(productId?: ProductId, qty?: number): InventoryActionResult {
    let targetId = productId && this.engine.products[productId] ? productId : undefined;
    if (!targetId) {
      let best: ProductId | null = null;
      let bestScore = Infinity;
      for (const id of this.engine.productIds) {
        const p = this.engine.products[id];
        if (p && p.stokEtalase < p.config.maxEtalase) {
          const score = p.stokEtalase === 0 ? -1 : p.stokEtalase / p.config.maxEtalase;
          if (score < bestScore && p.stokGudang > 0) {
            bestScore = score;
            best = id;
          }
        }
      }
      targetId = best ?? this.pickTargetProduct(undefined, false);
    }
    if (!targetId) {
      return { ok: false, error: 'Pilih produk yang akan direstock.', qty: 0, events: [] };
    }
    const amount = qty ?? this.engine.params.defaultRestockQty;
    const result = this.engine.applyRestock(targetId, amount, 'Aksi Pengguna');
    if (result.ok) {
      this.emitEvents(result.events);
      this.notifyState(true);
    }
    return result;
  }

  public triggerRusak(
    productId: ProductId,
    qty: number,
    sourceLocation: StockLocation = 'etalase'
  ): InventoryActionResult {
    const result = this.engine.applyRusak(productId, qty, 'Aksi Pengguna', sourceLocation);
    if (result.ok) {
      this.emitEvents(result.events);
      this.notifyState(true);
    }
    return result;
  }

  public triggerKedaluwarsa(
    productId: ProductId,
    qty: number,
    sourceLocation: StockLocation = 'etalase'
  ): InventoryActionResult {
    const result = this.engine.applyKedaluwarsa(productId, qty, 'Aksi Pengguna', sourceLocation);
    if (result.ok) {
      this.emitEvents(result.events);
      this.notifyState(true);
    }
    return result;
  }

  public stepOnce(): void {
    const result = this.engine.step();
    this.emitEvents(result.events);
    this.notifyState(true);
  }
}
