import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import {
  CameraPreset,
  FixtureId,
  ProductId,
  SelectableId,
  SimulationSnapshot,
  StaffStatusSnapshot,
  StockStatus,
  ExpiredTruckStatusSnapshot,
  TruckStatusSnapshot,
  WasteTruckStatusSnapshot,
} from '../types/inventory';
import { buildBuildingAndSite, BuildingEnvironment } from '../models/buildingAndSite';
import { buildAllFixtures, FixtureVisual } from '../models/fixtureModels';
import {
  buildCharacterRig,
  buildDeliveryTruck,
  buildExpiredDeliveryTruck,
  buildWasteTruck,
  CharacterRig,
} from '../models/actorsAndTruck';
import { disposeProceduralTextures } from '../models/textures';
import {
  BUILDING,
  CHECKOUT_LAYOUT,
  DESTRUCTION_CONTAINER_STAFF_POINT,
  EXPIRED_TRUCK_LOADING_POINT,
  FIXTURE_POSITIONS,
  FRONT_AISLE_Z,
  MAIN_AISLE_Z,
  ZONE_CENTERS,
} from '../models/layoutCoords';
import { FlowArrowSystem } from './flowArrows';
import { AnimationManager } from '../animations/animationManager';
import { SimulationStore } from '../store/simulationStore';
import { buildCheckoutCounter, CheckoutCounterVisual } from '../models/checkoutCounter';
import { CASHIER_PROFILE, CASHIER_ROLE } from '../simulation/staffCatalog';
import { CustomerActivityManager, getAvailableCustomerProduct } from './customerActivity';

type CameraMode = 'orbit' | 'freecam' | 'k2';
type GraphicsQuality = 'low' | 'normal';
type K2Action = 'restock' | 'expiry' | 'damaged' | 'receive' | 'return' | 'disposal';

const SKY_KEYFRAMES = [
  { hour: 0, color: new THREE.Color(0x152139) },
  { hour: 5, color: new THREE.Color(0x26374d) },
  { hour: 6.5, color: new THREE.Color(0xc58b76) },
  { hour: 8, color: new THREE.Color(0xe5ecec) },
  { hour: 16.5, color: new THREE.Color(0xe9eee9) },
  { hour: 19, color: new THREE.Color(0xc77b67) },
  { hour: 21, color: new THREE.Color(0x1d2b45) },
  { hour: 24, color: new THREE.Color(0x152139) },
];

const DAYLIGHT_KEYFRAMES = [
  { hour: 0, value: 0.06 },
  { hour: 5, value: 0.06 },
  { hour: 7.5, value: 0.76 },
  { hour: 11.5, value: 1 },
  { hour: 16.5, value: 0.9 },
  { hour: 20.5, value: 0.06 },
  { hour: 24, value: 0.06 },
];
const WORLD_UP = new THREE.Vector3(0, 1, 0);
const K2_FIXTURE_COLLIDERS = Object.values(FIXTURE_POSITIONS);
const K2_FIXTURE_ENTRIES = Object.entries(FIXTURE_POSITIONS) as Array<[FixtureId, (typeof FIXTURE_POSITIONS)[FixtureId]]>;
const K2_RACKS = [{ x: -3.2, z: -5.95 }, { x: -0.1, z: -5.95 }, { x: 3.0, z: -5.95 }];
const K2_TREES: Array<[number, number, number]> = [
  [-12.2, 6.8, 1.05], [-12.5, -2.5, 1.15], [-11.8, -9.8, 0.95],
  [17.2, 7.5, 1.1], [17.4, -3.5, 1.05], [17.0, -11.5, 0.92],
];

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
  private currentSnapshot: SimulationSnapshot;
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
  private hemisphereLight: THREE.HemisphereLight;
  private sunLight: THREE.DirectionalLight;
  private fillLight: THREE.DirectionalLight;
  private nightPointLights: THREE.PointLight[] = [];
  private streetLampBulbs: THREE.Mesh[] = [];
  private skyColor = new THREE.Color();
  private mode: CameraMode = 'orbit';
  private graphicsQuality: GraphicsQuality = 'normal';
  private k2Action: K2Action = 'restock';
  private k2Overlay: HTMLDivElement | null = null;
  private freecamHint: HTMLDivElement | null = null;
  private k2Status: HTMLElement | null = null;
  private k2MessageRemaining = 0;
  private keysDown = new Set<string>();
  private _move = new THREE.Vector3();
  private _forward = new THREE.Vector3();
  private _right = new THREE.Vector3();
  private pointerLookActive = false;
  private lastLookPointer = { x: 0, y: 0 };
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
  private onKeyDown = (event: KeyboardEvent): void => {
    if (this.mode === 'orbit') return;
    if (event.code === 'Escape') {
      this.exitCameraMode();
      return;
    }
    if ((event.target as HTMLElement | null)?.closest('input, select, textarea, button')) return;
    if (this.mode === 'k2' && event.code === 'KeyE') {
      event.preventDefault();
      this.interactAsK2();
      return;
    }
    const movementKeys = this.mode === 'freecam'
      ? ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE', 'ShiftLeft', 'ShiftRight']
      : ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ShiftLeft', 'ShiftRight'];
    if (movementKeys.includes(event.code)) {
      this.keysDown.add(event.code);
      event.preventDefault();
    }
  };
  private onKeyUp = (event: KeyboardEvent): void => {
    this.keysDown.delete(event.code);
  };
  private onWebglContextLost = (event: Event): void => event.preventDefault();

  constructor(
    container: HTMLElement,
    store: SimulationStore,
    onLabelsUpdate?: (callouts: ProjectedLabel[], zoneLabels: ProjectedLabel[]) => void
  ) {
    this.container = container;
    this.store = store;
    this.currentSnapshot = store.getSnapshot();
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
    this.hemisphereLight = new THREE.HemisphereLight(0xcbe0f5, 0x7b8673, 0.95);
    this.scene.add(this.hemisphereLight);

    this.sunLight = new THREE.DirectionalLight(0xfff4e0, 1.85);
    this.sunLight.position.set(18, 28, 20);
    this.sunLight.castShadow = !this.isSoftwareGl;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 4;
    this.sunLight.shadow.camera.far = 75;
    this.sunLight.shadow.camera.left = -22;
    this.sunLight.shadow.camera.right = 22;
    this.sunLight.shadow.camera.top = 22;
    this.sunLight.shadow.camera.bottom = -22;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.025;
    this.scene.add(this.sunLight);

    this.fillLight = new THREE.DirectionalLight(0xc6e2ff, 0.55);
    this.fillLight.position.set(-16, 12, -14);
    this.scene.add(this.fillLight);
    this.addNightLighting();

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

    // 7. Build independent inbound, return and waste trucks, five stock-flow staff, and cashier.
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
    const wasteTruck = buildWasteTruck(maxAniso);
    this.scene.add(wasteTruck.group);
    wasteTruck.group.traverse((o) => {
      if (o.userData.selectableId) this.clickables.push(o);
    });

    const teamConfigs = [
      // Karyawan 1: Penerimaan Barang (Biru)
      { shirtColor: 0x1d4ed8, vestColor: 0x60a5fa, capColor: 0x1e3a8a, pantsColor: 0x1f2937 },
      // Karyawan 2: Restock Rak (Hijau)
      { shirtColor: 0x15803d, vestColor: 0x4ade80, capColor: 0x166534, pantsColor: 0x1f2937 },
      // Karyawan 3: Cek Kedaluwarsa & Barang Rusak (Oranye)
      { shirtColor: 0xc2410c, vestColor: 0xfb923c, capColor: 0x9a3412, pantsColor: 0x1f2937 },
      // Karyawan 5: Retur
      { shirtColor: 0x9a3412, vestColor: 0xf97316, capColor: 0x7c2d12, pantsColor: 0x1f2937 },
      // Karyawan 6: Pembuangan
      { shirtColor: 0x7f1d1d, vestColor: 0xfca5a5, capColor: 0x991b1b, pantsColor: 0x1f2937 },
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
      { shirtColor: 0x7c3aed, pantsColor: 0x1e293b, skinColor: 0xe0ac69, hairColor: 0x27272a },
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
      wasteTruck,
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
      commitExpiredTruckLoad: (productId, qty, source) =>
        this.store.commitExpiredTruckLoad(productId, qty, source),
      completeExpiredTruckCall: () => this.store.completeExpiredTruckCall(),
      getExpiredWasteManifest: () => this.store.getExpiredWasteManifest(),
      commitExpiredWasteDisposal: (productId, qty) => this.store.commitExpiredWasteDisposal(productId, qty),
      getWasteTruckCallActive: () => this.store.getWasteTruckCallActive(),
      getWasteTruckManifest: () => this.store.getWasteTruckManifest(),
      commitWasteTruckLoad: (manifest) => this.store.commitWasteTruckLoad(manifest),
      completeWasteTruckCall: () => this.store.completeWasteTruckCall(),
      }
    );

    // 8. Animated 3D Stock & Flow arrows
    this.flowArrows = new FlowArrowSystem();
    this.scene.add(this.flowArrows.group);

    this.customerActivity = new CustomerActivityManager(customerRigs, this.building.customerVehicles, {
      getAvailableProduct: (fixtureIds) => getAvailableCustomerProduct(this.currentSnapshot, fixtureIds),
      confirmPayment: (productId) => {
        const result = this.store.recordOutbound(productId, 1, undefined, 'Penjualan pelanggan otomatis');
        return result.ok;
      },
    });
    this.createK2Overlay();

    // 9. Resize handling
    this.renderer.setSize(w, h);
    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.container);

    // 10. Pointer picking / click inspection
    this.renderer.domElement.addEventListener('pointerdown', this.onPointerDown);
    this.renderer.domElement.addEventListener('pointerup', this.onPointerUp);
    this.renderer.domElement.addEventListener('pointermove', this.onPointerMove);
    this.renderer.domElement.addEventListener('webglcontextlost', this.onWebglContextLost);
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);

    // 11. Connect reactive store
    this.unsubState = this.store.subscribe((snap) => this.syncFromState(snap));
    this.unsubEvents = this.store.onEvents((events) => {
      this.animator.handleEvents(events);
      this.flowArrows.handleEvents(events);
      this.checkout.handleEvents(events);
      if (events.some((event) => event.type === 'BARANG_KELUAR' && event.qty > 0)) {
        this.checkoutActivityRemaining = this.checkoutActivityDuration;
      }
    });

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    // Start loop
    this.tick();
  }

  private onPointerDown = (e: PointerEvent): void => {
    if (this.mode !== 'orbit') {
      this.pointerLookActive = true;
      this.lastLookPointer.x = e.clientX;
      this.lastLookPointer.y = e.clientY;
      this.renderer.domElement.setPointerCapture(e.pointerId);
      return;
    }
    this.pointerDownPos.x = e.clientX;
    this.pointerDownPos.y = e.clientY;
  };

  private onPointerUp = (e: PointerEvent): void => {
    if (this.mode !== 'orbit') {
      this.pointerLookActive = false;
      return;
    }
    // Ignore orbit drag releases
    const dx = e.clientX - this.pointerDownPos.x;
    const dy = e.clientY - this.pointerDownPos.y;
    if (dx * dx + dy * dy > 36) return;

    const hit = this.pickObject(e);
    this.store.selectObject(hit);
  };

  private lastHoverTime = 0;
  private onPointerMove = (e: PointerEvent): void => {
    if (this.mode !== 'orbit') {
      if (this.pointerLookActive) {
        const dx = e.clientX - this.lastLookPointer.x;
        const dy = e.clientY - this.lastLookPointer.y;
        this.lastLookPointer.x = e.clientX;
        this.lastLookPointer.y = e.clientY;
        this.camera.rotation.order = 'YXZ';
        this.camera.rotation.y -= dx * 0.0025;
        this.camera.rotation.x = THREE.MathUtils.clamp(
          this.camera.rotation.x - dy * 0.0025,
          -Math.PI / 2 + 0.03,
          Math.PI / 2 - 0.03
        );
      }
      return;
    }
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
    this.currentSnapshot = snap;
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
    if (this.mode !== 'orbit') this.exitCameraMode();
    const p = CAMERA_PRESETS[preset];
    this.camGoalPos = p.pos.clone();
    this.camGoalTarget = p.target.clone();
  }

  public toggleFreecam(): void {
    if (this.mode === 'freecam') {
      this.exitCameraMode();
      return;
    }
    this.enterCameraMode('freecam');
  }

  public toggleK2Mode(): void {
    if (this.mode === 'k2') {
      this.exitCameraMode();
      return;
    }
    this.enterCameraMode('k2');
  }

  public setGraphicsQuality(quality: GraphicsQuality): void {
    this.graphicsQuality = quality;
    const pixelRatio = quality === 'low' ? 1 : Math.min(window.devicePixelRatio, 2);
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : pixelRatio);
    this.renderer.shadowMap.enabled = quality === 'normal' && !this.isSoftwareGl;
    this.sunLight.castShadow = this.renderer.shadowMap.enabled;
    const shadowResolution = quality === 'low' ? 1024 : 2048;
    this.sunLight.shadow.mapSize.set(shadowResolution, shadowResolution);
    this.sunLight.shadow.needsUpdate = true;
    this.handleResize();
  }

  private enterCameraMode(mode: Exclude<CameraMode, 'orbit'>): void {
    if (this.mode !== 'orbit') this.exitCameraMode();
    this.mode = mode;
    this.controls.enabled = false;
    this.camGoalPos = null;
    this.camGoalTarget = null;
    if (mode === 'k2') {
      this.camera.position.set(0.4, BUILDING.floorY + 1.65, -3.7);
      this.camera.lookAt(0.4, BUILDING.floorY + 1.65, 0.3);
      this.animator.setK2ManualMode(true);
      this.k2Overlay?.classList.remove('hidden');
      this.freecamHint?.classList.add('hidden');
      this.k2MessageRemaining = 0;
      if (this.k2Status) this.k2Status.textContent = 'WASD bergerak · E berinteraksi · Esc keluar';
    } else {
      this.camera.position.set(0, 2.15, 14.4);
      this.camera.lookAt(0, 1.2, 0);
      this.k2Overlay?.classList.add('hidden');
      this.freecamHint?.classList.remove('hidden');
    }
    this.keysDown.clear();
    this.setCameraModeButtonState();
  }

  private exitCameraMode(): void {
    if (this.mode === 'orbit') return;
    const previousMode = this.mode;
    this.mode = 'orbit';
    this.keysDown.clear();
    this.controls.enabled = true;
    if (previousMode === 'k2') {
      this.animator.setK2ManualMode(false);
      this.k2Overlay?.classList.add('hidden');
    }
    this.freecamHint?.classList.add('hidden');
    this.pointerLookActive = false;
    this.camera.getWorldDirection(this._forward);
    this.controls.target.copy(this.camera.position).addScaledVector(this._forward, 8);
    this.controls.update();
    this.setCameraModeButtonState();
  }

  private setCameraModeButtonState(): void {
    const toolbar = this.container.parentElement;
    toolbar?.querySelector('[data-cam="freecam"]')?.classList.toggle('active', this.mode === 'freecam');
    toolbar?.querySelector('[data-cam="k2"]')?.classList.toggle('active', this.mode === 'k2');
  }

  private createK2Overlay(): void {
    const wrapper = this.container.parentElement;
    if (!wrapper) return;
    const overlay = document.createElement('div');
    overlay.className = 'k2-mode-overlay hidden';
    overlay.innerHTML = `
      <strong>Mode K2 · Sudut Pandang Orang Pertama</strong>
      <label>Tindakan
        <select aria-label="Pilih tindakan K2">
          <option value="restock">Restock</option>
          <option value="expiry">Cek kedaluwarsa</option>
          <option value="damaged">Pisahkan barang rusak</option>
          <option value="receive">Menerima barang</option>
          <option value="return">Retur</option>
          <option value="disposal">Pembuangan</option>
        </select>
      </label>
      <button type="button" class="k2-interact-button">Interaksi (E)</button>
      <span class="k2-mode-status" aria-live="polite">WASD bergerak · E berinteraksi · Esc keluar</span>
      <div class="k2-touch-controls" aria-label="Kontrol sentuh K2">
        <button type="button" data-move="KeyW" aria-label="Maju">▲</button>
        <button type="button" data-move="KeyA" aria-label="Kiri">◀</button>
        <button type="button" data-move="KeyS" aria-label="Mundur">▼</button>
        <button type="button" data-move="KeyD" aria-label="Kanan">▶</button>
      </div>
    `;
    wrapper.appendChild(overlay);
    this.k2Overlay = overlay;
    this.k2Status = overlay.querySelector('.k2-mode-status');
    const freecamHint = document.createElement('div');
    freecamHint.className = 'freecam-mode-hint hidden';
    freecamHint.textContent = 'WASD bergerak · Tarik mouse untuk melihat · Q/E turun/naik · Shift mempercepat · Esc keluar';
    wrapper.appendChild(freecamHint);
    this.freecamHint = freecamHint;
    const select = overlay.querySelector('select');
    select?.addEventListener('change', () => {
      this.k2Action = (select as HTMLSelectElement).value as K2Action;
    });
    overlay.querySelector('.k2-interact-button')?.addEventListener('click', () => this.interactAsK2());
    overlay.querySelectorAll<HTMLButtonElement>('[data-move]').forEach((button) => {
      const code = button.dataset.move;
      if (!code) return;
      const start = (event: PointerEvent) => {
        event.preventDefault();
        this.keysDown.add(code);
      };
      const stop = (event: PointerEvent) => {
        event.preventDefault();
        this.keysDown.delete(code);
      };
      button.addEventListener('pointerdown', start);
      button.addEventListener('pointerup', stop);
      button.addEventListener('pointercancel', stop);
      button.addEventListener('pointerleave', stop);
    });
  }

  private addNightLighting(): void {
    const interiorPositions: Array<[number, number, number]> = [
      [-4.3, 3.1, 0.7],
      [4.1, 3.0, 0.5],
    ];
    interiorPositions.forEach(([x, y, z]) => {
      const light = new THREE.PointLight(0xffe6bc, 0, 17, 2);
      light.position.set(x, y, z);
      this.scene.add(light);
      this.nightPointLights.push(light);
    });

    const poleGeometry = new THREE.CylinderGeometry(0.055, 0.085, 3.4, 8);
    const poleMaterial = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.7, metalness: 0.4 });
    const bulbGeometry = new THREE.SphereGeometry(0.14, 8, 6);
    const bulbMaterial = new THREE.MeshStandardMaterial({
      color: 0xfff1b3,
      emissive: 0xffc857,
      emissiveIntensity: 0.05,
      roughness: 0.45,
    });
    [-10.4, 10.4].forEach((x) => {
      const pole = new THREE.Mesh(poleGeometry, poleMaterial);
      pole.position.set(x, 1.7, 7.0);
      pole.castShadow = false;
      this.scene.add(pole);
      const bulb = new THREE.Mesh(bulbGeometry, bulbMaterial);
      bulb.position.set(x, 3.45, 7.0);
      this.scene.add(bulb);
      this.streetLampBulbs.push(bulb);
      const light = new THREE.PointLight(0xffe8b0, 0, 22, 2);
      light.position.copy(bulb.position);
      this.scene.add(light);
      this.nightPointLights.push(light);
    });
  }

  private updateTimeOfDay(snapshot: SimulationSnapshot): void {
    const hour = (snapshot.jam + this.store.getClockFraction()) % 24;
    let skyIndex = SKY_KEYFRAMES.length - 2;
    for (let i = 0; i < SKY_KEYFRAMES.length - 1; i++) {
      if (hour >= SKY_KEYFRAMES[i].hour && hour <= SKY_KEYFRAMES[i + 1].hour) {
        skyIndex = i;
        break;
      }
    }
    const skyStart = SKY_KEYFRAMES[skyIndex];
    const skyEnd = SKY_KEYFRAMES[skyIndex + 1];
    const skyT = THREE.MathUtils.clamp((hour - skyStart.hour) / (skyEnd.hour - skyStart.hour), 0, 1);
    const smoothSkyT = skyT * skyT * (3 - 2 * skyT);
    this.skyColor.copy(skyStart.color).lerp(skyEnd.color, smoothSkyT);
    (this.scene.background as THREE.Color).copy(this.skyColor);
    if (this.scene.fog instanceof THREE.FogExp2) this.scene.fog.color.copy(this.skyColor);

    let dayIndex = DAYLIGHT_KEYFRAMES.length - 2;
    for (let i = 0; i < DAYLIGHT_KEYFRAMES.length - 1; i++) {
      if (hour >= DAYLIGHT_KEYFRAMES[i].hour && hour <= DAYLIGHT_KEYFRAMES[i + 1].hour) {
        dayIndex = i;
        break;
      }
    }
    const dayStart = DAYLIGHT_KEYFRAMES[dayIndex];
    const dayEnd = DAYLIGHT_KEYFRAMES[dayIndex + 1];
    const dayT = THREE.MathUtils.clamp((hour - dayStart.hour) / (dayEnd.hour - dayStart.hour), 0, 1);
    const smoothDayT = dayT * dayT * (3 - 2 * dayT);
    const daylight = THREE.MathUtils.lerp(dayStart.value, dayEnd.value, smoothDayT);
    const night = 1 - daylight;

    this.hemisphereLight.intensity = 0.28 + daylight * 0.67;
    this.sunLight.intensity = 0.07 + daylight * 1.78;
    this.sunLight.position.set(Math.cos((hour - 12) * Math.PI / 12) * 26, 5 + daylight * 30, 18);
    this.sunLight.castShadow = daylight > 0.16 && this.renderer.shadowMap.enabled;
    this.fillLight.intensity = 0.18 + daylight * 0.36;
    this.renderer.toneMappingExposure = 0.82 + daylight * 0.24;
    const lampIntensity = night * 2.1;
    this.nightPointLights.forEach((light) => (light.intensity = lampIntensity));
    this.streetLampBulbs.forEach((bulb) => {
      const material = bulb.material as THREE.MeshStandardMaterial;
      material.emissiveIntensity = 0.05 + night * 1.7;
    });
    this.customerActivity?.setNightLighting(night > 0.48);
  }

  private updateCameraMovement(delta: number, snapshot: SimulationSnapshot): void {
    if (this.mode === 'orbit') return;
    if (this.mode === 'k2' && (!snapshot.running || snapshot.paused)) {
      this.keysDown.clear();
      return;
    }
    if (this.mode === 'k2' && this.k2MessageRemaining > 0) {
      this.k2MessageRemaining = Math.max(0, this.k2MessageRemaining - delta * snapshot.speed);
    }
    const forward = Number(this.keysDown.has('KeyW')) - Number(this.keysDown.has('KeyS'));
    const strafe = Number(this.keysDown.has('KeyD')) - Number(this.keysDown.has('KeyA'));
    const vertical = this.mode === 'freecam'
      ? Number(this.keysDown.has('KeyE')) - Number(this.keysDown.has('KeyQ'))
      : 0;
    if (forward === 0 && strafe === 0 && vertical === 0) {
      if (this.mode === 'k2') this.updateK2Prompt();
      return;
    }

    const fast = this.keysDown.has('ShiftLeft') || this.keysDown.has('ShiftRight');
    const moveSpeed = this.mode === 'freecam' ? (fast ? 18 : 6) : (fast ? 5 : 2.8);
    this._move.set(0, 0, 0);
    this.camera.getWorldDirection(this._forward);
    this._forward.y = 0;
    this._forward.normalize();
    this._right.crossVectors(this._forward, WORLD_UP).normalize();
    this._move.addScaledVector(this._forward, forward).addScaledVector(this._right, strafe);
    if (this._move.lengthSq() > 0) this._move.normalize().multiplyScalar(moveSpeed * delta);
    if (this.mode === 'k2') {
      this.moveK2WithCollision(this._move.x, this._move.z);
      this.updateK2Prompt();
    } else {
      this.camera.position.add(this._move);
      this.camera.position.y += vertical * moveSpeed * delta;
    }
  }

  private moveK2WithCollision(dx: number, dz: number): void {
    const radius = 0.32;
    const current = this.camera.position;
    if (!this.isK2PositionBlocked(current.x + dx, current.z, radius)) current.x += dx;
    if (!this.isK2PositionBlocked(current.x, current.z + dz, radius)) current.z += dz;
    current.y = BUILDING.floorY + 1.65;
  }

  private isK2PositionBlocked(x: number, z: number, radius: number): boolean {
    if (x < -16.8 || x > 16.8 || z < -14.8 || z > 24.7) return true;
    const inside = x > BUILDING.minX + radius && x < BUILDING.maxX - radius &&
      z > BUILDING.minZ + radius && z < BUILDING.maxZ - radius;
    if (inside) {
      if (x < BUILDING.minX + 0.5 &&
          (z < -4.5 - 0.75 - radius || z > -4.5 + 0.75 + radius)) return true;
      if (z > BUILDING.maxZ - 0.45 && Math.abs(x) > BUILDING.corridorHalfWidth - 0.08) return true;
      if (z < BUILDING.partitionZ + 0.16 && z > BUILDING.partitionZ - 0.16 &&
          Math.abs(x) > BUILDING.corridorHalfWidth - 0.08) return true;
      if (x > BUILDING.maxX - 0.45) return true;
      for (const fixture of K2_FIXTURE_COLLIDERS) {
        if (Math.abs(x - fixture.pos.x) < fixture.width / 2 + radius &&
            Math.abs(z - fixture.pos.z) < fixture.depth / 2 + radius) return true;
      }
      for (const rack of K2_RACKS) {
        if (Math.abs(x - rack.x) < 1.375 + radius && Math.abs(z - rack.z) < 0.525 + radius) return true;
      }
      if (z < BUILDING.minZ + 0.45) return true;
    } else {
      const throughWestDoor = x <= BUILDING.minX + 0.35 && z >= -5.25 && z <= -3.75;
      const throughFrontDoor = z >= BUILDING.maxZ - 0.35 && z <= BUILDING.maxZ + 0.35 &&
        Math.abs(x) <= BUILDING.corridorHalfWidth - 0.08;
      if (x > BUILDING.minX - 0.35 && x < BUILDING.minX + 0.35 && !throughWestDoor) return true;
      if (x > BUILDING.maxX - 0.35 && x < BUILDING.maxX + 0.35) return true;
      if (z > BUILDING.maxZ - 0.35 && z < BUILDING.maxZ + 0.35 && !throughFrontDoor) return true;
      if (z > BUILDING.minZ - 0.35 && z < BUILDING.minZ + 0.35) return true;
      if (x > BUILDING.maxX - 0.2 && z < BUILDING.maxZ + 2.0) return true;
      if (z < BUILDING.minZ - 0.2 && x > BUILDING.minX - 0.2 && x < BUILDING.maxX + 0.2) return true;
      if (z > BUILDING.maxZ + 0.2 && x > BUILDING.minX - 0.2 && x < BUILDING.maxX + 0.2 && !throughFrontDoor) return true;
      if (K2_TREES.some(([tx, tz, scale]) => Math.hypot(x - tx, z - tz) < 1.05 * scale + radius)) return true;
      if (Math.abs(x + 8.0) < 0.9 + radius && Math.abs(z + 12.8) < 0.8 + radius) return true;
    }
    return false;
  }

  private updateK2Prompt(): void {
    if (!this.k2Status || this.k2MessageRemaining > 0) return;
    const target = this.getK2Target();
    this.k2Status.textContent = target
      ? `Dekat ${target.label} · E untuk ${this.k2ActionLabel()}`
      : `Dekati objek untuk ${this.k2ActionLabel()} · Esc keluar`;
  }

  private showK2Status(message: string): void {
    this.k2MessageRemaining = 2.5;
    if (this.k2Status) this.k2Status.textContent = message;
  }

  private getK2Target(): { label: string; productId?: ProductId } | null {
    const pos = this.camera.position;
    const snapshot = this.currentSnapshot;
    if (this.k2Action === 'restock' || this.k2Action === 'expiry' || this.k2Action === 'damaged') {
      let nearest: { fixtureId: FixtureId; distance: number } | null = null;
      for (const [fixtureId, fixture] of K2_FIXTURE_ENTRIES) {
        const distance = Math.hypot(pos.x - fixture.standPos.x, pos.z - fixture.standPos.z);
        if (distance <= 2.0 && (!nearest || distance < nearest.distance)) nearest = { fixtureId, distance };
      }
      if (!nearest) return null;
      const productId = snapshot.productIds.find((id) => snapshot.products[id]?.config.fixtureId === nearest?.fixtureId);
      return { label: nearest.fixtureId.replace(/_/g, ' '), productId };
    }
    const target = this.k2Action === 'receive'
      ? ZONE_CENTERS.receiving_dock
      : this.k2Action === 'return'
      ? EXPIRED_TRUCK_LOADING_POINT
      : DESTRUCTION_CONTAINER_STAFF_POINT;
    const maxDistance = this.k2Action === 'disposal' ? 2.2 : 2.6;
    if (Math.hypot(pos.x - target.x, pos.z - target.z) > maxDistance) return null;
    return {
      label: this.k2Action === 'receive'
        ? 'area penerimaan'
        : this.k2Action === 'return'
        ? 'area truk retur'
        : 'tempat sampah',
    };
  }

  private k2ActionLabel(): string {
    return {
      restock: 'restock',
      expiry: 'cek kedaluwarsa',
      damaged: 'memisahkan barang rusak',
      receive: 'menerima barang',
      return: 'retur',
      disposal: 'pembuangan',
    }[this.k2Action];
  }

  private interactAsK2(): void {
    if (this.mode !== 'k2' || this.store.getSnapshot().paused || !this.store.getSnapshot().running) return;
    const target = this.getK2Target();
    if (!target) {
      this.showK2Status(`Tidak ada objek terjangkau untuk ${this.k2ActionLabel()}.`);
      return;
    }
    const snapshot = this.store.getSnapshot();
    let message = 'Interaksi selesai.';
    if (this.k2Action === 'restock') {
      const result = target.productId ? this.store.triggerRestock(target.productId) : null;
      message = result?.ok ? `Restock ${target.label} selesai.` : result?.error ?? 'Produk rak tidak tersedia.';
    } else if (this.k2Action === 'expiry' || this.k2Action === 'damaged') {
      const product = target.productId ? snapshot.products[target.productId] : undefined;
      const sourceLocation = product?.stokEtalase ? 'etalase' : 'gudang';
      const qty = sourceLocation === 'etalase' ? Math.min(1, product?.stokEtalase ?? 0) : Math.min(1, product?.stokGudang ?? 0);
      if (!target.productId || qty <= 0) {
        message = 'Tidak ada stok yang dapat diperiksa.';
      } else {
        const result = this.k2Action === 'expiry'
          ? this.store.triggerKedaluwarsa(target.productId, qty, sourceLocation)
          : this.store.triggerRusak(target.productId, qty, sourceLocation);
        message = result.ok ? `${this.k2ActionLabel()} selesai (${result.qty} unit).` : result.error ?? 'Transaksi stok gagal.';
      }
    } else if (this.k2Action === 'receive') {
      const productId = snapshot.productIds[0];
      if (productId) {
        this.store.triggerBarangMasuk(productId);
        message = 'Penerimaan dijadwalkan melalui truk barang masuk.';
      } else message = 'Tidak ada produk untuk diterima.';
    } else if (this.k2Action === 'return') {
      const workerWaiting = this.animator.getStaffSnapshots().find((staff) => staff.id === 5)?.status === 'Menunggu tugas';
      const item = this.store.getExpiredTruckManifest()[0];
      if (!snapshot.expiredTruckCallActive || !workerWaiting || !item) {
        message = 'Retur belum siap; tunggu panggilan dan K5.';
      } else {
        const result = this.store.commitExpiredTruckLoad(item.productId, item.qty, item.source);
        message = result.ok ? `Retur ${result.qty} unit tercatat.` : result.error ?? 'Retur gagal.';
      }
    } else {
      const workerWaiting = this.animator.getStaffSnapshots().find((staff) => staff.id === 6)?.status === 'Menunggu tugas';
      const item = this.store.getExpiredWasteManifest()[0];
      if (!workerWaiting || !item) {
        message = 'Tidak ada barang pembuangan yang siap.';
      } else {
        const result = this.store.commitExpiredWasteDisposal(item.productId, item.qty);
        message = result.ok ? `Pembuangan ${result.qty} unit tercatat.` : result.error ?? 'Pembuangan gagal.';
      }
    }
    this.showK2Status(message);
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

  public getWasteTruckSnapshot(): WasteTruckStatusSnapshot {
    return this.animator.getWasteTruckSnapshot();
  }

  private computeResponsiveFov(aspect: number): number {
    if (aspect >= 1.15) return 42;
    if (aspect >= 0.9) return 42 + (1.15 - aspect) * 28;
    return Math.min(68, 49 + (0.9 - aspect) * 38);
  }

  public resetVisuals(): void {
    if (this.mode !== 'orbit') this.exitCameraMode();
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
    this.currentSnapshot = snap;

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

    this.updateTimeOfDay(snap);
    this.updateCameraMovement(delta, snap);
    if (this.mode === 'orbit') this.controls.update();

    // Keep dock flow aligned with the actual truck state; animate only while the simulation runs.
    if (!snap.paused) {
      this.animator.update(delta, snap.speed);
    }
    this.flowArrows.setTruckState(this.animator.getTruckSnapshot().state);
    this.flowArrows.update(delta * snap.speed, !snap.paused && snap.running);
    this.customerActivity.update(delta, !snap.paused && snap.running, snap.speed);
    if (!snap.paused && snap.running) {
      this.checkout.update(delta * snap.speed);
      this.updateCheckoutActivity(delta * snap.speed);
    }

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
    this.renderer.domElement.removeEventListener('webglcontextlost', this.onWebglContextLost);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    this.k2Overlay?.remove();
    this.freecamHint?.remove();
    this.controls.dispose();
    const disposedGeometries = new Set<THREE.BufferGeometry>();
    const disposedMaterials = new Set<THREE.Material>();
    this.scene.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const m = obj as THREE.Mesh;
        if (m.geometry && !disposedGeometries.has(m.geometry)) {
          disposedGeometries.add(m.geometry);
          m.geometry.dispose();
        }
        const materials = Array.isArray(m.material) ? m.material : [m.material];
        materials.forEach((material) => {
          if (!disposedMaterials.has(material)) {
            disposedMaterials.add(material);
            material.dispose();
          }
        });
      }
    });
    disposeProceduralTextures();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
