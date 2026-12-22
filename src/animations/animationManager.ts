import * as THREE from 'three';
import {
  FixtureId,
  ExpiredTruckManifestItem,
  ExpiredTruckState,
  ShipmentOrder,
  SimulationEvent,
  StockLocation,
  StaffStatusSnapshot,
  StaffTeam,
  StaffWorkStatus,
  TruckCratePayload,
  TruckDeliveryState,
  TruckStatusSnapshot,
  ExpiredTruckStatusSnapshot,
  WasteTruckManifestItem,
  WasteTruckState,
  WasteTruckStatusSnapshot,
} from '../types/inventory';
import {
  BUILDING,
  DAMAGED_AREA_PICKUP_POINT,
  EXPIRED_ACCESS_DOOR_APPROACH,
  EXPIRED_ACCESS_OUTSIDE_DOOR,
  EXPIRED_ACCESS_TO_CONTAINER_ROUTE,
  EXPIRED_ACCESS_TO_TRUCK_ROUTE,
  EXPIRED_AREA_PICKUP_POINT,
  EXPIRED_AREA_STAFF_HOME,
  EXPIRED_TRUCK_DOCK_YAW,
  EXPIRED_TRUCK_LOADING_POINT,
  EXPIRED_TRUCK_PATH,
  FIXTURE_POSITIONS,
  MAIN_AISLE_Z,
  TRUCK_DOCK_YAW,
  TRUCK_PATH,
  TRUCK_SIDE_LOADING_ANCHOR,
  TRUCK_SIDE_WORKER_STANDOFF,
  WASTE_TRUCK_DOCK_YAW,
  WASTE_TRUCK_PATH,
  ZONE_CENTERS,
} from '../models/layoutCoords';
import { CharacterRig, ExpiredTruckRig, TruckRig } from '../models/actorsAndTruck';

interface WorkerTask {
  type: 'RESTOCK' | 'CEK_EXPIRED' | 'KEDALUWARSA' | 'RUSAK' | 'SALAH_KIRIM';
  priority: number;
  waypoints: THREE.Vector3[];
  currentIdx: number;
  boxColor: number;
  carryStartIdx: number;
  carryEndIdx: number;
  inspectAtIdx?: number;
  inspectTimer?: number;
  putdownAtIdx?: number;
  putdownTimer?: number;
  faceTarget?: THREE.Vector3;
  lokasiKerja: string;
  aktivitasLabel: string;
  label?: string;
  labelPos?: THREE.Vector3;
  labelColor?: string;
}

interface StaffProfile {
  id: number;
  kode: string;
  nama: string;
  tim: StaffTeam;
  timLabel: string;
  peran: string;
  warna: string;
  home: THREE.Vector3;
}

interface StaffActor {
  profile: StaffProfile;
  rig: CharacterRig;
  task: WorkerTask | null;
  status: StaffWorkStatus;
  aktivitas: string;
  lokasi: string;
  walkPhase: number;
  idleCooldown: number;
  patrolCursor: number;
}

export interface FloatingCallout {
  id: number;
  worldPos: THREE.Vector3;
  text: string;
  color: string;
  life: number;
  maxLife: number;
}

// Stock-flow employees; the checkout cashier is managed by HvrMartScene.
export const STAFF_PROFILES: StaffProfile[] = [
  {
    id: 1,
    kode: 'K1',
    nama: 'Budi',
    tim: 'PENERIMAAN',
    timLabel: 'Penerimaan Barang',
    peran: 'Menunggu truk, membongkar kardus satu per satu & membawa ke area penerimaan',
    warna: '#2563eb',
    home: new THREE.Vector3(6.2, BUILDING.floorY, -4.4),
  },
  {
    id: 2,
    kode: 'K2',
    nama: 'Andi',
    tim: 'RESTOCK',
    timLabel: 'Restock Rak',
    peran: 'Mengambil barang dari Gudang Stok Normal & mengisi rak etalase kosong/menipis',
    warna: '#15803d',
    home: new THREE.Vector3(0.4, BUILDING.floorY, -3.7),
  },
  {
    id: 3,
    kode: 'K3',
    nama: 'Sari',
    tim: 'QC',
    timLabel: 'Cek Kedaluwarsa & Rusak',
    peran: 'Memeriksa tanggal kedaluwarsa & kerusakan lalu memisahkan ke rak khusus gudang',
    warna: '#ea580c',
    home: new THREE.Vector3(-3.3, BUILDING.floorY, -3.1),
  },
  {
    id: 5,
    kode: 'K5',
    nama: 'Rina',
    tim: 'RETUR_PEMUSNAHAN',
    timLabel: 'Retur ke Supplier',
    peran: 'Memindahkan produk kedaluwarsa yang dapat diretur ke truk retur.',
    warna: '#c2410c',
    home: new THREE.Vector3(EXPIRED_AREA_STAFF_HOME.x, EXPIRED_AREA_STAFF_HOME.y, EXPIRED_AREA_STAFF_HOME.z),
  },
  {
    id: 6,
    kode: 'K6',
    nama: 'Dewi',
    tim: 'PEMBUANGAN',
    timLabel: 'Pembuangan',
    peran: 'Membawa produk kedaluwarsa yang tidak dapat diretur, merusak kemasan, lalu membuangnya ke tempat sampah.',
    warna: '#7f1d1d',
    home: new THREE.Vector3(-5.5, BUILDING.floorY, -4.85),
  },
];

const FIXTURE_ORDER: FixtureId[] = [
  'chiller_minuman',
  'rak_susu',
  'rak_deterjen',
  'rak_sikat_pasta',
  'freezer_nugget',
  'freezer_eskrim',
  'rak_mie',
  'rak_snack',
];

const _dir = new THREE.Vector3();

function advanceRigAlongPath(
  rig: CharacterRig,
  waypoints: THREE.Vector3[],
  currentIdx: number,
  speed: number,
  delta: number,
  walkPhase: number
): { idx: number; arrived: boolean; phase: number } {
  if (currentIdx >= waypoints.length) {
    rig.leftLeg.rotation.x *= 0.85;
    rig.rightLeg.rotation.x *= 0.85;
    if (!rig.carriedBox.visible) {
      rig.leftArm.rotation.x *= 0.85;
      rig.rightArm.rotation.x *= 0.85;
    }
    return { idx: currentIdx, arrived: true, phase: walkPhase };
  }

  const target = waypoints[currentIdx];
  _dir.subVectors(target, rig.group.position);
  _dir.y = 0;
  const dist = _dir.length();
  const step = speed * delta;

  if (dist <= Math.max(0.08, step)) {
    rig.group.position.copy(target);
    return { idx: currentIdx + 1, arrived: currentIdx + 1 >= waypoints.length, phase: walkPhase };
  }

  _dir.normalize();
  rig.group.position.addScaledVector(_dir, step);
  rig.group.position.y = THREE.MathUtils.lerp(rig.group.position.y, target.y, Math.min(1, delta * 9));
  rig.group.rotation.y = Math.atan2(_dir.x, _dir.z);

  const nextPhase = walkPhase + delta * 10.2;
  const swing = Math.sin(nextPhase) * 0.52;
  rig.leftLeg.rotation.x = swing;
  rig.rightLeg.rotation.x = -swing;

  if (rig.carriedBox.visible) {
    rig.leftArm.rotation.x = -1.08;
    rig.rightArm.rotation.x = -1.08;
    rig.carriedBox.position.set(0, 0.9 + Math.sin(nextPhase * 2) * 0.025, 0.36);
  } else {
    rig.leftArm.rotation.x = -swing * 0.65;
    rig.rightArm.rotation.x = swing * 0.65;
  }

  return { idx: currentIdx, arrived: false, phase: nextPhase };
}

const TRUCK_STATE_LABELS: Record<TruckDeliveryState, string> = {
  WAITING_FOR_TRUCK: 'Menunggu truk',
  TRUCK_ARRIVING: 'Truk sedang menuju toko',
  TRUCK_PARKED: 'TRUK TIBA',
  DOOR_OPENING: 'TRUK TIBA · Pintu dibuka',
  READY_TO_UNLOAD: 'TRUK TIBA · Siap bongkar',
  UNLOADING: 'Sedang bongkar muat',
  UNLOADING_COMPLETED: 'Bongkar muat selesai',
  DOOR_CLOSING: 'Menutup pintu truk',
  TRUCK_DEPARTING: 'Truk meninggalkan toko',
};

const EXPIRED_TRUCK_STATE_LABELS: Record<ExpiredTruckState, string> = {
  WAITING: 'Menunggu panggilan',
  ARRIVING: 'Truk retur sedang datang',
  LOADING: 'Memuat retur',
  DEPARTING: 'Truk retur berangkat',
};

const WASTE_TRUCK_STATE_LABELS: Record<WasteTruckState, string> = {
  WAITING: 'Menunggu',
  ARRIVING: 'Datang',
  LOADING: 'Mengangkut',
  DEPARTING: 'Berangkat',
};

export interface TruckCallbacks {
  pullNextShipment: () => ShipmentOrder | null;
  getQueuedShipmentCount: () => number;
  onCrateDelivered: (crate: TruckCratePayload) => void;
  onReceivingCratesChange?: (count: number) => void;
  getExpiredTruckCallActive: () => boolean;
  getExpiredTruckManifest: () => ExpiredTruckManifestItem[];
  commitExpiredTruckLoad: (
    productId: string,
    qty: number,
    source?: ExpiredTruckManifestItem['source']
  ) => { ok: boolean; qty: number; error?: string };
  completeExpiredTruckCall: () => void;
  getExpiredWasteManifest: () => ExpiredTruckManifestItem[];
  commitExpiredWasteDisposal: (productId: string, qty: number) => { ok: boolean; qty: number; error?: string };
  getWasteTruckCallActive: () => boolean;
  getWasteTruckManifest: () => WasteTruckManifestItem[];
  commitWasteTruckLoad: (manifest: WasteTruckManifestItem[]) => { ok: boolean; qty: number; error?: string };
  completeWasteTruckCall: () => void;
}

export class AnimationManager {
  private truck: TruckRig;
  private expiredTruck: ExpiredTruckRig;
  private wasteTruck: TruckRig;
  private dockShutter: THREE.Mesh;
  private destructionPackage: THREE.Mesh;
  private cb: TruckCallbacks;
  private staff: StaffActor[] = [];
  private restockQueue: WorkerTask[] = [];
  private qcQueue: WorkerTask[] = [];
  public callouts: FloatingCallout[] = [];
  private calloutSeq = 1;

  // STRICT Truck Delivery State Machine
  private truckState: TruckDeliveryState = 'WAITING_FOR_TRUCK';
  private stateTimer = 0;
  private shutterOpen = 0;
  private currentOrder: ShipmentOrder | null = null;
  private cratesInTruck: TruckCratePayload[] = [];
  private cratesDelivered = 0;
  private totalCrates = 0;
  private receivingStackCount = 0;
  private expiredTruckState: ExpiredTruckState = 'WAITING';
  private expiredTruckDoorClosing = false;
  private expiredReturnQty = 0;
  private expiredWorkerPhase:
    | 'waiting'
    | 'to_expired'
    | 'sorting'
    | 'to_truck'
    | 'loading'
    | 'returning' = 'waiting';
  private expiredWorkerTimer = 0;
  private expiredWorkerItem: ExpiredTruckManifestItem | null = null;
  private expiredWorkerWalkPhase = 0;
  private expiredWorkerWaypoints: THREE.Vector3[] = [];
  private expiredWorkerWaypointIndex = 0;
  private wasteTruckState: WasteTruckState = 'WAITING';
  private wasteTruckLoadTimer = 0;
  private wasteTruckLoadCommitted = false;
  private wasteTruckDoorClosing = false;
  private wasteTruckLoadQty = 0;
  private disposalWorkerPhase: 'waiting' | 'to_expired' | 'sorting' | 'to_container' | 'damaging' | 'returning' = 'waiting';
  private disposalWorkerTimer = 0;
  private disposalWorkerItem: ExpiredTruckManifestItem | null = null;
  private disposalWorkerWalkPhase = 0;
  private disposalWorkerWaypoints: THREE.Vector3[] = [];
  private disposalWorkerWaypointIndex = 0;
  private expiredAreaWorker: string | null = null;
  private k2ManualMode = false;

  // Karyawan 1 sub-phase (strictly gated by truckState READY_TO_UNLOAD / UNLOADING!)
  private k1Phase: 'waiting' | 'to_truck' | 'picking' | 'carrying_to_dock' | 'dropping' | 'returning' = 'waiting';
  private k1CarriedCrate: TruckCratePayload | null = null;
  private k1ActionTimer = 0;

  constructor(
    truck: TruckRig,
    expiredTruck: ExpiredTruckRig,
    wasteTruck: TruckRig,
    dockShutter: THREE.Mesh,
    destructionPackage: THREE.Mesh,
    staffRigs: CharacterRig[],
    cb: TruckCallbacks
  ) {
    this.truck = truck;
    this.expiredTruck = expiredTruck;
    this.wasteTruck = wasteTruck;
    this.dockShutter = dockShutter;
    this.destructionPackage = destructionPackage;
    this.cb = cb;

    // Area bongkar muat starts EMPTY before truck arrives!
    this.truck.group.visible = false;
    this.truck.group.position.set(TRUCK_PATH.spawn.x, TRUCK_PATH.spawn.y, TRUCK_PATH.spawn.z);
    this.truck.group.rotation.y = TRUCK_DOCK_YAW;
    this.syncTruckCrateVisuals();
    this.expiredTruck.group.visible = false;
    this.expiredTruck.group.position.set(EXPIRED_TRUCK_PATH.spawn.x, EXPIRED_TRUCK_PATH.spawn.y, EXPIRED_TRUCK_PATH.spawn.z);
    this.expiredTruck.group.rotation.y = EXPIRED_TRUCK_DOCK_YAW;
    this.syncExpiredTruckCargoVisuals();
    this.wasteTruck.group.visible = false;
    this.wasteTruck.group.position.set(WASTE_TRUCK_PATH.spawn.x, WASTE_TRUCK_PATH.spawn.y, WASTE_TRUCK_PATH.spawn.z);
    this.wasteTruck.group.rotation.y = WASTE_TRUCK_DOCK_YAW;
    this.syncWasteTruckCargoVisuals(0);
    this.cb.onReceivingCratesChange?.(this.receivingStackCount);

    STAFF_PROFILES.forEach((profile, idx) => {
      const rig = staffRigs[idx];
      if (!rig) return;
      rig.group.position.copy(profile.home);
      this.staff.push({
        profile,
        rig,
        task: null,
        status: idx === 0 ? 'Menunggu truk' : 'Menunggu tugas',
        aktivitas:
          idx === 0
            ? 'Menunggu kedatangan truk pemasok di area penerimaan'
            : profile.tim === 'RETUR_PEMUSNAHAN'
            ? 'Menunggu panggilan truk retur'
            : profile.tim === 'PEMBUANGAN'
            ? 'Menunggu produk kedaluwarsa yang tidak dapat diretur'
            : 'Standby operasional',
        lokasi:
          idx === 0
            ? 'Area Penerimaan'
            : profile.tim === 'RETUR_PEMUSNAHAN'
            ? 'Gudang Barang Kedaluwarsa'
            : profile.tim === 'PEMBUANGAN'
            ? 'Gudang Barang Kedaluwarsa'
            : idx === 1
            ? 'Gudang Stok Normal'
            : 'Koridor Pemeriksaan',
        walkPhase: idx * 0.6,
        idleCooldown: 0.6 + idx * 0.7,
        patrolCursor: 0,
      });
    });
  }

  private syncTruckCrateVisuals(): void {
    const count = this.cratesInTruck.length;
    this.truck.cargoCrates.forEach((mesh, i) => {
      mesh.visible = i < count;
    });
  }

  private syncExpiredTruckCargoVisuals(): void {
    const returnCrates = Math.min(this.expiredTruck.returnCargoCrates.length, Math.ceil(this.expiredReturnQty / 40));
    this.expiredTruck.returnCargoCrates.forEach((mesh, index) => (mesh.visible = index < returnCrates));
    this.expiredTruck.disposalCargoCrates.forEach((mesh) => (mesh.visible = false));
  }

  private syncWasteTruckCargoVisuals(qty: number): void {
    const count = Math.min(this.wasteTruck.cargoCrates.length, Math.ceil(qty / 40));
    this.wasteTruck.cargoCrates.forEach((mesh, index) => (mesh.visible = index < count));
  }

  public getTruckSnapshot(): TruckStatusSnapshot {
    return {
      state: this.truckState,
      label: TRUCK_STATE_LABELS[this.truckState],
      cratesInTruck: this.cratesInTruck.length,
      cratesDelivered: this.cratesDelivered,
      totalCrates: this.totalCrates,
      queuedShipments: this.cb.getQueuedShipmentCount(),
      currentProductName: this.currentOrder ? this.currentOrder.productName : '-',
      currentCondition: this.currentOrder ? this.currentOrder.condition : null,
    };
  }

  public getExpiredTruckSnapshot(): ExpiredTruckStatusSnapshot {
    return {
      state: this.expiredTruckState,
      label: EXPIRED_TRUCK_STATE_LABELS[this.expiredTruckState],
      returnQty: this.expiredReturnQty,
      disposalQty: 0,
    };
  }

  public getWasteTruckSnapshot(): WasteTruckStatusSnapshot {
    return {
      state: this.wasteTruckState,
      label: WASTE_TRUCK_STATE_LABELS[this.wasteTruckState],
      loadQty: this.wasteTruckLoadQty,
    };
  }

  public getStaffSnapshots(): StaffStatusSnapshot[] {
    return this.staff.map((s) => ({
      id: s.profile.id,
      kode: s.profile.kode,
      nama: s.profile.nama,
      tim: s.profile.tim,
      timLabel: s.profile.timLabel,
      peran: s.profile.peran,
      warna: s.profile.warna,
      status: s.status,
      aktivitas: s.aktivitas,
      lokasi: s.lokasi,
    }));
  }

  public setK2ManualMode(enabled: boolean): void {
    if (this.k2ManualMode === enabled) return;
    this.k2ManualMode = enabled;
    const worker = this.staff[1];
    if (!worker) return;
    worker.rig.group.visible = !enabled;
    if (enabled) {
      worker.status = 'Sedang bekerja';
      worker.aktivitas = 'Dikendalikan pengguna dalam mode orang pertama K2';
      worker.lokasi = 'Area toko / gudang';
    } else {
      worker.status = worker.task ? 'Sedang bekerja' : 'Menunggu tugas';
      worker.aktivitas = worker.task?.aktivitasLabel ?? 'Memantau stok rak kosong/menipis';
      worker.lokasi = worker.task?.lokasiKerja ?? 'Gudang Stok Normal';
    }
  }

  public addCallout(worldPos: THREE.Vector3, text: string, color: string, duration = 2.4): void {
    if (this.callouts.length > 7) this.callouts.shift();
    this.callouts.push({
      id: this.calloutSeq++,
      worldPos: worldPos.clone(),
      text,
      color,
      life: duration,
      maxLife: duration,
    });
  }

  public handleEvents(events: SimulationEvent[]): void {
    for (const ev of events) {
      if ((ev.type === 'RESTOCK_BERHASIL' || ev.type === 'RESTOCK') && ev.fixtureId) {
        if (!this.k2ManualMode && this.restockQueue.length < 8) {
          this.restockQueue.push(this.buildRestockTask(ev.fixtureId, true));
        }
      } else if (ev.type === 'STOK_GUDANG_KURANG' && ev.fixtureId) {
        const fix = FIXTURE_POSITIONS[ev.fixtureId];
        this.addCallout(
          new THREE.Vector3(fix.pos.x, fix.height + 1.0, fix.pos.z),
          'STOK GUDANG KURANG',
          '#dc2626',
          3.0
        );
      } else if (ev.type === 'STOK_HABIS' && ev.fixtureId) {
        const fix = FIXTURE_POSITIONS[ev.fixtureId];
        this.addCallout(
          new THREE.Vector3(fix.pos.x, fix.height + 1.05, fix.pos.z),
          'STOK HABIS',
          '#dc2626',
          3.0
        );
      } else if (ev.type === 'KEDALUWARSA' && ev.fixtureId) {
        if (this.qcQueue.length < 8) {
          this.qcQueue.push(this.buildExpiredRemoveTask(ev.fixtureId, ev.sourceLocation));
        }
      } else if (ev.type === 'BARANG_KELUAR' && ev.fixtureId) {
        const fix = FIXTURE_POSITIONS[ev.fixtureId];
        this.addCallout(
          new THREE.Vector3(fix.pos.x, fix.height + 1.0, fix.pos.z),
          ev.label || 'BARANG KELUAR',
          '#0891b2',
          2.4
        );
      } else if (ev.type === 'SALAH_KIRIM') {
        if (this.qcQueue.length < 8) {
          this.qcQueue.push(this.buildIncomingDamagedTask());
        }
      } else if (ev.type === 'RUSAK' && ev.fixtureId) {
        if (this.qcQueue.length < 8) {
          this.qcQueue.push(
            ev.sourceLocation === 'gudang'
              ? this.buildWarehouseRemovalTask('RUSAK')
              : this.buildShelfDamagedTask(ev.fixtureId)
          );
        }
      }
    }
  }

  private buildRestockTask(fixtureId: FixtureId, urgent = false): WorkerTask {
    const fix = FIXTURE_POSITIONS[fixtureId];
    return {
      type: 'RESTOCK',
      priority: urgent ? 1 : 3,
      boxColor: 0x16a34a,
      carryStartIdx: 1,
      carryEndIdx: 5,
      putdownAtIdx: 5,
      putdownTimer: 0.65,
      faceTarget: new THREE.Vector3(fix.pos.x, BUILDING.floorY, fix.pos.z),
      currentIdx: 0,
      lokasiKerja: `Gudang → ${fixtureId.replace(/_/g, ' ')}`,
      aktivitasLabel: `Mengisi ulang ${fixtureId.replace(/_/g, ' ')}`,
      waypoints: [
        new THREE.Vector3(0.4, BUILDING.floorY, -4.6),
        new THREE.Vector3(0.0, BUILDING.floorY, -3.2),
        new THREE.Vector3(0.0, BUILDING.floorY, -2.2),
        new THREE.Vector3(0.0, BUILDING.floorY, MAIN_AISLE_Z),
        new THREE.Vector3(fix.staffPos.x, BUILDING.floorY, MAIN_AISLE_Z),
        new THREE.Vector3(fix.staffPos.x, BUILDING.floorY, fix.staffPos.z),
        new THREE.Vector3(0.0, BUILDING.floorY, MAIN_AISLE_Z),
        new THREE.Vector3(0.0, BUILDING.floorY, -3.2),
      ],
      label: urgent ? 'RESTOCK BERHASIL' : undefined,
      labelPos: new THREE.Vector3(fix.pos.x, fix.height + 0.9, fix.pos.z),
      labelColor: '#16a34a',
    };
  }

  private buildExpiredRemoveTask(fixtureId: FixtureId, sourceLocation?: StockLocation): WorkerTask {
    if (sourceLocation === 'gudang') return this.buildWarehouseRemovalTask('KEDALUWARSA');
    const fix = FIXTURE_POSITIONS[fixtureId];
    return {
      type: 'KEDALUWARSA',
      priority: 1,
      boxColor: 0xea580c,
      carryStartIdx: 5,
      carryEndIdx: 10,
      inspectAtIdx: 4,
      inspectTimer: 0.95,
      putdownAtIdx: 10,
      putdownTimer: 0.6,
      faceTarget: new THREE.Vector3(fix.pos.x, BUILDING.floorY, fix.pos.z),
      currentIdx: 0,
      lokasiKerja: 'Etalase → BARANG KEDALUWARSA',
      aktivitasLabel: 'Memisahkan produk kedaluwarsa ke rak oranye',
      waypoints: [
        new THREE.Vector3(-0.25, BUILDING.floorY, -2.2),
        new THREE.Vector3(-0.25, BUILDING.floorY, MAIN_AISLE_Z),
        new THREE.Vector3(fix.staffPos.x, BUILDING.floorY, MAIN_AISLE_Z),
        new THREE.Vector3(fix.staffPos.x, BUILDING.floorY, fix.staffPos.z),
        new THREE.Vector3(fix.staffPos.x, BUILDING.floorY, fix.staffPos.z),
        new THREE.Vector3(-0.25, BUILDING.floorY, MAIN_AISLE_Z),
        new THREE.Vector3(-0.25, BUILDING.floorY, -2.35),
        new THREE.Vector3(0.0, BUILDING.floorY, -3.35),
        new THREE.Vector3(-4.95, BUILDING.floorY, -3.35),
        new THREE.Vector3(-4.95, BUILDING.floorY, -5.85),
        new THREE.Vector3(-5.85, BUILDING.floorY, -5.85),
      ],
      label: 'EXPIRED → GUDANG ORANYE',
      labelPos: new THREE.Vector3(ZONE_CENTERS.expired_zone.x, 2.35, ZONE_CENTERS.expired_zone.z),
      labelColor: '#ea580c',
    };
  }

  private buildWarehouseRemovalTask(type: 'KEDALUWARSA' | 'RUSAK'): WorkerTask {
    const isExpired = type === 'KEDALUWARSA';
    const zone = isExpired ? ZONE_CENTERS.expired_zone : ZONE_CENTERS.damaged_zone;
    const color = isExpired ? 0xea580c : 0x7c3aed;
    const zoneName = isExpired ? 'KEDALUWARSA' : 'RUSAK / SALAH KIRIM';
    const x = isExpired ? -5.85 : -5.85;
    const z = isExpired ? -5.85 : -3.15;
    return {
      type,
      priority: 1,
      boxColor: color,
      carryStartIdx: 2,
      carryEndIdx: 4,
      inspectAtIdx: 1,
      inspectTimer: 0.8,
      putdownAtIdx: 4,
      putdownTimer: 0.55,
      faceTarget: new THREE.Vector3(-1.4, BUILDING.floorY, -5.0),
      currentIdx: 0,
      lokasiKerja: `Gudang → Barang ${zoneName}`,
      aktivitasLabel: `Memindahkan barang ${isExpired ? 'kedaluwarsa' : 'rusak'} dari gudang ke area karantina`,
      waypoints: [
        new THREE.Vector3(-2.2, BUILDING.floorY, -3.2),
        new THREE.Vector3(-1.4, BUILDING.floorY, -5.0),
        new THREE.Vector3(-1.4, BUILDING.floorY, -5.0),
        new THREE.Vector3(-3.8, BUILDING.floorY, -4.7),
        new THREE.Vector3(x, BUILDING.floorY, z),
      ],
      label: `${isExpired ? 'EXPIRED' : 'RUSAK'} → KARANTINA`,
      labelPos: new THREE.Vector3(zone.x, 2.35, zone.z),
      labelColor: isExpired ? '#ea580c' : '#7c3aed',
    };
  }

  private buildIncomingDamagedTask(): WorkerTask {
    return {
      type: 'SALAH_KIRIM',
      priority: 1,
      boxColor: 0x7c3aed,
      carryStartIdx: 2,
      carryEndIdx: 5,
      inspectAtIdx: 1,
      inspectTimer: 0.8,
      putdownAtIdx: 5,
      putdownTimer: 0.55,
      faceTarget: new THREE.Vector3(6.4, BUILDING.floorY, -4.4),
      currentIdx: 0,
      lokasiKerja: 'Penerimaan → BARANG RUSAK / SALAH KIRIM',
      aktivitasLabel: 'Memisahkan barang rusak/salah kirim ke rak ungu',
      waypoints: [
        new THREE.Vector3(5.3, BUILDING.floorY, -4.3),
        new THREE.Vector3(5.3, BUILDING.floorY, -4.3),
        new THREE.Vector3(4.5, BUILDING.floorY, -3.2),
        new THREE.Vector3(0.0, BUILDING.floorY, -3.2),
        new THREE.Vector3(-4.85, BUILDING.floorY, -3.2),
        new THREE.Vector3(-5.85, BUILDING.floorY, -3.15),
      ],
      label: 'SALAH KIRIM → UNGU',
      labelPos: new THREE.Vector3(ZONE_CENTERS.damaged_zone.x, 2.35, ZONE_CENTERS.damaged_zone.z),
      labelColor: '#7c3aed',
    };
  }

  private buildShelfDamagedTask(fixtureId: FixtureId): WorkerTask {
    const fix = FIXTURE_POSITIONS[fixtureId];
    return {
      type: 'RUSAK',
      priority: 1,
      boxColor: 0x7c3aed,
      carryStartIdx: 5,
      carryEndIdx: 9,
      inspectAtIdx: 4,
      inspectTimer: 0.85,
      putdownAtIdx: 9,
      putdownTimer: 0.55,
      faceTarget: new THREE.Vector3(fix.pos.x, BUILDING.floorY, fix.pos.z),
      currentIdx: 0,
      lokasiKerja: 'Etalase → BARANG RUSAK / SALAH KIRIM',
      aktivitasLabel: 'Membawa produk rusak kemasan ke rak ungu',
      waypoints: [
        new THREE.Vector3(-0.25, BUILDING.floorY, -2.2),
        new THREE.Vector3(-0.25, BUILDING.floorY, MAIN_AISLE_Z),
        new THREE.Vector3(fix.staffPos.x, BUILDING.floorY, MAIN_AISLE_Z),
        new THREE.Vector3(fix.staffPos.x, BUILDING.floorY, fix.staffPos.z),
        new THREE.Vector3(fix.staffPos.x, BUILDING.floorY, fix.staffPos.z),
        new THREE.Vector3(-0.25, BUILDING.floorY, MAIN_AISLE_Z),
        new THREE.Vector3(-0.25, BUILDING.floorY, -2.35),
        new THREE.Vector3(0.0, BUILDING.floorY, -3.2),
        new THREE.Vector3(-4.85, BUILDING.floorY, -3.2),
        new THREE.Vector3(-5.85, BUILDING.floorY, -3.15),
      ],
      label: 'RUSAK → GUDANG UNGU',
      labelPos: new THREE.Vector3(ZONE_CENTERS.damaged_zone.x, 2.35, ZONE_CENTERS.damaged_zone.z),
      labelColor: '#7c3aed',
    };
  }

  private buildQCInspectTask(fixtureId: FixtureId): WorkerTask {
    const fix = FIXTURE_POSITIONS[fixtureId];
    return {
      type: 'CEK_EXPIRED',
      priority: 4,
      boxColor: 0xea580c,
      carryStartIdx: 99,
      carryEndIdx: 99,
      inspectAtIdx: 3,
      inspectTimer: 1.4,
      faceTarget: new THREE.Vector3(fix.pos.x, BUILDING.floorY, fix.pos.z),
      currentIdx: 0,
      lokasiKerja: `Cek ${fixtureId.replace(/_/g, ' ')}`,
      aktivitasLabel: `Memeriksa tanggal & kondisi kemasan ${fixtureId.replace(/_/g, ' ')}`,
      waypoints: [
        new THREE.Vector3(-0.25, BUILDING.floorY, -2.2),
        new THREE.Vector3(-0.25, BUILDING.floorY, MAIN_AISLE_Z),
        new THREE.Vector3(fix.staffPos.x, BUILDING.floorY, MAIN_AISLE_Z),
        new THREE.Vector3(fix.staffPos.x, BUILDING.floorY, fix.staffPos.z),
        new THREE.Vector3(-0.25, BUILDING.floorY, MAIN_AISLE_Z),
        new THREE.Vector3(-0.25, BUILDING.floorY, -2.6),
      ],
    };
  }

  public update(deltaSec: number, simSpeed = 1): void {
    const dt = Math.min(deltaSec, 0.08) * Math.max(0.6, Math.min(2.2, simSpeed));

    for (let i = this.callouts.length - 1; i >= 0; i--) {
      this.callouts[i].life -= deltaSec;
      this.callouts[i].worldPos.y += deltaSec * 0.22;
      if (this.callouts[i].life <= 0) this.callouts.splice(i, 1);
    }

    // 1. Advance STRICT truck arrival & unloading state machine
    this.updateTruckStateMachine(dt);

    // 2. Update Karyawan 1 (Penerimaan) — STRICTLY gated by truckState!
    this.updateKaryawan1(dt);

    // 3. Update Karyawan 2 (Restock) & Karyawan 3 (Cek Kedaluwarsa & Rusak)
    if (!this.k2ManualMode) this.updateGenericWorker(this.staff[1], this.restockQueue, dt);
    this.updateGenericWorker(this.staff[2], this.qcQueue, dt);

    // Expired-stock trucks and handlers remain separate from inbound operations.
    this.updateExpiredTruckStateMachine(dt);
    this.updateWasteTruckStateMachine(dt);
    this.updateExpiredHandlingWorker(dt);
    this.updateDisposalWorker(dt);
  }

  private updateExpiredTruckStateMachine(dt: number): void {
    const truck = this.expiredTruck;
    const position = truck.group.position;
    const driveSpeed = 7.0;

    switch (this.expiredTruckState) {
      case 'WAITING':
        truck.group.visible = false;
        if (this.cb.getExpiredTruckCallActive()) {
          this.expiredReturnQty = 0;
          this.expiredTruckDoorClosing = false;
          this.syncExpiredTruckCargoVisuals();
          position.set(EXPIRED_TRUCK_PATH.spawn.x, EXPIRED_TRUCK_PATH.spawn.y, EXPIRED_TRUCK_PATH.spawn.z);
          truck.group.rotation.y = EXPIRED_TRUCK_DOCK_YAW;
          truck.sideDoor.position.y = 1.82;
          truck.sideDoor.visible = true;
          truck.group.visible = true;
          this.expiredTruckState = 'ARRIVING';
        }
        break;

      case 'ARRIVING': {
        truck.wheels.forEach((wheel) => (wheel.rotation.x -= dt * 7));
        const remaining = Math.max(0, EXPIRED_TRUCK_PATH.dockStop.z - position.z);
        const travel = Math.min(remaining, driveSpeed * dt);
        position.z += travel;
        if (remaining - travel <= 0.02) {
          position.z = EXPIRED_TRUCK_PATH.dockStop.z;
          this.expiredTruckState = 'LOADING';
          this.addCallout(
            new THREE.Vector3(position.x, 3.4, position.z + 1.6),
            'TRUK RETUR TIBA',
            '#f97316',
            2.8
          );
        }
        break;
      }

      case 'LOADING': {
        const manifestEmpty = this.cb.getExpiredTruckManifest().length === 0;
        const workerReady = this.expiredWorkerPhase === 'waiting' || this.expiredWorkerPhase === 'returning';
        if (this.expiredTruckDoorClosing) {
          if (!manifestEmpty || !workerReady) {
            this.expiredTruckDoorClosing = false;
            break;
          }
          truck.sideDoor.position.y = THREE.MathUtils.damp(truck.sideDoor.position.y, 1.82, 5.5, dt);
          if (truck.sideDoor.position.y <= 1.9) {
            truck.sideDoor.position.y = 1.82;
            truck.group.rotation.y = Math.PI;
            this.expiredTruckDoorClosing = false;
            this.expiredTruckState = 'DEPARTING';
            this.addCallout(
              new THREE.Vector3(position.x, 3.4, position.z + 1.6),
              'MUATAN SELESAI',
              '#f97316',
              2.4
            );
          }
          break;
        }
        truck.sideDoor.position.y = THREE.MathUtils.damp(truck.sideDoor.position.y, 3.3, 5.5, dt);
        const cargoReady = truck.sideDoor.position.y >= 3.15;
        if (cargoReady && manifestEmpty && workerReady) {
          this.expiredTruckDoorClosing = true;
        }
        break;
      }

      case 'DEPARTING':
        truck.wheels.forEach((wheel) => (wheel.rotation.x -= dt * 7));
        position.z = Math.max(EXPIRED_TRUCK_PATH.despawn.z, position.z - driveSpeed * dt);
        if (position.z <= EXPIRED_TRUCK_PATH.despawn.z) {
          truck.group.visible = false;
          this.expiredTruckState = 'WAITING';
          this.expiredTruckDoorClosing = false;
          this.cb.completeExpiredTruckCall();
        }
        break;
    }
  }

  private updateWasteTruckStateMachine(dt: number): void {
    const truck = this.wasteTruck;
    const position = truck.group.position;
    const driveSpeed = 7.0;

    switch (this.wasteTruckState) {
      case 'WAITING':
        truck.group.visible = false;
        if (this.cb.getWasteTruckCallActive()) {
          this.wasteTruckLoadTimer = 0.8;
          this.wasteTruckLoadCommitted = false;
          this.wasteTruckDoorClosing = false;
          this.wasteTruckLoadQty = 0;
          this.syncWasteTruckCargoVisuals(0);
          position.set(WASTE_TRUCK_PATH.spawn.x, WASTE_TRUCK_PATH.spawn.y, WASTE_TRUCK_PATH.spawn.z);
          truck.group.rotation.y = WASTE_TRUCK_DOCK_YAW;
          truck.sideDoor.position.y = 1.82;
          truck.sideDoor.visible = true;
          truck.group.visible = true;
          this.wasteTruckState = 'ARRIVING';
        }
        break;

      case 'ARRIVING': {
        truck.wheels.forEach((wheel) => (wheel.rotation.x -= dt * 7));
        const remaining = Math.max(0, WASTE_TRUCK_PATH.dockStop.z - position.z);
        const travel = Math.min(remaining, driveSpeed * dt);
        position.z += travel;
        if (remaining - travel <= 0.02) {
          position.z = WASTE_TRUCK_PATH.dockStop.z;
          this.wasteTruckState = 'LOADING';
          this.addCallout(new THREE.Vector3(position.x, 3.4, position.z + 1.6), 'TRUK SAMPAH TIBA', '#15803d', 2.8);
        }
        break;
      }

      case 'LOADING':
        if (!this.wasteTruckLoadCommitted) {
          truck.sideDoor.position.y = THREE.MathUtils.damp(truck.sideDoor.position.y, 3.3, 5.5, dt);
          if (truck.sideDoor.position.y >= 3.15) {
            this.wasteTruckLoadTimer -= dt;
            if (this.wasteTruckLoadTimer <= 0) {
              const manifest = this.cb.getWasteTruckManifest();
              if (manifest.length > 0) {
                const result = this.cb.commitWasteTruckLoad(manifest);
                if (!result.ok) {
                  this.addCallout(
                    new THREE.Vector3(position.x, 3.4, position.z + 1.6),
                    'GAGAL MENGANGKUT',
                    '#dc2626',
                    3.5
                  );
                } else {
                  this.wasteTruckLoadQty = result.qty;
                  this.syncWasteTruckCargoVisuals(result.qty);
                  this.addCallout(
                    new THREE.Vector3(position.x, 3.4, position.z + 1.6),
                    `SAMPAH ${result.qty} UNIT DIANGKUT`,
                    '#15803d',
                    2.8
                  );
                }
              }
              this.wasteTruckLoadCommitted = true;
              this.wasteTruckDoorClosing = true;
            }
          }
        } else if (this.wasteTruckDoorClosing) {
          truck.sideDoor.position.y = THREE.MathUtils.damp(truck.sideDoor.position.y, 1.82, 5.5, dt);
          if (truck.sideDoor.position.y <= 1.9) {
            truck.sideDoor.position.y = 1.82;
            truck.group.rotation.y = Math.PI;
            this.wasteTruckDoorClosing = false;
            this.wasteTruckState = 'DEPARTING';
          }
        }
        break;

      case 'DEPARTING':
        truck.wheels.forEach((wheel) => (wheel.rotation.x -= dt * 7));
        position.z = Math.max(WASTE_TRUCK_PATH.despawn.z, position.z - driveSpeed * dt);
        if (position.z <= WASTE_TRUCK_PATH.despawn.z) {
          truck.group.visible = false;
          this.wasteTruckState = 'WAITING';
          this.wasteTruckDoorClosing = false;
          this.cb.completeWasteTruckCall();
        }
        break;
    }
  }

  private setExpiredWorkerPath(waypoints: THREE.Vector3[]): void {
    this.expiredWorkerWaypoints = waypoints;
    this.expiredWorkerWaypointIndex = 0;
  }

  private updateExpiredHandlingWorker(dt: number): void {
    const worker = this.staff.find((staff) => staff.profile.tim === 'RETUR_PEMUSNAHAN');
    if (!worker) return;
    const position = worker.rig.group.position;
    if (this.expiredWorkerPhase === 'waiting') {
      const item = this.cb.getExpiredTruckCallActive()
        ? this.cb.getExpiredTruckManifest()[0]
        : undefined;
      if (!item || (this.expiredAreaWorker && this.expiredAreaWorker !== 'K5')) {
        worker.status = 'Menunggu tugas';
        worker.aktivitas = this.cb.getExpiredTruckCallActive()
          ? 'Menunggu produk retur untuk dimuat'
          : 'Menunggu panggilan truk retur';
        worker.lokasi = 'Gudang Barang Kedaluwarsa';
        advanceRigAlongPath(worker.rig, [worker.profile.home], 0, 2.2, dt, 0);
        return;
      }
      this.expiredAreaWorker = 'K5';
      this.expiredWorkerItem = item;
      worker.rig.carriedTintMat.color.setHex(0x22c55e);
      this.expiredWorkerPhase = 'to_expired';
      this.setExpiredWorkerPath([
        item.source === 'damaged'
          ? new THREE.Vector3(
            DAMAGED_AREA_PICKUP_POINT.x,
            DAMAGED_AREA_PICKUP_POINT.y,
            DAMAGED_AREA_PICKUP_POINT.z
          )
          : new THREE.Vector3(
            EXPIRED_AREA_PICKUP_POINT.x,
            EXPIRED_AREA_PICKUP_POINT.y,
            EXPIRED_AREA_PICKUP_POINT.z
          ),
      ]);
    }

    if (this.expiredWorkerPhase === 'returning') {
      worker.status = 'Sedang bekerja';
      worker.aktivitas = 'Kembali ke area kerja setelah mengantar retur';
      worker.lokasi = 'Akses Servis Kedaluwarsa';
      const returnResult = advanceRigAlongPath(
        worker.rig,
        this.expiredWorkerWaypoints,
        this.expiredWorkerWaypointIndex,
        2.8,
        dt,
        this.expiredWorkerWalkPhase
      );
      this.expiredWorkerWalkPhase = returnResult.phase;
      this.expiredWorkerWaypointIndex = returnResult.idx;
      if (returnResult.arrived) {
        this.expiredWorkerPhase = 'waiting';
        this.expiredWorkerItem = null;
        this.expiredAreaWorker = null;
      }
      return;
    }

    const item = this.expiredWorkerItem;
    if (!item) return;
    const setStatus = (status: StaffWorkStatus, activity: string, location: string) => {
      worker.status = status;
      worker.aktivitas = activity;
      worker.lokasi = location;
    };

    if (this.expiredWorkerPhase === 'sorting') {
      setStatus(
        'Sedang bekerja',
        `Memilih ${item.productName} untuk retur`,
        item.source === 'damaged' ? 'Area Barang Rusak/Salah Kirim' : 'Gudang Barang Kedaluwarsa'
      );
      this.expiredWorkerTimer -= dt;
      if (this.expiredWorkerTimer <= 0) {
        worker.rig.carriedBox.visible = true;
        this.expiredWorkerPhase = 'to_truck';
        this.setExpiredWorkerPath(this.getExpiredTruckRoute(worker.profile.home));
      }
      return;
    }

    if (this.expiredWorkerPhase === 'loading') {
      setStatus('Memuat barang', `Memuat ${item.qty} unit ${item.productName} ke truk retur`, 'Titik Muat Retur');
      if (this.expiredTruckState !== 'LOADING' || this.expiredTruck.sideDoor.position.y < 3.15) return;
      this.expiredWorkerTimer -= dt;
      worker.rig.leftArm.rotation.x = -0.95;
      worker.rig.rightArm.rotation.x = -0.95;
      if (this.expiredWorkerTimer > 0) return;

      const result = this.cb.commitExpiredTruckLoad(item.productId, item.qty, item.source);
      if (!result.ok) {
        this.addCallout(
          position.clone().add(new THREE.Vector3(0, 2.2, 0)),
          result.error || `Gagal memuat ${item.productName}.`,
          '#dc2626',
          3.5
        );
        worker.rig.carriedBox.visible = false;
        this.expiredWorkerPhase = 'returning';
        this.setExpiredWorkerPath(this.getStaffReturnRoute(worker.profile.home));
        return;
      }

      this.expiredReturnQty += result.qty;
      this.syncExpiredTruckCargoVisuals();
      this.addCallout(
        position.clone().add(new THREE.Vector3(0, 2.2, 0)),
        `RETUR ${result.qty} UNIT`,
        '#16a34a',
        2.6
      );
      worker.rig.carriedBox.visible = false;
      this.expiredWorkerPhase = 'returning';
      this.setExpiredWorkerPath(this.getStaffReturnRoute(worker.profile.home));
      return;
    }

    if (this.expiredWorkerPhase === 'to_expired') {
      setStatus(
        'Sedang bekerja',
        `Mengambil ${item.productName} yang dapat diretur`,
        item.source === 'damaged' ? 'Area Barang Rusak/Salah Kirim' : 'Gudang Barang Kedaluwarsa'
      );
    } else if (this.expiredWorkerPhase === 'to_truck') {
      setStatus('Membawa barang', `Membawa ${item.productName} ke truk retur`, 'Titik Muat Retur');
    }

    const result = advanceRigAlongPath(
      worker.rig,
      this.expiredWorkerWaypoints,
      this.expiredWorkerWaypointIndex,
      2.8,
      dt,
      this.expiredWorkerWalkPhase
    );
    this.expiredWorkerWalkPhase = result.phase;
    this.expiredWorkerWaypointIndex = result.idx;
    if (!result.arrived) return;

    if (this.expiredWorkerPhase === 'to_expired') {
      this.expiredWorkerPhase = 'sorting';
      this.expiredWorkerTimer = 0.55;
    } else if (this.expiredWorkerPhase === 'to_truck') {
      this.expiredWorkerPhase = 'loading';
      this.expiredWorkerTimer = 0.8;
    }
  }

  private updateDisposalWorker(dt: number): void {
    const worker = this.staff.find((staff) => staff.profile.tim === 'PEMBUANGAN');
    if (!worker) return;
    const position = worker.rig.group.position;

    if (this.disposalWorkerPhase === 'waiting') {
      const item = this.cb.getExpiredWasteManifest()[0];
      if (!item || (this.expiredAreaWorker && this.expiredAreaWorker !== 'K6')) {
        worker.status = 'Menunggu tugas';
        worker.aktivitas = this.expiredAreaWorker === 'K5'
          ? 'Menunggu K5 menyelesaikan pengambilan di area kedaluwarsa'
          : 'Menunggu produk kedaluwarsa yang tidak dapat diretur';
        worker.lokasi = 'Gudang Barang Kedaluwarsa';
        advanceRigAlongPath(worker.rig, [worker.profile.home], 0, 2.2, dt, 0);
        return;
      }
      this.expiredAreaWorker = 'K6';
      this.disposalWorkerItem = item;
      worker.rig.carriedTintMat.color.setHex(0xef4444);
      this.disposalWorkerPhase = 'to_expired';
      this.setDisposalWorkerPath([
        new THREE.Vector3(EXPIRED_AREA_PICKUP_POINT.x, EXPIRED_AREA_PICKUP_POINT.y, EXPIRED_AREA_PICKUP_POINT.z),
      ]);
    }

    if (this.disposalWorkerPhase === 'returning') {
      worker.status = 'Sedang bekerja';
      worker.aktivitas = 'Kembali ke area kerja setelah membuang barang';
      worker.lokasi = 'Akses Servis Kedaluwarsa';
      const result = advanceRigAlongPath(
        worker.rig,
        this.disposalWorkerWaypoints,
        this.disposalWorkerWaypointIndex,
        2.8,
        dt,
        this.disposalWorkerWalkPhase
      );
      this.disposalWorkerWalkPhase = result.phase;
      this.disposalWorkerWaypointIndex = result.idx;
      if (result.arrived) {
        this.disposalWorkerPhase = 'waiting';
        this.disposalWorkerItem = null;
        this.expiredAreaWorker = null;
      }
      return;
    }

    const item = this.disposalWorkerItem;
    if (!item) return;

    if (this.disposalWorkerPhase === 'sorting') {
      worker.status = 'Sedang bekerja';
      worker.aktivitas = `Memilah ${item.productName} untuk dibuang`;
      worker.lokasi = 'Gudang Barang Kedaluwarsa';
      this.disposalWorkerTimer -= dt;
      if (this.disposalWorkerTimer <= 0) {
        worker.rig.carriedBox.visible = true;
        this.disposalWorkerPhase = 'to_container';
        this.setDisposalWorkerPath(this.getDisposalWorkerRoute(worker.profile.home));
      }
      return;
    }

    if (this.disposalWorkerPhase === 'damaging') {
      worker.status = 'Merusak kemasan';
      worker.aktivitas = `Merusak kemasan ${item.productName} sebelum dibuang`;
      worker.lokasi = 'Tempat Sampah';
      worker.rig.leftArm.rotation.x = -1.25 + Math.sin(this.disposalWorkerTimer * 18) * 0.38;
      worker.rig.rightArm.rotation.x = -1.25 - Math.sin(this.disposalWorkerTimer * 18) * 0.38;
      this.disposalWorkerTimer -= dt;
      if (this.disposalWorkerTimer <= 0) {
        this.destructionPackage.visible = false;
        const result = this.cb.commitExpiredWasteDisposal(item.productId, item.qty);
        if (!result.ok) {
          this.addCallout(
            position.clone().add(new THREE.Vector3(0, 2.2, 0)),
            result.error || `GAGAL MEMBUANG ${item.productName}`,
            '#dc2626',
            3.5
          );
        } else {
          this.addCallout(
            position.clone().add(new THREE.Vector3(0, 2.2, 0)),
            `DIBUANG ${result.qty} UNIT`,
            '#b91c1c',
            2.6
          );
        }
        worker.rig.carriedBox.visible = false;
        this.disposalWorkerPhase = 'returning';
        this.setDisposalWorkerPath(this.getDisposalWorkerReturnRoute(worker.profile.home));
      }
      return;
    }

    if (this.disposalWorkerPhase === 'to_expired') {
      worker.status = 'Sedang bekerja';
      worker.aktivitas = `Mengambil ${item.productName} yang tidak dapat diretur`;
      worker.lokasi = 'Gudang Barang Kedaluwarsa';
    } else if (this.disposalWorkerPhase === 'to_container') {
      worker.status = 'Membawa barang';
      worker.aktivitas = `Membawa ${item.productName} ke tempat sampah`;
      worker.lokasi = 'Tempat Sampah';
    }

    const result = advanceRigAlongPath(
      worker.rig,
      this.disposalWorkerWaypoints,
      this.disposalWorkerWaypointIndex,
      2.8,
      dt,
      this.disposalWorkerWalkPhase
    );
    this.disposalWorkerWalkPhase = result.phase;
    this.disposalWorkerWaypointIndex = result.idx;
    if (!result.arrived) return;

    if (this.disposalWorkerPhase === 'to_expired') {
      this.disposalWorkerPhase = 'sorting';
      this.disposalWorkerTimer = 0.55;
    } else if (this.disposalWorkerPhase === 'to_container') {
      worker.rig.carriedBox.visible = false;
      this.destructionPackage.visible = true;
      this.disposalWorkerPhase = 'damaging';
      this.disposalWorkerTimer = 1.25;
    }
  }

  private setDisposalWorkerPath(waypoints: THREE.Vector3[]): void {
    this.disposalWorkerWaypoints = waypoints;
    this.disposalWorkerWaypointIndex = 0;
  }

  private getStaffExitRoute(home: THREE.Vector3): THREE.Vector3[] {
    if (home.x > EXPIRED_AREA_STAFF_HOME.x + 0.5) {
      return [
        home.clone(),
        new THREE.Vector3(home.x, BUILDING.floorY, -4.3),
        new THREE.Vector3(EXPIRED_ACCESS_DOOR_APPROACH.x, BUILDING.floorY, -4.3),
        new THREE.Vector3(EXPIRED_ACCESS_DOOR_APPROACH.x, BUILDING.floorY, EXPIRED_ACCESS_DOOR_APPROACH.z),
        new THREE.Vector3(EXPIRED_ACCESS_OUTSIDE_DOOR.x, BUILDING.floorY, EXPIRED_ACCESS_OUTSIDE_DOOR.z),
      ];
    }
    return [
      home.clone(),
      new THREE.Vector3(
        EXPIRED_ACCESS_DOOR_APPROACH.x,
        EXPIRED_ACCESS_DOOR_APPROACH.y,
        EXPIRED_ACCESS_DOOR_APPROACH.z
      ),
      new THREE.Vector3(EXPIRED_ACCESS_OUTSIDE_DOOR.x, EXPIRED_ACCESS_OUTSIDE_DOOR.y, EXPIRED_ACCESS_OUTSIDE_DOOR.z),
    ];
  }

  private getExpiredTruckRoute(home: THREE.Vector3): THREE.Vector3[] {
    return [
      ...this.getStaffExitRoute(home),
      ...EXPIRED_ACCESS_TO_TRUCK_ROUTE.map(({ x, y, z }) => new THREE.Vector3(x, y, z)),
    ];
  }

  private getDisposalWorkerRoute(home: THREE.Vector3): THREE.Vector3[] {
    return [
      ...this.getStaffExitRoute(home),
      ...EXPIRED_ACCESS_TO_CONTAINER_ROUTE.map(({ x, y, z }) => new THREE.Vector3(x, y, z)),
    ];
  }

  private getDisposalWorkerReturnRoute(home: THREE.Vector3): THREE.Vector3[] {
    return [
      ...EXPIRED_ACCESS_TO_CONTAINER_ROUTE.slice().reverse().map(({ x, y, z }) => new THREE.Vector3(x, y, z)),
      new THREE.Vector3(EXPIRED_ACCESS_OUTSIDE_DOOR.x, BUILDING.floorY, EXPIRED_ACCESS_OUTSIDE_DOOR.z),
      new THREE.Vector3(EXPIRED_ACCESS_DOOR_APPROACH.x, BUILDING.floorY, EXPIRED_ACCESS_DOOR_APPROACH.z),
      new THREE.Vector3(EXPIRED_ACCESS_DOOR_APPROACH.x, BUILDING.floorY, -4.3),
      new THREE.Vector3(home.x, BUILDING.floorY, -4.3),
      home.clone(),
    ];
  }

  private getStaffReturnRoute(home: THREE.Vector3): THREE.Vector3[] {
    return [
      new THREE.Vector3(EXPIRED_TRUCK_LOADING_POINT.x, EXPIRED_TRUCK_LOADING_POINT.y, EXPIRED_TRUCK_LOADING_POINT.z),
      new THREE.Vector3(EXPIRED_ACCESS_TO_TRUCK_ROUTE[0].x, BUILDING.floorY, EXPIRED_ACCESS_TO_TRUCK_ROUTE[0].z),
      new THREE.Vector3(EXPIRED_ACCESS_OUTSIDE_DOOR.x, EXPIRED_ACCESS_OUTSIDE_DOOR.y, EXPIRED_ACCESS_OUTSIDE_DOOR.z),
      new THREE.Vector3(
        EXPIRED_ACCESS_DOOR_APPROACH.x,
        EXPIRED_ACCESS_DOOR_APPROACH.y,
        EXPIRED_ACCESS_DOOR_APPROACH.z
      ),
      home.clone(),
    ];
  }

  private updateTruckStateMachine(dt: number): void {
    const tPos = this.truck.group.position;
    const driveSpeed = 7.4;
    let targetShutter = 0;

    switch (this.truckState) {
      case 'WAITING_FOR_TRUCK': {
        this.truck.group.visible = false;
        this.truck.rearDoor.position.y = 1.72;
        this.truck.sideDoor.position.y = 1.82;
        this.truck.sideDoor.visible = true;
        targetShutter = 0;
        // ONLY pull next shipment when dock is completely empty & previous cycle ended
        const next = this.cb.pullNextShipment();
        if (next && next.crates.length > 0) {
          this.currentOrder = next;
          this.cratesInTruck = next.crates.slice();
          this.totalCrates = this.cratesInTruck.length;
          this.cratesDelivered = 0;
          this.syncTruckCrateVisuals();
          tPos.set(TRUCK_PATH.spawn.x, TRUCK_PATH.spawn.y, TRUCK_PATH.spawn.z);
          this.truck.group.rotation.y = TRUCK_DOCK_YAW;
          this.truck.group.visible = true;
          this.truckState = 'TRUCK_ARRIVING';
        }
        break;
      }

      case 'TRUCK_ARRIVING': {
        targetShutter = 0;
        this.truck.wheels.forEach((w) => (w.rotation.x -= dt * 7));
        const remaining = Math.max(0, tPos.z - TRUCK_PATH.dockStop.z);
        const brakingSpeed = Math.sqrt(2 * 7.5 * remaining);
        const travel = Math.min(remaining, Math.min(driveSpeed, brakingSpeed) * dt);
        tPos.z -= travel;
        if (remaining - travel <= 0.02) {
          tPos.z = TRUCK_PATH.dockStop.z;
          // Truck completely stopped!
          this.truckState = 'TRUCK_PARKED';
          this.stateTimer = 1.15;
          this.addCallout(
            new THREE.Vector3(TRUCK_PATH.dockStop.x, 3.6, TRUCK_PATH.dockStop.z + 1.5),
            'TRUK TIBA',
            '#2563eb',
            2.6
          );
        }
        break;
      }

      case 'TRUCK_PARKED': {
        targetShutter = 0.35;
        this.stateTimer -= dt;
        if (this.stateTimer <= 0) {
          this.truckState = 'DOOR_OPENING';
        }
        break;
      }

      case 'DOOR_OPENING': {
        targetShutter = 1;
        this.truck.sideDoor.position.y = THREE.MathUtils.damp(this.truck.sideDoor.position.y, 3.3, 4.5, dt);
        if (this.truck.sideDoor.position.y >= 3.18 && this.shutterOpen >= 0.88) {
          this.truck.sideDoor.position.y = 3.3;
          this.truck.sideDoor.visible = false;
          if (this.cratesInTruck.length > 0) {
            this.truckState = 'READY_TO_UNLOAD';
          } else {
            this.truckState = 'UNLOADING_COMPLETED';
          }
        }
        break;
      }

      case 'READY_TO_UNLOAD': {
        targetShutter = 1;
        // Wait for Karyawan 1 to start unloading from the truck side.
        break;
      }

      case 'UNLOADING': {
        targetShutter = 1;
        // Stays in UNLOADING until all crates removed from truck AND placed down in receiving area
        break;
      }

      case 'UNLOADING_COMPLETED': {
        targetShutter = 1;
        // Confirm zero crates left in truck AND Karyawan 1 has cleared doorway back to waiting position
        if (this.cratesInTruck.length === 0 && !this.k1CarriedCrate && this.k1Phase === 'waiting') {
          this.stateTimer -= dt;
          if (this.stateTimer <= 0) {
            this.truckState = 'DOOR_CLOSING';
          }
        }
        break;
      }

      case 'DOOR_CLOSING': {
        targetShutter = 0;
        if (!this.truck.sideDoor.visible) {
          this.truck.sideDoor.position.y = 3.3;
          this.truck.sideDoor.visible = true;
        }
        this.truck.sideDoor.position.y = THREE.MathUtils.damp(this.truck.sideDoor.position.y, 1.82, 5.5, dt);
        if (this.truck.sideDoor.position.y <= 1.84 && this.shutterOpen <= 0.14) {
          this.truck.sideDoor.position.y = 1.82;
          this.truckState = 'TRUCK_DEPARTING';
        }
        break;
      }

      case 'TRUCK_DEPARTING': {
        targetShutter = 0;
        this.truck.wheels.forEach((w) => (w.rotation.x -= dt * 7));
        tPos.z = Math.max(TRUCK_PATH.despawn.z, tPos.z - driveSpeed * dt);
        if (tPos.z <= TRUCK_PATH.despawn.z) {
          this.truck.group.visible = false;
          this.currentOrder = null;
          this.cratesDelivered = 0;
          this.totalCrates = 0;
          this.truckState = 'WAITING_FOR_TRUCK';
        }
        break;
      }
    }

    this.shutterOpen = THREE.MathUtils.damp(this.shutterOpen, targetShutter, 5, dt);
    this.dockShutter.position.y = BUILDING.floorY + 1.25 + this.shutterOpen * 1.55;
    this.dockShutter.scale.y = Math.max(0.18, 1 - this.shutterOpen * 0.78);
  }

  private updateKaryawan1(dt: number): void {
    const s = this.staff[0];
    if (!s) return;

    const sideStandPoint = new THREE.Vector3(
      TRUCK_SIDE_LOADING_ANCHOR.x + TRUCK_SIDE_WORKER_STANDOFF,
      BUILDING.floorY,
      TRUCK_SIDE_LOADING_ANCHOR.z
    )
      .applyAxisAngle(new THREE.Vector3(0, 1, 0), TRUCK_DOCK_YAW)
      .add(new THREE.Vector3(TRUCK_PATH.dockStop.x, TRUCK_PATH.dockStop.y, TRUCK_PATH.dockStop.z));
    const shutterIn = new THREE.Vector3(8.5, BUILDING.floorY, -4.2);
    const dropSpot = new THREE.Vector3(6.4, BUILDING.floorY, -4.4);

    // HARD RULE: Karyawan 1 NEVER walks to truck or picks a crate unless state is READY_TO_UNLOAD or UNLOADING!
    const canUnload = this.truckState === 'READY_TO_UNLOAD' || this.truckState === 'UNLOADING';

    if (this.k1Phase === 'waiting') {
      s.rig.carriedBox.visible = false;
      advanceRigAlongPath(s.rig, [s.profile.home], 0, 2.5, dt, s.walkPhase);
      if (canUnload && this.cratesInTruck.length > 0) {
        this.truckState = 'UNLOADING';
        this.k1Phase = 'to_truck';
        s.status = 'Sedang bekerja';
        s.aktivitas = 'Berjalan menuju sisi bongkar truk';
        s.lokasi = 'Gudang → Dermaga Truk';
      } else {
        s.status = 'Menunggu truk';
        s.aktivitas =
          this.truckState === 'TRUCK_ARRIVING'
            ? 'Menunggu truk berhenti di area bongkar muat'
            : this.truckState === 'TRUCK_PARKED' || this.truckState === 'DOOR_OPENING'
            ? 'Menunggu akses samping truk terbuka'
            : this.truckState === 'UNLOADING_COMPLETED' || this.truckState === 'DOOR_CLOSING'
            ? 'Bongkar muat selesai, menunggu akses truk ditutup'
            : this.truckState === 'TRUCK_DEPARTING'
            ? 'Menunggu truk meninggalkan area toko'
            : 'Menunggu jadwal kedatangan truk pemasok';
        s.lokasi = 'Area Penerimaan';
      }
      return;
    }

    if (this.k1Phase === 'to_truck') {
      if (!canUnload || this.cratesInTruck.length === 0) {
        this.k1Phase = 'returning';
        return;
      }
      s.status = 'Sedang bekerja';
      s.aktivitas = 'Berjalan mengambil kardus dari sisi truk';
      s.lokasi = 'Dermaga Truk';
      const targetList = s.rig.group.position.x < 8.4 ? [shutterIn, sideStandPoint] : [sideStandPoint];
      const res = advanceRigAlongPath(s.rig, targetList, 0, 2.85, dt, s.walkPhase);
      s.walkPhase = res.phase;
      if (res.arrived) {
        this.k1Phase = 'picking';
        this.k1ActionTimer = 0.55;
      }
      return;
    }

    if (this.k1Phase === 'picking') {
      s.status = 'Sedang bekerja';
      s.aktivitas = 'Mengambil & mengangkat kardus dari sisi truk';
      s.lokasi = 'Sisi Truk';
      s.rig.group.rotation.y = Math.PI / 2;
      this.k1ActionTimer -= dt;
      if (!this.k1CarriedCrate && this.cratesInTruck.length > 0 && this.k1ActionTimer <= 0.3) {
        // Strictly pop ONE crate out of the truck once!
        this.k1CarriedCrate = this.cratesInTruck.shift()!;
        this.syncTruckCrateVisuals();
        const tint = this.k1CarriedCrate.condition === 'NORMAL' ? 0x3b82f6 : 0x7c3aed;
        s.rig.carriedTintMat.color.setHex(tint);
        s.rig.carriedBox.visible = true;
      }
      const p = 1 - Math.max(0, this.k1ActionTimer / 0.55);
      s.rig.leftArm.rotation.x = -0.75 - p * 0.35;
      s.rig.rightArm.rotation.x = -0.75 - p * 0.35;
      s.rig.carriedBox.position.y = 0.62 + p * 0.28;
      if (this.k1ActionTimer <= 0) {
        if (this.k1CarriedCrate) {
          this.k1Phase = 'carrying_to_dock';
        } else {
          this.k1Phase = 'returning';
        }
      }
      return;
    }

    if (this.k1Phase === 'carrying_to_dock') {
      const pname = this.k1CarriedCrate?.productName || 'barang';
      s.status = 'Membawa barang';
      s.aktivitas = `Membawa kardus ${pname} ke Area Penerimaan`;
      s.lokasi = 'Dermaga Truk → Penerimaan';
      const targetList = s.rig.group.position.x > 8.6 ? [shutterIn, dropSpot] : [dropSpot];
      const res = advanceRigAlongPath(s.rig, targetList, 0, 2.75, dt, s.walkPhase);
      s.walkPhase = res.phase;
      if (res.arrived) {
        this.k1Phase = 'dropping';
        this.k1ActionTimer = 0.5;
      }
      return;
    }

    if (this.k1Phase === 'dropping') {
      const pname = this.k1CarriedCrate?.productName || 'barang';
      s.status = 'Menyelesaikan tugas';
      s.aktivitas = `Meletakkan kardus ${pname} & memproses kondisi`;
      s.lokasi = 'Area Penerimaan Barang';
      this.k1ActionTimer -= dt;
      const p = 1 - Math.max(0, this.k1ActionTimer / 0.5);
      s.rig.leftArm.rotation.x = -0.9;
      s.rig.rightArm.rotation.x = -0.9;
      s.rig.carriedBox.position.y = Math.max(0.54, 0.9 - p * 0.36);
      if (this.k1ActionTimer <= 0) {
        s.rig.carriedBox.visible = false;
        if (this.k1CarriedCrate) {
          const delivered = this.k1CarriedCrate;
          this.k1CarriedCrate = null;
          this.cratesDelivered += 1;
          this.receivingStackCount = Math.min(6, this.receivingStackCount + 1);
          this.cb.onReceivingCratesChange?.(this.receivingStackCount);
          // COMMIT stock to SystemDynamics ONLY NOW after crate is physically unloaded & inspected!
          this.cb.onCrateDelivered(delivered);
        }
        if (this.cratesInTruck.length > 0) {
          this.k1Phase = 'to_truck';
        } else {
          this.k1Phase = 'returning';
        }
      }
      return;
    }

    if (this.k1Phase === 'returning') {
      s.rig.carriedBox.visible = false;
      s.status = 'Menyelesaikan tugas';
      s.aktivitas = 'Kembali ke posisi tunggu penerimaan';
      s.lokasi = 'Area Penerimaan';
      const res = advanceRigAlongPath(s.rig, [s.profile.home], 0, 2.75, dt, s.walkPhase);
      s.walkPhase = res.phase;
      if (res.arrived) {
        this.k1Phase = 'waiting';
        if (this.truckState === 'UNLOADING' && this.cratesInTruck.length === 0) {
          this.truckState = 'UNLOADING_COMPLETED';
          this.stateTimer = 0.65;
        }
      }
    }
  }

  private updateGenericWorker(s: StaffActor | undefined, queue: WorkerTask[], dt: number): void {
    if (!s) return;

    if (s.task && s.task.priority >= 4 && queue.length > 0 && queue[0].priority <= 2) {
      s.rig.carriedBox.visible = false;
      s.rig.inspectProp.visible = false;
      s.task = null;
    }

    if (!s.task) {
      if (queue.length > 0) {
        s.task = queue.shift()!;
        s.rig.carriedTintMat.color.setHex(s.task.boxColor);
      } else {
        s.idleCooldown -= dt;
        if (s.idleCooldown <= 0 && s.profile.tim === 'QC') {
          const fid = FIXTURE_ORDER[s.patrolCursor % FIXTURE_ORDER.length];
          s.patrolCursor += 1;
          s.task = this.buildQCInspectTask(fid);
          s.rig.carriedTintMat.color.setHex(s.task.boxColor);
          s.idleCooldown = 1.4;
        } else {
          s.status = 'Menunggu tugas';
          s.aktivitas = s.profile.tim === 'RESTOCK' ? 'Memantau stok rak kosong/menipis' : 'Standby pemeriksaan barang';
          s.lokasi = s.profile.tim === 'RESTOCK' ? 'Gudang Stok Normal' : 'Koridor Pemeriksaan';
          advanceRigAlongPath(s.rig, [s.profile.home], 0, 2.2, dt, s.walkPhase);
          return;
        }
      }
    }

    const task = s.task;
    if (!task) return;
    s.lokasi = task.lokasiKerja;
    s.aktivitas = task.aktivitasLabel;

    if (
      task.inspectAtIdx !== undefined &&
      task.inspectTimer !== undefined &&
      task.currentIdx === task.inspectAtIdx + 1 &&
      task.inspectTimer > 0
    ) {
      task.inspectTimer -= dt;
      s.status = 'Memeriksa produk';
      s.rig.inspectProp.visible = true;
      if (task.faceTarget) {
        const dx = task.faceTarget.x - s.rig.group.position.x;
        const dz = task.faceTarget.z - s.rig.group.position.z;
        s.rig.group.rotation.y = Math.atan2(dx, dz);
      }
      s.rig.rightArm.rotation.x = -1.18 + Math.sin(performance.now() * 0.006) * 0.08;
      s.rig.leftArm.rotation.x = -0.45;
      if (task.inspectTimer <= 0) s.rig.inspectProp.visible = false;
      return;
    }

    if (
      task.putdownAtIdx !== undefined &&
      task.putdownTimer !== undefined &&
      task.currentIdx >= task.putdownAtIdx &&
      task.putdownTimer > 0
    ) {
      task.putdownTimer -= dt;
      s.status = 'Menyelesaikan tugas';
      if (task.faceTarget) {
        const dx = task.faceTarget.x - s.rig.group.position.x;
        const dz = task.faceTarget.z - s.rig.group.position.z;
        s.rig.group.rotation.y = Math.atan2(dx, dz);
      }
      s.rig.leftArm.rotation.x = -0.85;
      s.rig.rightArm.rotation.x = -0.85;
      if (task.putdownTimer <= 0) {
        s.rig.carriedBox.visible = false;
        if (task.label && task.labelPos) {
          this.addCallout(task.labelPos, task.label, task.labelColor ?? '#16a34a', 2.2);
        }
      }
      return;
    }

    s.rig.inspectProp.visible = false;
    const res = advanceRigAlongPath(s.rig, task.waypoints, task.currentIdx, 3.0, dt, s.walkPhase);
    s.walkPhase = res.phase;
    if (res.idx !== task.currentIdx) {
      task.currentIdx = res.idx;
      if (task.currentIdx === task.carryStartIdx) s.rig.carriedBox.visible = true;
      if (task.currentIdx === task.carryEndIdx && task.putdownAtIdx === undefined) {
        s.rig.carriedBox.visible = false;
        if (task.label && task.labelPos) {
          this.addCallout(task.labelPos, task.label, task.labelColor ?? '#16a34a', 2.2);
        }
      }
    }
    s.status = s.rig.carriedBox.visible ? 'Membawa barang' : 'Sedang bekerja';

    if (res.arrived) {
      s.rig.carriedBox.visible = false;
      s.rig.inspectProp.visible = false;
      s.task = null;
    }
  }

  public reset(): void {
    this.k2ManualMode = false;
    this.restockQueue = [];
    this.qcQueue = [];
    this.callouts = [];
    this.truckState = 'WAITING_FOR_TRUCK';
    this.stateTimer = 0;
    this.shutterOpen = 0;
    this.currentOrder = null;
    this.cratesInTruck = [];
    this.cratesDelivered = 0;
    this.totalCrates = 0;
    this.receivingStackCount = 0;
    this.k1Phase = 'waiting';
    this.k1CarriedCrate = null;
    this.k1ActionTimer = 0;
    this.expiredTruckState = 'WAITING';
    this.expiredTruckDoorClosing = false;
    this.expiredReturnQty = 0;
    this.expiredWorkerPhase = 'waiting';
    this.expiredWorkerTimer = 0;
    this.expiredWorkerItem = null;
    this.expiredWorkerWalkPhase = 0;
    this.expiredWorkerWaypoints = [];
    this.expiredWorkerWaypointIndex = 0;
    this.wasteTruckState = 'WAITING';
    this.wasteTruckLoadTimer = 0;
    this.wasteTruckLoadCommitted = false;
    this.wasteTruckDoorClosing = false;
    this.wasteTruckLoadQty = 0;
    this.disposalWorkerPhase = 'waiting';
    this.disposalWorkerTimer = 0;
    this.disposalWorkerItem = null;
    this.disposalWorkerWalkPhase = 0;
    this.disposalWorkerWaypoints = [];
    this.disposalWorkerWaypointIndex = 0;
    this.expiredAreaWorker = null;
    this.destructionPackage.visible = false;

    this.truck.group.visible = false;
    this.truck.group.position.set(TRUCK_PATH.spawn.x, TRUCK_PATH.spawn.y, TRUCK_PATH.spawn.z);
    this.truck.group.rotation.y = Math.PI;
    this.truck.rearDoor.position.y = 1.72;
    this.truck.sideDoor.position.y = 1.82;
    this.truck.sideDoor.visible = true;
    this.truck.rearDoor.scale.y = 1;
    this.dockShutter.position.y = BUILDING.floorY + 1.25;
    this.dockShutter.scale.y = 1;
    this.syncTruckCrateVisuals();
    this.cb.onReceivingCratesChange?.(0);

    this.expiredTruck.group.visible = false;
    this.expiredTruck.group.position.set(
      EXPIRED_TRUCK_PATH.spawn.x,
      EXPIRED_TRUCK_PATH.spawn.y,
      EXPIRED_TRUCK_PATH.spawn.z
    );
    this.expiredTruck.group.rotation.y = EXPIRED_TRUCK_DOCK_YAW;
    this.expiredTruck.sideDoor.position.y = 1.82;
    this.expiredTruck.sideDoor.visible = true;
    this.syncExpiredTruckCargoVisuals();

    this.wasteTruck.group.visible = false;
    this.wasteTruck.group.position.set(
      WASTE_TRUCK_PATH.spawn.x,
      WASTE_TRUCK_PATH.spawn.y,
      WASTE_TRUCK_PATH.spawn.z
    );
    this.wasteTruck.group.rotation.y = WASTE_TRUCK_DOCK_YAW;
    this.wasteTruck.sideDoor.position.y = 1.82;
    this.wasteTruck.sideDoor.visible = true;
    this.syncWasteTruckCargoVisuals(0);

    this.staff.forEach((s, i) => {
      s.task = null;
      s.walkPhase = 0;
      s.patrolCursor = 0;
      s.status = i === 0 ? 'Menunggu truk' : 'Menunggu tugas';
      s.aktivitas = i === 0 ? 'Menunggu jadwal kedatangan truk pemasok' : 'Standby operasional';
      s.lokasi =
        s.profile.tim === 'PENERIMAAN'
          ? 'Area Penerimaan'
          : s.profile.tim === 'RESTOCK'
          ? 'Gudang Stok Normal'
          : s.profile.tim === 'RETUR_PEMUSNAHAN'
          ? 'Gudang Barang Kedaluwarsa'
          : s.profile.tim === 'PEMBUANGAN'
          ? 'Gudang Barang Kedaluwarsa'
          : 'Koridor Pemeriksaan';
      if (s.profile.tim === 'RETUR_PEMUSNAHAN') {
        s.aktivitas = 'Menunggu panggilan truk retur';
      } else if (s.profile.tim === 'PEMBUANGAN') {
        s.aktivitas = 'Menunggu produk kedaluwarsa yang tidak dapat diretur';
      }
      s.idleCooldown = 0.6 + i * 0.7;
      s.rig.group.position.copy(s.profile.home);
      s.rig.group.visible = true;
      s.rig.group.rotation.set(0, 0, 0);
      s.rig.leftLeg.rotation.x = 0;
      s.rig.rightLeg.rotation.x = 0;
      s.rig.leftArm.rotation.x = 0;
      s.rig.rightArm.rotation.x = 0;
      s.rig.carriedBox.position.y = 0.62;
      s.rig.carriedBox.visible = false;
      s.rig.inspectProp.visible = false;
    });
  }
}
