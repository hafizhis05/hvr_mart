import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import {
  CameraPreset,
  FixtureId,
  SelectableId,
  SimulationSnapshot,
  StaffStatusSnapshot,
  StockStatus,
  ExpiredTruckStatusSnapshot,
  TruckStatusSnapshot,
} from '../types/inventory';
import { buildBuildingAndSite, BuildingEnvironment } from '../models/buildingAndSite';
import { buildAllFixtures, FixtureVisual } from '../models/fixtureModels';
import {
  buildCharacterRig,
  buildDeliveryTruck,
  buildExpiredDeliveryTruck,
  CharacterRig,
} from '../models/actorsAndTruck';
import { disposeProceduralTextures } from '../models/textures';
import { CHECKOUT_LAYOUT, ZONE_CENTERS } from '../models/layoutCoords';
import { FlowArrowSystem } from './flowArrows';
import { AnimationManager } from '../animations/animationManager';
import { SimulationStore } from '../store/simulationStore';
import { buildCheckoutCounter, CheckoutCounterVisual } from '../models/checkoutCounter';
import { CASHIER_PROFILE, CASHIER_ROLE } from '../simulation/staffCatalog';
import { CustomerActivityManager } from './customerActivity';

const CAMERA_PRESETS: Record<CameraPreset, { pos: THREE.Vector3; target: THREE.Vector3 }> = {
  isometrik: {
    pos: new THREE.Vector3(21.0, 20.5, 25.5),
    target: new THREE.Vector3(1.2, 0.8, 0.2),
  },
  atas: {
    pos: new THREE.Vector3(0.8, 36.0, 6.2),
    target: new THREE.Vector3(0.8, 0.2, 0.2),
  },
  depan_truk: {
    pos: new THREE.Vector3(9.5, 11.5, 27.5),
    target: new THREE.Vector3(2.8, 1.0, 1.2),
  },
  interior: {
    pos: new THREE.Vector3(0.4, 13.5, 12.2),
    target: new THREE.Vector3(0.0, 0.6, 0.4),
  },
  gudang: {
    pos: new THREE.Vector3(1.5, 13.0, 4.8),
    target: new THREE.Vector3(0.0, 0.7, -4.6),
  },
  kasir: {
    pos: new THREE.Vector3(4.5, 8.5, 11.5),
    target: new THREE.Vector3(7.65, 0.9, 3.0),
  },
  reset: {
    pos: new THREE.Vector3(21.0, 20.5, 25.5),
    target: new THREE.Vector3(1.2, 0.8, 0.2),
  },
};

export interface ProjectedLabel {
  id: string;
  x: number;
  y: number;
  text: string;
  color: string;
  opacity: number;
}

export class HvrMartScene {
  private container: HTMLElement;
  private store: SimulationStore;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;
  private building: BuildingEnvironment;
  private fixtures: Record<FixtureId, FixtureVisual>;
  private flowArrows: FlowArrowSystem;
  private animator: AnimationManager;
  private checkout: CheckoutCounterVisual;
  private cashierRig: CharacterRig;
  private customerActivity: CustomerActivityManager;
  private checkoutActivityRemaining = 0;
  private readonly checkoutActivityDuration = 1.8;
  private raycaster = new THREE.Raycaster();
  private pointer = new THREE.Vector2();
  private clickables: THREE.Object3D[] = [];
  private isSoftwareGl: boolean;
  private frameId = 0;
  private lastTime = performance.now();
  private camGoalPos: THREE.Vector3 | null = null;
  private camGoalTarget: THREE.Vector3 | null = null;
  private pointerDownPos = { x: 0, y: 0 };
  private _proj = new THREE.Vector3();
  private onLabelsUpdate?: (callouts: ProjectedLabel[], zoneLabels: ProjectedLabel[]) => void;
  private showZoneLabels = true;
  private resizeObserver: ResizeObserver;
  private unsubState: () => void;
  private unsubEvents: () => void;
  private disposed = false;

  constructor(
    container: HTMLElement,
    store: SimulationStore,
    onLabelsUpdate?: (callouts: ProjectedLabel[], zoneLabels: ProjectedLabel[]) => void
  ) {
    this.container = container;
    this.store = store;
    this.onLabelsUpdate = onLabelsUpdate;

    // 1. Software-WebGL guard (reads GPU renderer string, never UA)
    this.isSoftwareGl = (() => {
      const gl = document.createElement('canvas').getContext('webgl2');
      if (!gl) return true;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      const gpu = String(gl.getParameter(param));
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    })();

    // 2. Renderer setup
    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.touchAction = 'none';
    this.container.appendChild(this.renderer.domElement);

    const maxAniso = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());

    // 3. Bright architectural studio sky backdrop & soft matching horizon fog
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xedf3ef);
    this.scene.fog = new THREE.FogExp2(0xedf3ef, 0.0085);

    // Zero-dependency procedural Studio Environment reflection (RoomEnvironment)
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    // 4. Camera & OrbitControls
    const w = Math.max(1, container.clientWidth);
    const h = Math.max(1, container.clientHeight);
    const aspect = w / h;
    this.camera = new THREE.PerspectiveCamera(this.computeResponsiveFov(aspect), aspect, 0.5, 220);
    this.camera.position.copy(CAMERA_PRESETS.isometrik.pos);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.target.copy(CAMERA_PRESETS.isometrik.target);
    this.controls.enableDamping = !this.isSoftwareGl;
    this.controls.dampingFactor = 0.06;
    this.controls.maxPolarAngle = Math.PI / 2 - 0.04;
    this.controls.minDistance = 8;
    this.controls.maxDistance = 58;
    this.controls.update();

    this.controls.addEventListener('start', () => {
      // Cancel preset animation so manual dragging never fights camera
      this.camGoalPos = null;
      this.camGoalTarget = null;
    });

    // 5. Balanced warm/cool 3-point lighting rig (≤ 1 shadow caster for smooth performance)
    const hemi = new THREE.HemisphereLight(0xcbe0f5, 0x7b8673, 0.95);
    this.scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xfff4e0, 1.85);
    sun.position.set(18, 28, 20);
    sun.castShadow = !this.isSoftwareGl;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.near = 4;
    sun.shadow.camera.far = 75;
    sun.shadow.camera.left = -22;
    sun.shadow.camera.right = 22;
    sun.shadow.camera.top = 22;
    sun.shadow.camera.bottom = -22;
    sun.shadow.bias = -0.0005;
    sun.shadow.normalBias = 0.025;
    this.scene.add(sun);

    const fill = new THREE.DirectionalLight(0xc6e2ff, 0.55);
    fill.position.set(-16, 12, -14);
    this.scene.add(fill);

    // 6. Build architectural cutaway site & 8 interior fixtures
    this.building = buildBuildingAndSite(maxAniso);
    this.scene.add(this.building.group);
    this.clickables.push(...this.building.hitboxes);

    this.fixtures = buildAllFixtures(this.isSoftwareGl, maxAniso);
    (Object.keys(this.fixtures) as FixtureId[]).forEach((fid) => {
      const f = this.fixtures[fid];
      this.scene.add(f.group);
      this.clickables.push(f.hitbox);
    });

    // 7. Build independent inbound and expired-stock trucks, four stock-flow staff, and cashier.
    const truck = buildDeliveryTruck(maxAniso);
    this.scene.add(truck.group);
    truck.group.traverse((o) => {
      if (o.userData.selectableId) this.clickables.push(o);
    });
    const expiredTruck = buildExpiredDeliveryTruck(maxAniso);
    this.scene.add(expiredTruck.group);
    expiredTruck.group.traverse((o) => {
      if (o.userData.selectableId) this.clickables.push(o);
    });

    const teamConfigs = [
      // Karyawan 1: Penerimaan Barang (Biru)
      { shirtColor: 0x1d4ed8, vestColor: 0x60a5fa, capColor: 0x1e3a8a, pantsColor: 0x1f2937 },
      // Karyawan 2: Restock Rak (Hijau)
      { shirtColor: 0x15803d, vestColor: 0x4ade80, capColor: 0x166534, pantsColor: 0x1f2937 },
      // Karyawan 3: Cek Kedaluwarsa & Barang Rusak (Oranye)
      { shirtColor: 0xc2410c, vestColor: 0xfb923c, capColor: 0x9a3412, pantsColor: 0x1f2937 },
      // Karyawan 5: Retur & Pemusnahan
      { shirtColor: 0x9a3412, vestColor: 0xf97316, capColor: 0x7c2d12, pantsColor: 0x1f2937 },
    ];
    const staffRigs = teamConfigs.map((cfg) => {
      const rig = buildCharacterRig({ isStaff: true, ...cfg });
      this.scene.add(rig.group);
      return rig;
    });

    this.checkout = buildCheckoutCounter();
    this.scene.add(this.checkout.group);

    const cashier = buildCharacterRig({
      isStaff: true,
      shirtColor: 0x15803d,
      vestColor: 0xf0fdf4,
      capColor: 0x166534,
      pantsColor: 0x334155,
    });
    cashier.group.name = 'checkout_cashier';
    cashier.group.position.set(CHECKOUT_LAYOUT.cashier.x, CHECKOUT_LAYOUT.cashier.y, CHECKOUT_LAYOUT.cashier.z);
    cashier.leftArm.rotation.x = -0.22;
    cashier.rightArm.rotation.x = -0.22;
    this.cashierRig = cashier;
    this.scene.add(cashier.group);

    const customerConfigs = [
      { shirtColor: 0x0f766e, pantsColor: 0x475569, skinColor: 0xf1c27d, hairColor: 0x1e293b },
      { shirtColor: 0x2563eb, pantsColor: 0x334155, skinColor: 0xf5cba7, hairColor: 0x78350f },
      { shirtColor: 0xd97706, pantsColor: 0x475569, skinColor: 0xc68642, hairColor: 0x111827 },
    ];
    const customerRigs = customerConfigs.map((config, index) => {
      const rig = buildCharacterRig({ isStaff: false, ...config });
      rig.group.name = `shopper_${index + 1}`;
      this.scene.add(rig.group);
      return rig;
    });

    this.animator = new AnimationManager(
      truck,
      expiredTruck,
      this.building.dockShutter,
      this.building.destructionPackage,
      staffRigs,
      {
      pullNextShipment: () => this.store.shiftNextShipment(),
      getQueuedShipmentCount: () => this.store.getQueuedShipmentCount(),
      onCrateDelivered: (crate) => this.store.commitReceivedCrate(crate),
      onReceivingCratesChange: (count) => this.building.updateReceivingVisuals(count),
      getExpiredTruckCallActive: () => this.store.getSnapshot().expiredTruckCallActive,
      getExpiredTruckManifest: () => this.store.getExpiredTruckManifest(),
      commitExpiredTruckLoad: (productId, qty) => this.store.commitExpiredTruckLoad(productId, qty),
      completeExpiredTruckCall: () => this.store.completeExpiredTruckCall(),
      }
    );

    // 8. Animated 3D Stock & Flow arrows
    this.flowArrows = new FlowArrowSystem();
    this.scene.add(this.flowArrows.group);

    this.customerActivity = new CustomerActivityManager(customerRigs, (event) => {
      this.checkout.handleEvents([event]);
      this.checkoutActivityRemaining = this.checkoutActivityDuration;
    });

    // 9. Resize handling
    this.renderer.setSize(w, h);
    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.container);

    // 10. Pointer picking / click inspection
    this.renderer.domElement.addEventListener('pointerdown', this.onPointerDown);
    this.renderer.domElement.addEventListener('pointerup', this.onPointerUp);
    this.renderer.domElement.addEventListener('pointermove', this.onPointerMove);
    this.renderer.domElement.addEventListener('webglcontextlost', (e) => e.preventDefault());

    // 11. Connect reactive store
    this.unsubState = this.store.subscribe((snap) => this.syncFromState(snap));
    this.unsubEvents = this.store.onEvents((events) => {
      this.animator.handleEvents(events);
      this.flowArrows.handleEvents(events);
      const cashierName = CASHIER_PROFILE?.nama.trim();
      if (cashierName) {
        this.customerActivity.handleEvents(
          events.filter(
            (event) =>
              event.type === 'BARANG_KELUAR' &&
              event.qty > 0 &&
              event.cashierName === cashierName
          )
        );
      }
    });

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    // Start loop
    this.tick();
  }

  private onPointerDown = (e: PointerEvent): void => {
    this.pointerDownPos.x = e.clientX;
    this.pointerDownPos.y = e.clientY;
  };

  private onPointerUp = (e: PointerEvent): void => {
    // Ignore orbit drag releases
    const dx = e.clientX - this.pointerDownPos.x;
    const dy = e.clientY - this.pointerDownPos.y;
    if (dx * dx + dy * dy > 36) return;

    const hit = this.pickObject(e);
    this.store.selectObject(hit);
  };

  private lastHoverTime = 0;
  private onPointerMove = (e: PointerEvent): void => {
    const now = performance.now();
    if (now - this.lastHoverTime < 80) return;
    this.lastHoverTime = now;
    const hit = this.pickObject(e);
    this.renderer.domElement.style.cursor = hit ? 'pointer' : 'grab';
  };

  private isObjectVisible(obj: THREE.Object3D): boolean {
    let cur: THREE.Object3D | null = obj;
    while (cur) {
      if (!cur.visible) return false;
      cur = cur.parent;
    }
    return true;
  }

  private pickObject(e: PointerEvent): SelectableId | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const hits = this.raycaster.intersectObjects(this.clickables, false);
    for (const hit of hits) {
      if (hit.object.userData.selectableId && this.isObjectVisible(hit.object)) {
        return hit.object.userData.selectableId as SelectableId;
      }
    }
    return null;
  }

  public syncFromState(snap: SimulationSnapshot): void {
    const totalsByFixture: Partial<Record<FixtureId, { cur: number; max: number; anyHabis: boolean; anyMenipis: boolean }>> = {};
    for (const id of snap.productIds) {
      const p = snap.products[id];
      if (!p) continue;
      const fid = p.config.fixtureId;
      const entry = totalsByFixture[fid] ?? { cur: 0, max: 0, anyHabis: false, anyMenipis: false };
      entry.cur += p.stokEtalase;
      entry.max += p.config.maxEtalase;
      if (p.statusEtalase === 'HABIS') entry.anyHabis = true;
      else if (p.statusEtalase === 'MENIPIS') entry.anyMenipis = true;
      totalsByFixture[fid] = entry;
    }

    (Object.keys(this.fixtures) as FixtureId[]).forEach((fid) => {
      const entry = totalsByFixture[fid];
      const fix = this.fixtures[fid];
      if (!fix || !entry) return;
      const ratio = entry.cur / Math.max(1, entry.max);
      const st: StockStatus = entry.cur <= 0 ? 'HABIS' : entry.anyHabis || entry.anyMenipis ? 'MENIPIS' : 'NORMAL';
      fix.updateFill(ratio, st);
    });

    this.building.updateWarehouseBoxes(snap.capacity.usedUnits / Math.max(1, snap.capacity.maxCapacity));
    this.building.updateExtraRacks(snap.capacity.extraRacks);
    this.building.updateQuarantineVisuals(snap.aggregate.stokKedaluwarsa, snap.aggregate.stokRusak);
  }

  public setCameraPreset(preset: CameraPreset): void {
    const p = CAMERA_PRESETS[preset];
    this.camGoalPos = p.pos.clone();
    this.camGoalTarget = p.target.clone();
  }

  public setFlowArrowsVisible(visible: boolean): void {
    this.flowArrows.setVisible(visible);
  }

  public setZoneLabelsVisible(visible: boolean): void {
    this.showZoneLabels = visible;
  }

  public getStaffSnapshots(): StaffStatusSnapshot[] {
    const cashierName = CASHIER_PROFILE?.nama.trim();
    const cashierAvailable = Boolean(cashierName);
    const cashierStatus: StaffStatusSnapshot = {
      ...CASHIER_ROLE,
      nama: cashierName || 'Belum ditetapkan',
      status: cashierAvailable
        ? this.customerActivity.hasPendingTransactions()
          ? 'Sedang bekerja'
          : 'Menunggu'
        : 'Petugas kasir belum tersedia',
      aktivitas: cashierAvailable
        ? this.customerActivity.hasPendingTransactions()
          ? 'Memproses transaksi penjualan pelanggan.'
          : 'Melayani transaksi pelanggan di area checkout.'
        : 'Petugas kasir belum tersedia.',
      lokasi: 'Area Kasir / Checkout',
    };
    return [...this.animator.getStaffSnapshots(), cashierStatus];
  }

  public getTruckSnapshot(): TruckStatusSnapshot {
    return this.animator.getTruckSnapshot();
  }

  public getExpiredTruckSnapshot(): ExpiredTruckStatusSnapshot {
    return this.animator.getExpiredTruckSnapshot();
  }

  private computeResponsiveFov(aspect: number): number {
    if (aspect >= 1.15) return 42;
    if (aspect >= 0.9) return 42 + (1.15 - aspect) * 28;
    return Math.min(68, 49 + (0.9 - aspect) * 38);
  }

  public resetVisuals(): void {
    this.animator.reset();
    this.customerActivity.reset();
    this.checkoutActivityRemaining = 0;
    const p = CAMERA_PRESETS.reset;
    this.camGoalPos = null;
    this.camGoalTarget = null;
    this.camera.position.copy(p.pos);
    this.controls.target.copy(p.target);
    this.controls.update();
    this.flowArrows.reset();
    this.renderer.render(this.scene, this.camera);
  }

  public exportGLB(): Promise<void> {
    return new Promise((resolve, reject) => {
      const exporter = new GLTFExporter();
      exporter.parse(
        this.scene,
        (result) => {
          if (result instanceof ArrayBuffer) {
            const blob = new Blob([result], { type: 'model/gltf-binary' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = 'hvr-mart-stock-flow.glb';
            a.click();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
          }
          resolve();
        },
        (err) => reject(err),
        { binary: true }
      );
    });
  }

  public handleResize(): void {
    if (this.disposed) return;
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    const aspect = w / h;
    this.camera.aspect = aspect;
    this.camera.fov = this.computeResponsiveFov(aspect);
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) return;
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private projectPoint(pos: THREE.Vector3, w: number, h: number): { x: number; y: number; visible: boolean } {
    this._proj.copy(pos).project(this.camera);
    const visible = this._proj.z >= -1 && this._proj.z <= 1;
    return {
      x: ((this._proj.x + 1) / 2) * w,
      y: ((-this._proj.y + 1) / 2) * h,
      visible,
    };
  }

  private tick = (): void => {
    if (this.disposed) return;
    const now = performance.now();
    const delta = Math.min(0.1, Math.max(0.001, (now - this.lastTime) / 1000));
    this.lastTime = now;

    // Advance System Dynamics simulation clock
    this.store.advanceClock(delta);
    const snap = this.store.getSnapshot();

    // Smooth camera preset damping
    if (this.camGoalPos && this.camGoalTarget) {
      const k = 5.5;
      this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, this.camGoalPos.x, k, delta);
      this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, this.camGoalPos.y, k, delta);
      this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, this.camGoalPos.z, k, delta);
      this.controls.target.x = THREE.MathUtils.damp(this.controls.target.x, this.camGoalTarget.x, k, delta);
      this.controls.target.y = THREE.MathUtils.damp(this.controls.target.y, this.camGoalTarget.y, k, delta);
      this.controls.target.z = THREE.MathUtils.damp(this.controls.target.z, this.camGoalTarget.z, k, delta);
      if (this.camera.position.distanceTo(this.camGoalPos) < 0.08) {
        this.camGoalPos = null;
        this.camGoalTarget = null;
      }
    }

    this.controls.update();

    // Keep dock flow aligned with the actual truck state; animate only while the simulation runs.
    if (!snap.paused) {
      this.animator.update(delta, snap.speed);
    }
    this.flowArrows.setTruckState(this.animator.getTruckSnapshot().state);
    this.flowArrows.update(delta, !snap.paused);
    this.customerActivity.update(delta, !snap.paused);
    this.checkout.update(delta);
    this.updateCheckoutActivity(delta);

    this.renderer.render(this.scene, this.camera);

    // Emit projected 3D callouts & optional zone labels
    if (this.onLabelsUpdate) {
      const w = this.container.clientWidth;
      const h = this.container.clientHeight;
      if (w > 0 && h > 0) {
        const callouts: ProjectedLabel[] = [];
        for (const c of this.animator.callouts) {
          const pt = this.projectPoint(c.worldPos, w, h);
          if (pt.visible) {
            callouts.push({
              id: `c_${c.id}`,
              x: pt.x,
              y: pt.y,
              text: c.text,
              color: c.color,
              opacity: Math.min(1, c.life / 0.5),
            });
          }
        }

        const zoneLabels: ProjectedLabel[] = [];
        if (this.showZoneLabels) {
          const zDefs: Array<{ id: string; short: string; color: string; position: { x: number; y: number; z: number } }> = [
            {
              id: 'receiving_dock',
              short: 'Penerimaan Barang',
              color: '#2563eb',
              position: { x: ZONE_CENTERS.receiving_dock.x, y: 2.35, z: ZONE_CENTERS.receiving_dock.z },
            },
            {
              id: 'warehouse_storage',
              short: 'Gudang Normal',
              color: '#15803d',
              position: { x: ZONE_CENTERS.warehouse_storage.x, y: 2.95, z: ZONE_CENTERS.warehouse_storage.z },
            },
            {
              id: 'damaged_zone',
              short: 'Rusak / Salah Kirim',
              color: '#7c3aed',
              position: { x: ZONE_CENTERS.damaged_zone.x, y: 2.65, z: ZONE_CENTERS.damaged_zone.z },
            },
            {
              id: 'expired_zone',
              short: 'Barang Kedaluwarsa',
              color: '#ea580c',
              position: { x: ZONE_CENTERS.expired_zone.x, y: 2.65, z: ZONE_CENTERS.expired_zone.z },
            },
            {
              id: 'checkout_counter',
              short: 'Kasir / Checkout',
              color: '#15803d',
              position: {
                x: CHECKOUT_LAYOUT.counter.x - 0.5,
                y: CHECKOUT_LAYOUT.counter.y + 1.8,
                z: CHECKOUT_LAYOUT.counter.z,
              },
            },
          ];
          for (const z of zDefs) {
            this._proj.set(z.position.x, z.position.y, z.position.z);
            const pt = this.projectPoint(this._proj, w, h);
            if (pt.visible && pt.x > 40 && pt.x < w - 40 && pt.y > 40 && pt.y < h - 40) {
              zoneLabels.push({
                id: z.id,
                x: pt.x,
                y: pt.y,
                text: z.short,
                color: z.color,
                opacity: 0.92,
              });
            }
          }
        }
        this.onLabelsUpdate(callouts, zoneLabels);
      }
    }

    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  private updateCheckoutActivity(delta: number): void {
    if (this.checkoutActivityRemaining <= 0) {
      this.cashierRig.leftArm.rotation.set(-0.22, 0, 0);
      this.cashierRig.rightArm.rotation.set(-0.22, 0, 0);
      this.cashierRig.group.position.y = CHECKOUT_LAYOUT.cashier.y;
      return;
    }

    const elapsed = this.checkoutActivityDuration - this.checkoutActivityRemaining;
    const scanPhase = Math.min(1, elapsed / 0.85);
    const scanMotion = Math.sin(scanPhase * Math.PI);
    const paymentPhase = THREE.MathUtils.clamp((elapsed - 0.85) / 0.55, 0, 1);
    const paymentMotion = Math.sin(paymentPhase * Math.PI);
    this.cashierRig.leftArm.rotation.x = -0.22 - 0.72 * scanMotion;
    this.cashierRig.rightArm.rotation.x = -0.22 - 0.82 * scanMotion - 0.34 * paymentMotion;
    this.cashierRig.rightArm.rotation.z = -0.28 * paymentMotion;
    this.cashierRig.group.position.y = CHECKOUT_LAYOUT.cashier.y + 0.015 * Math.sin(elapsed * Math.PI * 2);
    this.checkoutActivityRemaining = Math.max(0, this.checkoutActivityRemaining - delta);
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);
    this.resizeObserver.disconnect();
    this.unsubState();
    this.unsubEvents();
    this.renderer.domElement.removeEventListener('pointerdown', this.onPointerDown);
    this.renderer.domElement.removeEventListener('pointerup', this.onPointerUp);
    this.renderer.domElement.removeEventListener('pointermove', this.onPointerMove);
    this.controls.dispose();
    this.scene.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const m = obj as THREE.Mesh;
        m.geometry?.dispose();
        if (Array.isArray(m.material)) m.material.forEach((mt) => mt.dispose());
        else m.material?.dispose();
      }
    });
    disposeProceduralTextures();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
