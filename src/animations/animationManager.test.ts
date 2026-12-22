import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { AnimationManager } from './animationManager';
import { CharacterRig, ExpiredTruckRig, TruckRig } from '../models/actorsAndTruck';
import { ExpiredTruckManifestItem, ShipmentOrder } from '../types/inventory';
import {
  BUILDING,
  EXPIRED_ACCESS_DOOR,
  EXPIRED_ACCESS_OUTSIDE_DOOR,
  EXPIRED_AREA_STAFF_HOME,
} from '../models/layoutCoords';

function makeCharacterRig(): CharacterRig {
  const group = new THREE.Group();
  const mesh = () => new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.1), new THREE.MeshStandardMaterial());
  const carriedBox = mesh();
  group.add(carriedBox);
  return {
    group,
    leftLeg: mesh(),
    rightLeg: mesh(),
    leftArm: mesh(),
    rightArm: mesh(),
    carriedBox,
    carriedTintMat: new THREE.MeshStandardMaterial(),
    inspectProp: mesh(),
  };
}

function makeTruckRig(): TruckRig {
  return {
    group: new THREE.Group(),
    rearDoor: new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.1), new THREE.MeshStandardMaterial()),
    sideDoor: new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.1), new THREE.MeshStandardMaterial()),
    wheels: [],
    cargoCrates: [new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.1), new THREE.MeshStandardMaterial())],
  };
}

test('return/disposal truck and K5 operate independently from inbound delivery', () => {
  const inboundTruck = makeTruckRig();
  const expiredTruck = {
    ...makeTruckRig(),
    returnCargoCrates: Array.from({ length: 3 }, () => new THREE.Mesh()),
    disposalCargoCrates: Array.from({ length: 3 }, () => new THREE.Mesh()),
  } satisfies ExpiredTruckRig;
  const manifest: ExpiredTruckManifestItem[] = [
    { productId: 'returnable', productName: 'Produk Retur', qty: 1, canReturn: true },
    { productId: 'disposal', productName: 'Produk Musnah', qty: 2, canReturn: false },
  ];
  const shipment: ShipmentOrder = {
    id: 1,
    productId: 'inbound',
    productName: 'Produk Masuk',
    kategori: 'Makanan',
    totalQty: 1,
    condition: 'NORMAL',
    source: 'Test',
    crates: [{ productId: 'inbound', productName: 'Produk Masuk', goodQty: 1, badQty: 0, condition: 'NORMAL' }],
  };
  let shipmentPending = true;
  let truckCallActive = true;
  let returnedQty = 0;
  let disposedQty = 0;
  let sawBothTrucksAtOnce = false;
  let sawDamagedPackaging = false;
  let sawPackageInDestructionContainer = false;
  const staffRigs = Array.from({ length: 4 }, makeCharacterRig);
  const k5Rig = staffRigs[3];
  let previousK5Position = k5Rig.group.position.clone();
  const westWallCrossings: number[] = [];
  const rackFootprints = [
    { minX: -8.1, maxX: -6.1, minZ: -6.375, maxZ: -5.325 },
    { minX: -8.1, maxX: -6.1, minZ: -3.675, maxZ: -2.625 },
  ];
  const destructionPackage = new THREE.Mesh(
    new THREE.BoxGeometry(0.1, 0.1, 0.1),
    new THREE.MeshStandardMaterial()
  );

  const manager = new AnimationManager(
    inboundTruck,
    expiredTruck,
    destructionPackage,
    new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.1), new THREE.MeshStandardMaterial()),
    staffRigs,
    {
      pullNextShipment: () => {
        if (!shipmentPending) return null;
        shipmentPending = false;
        return shipment;
      },
      getQueuedShipmentCount: () => 0,
      onCrateDelivered: () => undefined,
      getExpiredTruckCallActive: () => truckCallActive,
      getExpiredTruckManifest: () => manifest.slice(),
      commitExpiredTruckLoad: (productId, qty) => {
        const index = manifest.findIndex((item) => item.productId === productId);
        if (index < 0) return { ok: false, qty: 0, error: 'Manifest item missing' };
        const [item] = manifest.splice(index, 1);
        if (item.canReturn) returnedQty += qty;
        else disposedQty += qty;
        return { ok: true, qty };
      },
      completeExpiredTruckCall: () => {
        truckCallActive = false;
      },
    }
  );

  for (let frame = 0; frame < 2500; frame++) {
    manager.update(0.08);
    const currentK5Position = k5Rig.group.position;
    const intersectsQuarantineRack = rackFootprints.some(
      ({ minX, maxX, minZ, maxZ }) =>
        currentK5Position.x + 0.21 > minX &&
        currentK5Position.x - 0.21 < maxX &&
        currentK5Position.z + 0.12 > minZ &&
        currentK5Position.z - 0.12 < maxZ
    );
    assert.equal(intersectsQuarantineRack, false, 'K5 route should stay clear of both quarantine racks');
    const wallX = BUILDING.minX + 0.13;
    const crossedWestWall =
      (previousK5Position.x < wallX && currentK5Position.x >= wallX) ||
      (previousK5Position.x > wallX && currentK5Position.x <= wallX);
    if (crossedWestWall) {
      const crossingZ = (previousK5Position.z + currentK5Position.z) / 2;
      if (crossingZ >= BUILDING.minZ && crossingZ <= BUILDING.maxZ) {
        westWallCrossings.push(crossingZ);
      }
    }
    previousK5Position = currentK5Position.clone();
    sawBothTrucksAtOnce ||= inboundTruck.group.visible && expiredTruck.group.visible;
    sawDamagedPackaging ||= Boolean(
      manager.getStaffSnapshots().find((staff) => staff.kode === 'K5')?.status === 'Merusak kemasan'
    );
    sawPackageInDestructionContainer ||= destructionPackage.visible;
    if (
      !truckCallActive &&
      manager.getTruckSnapshot().state === 'WAITING_FOR_TRUCK' &&
      manager.getExpiredTruckSnapshot().state === 'WAITING' &&
      k5Rig.group.position.distanceTo(
        new THREE.Vector3(EXPIRED_AREA_STAFF_HOME.x, EXPIRED_AREA_STAFF_HOME.y, EXPIRED_AREA_STAFF_HOME.z)
      ) < 0.01
    ) {
      break;
    }
  }

  assert.equal(sawBothTrucksAtOnce, true);
  assert.equal(sawDamagedPackaging, true);
  assert.equal(sawPackageInDestructionContainer, true);
  assert.ok(westWallCrossings.length >= 2, 'K5 should enter and leave through the dedicated west-wall door');
  westWallCrossings.forEach((z) => {
    assert.ok(
      Math.abs(z - EXPIRED_ACCESS_DOOR.centerZ) <= EXPIRED_ACCESS_DOOR.width / 2 - 0.12,
      `K5 crossed the west wall outside its doorway at z=${z}`
    );
  });
  assert.deepEqual(
    { x: k5Rig.group.position.x, z: k5Rig.group.position.z },
    { x: EXPIRED_AREA_STAFF_HOME.x, z: EXPIRED_AREA_STAFF_HOME.z }
  );
  assert.equal(truckCallActive, false);
  assert.equal(returnedQty, 1);
  assert.equal(disposedQty, 2);
  assert.equal(manager.getExpiredTruckSnapshot().returnQty, 1);
  assert.equal(manager.getExpiredTruckSnapshot().disposalQty, 2);
  assert.deepEqual(
    manager.getStaffSnapshots().map((staff) => staff.kode),
    ['K1', 'K2', 'K3', 'K5']
  );
});
