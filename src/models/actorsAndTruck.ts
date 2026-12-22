import * as THREE from 'three';
import {
  createCardboardTexture,
  createExpiredTruckSideTexture,
  createTruckSideTexture,
  createWasteTruckSideTexture,
} from './textures';
import { TRUCK_SIDE_LOADING_ANCHOR } from './layoutCoords';

export interface TruckRig {
  group: THREE.Group;
  rearDoor: THREE.Mesh;
  sideDoor: THREE.Mesh;
  wheels: THREE.Mesh[];
  cargoCrates: THREE.Mesh[];
}

export interface ExpiredTruckRig extends TruckRig {
  returnCargoCrates: THREE.Mesh[];
  disposalCargoCrates: THREE.Mesh[];
}

export interface CharacterRig {
  group: THREE.Group;
  leftLeg: THREE.Mesh;
  rightLeg: THREE.Mesh;
  leftArm: THREE.Mesh;
  rightArm: THREE.Mesh;
  carriedBox: THREE.Mesh;
  carriedTintMat: THREE.MeshStandardMaterial;
  inspectProp: THREE.Mesh;
}

/**
 * Composite Low Poly HVR Logistics delivery box truck facing +Z locally.
 */
export function buildDeliveryTruck(maxAniso: number): TruckRig {
  const g = new THREE.Group();
  g.name = 'delivery_truck';

  const chassisMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.75, metalness: 0.3 });
  const cabMat = new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.35, metalness: 0.28 });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.12, metalness: 0.65 });
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.92 });
  const hubMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.3, metalness: 0.7 });

  const sideTex = createTruckSideTexture(maxAniso);
  const cargoSideMat = new THREE.MeshStandardMaterial({ map: sideTex, roughness: 0.48 });
  const cargoWhiteMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.48 });

  // Underframe chassis
  const chassis = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.35, 6.2), chassisMat);
  chassis.position.set(0, 0.56, 0);
  chassis.castShadow = true;
  g.add(chassis);

  // Cargo box (multi-material so side panels show HVR branding)
  const cargoBox = new THREE.Mesh(
    new THREE.BoxGeometry(2.26, 2.15, 4.3),
    [cargoSideMat, cargoSideMat, cargoWhiteMat, cargoWhiteMat, cargoWhiteMat, cargoWhiteMat]
  );
  cargoBox.name = 'truck_cargo_box';
  cargoBox.position.set(0, 1.82, -0.82);
  cargoBox.castShadow = true;
  cargoBox.receiveShadow = true;
  g.add(cargoBox);

  // Rear door remains part of the truck model; unloading uses the side access.
  const rearDoor = new THREE.Mesh(
    new THREE.BoxGeometry(1.9, 1.82, 0.08),
    new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.45, metalness: 0.5 })
  );
  rearDoor.position.set(0, 1.72, -2.99);
  g.add(rearDoor);

  const sideOpening = new THREE.Mesh(
    new THREE.BoxGeometry(0.02, 1.72, 1.92),
    new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.82 })
  );
  sideOpening.position.set(TRUCK_SIDE_LOADING_ANCHOR.x - 0.038, 1.82, TRUCK_SIDE_LOADING_ANCHOR.z);
  sideOpening.name = 'truck_side_loading_opening';
  g.add(sideOpening);

  const sideDoor = new THREE.Mesh(
    new THREE.BoxGeometry(0.08, 1.76, 1.96),
    cargoSideMat
  );
  sideDoor.position.set(TRUCK_SIDE_LOADING_ANCHOR.x + 0.01, 1.82, TRUCK_SIDE_LOADING_ANCHOR.z);
  sideDoor.name = 'truck_side_loading_door';
  sideDoor.castShadow = true;
  g.add(sideDoor);

  // Truck Cab (+Z front)
  const cab = new THREE.Mesh(new THREE.BoxGeometry(2.05, 1.72, 1.65), cabMat);
  cab.position.set(0, 1.48, 2.28);
  cab.castShadow = true;
  g.add(cab);

  const windshield = new THREE.Mesh(new THREE.BoxGeometry(1.88, 0.72, 0.14), glassMat);
  windshield.position.set(0, 1.78, 3.06);
  g.add(windshield);

  const sideWin = new THREE.Mesh(new THREE.BoxGeometry(2.08, 0.65, 0.92), glassMat);
  sideWin.position.set(0, 1.78, 2.38);
  g.add(sideWin);

  // Bumper & headlights
  const bumper = new THREE.Mesh(new THREE.BoxGeometry(2.14, 0.28, 0.22), chassisMat);
  bumper.position.set(0, 0.68, 3.12);
  g.add(bumper);

  const lightMat = new THREE.MeshStandardMaterial({ color: 0xfef9c3, emissive: 0xfde047, emissiveIntensity: 0.45 });
  [-0.72, 0.72].forEach((x) => {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.16, 0.06), lightMat);
    hl.position.set(x, 0.95, 3.11);
    g.add(hl);
  });

  // Wheels (6 wheels)
  const wheelGeo = new THREE.CylinderGeometry(0.42, 0.42, 0.28, 12);
  wheelGeo.rotateZ(Math.PI / 2);
  const wheels: THREE.Mesh[] = [];
  const wheelPositions: Array<[number, number]> = [
    [-1.02, 2.2],
    [1.02, 2.2],
    [-1.02, -0.8],
    [1.02, -0.8],
    [-1.02, -2.0],
    [1.02, -2.0],
  ];
  wheelPositions.forEach(([x, z]) => {
    const w = new THREE.Mesh(wheelGeo, tireMat);
    w.position.set(x, 0.42, z);
    w.castShadow = true;
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.3, 8), hubMat);
    hub.rotation.z = Math.PI / 2;
    w.add(hub);
    g.add(w);
    wheels.push(w);
  });

  // Click hitbox so users can inspect truck status
  const hit = new THREE.Mesh(
    new THREE.BoxGeometry(2.6, 3.1, 6.4),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  hit.position.set(0, 1.55, 0);
  hit.userData.selectableId = 'delivery_truck';
  g.add(hit);

  // Visible stack of crates beside the side-loading door (unloaded 1-by-1)
  const crateTex = createCardboardTexture(maxAniso);
  const cargoCrates: THREE.Mesh[] = [];
  const crateGeo = new THREE.BoxGeometry(0.58, 0.46, 0.56);
  const crateMat = new THREE.MeshStandardMaterial({ map: crateTex, color: 0x93c5fd, roughness: 0.72 });
  for (let i = 0; i < 6; i++) {
    const col = i % 2;
    const row = Math.floor(i / 2);
    const c = new THREE.Mesh(crateGeo, crateMat);
    c.position.set(col === 0 ? -0.36 : 0.36, 1.0 + row * 0.48, TRUCK_SIDE_LOADING_ANCHOR.z);
    c.castShadow = true;
    c.visible = false;
    g.add(c);
    cargoCrates.push(c);
  }

  return { group: g, rearDoor, sideDoor, wheels, cargoCrates };
}

export function buildExpiredDeliveryTruck(maxAniso: number): ExpiredTruckRig {
  const truck = buildDeliveryTruck(maxAniso);
  truck.group.name = 'expired_delivery_truck';
  const sideTexture = createExpiredTruckSideTexture(maxAniso);
  truck.group.traverse((object) => {
    if (object.userData.selectableId === 'delivery_truck') {
      object.userData.selectableId = 'expired_delivery_truck';
    }
    if (!(object instanceof THREE.Mesh)) return;
    const materials = Array.isArray(object.material) ? object.material : [object.material];
    materials.forEach((material) => {
      if (!(material instanceof THREE.MeshStandardMaterial)) return;
      if (material.color.getHex() === 0x2563eb) material.color.setHex(0xf97316);
      if (object.name === 'truck_cargo_box' || object.name === 'truck_side_loading_door') {
        material.map = sideTexture;
        material.needsUpdate = true;
      }
    });
  });
  truck.cargoCrates.forEach((crate) => (crate.visible = false));

  const crateGeometry = new THREE.BoxGeometry(0.52, 0.42, 0.5);
  const returnMaterial = new THREE.MeshStandardMaterial({ color: 0x22c55e, roughness: 0.72 });
  const disposalMaterial = new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.72 });
  const returnCargoCrates: THREE.Mesh[] = [];
  const disposalCargoCrates: THREE.Mesh[] = [];
  for (let row = 0; row < 3; row++) {
    const returnCrate = new THREE.Mesh(crateGeometry, returnMaterial);
    returnCrate.position.set(0.28, 1.0 + row * 0.44, TRUCK_SIDE_LOADING_ANCHOR.z);
    returnCrate.castShadow = true;
    returnCrate.visible = false;
    truck.group.add(returnCrate);
    returnCargoCrates.push(returnCrate);

    const disposalCrate = new THREE.Mesh(crateGeometry, disposalMaterial);
    disposalCrate.position.set(0.82, 1.0 + row * 0.44, TRUCK_SIDE_LOADING_ANCHOR.z);
    disposalCrate.castShadow = true;
    disposalCrate.visible = false;
    truck.group.add(disposalCrate);
    disposalCargoCrates.push(disposalCrate);
  }
  return { ...truck, returnCargoCrates, disposalCargoCrates };
}

export function buildWasteTruck(maxAniso: number): TruckRig {
  const truck = buildDeliveryTruck(maxAniso);
  truck.group.name = 'waste_truck';
  const sideTexture = createWasteTruckSideTexture(maxAniso);
  truck.group.traverse((object) => {
    if (object.userData.selectableId === 'delivery_truck') {
      object.userData.selectableId = 'waste_truck';
    }
    if (!(object instanceof THREE.Mesh)) return;
    const materials = Array.isArray(object.material) ? object.material : [object.material];
    materials.forEach((material) => {
      if (!(material instanceof THREE.MeshStandardMaterial)) return;
      if (material.color.getHex() === 0x2563eb) material.color.setHex(0x15803d);
      if (object.name === 'truck_cargo_box' || object.name === 'truck_side_loading_door') {
        material.map = sideTexture;
        material.needsUpdate = true;
      }
      if (object.geometry.type === 'BoxGeometry' && object.material instanceof THREE.MeshStandardMaterial &&
        object.material.color.getHex() === 0x93c5fd) {
        material.color.setHex(0xbbf7d0);
      }
    });
  });
  return truck;
}

/**
 * Articulated Low Poly character rig (Karyawan HVR Mart).
 * Pivoted at bottom-center (y = 0) so feet stay flush on floor.
 */
export function buildCharacterRig(opts: {
  isStaff: boolean;
  shirtColor: number;
  pantsColor: number;
  vestColor?: number;
  capColor?: number;
  skinColor?: number;
  hairColor?: number;
}): CharacterRig {
  const g = new THREE.Group();
  const skinMat = new THREE.MeshStandardMaterial({ color: opts.skinColor ?? 0xf1c27d, roughness: 0.78 });
  const shirtMat = new THREE.MeshStandardMaterial({ color: opts.shirtColor, roughness: 0.65 });
  const pantsMat = new THREE.MeshStandardMaterial({ color: opts.pantsColor, roughness: 0.78 });
  const hairMat = new THREE.MeshStandardMaterial({ color: opts.hairColor ?? 0x1e293b, roughness: 0.85 });

  // Legs (pivoted near hip)
  const legGeo = new THREE.BoxGeometry(0.16, 0.56, 0.16);
  legGeo.translate(0, -0.28, 0);
  const leftLeg = new THREE.Mesh(legGeo, pantsMat);
  leftLeg.position.set(-0.1, 0.56, 0);
  leftLeg.castShadow = true;
  g.add(leftLeg);

  const rightLeg = new THREE.Mesh(legGeo, pantsMat);
  rightLeg.position.set(0.1, 0.56, 0);
  rightLeg.castShadow = true;
  g.add(rightLeg);

  // Torso
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.56, 0.24), shirtMat);
  torso.position.set(0, 0.84, 0);
  torso.castShadow = true;
  g.add(torso);

  // Staff uniform vest accent stripe (team-colored!)
  if (opts.isStaff) {
    const vest = new THREE.Mesh(
      new THREE.BoxGeometry(0.44, 0.14, 0.26),
      new THREE.MeshStandardMaterial({ color: opts.vestColor ?? 0x22c55e, roughness: 0.48 })
    );
    vest.position.set(0, 0.92, 0);
    g.add(vest);
  }

  // Head
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.32, 0.32), skinMat);
  head.position.set(0, 1.32, 0);
  head.castShadow = true;
  g.add(head);

  // Hair or Staff cap (team-colored!)
  if (opts.isStaff) {
    const cap = new THREE.Mesh(
      new THREE.BoxGeometry(0.35, 0.12, 0.36),
      new THREE.MeshStandardMaterial({ color: opts.capColor ?? 0x15803d, roughness: 0.5 })
    );
    cap.position.set(0, 1.49, 0.01);
    g.add(cap);
    const visor = new THREE.Mesh(
      new THREE.BoxGeometry(0.32, 0.04, 0.14),
      new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.45 })
    );
    visor.position.set(0, 1.45, 0.21);
    g.add(visor);
  } else {
    const hair = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.14, 0.35), hairMat);
    hair.position.set(0, 1.48, -0.01);
    g.add(hair);
  }

  // Arms (pivoted near shoulder)
  const armGeo = new THREE.BoxGeometry(0.13, 0.48, 0.13);
  armGeo.translate(0, -0.21, 0);
  const leftArm = new THREE.Mesh(armGeo, shirtMat);
  leftArm.position.set(-0.28, 1.08, 0);
  leftArm.castShadow = true;
  g.add(leftArm);

  const rightArm = new THREE.Mesh(armGeo, shirtMat);
  rightArm.position.set(0.28, 1.08, 0);
  rightArm.castShadow = true;
  g.add(rightArm);

  // Small clipboard / barcode scanner prop visible during inspection
  const inspectProp = new THREE.Mesh(
    new THREE.BoxGeometry(0.16, 0.22, 0.03),
    new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.4 })
  );
  inspectProp.position.set(0.0, -0.34, 0.11);
  inspectProp.rotation.x = -0.7;
  inspectProp.visible = false;
  rightArm.add(inspectProp);

  // Carried box / product prop (follows character hands)
  const carriedTintMat = new THREE.MeshStandardMaterial({ color: 0xc99b66, roughness: 0.72 });
  const carriedBox = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.3, 0.34), carriedTintMat);
  carriedBox.position.set(0, 0.9, 0.36);
  carriedBox.visible = false;
  carriedBox.castShadow = true;
  g.add(carriedBox);

  return { group: g, leftLeg, rightLeg, leftArm, rightArm, carriedBox, carriedTintMat, inspectProp };
}
