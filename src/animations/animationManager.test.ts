import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { AnimationManager } from './animationManager';
import { buildCharacterRig, ExpiredTruckRig, TruckRig } from '../models/actorsAndTruck';
import {
  BUILDING,
  DESTRUCTION_CONTAINER_POSITION,
  DESTRUCTION_CONTAINER_STAFF_POINT,
  EXPIRED_ACCESS_DOOR,
  WASTE_TRUCK_PATH,
} from '../models/layoutCoords';
import {
  ExpiredTruckManifestItem,
  ShipmentOrder,
  WasteTruckManifestItem,
} from '../types/inventory';

function makeTruckRig(): TruckRig {
  const group = new THREE.Group();
  const rearDoor = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 0.1));
  const sideDoor = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1, 1));
  group.add(rearDoor, sideDoor);
  const cargoCrates = Array.from({ length: 8 }, () => new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.3, 0.3)));
  cargoCrates.forEach((crate) => group.add(crate));
  return { group, rearDoor, sideDoor, wheels: [], cargoCrates };
}

function makeExpiredTruckRig(): ExpiredTruckRig {
  return {
    ...makeTruckRig(),
    returnCargoCrates: Array.from({ length: 8 }, () => new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.3, 0.3))),
    disposalCargoCrates: Array.from({ length: 8 }, () => new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.3, 0.3))),
  };
}

test('runs separate K5 return and K6 disposal tasks with three independent trucks', () => {
  const shipment: ShipmentOrder = {
    id: 1,
    productId: 'tisu',
    productName: 'Tisu',
    kategori: 'Kebutuhan Rumah Tangga',
    totalQty: 20,
    condition: 'NORMAL',
    source: 'Test',
    crates: [{
      productId: 'tisu',
      productName: 'Tisu',
      goodQty: 20,
      badQty: 0,
      condition: 'NORMAL',
    }],
  };
  let queuedShipment: ShipmentOrder | null = shipment;
  let returnManifest: ExpiredTruckManifestItem[] = [{
    productId: 'tisu',
    productName: 'Tisu',
    qty: 100,
    canReturn: true,
  }];
  let disposalManifest: ExpiredTruckManifestItem[] = [{
    productId: 'tisu',
    productName: 'Tisu',
    qty: 100,
    canReturn: false,
  }];
  let wasteManifest: WasteTruckManifestItem[] = [];
  let expiredCallActive = true;
  let wasteCallActive = false;
  let returnQty = 0;
  let disposedQty = 0;
  let wasteHauledQty = 0;
  let receivedCrates = 0;
  const dockShutter = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 0.1));
  const destructionPackage = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.3, 0.3));
  const staffRigs = [0x2563eb, 0x15803d, 0xea580c, 0xc2410c, 0x7f1d1d].map((color) =>
    buildCharacterRig({ isStaff: true, shirtColor: color, pantsColor: 0x334155, vestColor: color, capColor: color })
  );
  const deliveryTruck = makeTruckRig();
  const expiredTruck = makeExpiredTruckRig();
  const wasteTruck = makeTruckRig();
  const manager = new AnimationManager(
    deliveryTruck,
    expiredTruck,
    wasteTruck,
    dockShutter,
    destructionPackage,
    staffRigs,
    {
      pullNextShipment: () => {
        const next = queuedShipment;
        queuedShipment = null;
        return next;
      },
      getQueuedShipmentCount: () => queuedShipment ? 1 : 0,
      onCrateDelivered: () => { receivedCrates += 1; },
      onReceivingCratesChange: () => {},
      getExpiredTruckCallActive: () => expiredCallActive,
      getExpiredTruckManifest: () => returnManifest,
      commitExpiredTruckLoad: (_productId, qty) => {
        if (qty > 100 || returnManifest.length === 0) return { ok: false, qty: 0, error: 'Manifest kosong' };
        returnQty += qty;
        returnManifest = [];
        return { ok: true, qty };
      },
      completeExpiredTruckCall: () => { expiredCallActive = false; },
      getExpiredWasteManifest: () => disposalManifest,
      commitExpiredWasteDisposal: (_productId, qty) => {
        if (disposalManifest.length === 0) return { ok: false, qty: 0, error: 'Manifest kosong' };
        disposedQty += qty;
        disposalManifest = [];
        wasteManifest = [{ productId: 'tisu', productName: 'Tisu', qty }];
        wasteCallActive = true;
        return { ok: true, qty };
      },
      getWasteTruckCallActive: () => wasteCallActive,
      getWasteTruckManifest: () => wasteManifest,
      commitWasteTruckLoad: (manifest) => {
        const qty = manifest.reduce((sum, item) => sum + item.qty, 0);
        wasteHauledQty += qty;
        wasteManifest = [];
        return { ok: true, qty };
      },
      completeWasteTruckCall: () => { wasteCallActive = false; },
    }
  );

  assert.equal(manager.getStaffSnapshots().length, 5);
  assert.equal(manager.getStaffSnapshots().find((staff) => staff.kode === 'K5')?.tim, 'RETUR_PEMUSNAHAN');
  assert.equal(manager.getStaffSnapshots().find((staff) => staff.kode === 'K6')?.tim, 'PEMBUANGAN');

  const k2Home = staffRigs[1].group.position.clone();
  manager.setK2ManualMode(true);
  assert.equal(staffRigs[1].group.visible, false);
  manager.handleEvents([{
    id: 99,
    tick: 0,
    type: 'RESTOCK_BERHASIL',
    fixtureId: 'rak_mie',
    qty: 10,
    label: 'RESTOCK BERHASIL',
    color: '#16a34a',
  }]);
  manager.update(0.1);
  assert.deepEqual(staffRigs[1].group.position.toArray(), k2Home.toArray());
  manager.setK2ManualMode(false);
  assert.equal(staffRigs[1].group.visible, true);

  let sawMultipleTrucks = false;
  let sawReturnWorker = false;
  let sawDisposalWorker = false;
  let crossedReturnDoor = false;
  let crossedDisposalDoor = false;
  let previousK5X = staffRigs[3].group.position.x;
  let previousK6X = staffRigs[4].group.position.x;
  let minReturnTruckDistance = Number.POSITIVE_INFINITY;
  let minWasteTruckDistance = Number.POSITIVE_INFINITY;
  let minDisposalWorkerBinDistance = Number.POSITIVE_INFINITY;
  let completed = false;

  for (let frame = 0; frame < 9000; frame += 1) {
    manager.update(0.08);
    const truck = manager.getTruckSnapshot();
    const returnTruck = manager.getExpiredTruckSnapshot();
    const wasteTruckSnapshot = manager.getWasteTruckSnapshot();
    const k5 = manager.getStaffSnapshots().find((staff) => staff.kode === 'K5');
    const k6 = manager.getStaffSnapshots().find((staff) => staff.kode === 'K6');
    if (truck.state !== 'WAITING_FOR_TRUCK' && returnTruck.state !== 'WAITING') {
      sawMultipleTrucks = true;
      minReturnTruckDistance = Math.min(minReturnTruckDistance, expiredTruck.group.position.distanceTo(deliveryTruck.group.position));
    }
    if (truck.state !== 'WAITING_FOR_TRUCK' && wasteTruckSnapshot.state !== 'WAITING') {
      sawMultipleTrucks = true;
      minWasteTruckDistance = Math.min(minWasteTruckDistance, wasteTruck.group.position.distanceTo(deliveryTruck.group.position));
    }
    if (returnTruck.state !== 'WAITING' && wasteTruckSnapshot.state !== 'WAITING') {
      sawMultipleTrucks = true;
      minReturnTruckDistance = Math.min(minReturnTruckDistance, expiredTruck.group.position.distanceTo(wasteTruck.group.position));
    }
    if (k5?.status !== 'Menunggu tugas' && k5?.status !== 'Menunggu truk') sawReturnWorker = true;
    if (k6?.status !== 'Menunggu tugas' && k6?.status !== 'Menunggu truk') sawDisposalWorker = true;
    if (k6?.lokasi === 'Tempat Sampah') {
      minDisposalWorkerBinDistance = Math.min(
        minDisposalWorkerBinDistance,
        staffRigs[4].group.position.distanceTo(new THREE.Vector3(
          DESTRUCTION_CONTAINER_POSITION.x,
          DESTRUCTION_CONTAINER_POSITION.y,
          DESTRUCTION_CONTAINER_POSITION.z
        ))
      );
    }

    const k5x = staffRigs[3].group.position.x;
    const k6x = staffRigs[4].group.position.x;
    const doorMinZ = EXPIRED_ACCESS_DOOR.centerZ - EXPIRED_ACCESS_DOOR.width / 2;
    const doorMaxZ = EXPIRED_ACCESS_DOOR.centerZ + EXPIRED_ACCESS_DOOR.width / 2;
    if ((previousK5X > BUILDING.minX && k5x <= BUILDING.minX) || (previousK5X < BUILDING.minX && k5x >= BUILDING.minX)) {
      crossedReturnDoor ||= staffRigs[3].group.position.z >= doorMinZ && staffRigs[3].group.position.z <= doorMaxZ;
    }
    if ((previousK6X > BUILDING.minX && k6x <= BUILDING.minX) || (previousK6X < BUILDING.minX && k6x >= BUILDING.minX)) {
      crossedDisposalDoor ||= staffRigs[4].group.position.z >= doorMinZ && staffRigs[4].group.position.z <= doorMaxZ;
    }
    previousK5X = k5x;
    previousK6X = k6x;
    if (destructionPackage.visible) sawDisposalWorker = true;

    if (
      queuedShipment === null
      && !expiredCallActive
      && !wasteCallActive
      && manager.getTruckSnapshot().state === 'WAITING_FOR_TRUCK'
      && manager.getExpiredTruckSnapshot().state === 'WAITING'
      && manager.getWasteTruckSnapshot().state === 'WAITING'
      && manager.getStaffSnapshots().every((staff) => staff.status === 'Menunggu tugas' || staff.status === 'Menunggu truk')
      && receivedCrates === 1
      && returnQty === 100
      && disposedQty === 100
      && wasteHauledQty === 100
    ) {
      completed = true;
      break;
    }
  }

  assert.equal(completed, true);
  assert.equal(sawMultipleTrucks, true);
  assert.equal(sawReturnWorker, true);
  assert.equal(sawDisposalWorker, true);
  assert.equal(crossedReturnDoor, true);
  assert.equal(crossedDisposalDoor, true);
  assert.ok(minReturnTruckDistance > 10);
  assert.ok(minWasteTruckDistance > 10);
  assert.ok(minDisposalWorkerBinDistance >= 1.2);
  assert.equal(returnQty, 100);
  assert.equal(disposedQty, 100);
  assert.equal(wasteHauledQty, 100);
  assert.equal(manager.getWasteTruckSnapshot().state, 'WAITING');
  manager.reset();
  assert.equal(manager.getTruckSnapshot().state, 'WAITING_FOR_TRUCK');
  assert.equal(manager.getExpiredTruckSnapshot().state, 'WAITING');
  assert.equal(manager.getWasteTruckSnapshot().state, 'WAITING');
  assert.equal(deliveryTruck.group.visible, false);
  assert.equal(expiredTruck.group.visible, false);
  assert.equal(wasteTruck.group.visible, false);
  assert.equal(staffRigs[4].group.position.distanceTo(new THREE.Vector3(-5.5, BUILDING.floorY, -4.85)), 0);
  assert.equal(destructionPackage.visible, false);
  assert.ok(Math.abs(DESTRUCTION_CONTAINER_STAFF_POINT.x - DESTRUCTION_CONTAINER_POSITION.x) > 1.2);
  assert.ok(WASTE_TRUCK_PATH.dockStop.z + 3.1 < BUILDING.minZ);
  assert.ok(Math.abs(WASTE_TRUCK_PATH.dockStop.x - DESTRUCTION_CONTAINER_POSITION.x) > 2.09);
});
