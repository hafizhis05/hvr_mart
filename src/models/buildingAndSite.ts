import * as THREE from 'three';
import { ZoneId } from '../types/inventory';
import {
  BUILDING,
  EXPIRED_ACCESS_DOOR,
  EXPIRED_ACCESS_DOOR_APPROACH,
  EXPIRED_ACCESS_OUTSIDE_DOOR,
  EXPIRED_ACCESS_TO_TRUCK_ROUTE,
  EXPIRED_AREA_PICKUP_POINT,
  EXPIRED_AREA_STAFF_HOME,
  ZONE_CENTERS,
} from './layoutCoords';
import {
  createAsphaltTexture,
  createCardboardTexture,
  createConcreteTexture,
  createFixtureSignTexture,
  createSalesTileTexture,
  createStoreSignTexture,
  createWarehouseZoneSignTexture,
  createZoneFloorTexture,
} from './textures';

const CAR_CHASSIS_GEOMETRY = new THREE.BoxGeometry(1.78, 0.56, 3.65);
const CAR_CABIN_GEOMETRY = new THREE.BoxGeometry(1.52, 0.52, 1.95);
const CAR_WINDSHIELD_GEOMETRY = new THREE.BoxGeometry(1.44, 0.36, 2.02);
const CAR_HEADLIGHT_GEOMETRY = new THREE.BoxGeometry(0.32, 0.15, 0.06);
const CAR_TAILLIGHT_GEOMETRY = new THREE.BoxGeometry(0.34, 0.14, 0.06);
const CAR_WHEEL_GEOMETRY = new THREE.CylinderGeometry(0.31, 0.31, 0.24, 10).rotateZ(Math.PI / 2);
const CAR_RIM_GEOMETRY = new THREE.CylinderGeometry(0.17, 0.17, 0.26, 8).rotateZ(Math.PI / 2);
const MOTOR_BODY_GEOMETRY = new THREE.BoxGeometry(0.42, 0.42, 1.1);
const MOTOR_SEAT_GEOMETRY = new THREE.BoxGeometry(0.38, 0.14, 0.65);
const MOTOR_SHIELD_GEOMETRY = new THREE.BoxGeometry(0.42, 0.58, 0.2);
const MOTOR_HANDLEBAR_GEOMETRY = new THREE.BoxGeometry(0.66, 0.06, 0.08);
const MOTOR_HEADLIGHT_GEOMETRY = new THREE.BoxGeometry(0.18, 0.13, 0.06);
const MOTOR_WHEEL_GEOMETRY = new THREE.CylinderGeometry(0.24, 0.24, 0.12, 10).rotateZ(Math.PI / 2);

export interface BuildingEnvironment {
  group: THREE.Group;
  hitboxes: THREE.Mesh[];
  customerVehicles: Array<{
    group: THREE.Group;
    type: 'car' | 'motorcycle';
    parking: THREE.Vector3;
    spawn: THREE.Vector3;
  }>;
  updateWarehouseBoxes: (gudangRatio: number) => void;
  updateQuarantineVisuals: (expiredCount: number, damagedCount: number) => void;
  updateReceivingVisuals: (crateCount: number) => void;
  updateExtraRacks: (extraRackCount: number) => void;
  dockShutter: THREE.Mesh;
  destructionPackage: THREE.Mesh;
}

function buildLowPolyCar(bodyColor: number): THREE.Group {
  const car = new THREE.Group();
  const paint = new THREE.MeshStandardMaterial({ color: bodyColor, roughness: 0.32, metalness: 0.35 });
  const glass = new THREE.MeshStandardMaterial({ color: 0x1e3a5f, roughness: 0.15, metalness: 0.6 });
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x1f2937, roughness: 0.9 });
  const rimMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.3, metalness: 0.7 });

  const chassis = new THREE.Mesh(CAR_CHASSIS_GEOMETRY, paint);
  chassis.position.y = 0.52;
  chassis.castShadow = true;
  car.add(chassis);

  const cabin = new THREE.Mesh(CAR_CABIN_GEOMETRY, paint);
  cabin.position.set(0, 1.02, -0.15);
  cabin.castShadow = true;
  car.add(cabin);

  const windshield = new THREE.Mesh(CAR_WINDSHIELD_GEOMETRY, glass);
  windshield.position.set(0, 0.98, -0.15);
  car.add(windshield);

  // Lights
  const headMat = new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xfde047, emissiveIntensity: 0.35 });
  const tailMat = new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xdc2626, emissiveIntensity: 0.3 });
  [-0.58, 0.58].forEach((x) => {
    const hl = new THREE.Mesh(CAR_HEADLIGHT_GEOMETRY, headMat);
    hl.position.set(x, 0.56, 1.83);
    hl.userData.customerHeadlight = true;
    car.add(hl);
    const tl = new THREE.Mesh(CAR_TAILLIGHT_GEOMETRY, tailMat);
    tl.position.set(x, 0.56, -1.83);
    car.add(tl);
  });

  // Wheels
  [
    [-0.86, 1.05],
    [0.86, 1.05],
    [-0.86, -1.05],
    [0.86, -1.05],
  ].forEach(([wx, wz]) => {
    const w = new THREE.Mesh(CAR_WHEEL_GEOMETRY, tireMat);
    w.position.set(wx, 0.31, wz);
    w.userData.customerWheel = true;
    car.add(w);
    const r = new THREE.Mesh(CAR_RIM_GEOMETRY, rimMat);
    r.position.set(wx, 0.31, wz);
    car.add(r);
  });
  return car;
}

function buildLowPolyMotorcycle(color: number): THREE.Group {
  const m = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color, roughness: 0.35, metalness: 0.25 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.75 });
  const seatMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.9 });

  const body = new THREE.Mesh(MOTOR_BODY_GEOMETRY, bodyMat);
  body.position.set(0, 0.55, 0);
  body.castShadow = true;
  m.add(body);

  const seat = new THREE.Mesh(MOTOR_SEAT_GEOMETRY, seatMat);
  seat.position.set(0, 0.8, -0.18);
  m.add(seat);

  const frontShield = new THREE.Mesh(MOTOR_SHIELD_GEOMETRY, bodyMat);
  frontShield.position.set(0, 0.78, 0.45);
  frontShield.rotation.x = -0.22;
  m.add(frontShield);

  const bar = new THREE.Mesh(MOTOR_HANDLEBAR_GEOMETRY, darkMat);
  bar.position.set(0, 1.1, 0.36);
  m.add(bar);

  const headlight = new THREE.Mesh(
    MOTOR_HEADLIGHT_GEOMETRY,
    new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xfde047, emissiveIntensity: 0.35 })
  );
  headlight.position.set(0, 0.92, 0.57);
  headlight.userData.customerHeadlight = true;
  m.add(headlight);

  [-0.55, 0.52].forEach((z) => {
    const wheel = new THREE.Mesh(MOTOR_WHEEL_GEOMETRY, darkMat);
    wheel.position.set(0, 0.24, z);
    wheel.userData.customerWheel = true;
    m.add(wheel);
  });
  return m;
}

function buildLowPolyTree(scale = 1): THREE.Group {
  const tree = new THREE.Group();
  const trunk = new THREE.Mesh(
    new THREE.CylinderGeometry(0.14, 0.2, 1.35, 7),
    new THREE.MeshStandardMaterial({ color: 0x6f4e37, roughness: 0.95 })
  );
  trunk.position.y = 0.675;
  trunk.castShadow = true;
  tree.add(trunk);

  const foliageColors = [0x4d7c43, 0x5c8d4f, 0x3e6b36];
  const crown1 = new THREE.Mesh(
    new THREE.DodecahedronGeometry(0.95, 0),
    new THREE.MeshStandardMaterial({ color: foliageColors[0], roughness: 0.88 })
  );
  crown1.position.y = 1.9;
  crown1.castShadow = true;
  tree.add(crown1);

  const crown2 = new THREE.Mesh(
    new THREE.DodecahedronGeometry(0.68, 0),
    new THREE.MeshStandardMaterial({ color: foliageColors[1], roughness: 0.88 })
  );
  crown2.position.set(0.32, 2.45, 0.22);
  crown2.castShadow = true;
  tree.add(crown2);

  tree.scale.setScalar(scale);
  return tree;
}

function createZoneHitbox(id: ZoneId, w: number, h: number, d: number, x: number, y: number, z: number): THREE.Mesh {
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(w, h, d),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  mesh.position.set(x, y + h / 2, z);
  mesh.userData.selectableId = id;
  return mesh;
}

export function buildBuildingAndSite(maxAniso: number): BuildingEnvironment {
  const group = new THREE.Group();
  group.name = 'hvr_mart_site';
  const hitboxes: THREE.Mesh[] = [];
  const customerVehicles: BuildingEnvironment['customerVehicles'] = [];

  // 1. Extended clean architectural terrain (bright green lawn tone)
  const terrain = new THREE.Mesh(
    new THREE.PlaneGeometry(240, 240),
    new THREE.MeshStandardMaterial({ color: 0xd5e2d5, roughness: 0.94 })
  );
  terrain.rotation.x = -Math.PI / 2;
  terrain.position.y = -0.04;
  terrain.receiveShadow = true;
  group.add(terrain);

  // Subtle paved lot apron under HVR Mart & parking
  const asphaltTex = createAsphaltTexture(maxAniso);
  const asphaltMat = new THREE.MeshStandardMaterial({ map: asphaltTex, roughness: 0.9 });
  const parkingApron = new THREE.Mesh(new THREE.BoxGeometry(22.5, 0.04, 13.5), asphaltMat);
  parkingApron.position.set(-0.2, 0.0, 10.6);
  parkingApron.receiveShadow = true;
  group.add(parkingApron);

  // Straight truck lane beside the Receiving Dock (+X side).
  const truckRoadNS = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.045, 42.5), asphaltMat);
  truckRoadNS.position.set(13.1, 0.005, 0.25);
  truckRoadNS.receiveShadow = true;
  group.add(truckRoadNS);

  // Existing cross-road behind the building remains available to other site traffic.
  const truckRoadEW = new THREE.Mesh(new THREE.BoxGeometry(38.0, 0.045, 4.4), asphaltMat);
  truckRoadEW.position.set(-3.8, 0.005, -16.5);
  truckRoadEW.receiveShadow = true;
  group.add(truckRoadEW);

  // Separate return/disposal lane joins the existing rear cross-road west of the building.
  const expiredTruckRoad = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.045, 18.5), asphaltMat);
  expiredTruckRoad.position.set(-16.1, 0.005, -11.75);
  expiredTruckRoad.receiveShadow = true;
  group.add(expiredTruckRoad);

  // Dedicated waste-truck spur stops east of the existing destruction container.
  const wasteTruckRoad = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.045, 6.8), asphaltMat);
  wasteTruckRoad.position.set(-5.7, 0.005, -13.9);
  wasteTruckRoad.receiveShadow = true;
  group.add(wasteTruckRoad);

  // Main front street running East-West
  const mainStreet = new THREE.Mesh(new THREE.BoxGeometry(90, 0.04, 5.2), asphaltMat);
  mainStreet.position.set(0, 0.002, 19.6);
  mainStreet.receiveShadow = true;
  group.add(mainStreet);

  // Painted yellow/white road markings (polygonOffset prevents z-fighting)
  const stripeMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    roughness: 0.7,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const yellowLineMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    roughness: 0.7,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  // Main street dashed center line
  for (let x = -32; x <= 32; x += 4.5) {
    const dash = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 0.16), yellowLineMat);
    dash.rotation.x = -Math.PI / 2;
    dash.position.set(x, 0.028, 19.6);
    group.add(dash);
  }
  // Truck lane directional center dashes
  for (let z = -17.6; z <= 16; z += 3.6) {
    const dash = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 1.8), yellowLineMat);
    dash.rotation.x = -Math.PI / 2;
    dash.position.set(13.1, 0.032, z);
    group.add(dash);
  }
  for (let z = -20.0; z <= -3.2; z += 3.6) {
    const dash = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 1.8), yellowLineMat);
    dash.rotation.x = -Math.PI / 2;
    dash.position.set(-16.1, 0.032, z);
    group.add(dash);
  }

  // Front parking bays & motorcycle bay lines
  for (let i = 0; i < 4; i++) {
    const x = -9.6 + i * 3.1;
    const bayLine = new THREE.Mesh(new THREE.PlaneGeometry(0.13, 5.0), stripeMat);
    bayLine.rotation.x = -Math.PI / 2;
    bayLine.position.set(x, 0.026, 9.2);
    group.add(bayLine);
  }
  // Motorcycle parking box (right side of entrance)
  const motoBox = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 0.12), stripeMat);
  motoBox.rotation.x = -Math.PI / 2;
  motoBox.position.set(5.4, 0.026, 10.6);
  group.add(motoBox);

  // Pedestrian sidewalk + curb along front of building
  const curbMat = new THREE.MeshStandardMaterial({ color: 0xe6eae7, roughness: 0.82 });
  const sidewalk = new THREE.Mesh(new THREE.BoxGeometry(20.6, 0.12, 2.2), curbMat);
  sidewalk.position.set(0, 0.06, 5.1);
  sidewalk.receiveShadow = true;
  group.add(sidewalk);

  // Brand-blue entrance ramp
  const ramp = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.12, 0.9), new THREE.MeshStandardMaterial({ color: 0x2861c5, roughness: 0.72 }));
  ramp.position.set(0, 0.062, 6.25);
  group.add(ramp);

  // Safety bollards protecting storefront glass
  const bollardMat = new THREE.MeshStandardMaterial({ color: 0x166534, roughness: 0.38, metalness: 0.32 });
  const bollardTopMat = new THREE.MeshStandardMaterial({ color: 0x4ade80, roughness: 0.4 });
  [-7.2, -4.4, -2.1, 2.1, 4.4, 7.2].forEach((bx) => {
    const b = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.09, 0.76, 8), bollardMat);
    b.position.set(bx, 0.5, 5.95);
    b.castShadow = true;
    group.add(b);
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.082, 0.082, 0.1, 8), bollardTopMat);
    cap.position.set(bx, 0.86, 5.95);
    group.add(cap);
  });

  // Parked vehicles & motorcycles
  const car1 = buildLowPolyCar(0x3b82f6);
  car1.position.set(-8.05, 0.02, 9.25);
  group.add(car1);
  customerVehicles.push({
    group: car1,
    type: 'car',
    parking: new THREE.Vector3(-8.05, 0.02, 9.25),
    spawn: new THREE.Vector3(-8.05, 0.02, 24.5),
  });

  const car2 = buildLowPolyCar(0xf1f5f9);
  car2.position.set(-4.95, 0.02, 9.25);
  group.add(car2);
  customerVehicles.push({
    group: car2,
    type: 'car',
    parking: new THREE.Vector3(-4.95, 0.02, 9.25),
    spawn: new THREE.Vector3(-4.95, 0.02, 24.5),
  });

  const motorcycles = [
    { x: 4.1, c: 0xdc2626 },
    { x: 5.3, c: 0x0f172a },
    { x: 6.5, c: 0x16a34a },
  ];
  motorcycles.forEach(({ x, c }, index) => {
    const moto = buildLowPolyMotorcycle(c);
    moto.position.set(x, 0.02, 8.95);
    group.add(moto);
    if (index < 2) {
      customerVehicles.push({
        group: moto,
        type: 'motorcycle',
        parking: new THREE.Vector3(x, 0.02, 8.95),
        spawn: new THREE.Vector3(x, 0.02, 24.5),
      });
    }
  });

  // Framing Low Poly trees & shrub planters
  const treeCoords = [
    [-12.2, 6.8, 1.05],
    [-12.5, -2.5, 1.15],
    [-11.8, -9.8, 0.95],
    [17.2, 7.5, 1.1],
    [17.4, -3.5, 1.05],
    [17.0, -11.5, 0.92],
  ];
  treeCoords.forEach(([x, z, s]) => {
    const t = buildLowPolyTree(s);
    t.position.set(x, 0, z);
    group.add(t);
  });

  // 2. Building Foundation Slab
  const slab = new THREE.Mesh(
    new THREE.BoxGeometry(BUILDING.width, BUILDING.floorY, BUILDING.maxZ - BUILDING.minZ),
    new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.85 })
  );
  slab.position.set(0, BUILDING.floorY / 2, (BUILDING.minZ + BUILDING.maxZ) / 2);
  slab.receiveShadow = true;
  group.add(slab);

  // Sales Area Floor (warm porcelain tile)
  const salesTileTex = createSalesTileTexture(maxAniso);
  const salesFloor = new THREE.Mesh(
    new THREE.PlaneGeometry(BUILDING.width - 0.25, BUILDING.maxZ - BUILDING.partitionZ - 0.1),
    new THREE.MeshStandardMaterial({ map: salesTileTex, roughness: 0.55, metalness: 0.04 })
  );
  salesFloor.rotation.x = -Math.PI / 2;
  salesFloor.position.set(0, BUILDING.floorY + 0.008, (BUILDING.maxZ + BUILDING.partitionZ) / 2);
  salesFloor.receiveShadow = true;
  group.add(salesFloor);

  // Warehouse Floor (industrial concrete)
  const concreteTex = createConcreteTexture(maxAniso);
  const warehouseFloor = new THREE.Mesh(
    new THREE.PlaneGeometry(BUILDING.width - 0.25, BUILDING.partitionZ - BUILDING.minZ - 0.1),
    new THREE.MeshStandardMaterial({ map: concreteTex, roughness: 0.88 })
  );
  warehouseFloor.rotation.x = -Math.PI / 2;
  warehouseFloor.position.set(0, BUILDING.floorY + 0.008, (BUILDING.partitionZ + BUILDING.minZ) / 2);
  warehouseFloor.receiveShadow = true;
  group.add(warehouseFloor);

  // 3. Cutaway Architectural Walls (Clean White + HVR Blue)
  const wallExtMat = new THREE.MeshStandardMaterial({ color: 0xfafcfa, roughness: 0.72 });
  const wallTrimMat = new THREE.MeshStandardMaterial({ color: 0x2861c5, roughness: 0.46, metalness: 0.08 });
  const warehouseWallMat = new THREE.MeshStandardMaterial({ color: 0xe7eeea, roughness: 0.8 });
  const h = BUILDING.wallHeight;
  const wallT = 0.26;

  // Back wall (-Z) full height
  const backWall = new THREE.Mesh(new THREE.BoxGeometry(BUILDING.width, h, wallT), wallExtMat);
  backWall.position.set(0, BUILDING.floorY + h / 2, BUILDING.minZ + wallT / 2);
  backWall.castShadow = true;
  backWall.receiveShadow = true;
  group.add(backWall);

  // West wall (-X) keeps a dedicated service opening for expired goods.
  const westWallX = BUILDING.minX + wallT / 2;
  const accessDoorMinZ = EXPIRED_ACCESS_DOOR.centerZ - EXPIRED_ACCESS_DOOR.width / 2;
  const accessDoorMaxZ = EXPIRED_ACCESS_DOOR.centerZ + EXPIRED_ACCESS_DOOR.width / 2;
  [
    { minZ: BUILDING.minZ, maxZ: accessDoorMinZ },
    { minZ: accessDoorMaxZ, maxZ: BUILDING.maxZ },
  ].forEach(({ minZ, maxZ }) => {
    const segment = new THREE.Mesh(new THREE.BoxGeometry(wallT, h, maxZ - minZ), wallExtMat);
    segment.position.set(westWallX, BUILDING.floorY + h / 2, (minZ + maxZ) / 2);
    segment.castShadow = true;
    segment.receiveShadow = true;
    group.add(segment);
  });

  const westDoorHeader = new THREE.Mesh(
    new THREE.BoxGeometry(wallT, h - EXPIRED_ACCESS_DOOR.height, EXPIRED_ACCESS_DOOR.width),
    wallTrimMat
  );
  westDoorHeader.position.set(
    westWallX,
    BUILDING.floorY + (h + EXPIRED_ACCESS_DOOR.height) / 2,
    EXPIRED_ACCESS_DOOR.centerZ
  );
  westDoorHeader.castShadow = true;
  group.add(westDoorHeader);

  const accessFrameMat = new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.48, metalness: 0.12 });
  [-1, 1].forEach((side) => {
    const jamb = new THREE.Mesh(new THREE.BoxGeometry(wallT + 0.08, EXPIRED_ACCESS_DOOR.height, 0.12), accessFrameMat);
    jamb.position.set(
      westWallX,
      BUILDING.floorY + EXPIRED_ACCESS_DOOR.height / 2,
      EXPIRED_ACCESS_DOOR.centerZ + side * (EXPIRED_ACCESS_DOOR.width / 2 + 0.06)
    );
    jamb.castShadow = true;
    group.add(jamb);
  });

  const accessSign = new THREE.Mesh(
    new THREE.PlaneGeometry(1.6, 0.42),
    new THREE.MeshStandardMaterial({
      map: createWarehouseZoneSignTexture('AKSES BARANG KEDALUWARSA', 'RETUR / PEMBUANGAN', '#f97316', maxAniso),
      roughness: 0.55,
      side: THREE.DoubleSide,
    })
  );
  accessSign.rotation.y = Math.PI / 2;
  accessSign.position.set(westWallX, BUILDING.floorY + 2.85, EXPIRED_ACCESS_DOOR.centerZ);
  group.add(accessSign);

  const accessThreshold = new THREE.Mesh(
    new THREE.PlaneGeometry(wallT + 0.16, EXPIRED_ACCESS_DOOR.width - 0.18),
    new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.72, polygonOffset: true, polygonOffsetFactor: -1 })
  );
  accessThreshold.rotation.x = -Math.PI / 2;
  accessThreshold.position.set(westWallX, BUILDING.floorY + 0.018, EXPIRED_ACCESS_DOOR.centerZ);
  group.add(accessThreshold);

  // East wall (+X): cutaway in sales section, full in warehouse with Roll-Up Loading Dock Door!
  const eastBackSeg = new THREE.Mesh(new THREE.BoxGeometry(wallT, h, 2.2), warehouseWallMat);
  eastBackSeg.position.set(BUILDING.maxX - wallT / 2, BUILDING.floorY + h / 2, -6.5);
  eastBackSeg.castShadow = true;
  group.add(eastBackSeg);

  const eastMidSeg = new THREE.Mesh(new THREE.BoxGeometry(wallT, h, 1.5), warehouseWallMat);
  eastMidSeg.position.set(BUILDING.maxX - wallT / 2, BUILDING.floorY + h / 2, -2.0);
  eastMidSeg.castShadow = true;
  group.add(eastMidSeg);

  // Header over Loading Dock Shutter Door
  const shutterHeader = new THREE.Mesh(new THREE.BoxGeometry(wallT, 0.9, 2.65), wallTrimMat);
  shutterHeader.position.set(BUILDING.maxX - wallT / 2, BUILDING.floorY + h - 0.45, -4.2);
  group.add(shutterHeader);

  // Animated Roll-up Metal Shutter Door
  const dockShutter = new THREE.Mesh(
    new THREE.BoxGeometry(0.12, 2.45, 2.48),
    new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.45, metalness: 0.65 })
  );
  dockShutter.position.set(BUILDING.maxX - wallT / 2, BUILDING.floorY + 1.85, -4.2);
  group.add(dockShutter);

  // Low cutaway glass wall on East sales section
  const eastLowWall = new THREE.Mesh(new THREE.BoxGeometry(wallT, 0.65, 5.7), wallExtMat);
  eastLowWall.position.set(BUILDING.maxX - wallT / 2, BUILDING.floorY + 0.325, 1.15);
  group.add(eastLowWall);

  // Interior Partition Wall (Sekat Gudang ↔ Area Rak Pajangan) with framed staff doorway & upper glass transom
  const doorHalfW = 1.25;
  const partT = 0.24;
  const lowerH = 2.35;
  const totalPartH = 3.35;
  const partW = BUILDING.width / 2 - doorHalfW;
  const transomGlassMat = new THREE.MeshPhysicalMaterial({
    color: 0xdbeafe,
    transparent: true,
    opacity: 0.34,
    roughness: 0.12,
    metalness: 0.08,
    depthWrite: false,
  });
  const doorWoodMat = new THREE.MeshStandardMaterial({ color: 0x1d4e9e, roughness: 0.48, metalness: 0.15 });
  const accentStripMat = new THREE.MeshStandardMaterial({ color: 0xff8a00, roughness: 0.45 });

  [-1, 1].forEach((side) => {
    const cx = side * (doorHalfW + partW / 2);

    // Solid lower partition wall separating warehouse from display racks
    const lowerWall = new THREE.Mesh(new THREE.BoxGeometry(partW, lowerH, partT), wallExtMat);
    lowerWall.position.set(cx, BUILDING.floorY + lowerH / 2, BUILDING.partitionZ);
    lowerWall.castShadow = true;
    lowerWall.receiveShadow = true;
    group.add(lowerWall);

    // Warehouse side lining so industrial interior feels distinct
    const backLining = new THREE.Mesh(
      new THREE.PlaneGeometry(partW - 0.04, lowerH - 0.06),
      warehouseWallMat
    );
    backLining.rotation.y = Math.PI;
    backLining.position.set(cx, BUILDING.floorY + lowerH / 2, BUILDING.partitionZ - partT / 2 - 0.006);
    group.add(backLining);

    // Navy baseboard skirting on sales floor side & warehouse side
    const skirt = new THREE.Mesh(new THREE.BoxGeometry(partW, 0.18, partT + 0.04), wallTrimMat);
    skirt.position.set(cx, BUILDING.floorY + 0.09, BUILDING.partitionZ);
    group.add(skirt);

    // Amber safety/divider stripe along mid-height
    const midStripe = new THREE.Mesh(new THREE.BoxGeometry(partW, 0.07, partT + 0.03), accentStripMat);
    midStripe.position.set(cx, BUILDING.floorY + 1.05, BUILDING.partitionZ);
    group.add(midStripe);

    // Transom sill beam above solid wall
    const sillBeam = new THREE.Mesh(new THREE.BoxGeometry(partW, 0.12, partT + 0.05), wallTrimMat);
    sillBeam.position.set(cx, BUILDING.floorY + lowerH + 0.06, BUILDING.partitionZ);
    group.add(sillBeam);

    // Upper translucent glass clerestory window (keeps warehouse visibly enclosed yet airy)
    const upperGlassH = totalPartH - lowerH - 0.28;
    const upperGlass = new THREE.Mesh(
      new THREE.PlaneGeometry(partW - 0.2, upperGlassH),
      transomGlassMat
    );
    upperGlass.position.set(cx, BUILDING.floorY + lowerH + 0.12 + upperGlassH / 2, BUILDING.partitionZ);
    upperGlass.renderOrder = 2;
    group.add(upperGlass);

    // Vertical aluminum window mullions for realistic partition read
    const mullionCount = 2;
    for (let m = 1; m <= mullionCount; m++) {
      const mx = side * (doorHalfW + (partW / (mullionCount + 1)) * m);
      const mullion = new THREE.Mesh(new THREE.BoxGeometry(0.08, upperGlassH, 0.12), wallTrimMat);
      mullion.position.set(mx, BUILDING.floorY + lowerH + 0.12 + upperGlassH / 2, BUILDING.partitionZ);
      group.add(mullion);
    }

    // Top lintel header beam spanning each wing
    const topBeam = new THREE.Mesh(new THREE.BoxGeometry(partW, 0.18, partT + 0.05), wallTrimMat);
    topBeam.position.set(cx, BUILDING.floorY + totalPartH - 0.09, BUILDING.partitionZ);
    group.add(topBeam);

    // Heavy framed doorway jamb pillar
    const jamb = new THREE.Mesh(new THREE.BoxGeometry(0.18, totalPartH, partT + 0.08), wallTrimMat);
    jamb.position.set(side * (doorHalfW + 0.07), BUILDING.floorY + totalPartH / 2, BUILDING.partitionZ);
    jamb.castShadow = true;
    group.add(jamb);

    // Subtle partially-open swing door leaf tucked toward warehouse side so staff walk through unobstructed
    const leaf = new THREE.Mesh(new THREE.BoxGeometry(0.06, 2.22, 0.92), doorWoodMat);
    leaf.position.set(side * (doorHalfW - 0.06), BUILDING.floorY + 1.11, BUILDING.partitionZ - 0.56);
    leaf.rotation.y = side * -0.18;
    leaf.castShadow = true;
    group.add(leaf);

    // Small porthole window accent on swing door
    const portGlass = new THREE.Mesh(
      new THREE.PlaneGeometry(0.07, 0.42),
      new THREE.MeshBasicMaterial({ color: 0xbae6fd, side: THREE.DoubleSide })
    );
    portGlass.rotation.y = Math.PI / 2 + side * -0.18;
    portGlass.position.set(side * (doorHalfW - 0.06), BUILDING.floorY + 1.55, BUILDING.partitionZ - 0.56);
    group.add(portGlass);
  });

  // Overhead doorway lintel header & Indonesian signage facing sales floor (+Z)
  const doorHeader = new THREE.Mesh(
    new THREE.BoxGeometry(doorHalfW * 2 + 0.32, totalPartH - 2.35, partT + 0.06),
    wallTrimMat
  );
  doorHeader.position.set(0, BUILDING.floorY + 2.35 + (totalPartH - 2.35) / 2, BUILDING.partitionZ);
  doorHeader.castShadow = true;
  group.add(doorHeader);

  const partSignTex = createFixtureSignTexture('AREA GUDANG · KHUSUS PEGAWAI', '#22c55e', maxAniso);
  const partSign = new THREE.Mesh(
    new THREE.PlaneGeometry(2.55, 0.48),
    new THREE.MeshStandardMaterial({ map: partSignTex, roughness: 0.42 })
  );
  partSign.position.set(0, BUILDING.floorY + 2.86, BUILDING.partitionZ + partT / 2 + 0.042);
  group.add(partSign);

  // Subtle amber safety threshold strip across doorway floor
  const thresholdStrip = new THREE.Mesh(
    new THREE.PlaneGeometry(doorHalfW * 2, 0.24),
    yellowLineMat
  );
  thresholdStrip.rotation.x = -Math.PI / 2;
  thresholdStrip.position.set(0, BUILDING.floorY + 0.02, BUILDING.partitionZ);
  group.add(thresholdStrip);

  // Front cutaway wall (+Z): low sill + wide glass recessed entrance
  const frontSideW = 7.2;
  [-1, 1].forEach((s) => {
    const sill = new THREE.Mesh(new THREE.BoxGeometry(frontSideW, 0.42, 0.22), wallExtMat);
    sill.position.set(s * (1.8 + frontSideW / 2), BUILDING.floorY + 0.21, BUILDING.maxZ - 0.11);
    group.add(sill);

    const lowGlass = new THREE.Mesh(
      new THREE.PlaneGeometry(frontSideW - 0.2, 0.62),
      new THREE.MeshPhysicalMaterial({
        color: 0xccebf7,
        transparent: true,
        opacity: 0.22,
        roughness: 0.1,
        depthWrite: false,
      })
    );
    lowGlass.position.set(s * (1.8 + frontSideW / 2), BUILDING.floorY + 0.72, BUILDING.maxZ - 0.11);
    lowGlass.renderOrder = 1;
    group.add(lowGlass);
  });

  // Recessed entrance portal columns & overhead HVR MART fascia sign
  [-1.75, 1.75].forEach((px) => {
    const col = new THREE.Mesh(new THREE.BoxGeometry(0.26, h, 0.34), wallTrimMat);
    col.position.set(px, BUILDING.floorY + h / 2, BUILDING.maxZ - 0.1);
    col.castShadow = true;
    group.add(col);
  });

  // Outer storefront corner pillars
  [-8.85, 8.85].forEach((px) => {
    const col = new THREE.Mesh(new THREE.BoxGeometry(0.32, h, 0.32), wallTrimMat);
    col.position.set(px, BUILDING.floorY + h / 2, BUILDING.maxZ - 0.1);
    col.castShadow = true;
    group.add(col);
  });

  // Slim cantilevered front fascia canopy (high enough so interior is totally unobstructed)
  const canopy = new THREE.Mesh(new THREE.BoxGeometry(BUILDING.width + 0.4, 0.3, 1.55), wallTrimMat);
  canopy.position.set(0, BUILDING.floorY + h + 0.12, BUILDING.maxZ + 0.52);
  canopy.castShadow = true;
  group.add(canopy);

  const signTex = createStoreSignTexture(maxAniso);
  const signBoard = new THREE.Mesh(
    new THREE.BoxGeometry(7.2, 1.38, 0.24),
    new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.38, metalness: 0.1 })
  );
  signBoard.position.set(0, BUILDING.floorY + h + 0.92, BUILDING.maxZ + 1.16);
  signBoard.castShadow = true;
  group.add(signBoard);

  // Entrance glass automatic door frames
  const doorFrameMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.3, metalness: 0.7 });
  const doorTop = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.18, 0.22), doorFrameMat);
  doorTop.position.set(0, BUILDING.floorY + 2.55, BUILDING.maxZ - 0.22);
  group.add(doorTop);

  // Exterior Receiving Loading Dock Platform (+X side connected to truck lane)
  const dockPlatform = new THREE.Mesh(
    new THREE.BoxGeometry(2.1, 0.55, 4.2),
    new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.85 })
  );
  dockPlatform.position.set(BUILDING.maxX + 1.05, 0.275, -4.2);
  dockPlatform.receiveShadow = true;
  dockPlatform.castShadow = true;
  group.add(dockPlatform);

  // Rubber dock bumpers
  [-5.6, -2.8].forEach((bz) => {
    const bumper = new THREE.Mesh(
      new THREE.BoxGeometry(0.16, 0.32, 0.42),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.92 })
    );
    bumper.position.set(BUILDING.maxX + 2.1, 0.38, bz);
    group.add(bumper);
  });

  // Dock safety awning
  const dockAwning = new THREE.Mesh(
    new THREE.BoxGeometry(2.4, 0.12, 4.3),
    new THREE.MeshStandardMaterial({ color: 0x2861c5, roughness: 0.46 })
  );
  dockAwning.position.set(BUILDING.maxX + 1.2, 3.05, -4.2);
  group.add(dockAwning);

  // 4. Painted Warehouse Flow Zones (Receving, Restock Staging, Rusak Ungu, Kedaluwarsa Oranye, Staff Corridor)
  const zonesToPaint: Array<{ id: ZoneId; label: string; color: string; w: number; d: number; x: number; z: number }> = [
    { id: 'receiving_dock', label: 'PENERIMAAN', color: '#2563eb', w: 3.6, d: 3.6, x: 6.4, z: -4.4 },
    { id: 'staging_restock', label: 'SIAP RESTOCK', color: '#16a34a', w: 2.5, d: 2.4, x: 2.8, z: -3.4 },
    { id: 'damaged_zone', label: 'RUSAK/SALAH KIRIM', color: '#7c3aed', w: 2.9, d: 2.4, x: -7.1, z: -3.15 },
    { id: 'expired_zone', label: 'KEDALUWARSA', color: '#ea580c', w: 2.9, d: 2.4, x: -7.1, z: -5.85 },
    { id: 'expired_loading_dock', label: 'MUAT RETUR', color: '#f97316', w: 3.6, d: 3.2, x: -14.25, z: -5.85 },
    { id: 'destruction_container', label: 'TEMPAT SAMPAH', color: '#991b1b', w: 2.8, d: 2.6, x: -8.0, z: -12.8 },
  ];

  zonesToPaint.forEach((z) => {
    const tex = createZoneFloorTexture(z.label, z.color, maxAniso);
    const pad = new THREE.Mesh(
      new THREE.PlaneGeometry(z.w, z.d),
      new THREE.MeshStandardMaterial({
        map: tex,
        transparent: true,
        roughness: 0.7,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      })
    );
    pad.rotation.x = -Math.PI / 2;
    pad.position.set(z.x, BUILDING.floorY + 0.018, z.z);
    group.add(pad);
    hitboxes.push(createZoneHitbox(z.id, z.w, 1.5, z.d, z.x, BUILDING.floorY, z.z));
  });

  const accessPathMat = new THREE.MeshStandardMaterial({
    color: 0xf97316,
    roughness: 0.78,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const addAccessPath = (widthX: number, lengthZ: number, x: number, z: number, y: number) => {
    const path = new THREE.Mesh(new THREE.PlaneGeometry(widthX, lengthZ), accessPathMat);
    path.rotation.x = -Math.PI / 2;
    path.position.set(x, y, z);
    group.add(path);
  };

  const warehousePathEndX = EXPIRED_AREA_STAFF_HOME.x;
  const warehousePathStartX = -4.5;
  addAccessPath(
    warehousePathEndX - warehousePathStartX,
    0.58,
    (warehousePathEndX + warehousePathStartX) / 2,
    EXPIRED_AREA_PICKUP_POINT.z,
    BUILDING.floorY + 0.018
  );
  addAccessPath(
    0.38,
    Math.abs(EXPIRED_ACCESS_DOOR_APPROACH.z - EXPIRED_AREA_PICKUP_POINT.z),
    EXPIRED_ACCESS_DOOR_APPROACH.x,
    (EXPIRED_ACCESS_DOOR_APPROACH.z + EXPIRED_AREA_PICKUP_POINT.z) / 2,
    BUILDING.floorY + 0.018
  );

  const outsidePathX = EXPIRED_ACCESS_OUTSIDE_DOOR.x;
  const truckApproach = EXPIRED_ACCESS_TO_TRUCK_ROUTE[0];
  const outsidePathMat = new THREE.MeshStandardMaterial({ color: 0xd1d5db, roughness: 0.88 });
  const outsidePathLeg = new THREE.Mesh(
    new THREE.BoxGeometry(0.9, 0.045, Math.abs(truckApproach.z - EXPIRED_ACCESS_OUTSIDE_DOOR.z) + 0.9),
    outsidePathMat
  );
  outsidePathLeg.position.set(
    outsidePathX,
    0.0225,
    (truckApproach.z + EXPIRED_ACCESS_OUTSIDE_DOOR.z) / 2
  );
  outsidePathLeg.receiveShadow = true;
  group.add(outsidePathLeg);

  const outsidePathRun = new THREE.Mesh(
    new THREE.BoxGeometry(Math.abs(EXPIRED_ACCESS_TO_TRUCK_ROUTE[1].x - outsidePathX) + 0.9, 0.045, 0.9),
    outsidePathMat
  );
  outsidePathRun.position.set(
    (EXPIRED_ACCESS_TO_TRUCK_ROUTE[1].x + outsidePathX) / 2,
    0.0225,
    EXPIRED_ACCESS_TO_TRUCK_ROUTE[1].z
  );
  outsidePathRun.receiveShadow = true;
  group.add(outsidePathRun);

  addAccessPath(
    Math.abs(EXPIRED_ACCESS_DOOR_APPROACH.x - EXPIRED_ACCESS_OUTSIDE_DOOR.x),
    0.58,
    (EXPIRED_ACCESS_DOOR_APPROACH.x + EXPIRED_ACCESS_OUTSIDE_DOOR.x) / 2,
    EXPIRED_ACCESS_DOOR.centerZ,
    BUILDING.floorY + 0.018
  );

  const destructionContainer = new THREE.Group();
  destructionContainer.position.set(-8.0, BUILDING.floorY, -12.8);
  const containerMat = new THREE.MeshStandardMaterial({ color: 0x7f1d1d, roughness: 0.82, metalness: 0.12 });
  const containerBase = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.72, 1.6), containerMat);
  containerBase.position.y = 0.48;
  containerBase.castShadow = true;
  containerBase.receiveShadow = true;
  destructionContainer.add(containerBase);
  const containerRim = new THREE.Mesh(
    new THREE.BoxGeometry(1.92, 0.12, 1.72),
    new THREE.MeshStandardMaterial({ color: 0x451a03, roughness: 0.7, metalness: 0.25 })
  );
  containerRim.position.y = 0.9;
  destructionContainer.add(containerRim);
  const containerSign = new THREE.Mesh(
    new THREE.PlaneGeometry(1.65, 0.48),
    new THREE.MeshStandardMaterial({
      map: createWarehouseZoneSignTexture('TEMPAT SAMPAH', 'RUSAKKAN KEMASAN', '#991b1b', maxAniso),
      roughness: 0.65,
    })
  );
  containerSign.position.set(0, 0.82, 0.82);
  destructionContainer.add(containerSign);
  const destructionPackage = new THREE.Mesh(
    new THREE.BoxGeometry(0.42, 0.14, 0.34),
    new THREE.MeshStandardMaterial({ color: 0x991b1b, roughness: 0.9 })
  );
  destructionPackage.position.set(0, 0.98, 0);
  destructionPackage.rotation.y = 0.4;
  destructionPackage.visible = false;
  destructionContainer.add(destructionPackage);
  group.add(destructionContainer);

  // Corridor guide strip (connecting warehouse to sales floor)
  const corridorStrip = new THREE.Mesh(
    new THREE.PlaneGeometry(2.2, 3.0),
    new THREE.MeshStandardMaterial({
      color: 0x64748b,
      transparent: true,
      opacity: 0.2,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    })
  );
  corridorStrip.rotation.x = -Math.PI / 2;
  corridorStrip.position.set(0, BUILDING.floorY + 0.016, -2.0);
  group.add(corridorStrip);
  hitboxes.push(createZoneHitbox('staff_corridor', 2.4, 1.6, 2.8, 0, BUILDING.floorY, -2.0));

  // 5. Enlarged Heavy-Duty 4-Tier Warehouse Storage Racks + Expandable Extra Racks
  const rackSteelMat = new THREE.MeshStandardMaterial({ color: 0x166534, roughness: 0.42, metalness: 0.42 });
  const rackBeamMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.48, metalness: 0.18 });
  const rackCoords = [
    { x: -3.2, z: -5.95 },
    { x: -0.1, z: -5.95 },
    { x: 3.0, z: -5.95 },
  ];
  const boxSlots: THREE.Matrix4[] = [];
  const dummy = new THREE.Object3D();

  const buildHeavyRack = (target: THREE.Group, cx: number, cz: number, collectSlots: boolean) => {
    const rw = 2.75;
    const rd = 1.05;
    const rh = 2.85;
    [-rw / 2, rw / 2].forEach((ox) => {
      [-rd / 2, rd / 2].forEach((oz) => {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.08, rh, 0.08), rackSteelMat);
        post.position.set(cx + ox, BUILDING.floorY + rh / 2, cz + oz);
        post.castShadow = true;
        target.add(post);
      });
    });

    [0.2, 0.85, 1.5, 2.15].forEach((sy) => {
      const beamF = new THREE.Mesh(new THREE.BoxGeometry(rw, 0.07, 0.06), rackBeamMat);
      beamF.position.set(cx, BUILDING.floorY + sy, cz + rd / 2);
      target.add(beamF);
      const beamB = new THREE.Mesh(new THREE.BoxGeometry(rw, 0.07, 0.06), rackBeamMat);
      beamB.position.set(cx, BUILDING.floorY + sy, cz - rd / 2);
      target.add(beamB);
      const deck = new THREE.Mesh(
        new THREE.BoxGeometry(rw - 0.1, 0.03, rd - 0.08),
        new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.65 })
      );
      deck.position.set(cx, BUILDING.floorY + sy - 0.01, cz);
      target.add(deck);

      if (collectSlots) {
        // 5 storage box slots per shelf level (4 levels x 3 racks = 60 visible cartons!)
        for (let c = 0; c < 5; c++) {
          dummy.position.set(cx - 0.98 + c * 0.49, BUILDING.floorY + sy + 0.22, cz);
          dummy.rotation.set(0, ((c + Math.round(sy * 10)) % 3 - 1) * 0.04, 0);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          boxSlots.push(dummy.matrix.clone());
        }
      }
    });
  };

  rackCoords.forEach((rc) => buildHeavyRack(group, rc.x, rc.z, true));

  // Optional expansion racks shown when user clicks "+ Tambah Rak"
  const extraRackGroups: THREE.Group[] = [];
  const extraCoords = [
    { x: -3.2, z: -3.85 },
    { x: 0.2, z: -3.85 },
  ];
  extraCoords.forEach((ec) => {
    const eg = new THREE.Group();
    buildHeavyRack(eg, ec.x, ec.z, false);
    // Add decorative spare cartons on expansion rack
    for (let lvl of [0.42, 1.07, 1.72]) {
      for (let c = 0; c < 3; c++) {
        const b = new THREE.Mesh(
          new THREE.BoxGeometry(0.46, 0.36, 0.54),
          new THREE.MeshStandardMaterial({ color: 0xd4a373, roughness: 0.85 })
        );
        b.position.set(ec.x - 0.6 + c * 0.6, BUILDING.floorY + lvl, ec.z);
        eg.add(b);
      }
    }
    eg.visible = false;
    group.add(eg);
    extraRackGroups.push(eg);
  });

  // Hitbox for enlarged warehouse storage racks
  hitboxes.push(createZoneHitbox('warehouse_storage', 9.2, 2.9, 1.6, -0.1, BUILDING.floorY, -5.95));

  // InstancedMesh for warehouse corrugated cardboard cartons
  const cardboardTex = createCardboardTexture(maxAniso);
  const warehouseBoxInst = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.44, 0.38, 0.58),
    new THREE.MeshStandardMaterial({ map: cardboardTex, roughness: 0.85 }),
    boxSlots.length
  );
  warehouseBoxInst.castShadow = true;
  warehouseBoxInst.receiveShadow = true;
  boxSlots.forEach((m, i) => warehouseBoxInst.setMatrixAt(i, m));
  warehouseBoxInst.instanceMatrix.needsUpdate = true;
  warehouseBoxInst.computeBoundingSphere();
  group.add(warehouseBoxInst);

  // Ready-to-restock staging pallet
  const palletMat = new THREE.MeshStandardMaterial({ color: 0xa16207, roughness: 0.9 });
  const stagingPallet = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.12, 1.0), palletMat);
  stagingPallet.position.set(2.8, BUILDING.floorY + 0.06, -3.4);
  group.add(stagingPallet);
  const stagingBox = new THREE.Mesh(
    new THREE.BoxGeometry(0.48, 0.42, 0.48),
    new THREE.MeshStandardMaterial({ map: cardboardTex, roughness: 0.82 })
  );
  stagingBox.position.set(2.55, BUILDING.floorY + 0.33, -3.4);
  group.add(stagingBox);

  // Back-wall sign for A. GUDANG STOK NORMAL
  const normalSignTex = createWarehouseZoneSignTexture('GUDANG STOK NORMAL', 'STOK CADANGAN & SIAP RESTOCK', '#15803d', maxAniso);
  const normalSign = new THREE.Mesh(
    new THREE.PlaneGeometry(3.8, 0.88),
    new THREE.MeshStandardMaterial({ map: normalSignTex, roughness: 0.42 })
  );
  normalSign.position.set(-1.1, BUILDING.floorY + 2.86, BUILDING.minZ + wallT + 0.04);
  group.add(normalSign);

  // 6. Dedicated Racks, Bins & Signage for B. BARANG KEDALUWARSA (Orange) & C. BARANG RUSAK / SALAH KIRIM (Purple)
  const buildQuarantineRack = (cx: number, cz: number, frameColor: number) => {
    const rack = new THREE.Group();
    const fMat = new THREE.MeshStandardMaterial({ color: frameColor, roughness: 0.44, metalness: 0.35 });
    const dMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.65 });
    const rw = 2.0;
    const rd = 1.05;
    const rh = 1.85;
    [-rw / 2, rw / 2].forEach((ox) => {
      [-rd / 2, rd / 2].forEach((oz) => {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.07, rh, 0.07), fMat);
        post.position.set(cx + ox, BUILDING.floorY + rh / 2, cz + oz);
        post.castShadow = true;
        rack.add(post);
      });
    });
    [0.24, 0.88, 1.48].forEach((sy) => {
      const deck = new THREE.Mesh(new THREE.BoxGeometry(rw - 0.06, 0.04, rd - 0.06), dMat);
      deck.position.set(cx, BUILDING.floorY + sy, cz);
      rack.add(deck);
      const beam = new THREE.Mesh(new THREE.BoxGeometry(rw, 0.06, 0.05), fMat);
      beam.position.set(cx, BUILDING.floorY + sy, cz + rd / 2);
      rack.add(beam);
    });
    group.add(rack);
  };

  buildQuarantineRack(-7.1, -3.15, 0x7c3aed);
  buildQuarantineRack(-7.1, -5.85, 0xea580c);

  const dmgSignTex = createWarehouseZoneSignTexture(
    'BARANG RUSAK / SALAH KIRIM',
    'DAMAGED / WRONG DELIVERY',
    '#7c3aed',
    maxAniso
  );
  const dmgSignBoard = new THREE.Mesh(
    new THREE.BoxGeometry(2.55, 0.62, 0.08),
    new THREE.MeshStandardMaterial({ map: dmgSignTex, roughness: 0.4 })
  );
  dmgSignBoard.position.set(-7.1, BUILDING.floorY + 2.32, -3.15 + 0.42);
  dmgSignBoard.castShadow = true;
  group.add(dmgSignBoard);

  const expSignTex = createWarehouseZoneSignTexture(
    'BARANG KEDALUWARSA',
    'EXPIRED GOODS',
    '#ea580c',
    maxAniso
  );
  const expSignBoard = new THREE.Mesh(
    new THREE.BoxGeometry(2.55, 0.62, 0.08),
    new THREE.MeshStandardMaterial({ map: expSignTex, roughness: 0.4 })
  );
  expSignBoard.position.set(-7.1, BUILDING.floorY + 2.32, -5.85 + 0.42);
  expSignBoard.castShadow = true;
  group.add(expSignBoard);

  // Also add matching lower bin trays inside the racks
  const dmgBin = new THREE.Mesh(
    new THREE.BoxGeometry(1.75, 0.22, 0.9),
    new THREE.MeshStandardMaterial({ color: 0x7c3aed, roughness: 0.5, transparent: true, opacity: 0.85 })
  );
  dmgBin.position.set(-7.1, BUILDING.floorY + 0.14, -3.15);
  group.add(dmgBin);

  const expBin = new THREE.Mesh(
    new THREE.BoxGeometry(1.75, 0.22, 0.9),
    new THREE.MeshStandardMaterial({ color: 0xea580c, roughness: 0.5, transparent: true, opacity: 0.85 })
  );
  expBin.position.set(-7.1, BUILDING.floorY + 0.14, -5.85);
  group.add(expBin);

  // Dynamic filled items stacked neatly across shelves of Damaged & Expired racks
  const dmgItems: THREE.Mesh[] = [];
  const expItems: THREE.Mesh[] = [];
  const shelfLevels = [0.4, 1.04, 1.64];
  for (let i = 0; i < 12; i++) {
    const lvl = shelfLevels[Math.floor(i / 4)];
    const col = i % 4;
    const dMesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.32, 0.26, 0.36),
      new THREE.MeshStandardMaterial({ color: col % 2 === 0 ? 0x8b5cf6 : 0xc084fc, roughness: 0.6 })
    );
    dMesh.position.set(-7.7 + col * 0.4, BUILDING.floorY + lvl, -3.15);
    dMesh.rotation.z = (i % 2 === 0 ? 1 : -1) * 0.12;
    dMesh.visible = false;
    group.add(dMesh);
    dmgItems.push(dMesh);

    const eMesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.32, 0.26, 0.36),
      new THREE.MeshStandardMaterial({ color: col % 2 === 0 ? 0xf97316 : 0xfdba74, roughness: 0.6 })
    );
    eMesh.position.set(-7.7 + col * 0.4, BUILDING.floorY + lvl, -5.85);
    eMesh.rotation.y = i * 0.22;
    eMesh.visible = false;
    group.add(eMesh);
    expItems.push(eMesh);
  }

  // Dynamic incoming crates stack at Receiving Dock (placed by Tim 1)
  const receivingCrates: THREE.Mesh[] = [];
  for (let i = 0; i < 6; i++) {
    const row = Math.floor(i / 3);
    const col = i % 3;
    const crate = new THREE.Mesh(
      new THREE.BoxGeometry(0.52, 0.42, 0.52),
      new THREE.MeshStandardMaterial({ map: cardboardTex, color: 0xbfdbfe, roughness: 0.78 })
    );
    crate.position.set(5.85 + col * 0.58, BUILDING.floorY + 0.21 + row * 0.42, -4.4);
    crate.castShadow = true;
    crate.visible = i < 2;
    group.add(crate);
    receivingCrates.push(crate);
  }

  // Hand pallet jack near receiving dock
  const jackMat = new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.45, metalness: 0.35 });
  const jackBase = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.08, 1.1), jackMat);
  jackBase.position.set(5.1, BUILDING.floorY + 0.06, -4.4);
  group.add(jackBase);
  const jackHandle = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.95, 0.06), jackMat);
  jackHandle.position.set(5.1, BUILDING.floorY + 0.54, -4.9);
  jackHandle.rotation.x = 0.18;
  group.add(jackHandle);

  const updateWarehouseBoxes = (gudangRatio: number) => {
    const visible = Math.round(Math.max(0, Math.min(1, gudangRatio)) * boxSlots.length);
    for (let i = 0; i < boxSlots.length; i++) {
      if (i < visible) {
        warehouseBoxInst.setMatrixAt(i, boxSlots[i]);
      } else {
        dummy.position.set(0, -100, 0);
        dummy.scale.set(0, 0, 0);
        dummy.updateMatrix();
        warehouseBoxInst.setMatrixAt(i, dummy.matrix);
      }
    }
    warehouseBoxInst.instanceMatrix.needsUpdate = true;
  };

  const updateQuarantineVisuals = (expiredCount: number, damagedCount: number) => {
    const expVis = Math.min(expItems.length, expiredCount);
    const dmgVis = Math.min(dmgItems.length, damagedCount);
    for (let i = 0; i < expItems.length; i++) expItems[i].visible = i < expVis;
    for (let i = 0; i < dmgItems.length; i++) dmgItems[i].visible = i < dmgVis;
  };

  const updateReceivingVisuals = (crateCount: number) => {
    const vis = Math.min(receivingCrates.length, Math.max(0, Math.round(crateCount)));
    for (let i = 0; i < receivingCrates.length; i++) {
      receivingCrates[i].visible = i < vis;
    }
  };

  const updateExtraRacks = (extraRackCount: number) => {
    for (let i = 0; i < extraRackGroups.length; i++) {
      extraRackGroups[i].visible = i < extraRackCount;
    }
  };

  return {
    group,
    hitboxes,
    customerVehicles,
    updateWarehouseBoxes,
    updateQuarantineVisuals,
    updateReceivingVisuals,
    updateExtraRacks,
    dockShutter,
    destructionPackage,
  };
}
