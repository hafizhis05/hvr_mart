import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { buildCharacterRig } from '../models/actorsAndTruck';
import { SimulationStore } from '../store/simulationStore';
import {
  CustomerActivityManager,
  CustomerVehicle,
  getAvailableCustomerProduct,
} from './customerActivity';

function createTestVehicle(x: number, type: 'car' | 'motorcycle'): CustomerVehicle {
  const group = new THREE.Group();
  group.position.set(x, 0.02, 9.25);
  return {
    group,
    type,
    parking: new THREE.Vector3(x, 0.02, 9.25),
    spawn: new THREE.Vector3(x, 0.02, 24.5),
  };
}

function createManager(onPayment: () => boolean): CustomerActivityManager {
  const customerRigs = Array.from({ length: 4 }, (_, index) =>
    buildCharacterRig({
      isStaff: false,
      shirtColor: 0x2563eb + index * 0x10101,
      pantsColor: 0x334155,
    })
  );
  const vehicles = [
    createTestVehicle(-8.05, 'car'),
    createTestVehicle(-4.95, 'car'),
    createTestVehicle(4.1, 'motorcycle'),
    createTestVehicle(5.3, 'motorcycle'),
  ];
  return new CustomerActivityManager(customerRigs, vehicles, {
    getAvailableProduct: (fixtures) => fixtures.includes('rak_snack') ? 'snack' : null,
    confirmPayment: onPayment,
  });
}

test('customers use four unique vehicle slots and stop selling when stock is gone', () => {
  let stockAvailable = true;
  let successfulPayments = 0;
  const manager = createManager(() => {
    if (!stockAvailable) return false;
    stockAvailable = false;
    successfulPayments += 1;
    return true;
  });

  for (let frame = 0; frame < 260; frame += 1) {
    manager.update(0.05, true, 1);
    assert.ok(manager.getActiveCustomerCount() <= 4);
  }
  assert.equal(manager.getActiveCustomerCount(), 4);
  for (let frame = 260; frame < 2400; frame += 1) {
    manager.update(0.05, true, 1);
    assert.ok(manager.getActiveCustomerCount() <= 4);
  }

  assert.equal(successfulPayments, 1);
  for (let frame = 0; frame < 20000; frame += 1) {
    manager.update(0.05, true, 3);
    if (frame % 1000 === 0) assert.ok(manager.getActiveCustomerCount() <= 4);
  }
  assert.ok(manager.getActiveCustomerCount() <= 4);

  manager.reset();
  assert.equal(manager.getActiveCustomerCount(), 0);
  assert.equal(manager.hasPendingTransactions(), false);
});

test('customer vehicles and shoppers remain stopped while simulation is paused', () => {
  let paymentCount = 0;
  const manager = createManager(() => {
    paymentCount += 1;
    return true;
  });

  for (let frame = 0; frame < 240; frame += 1) manager.update(0.05, false, 3);
  assert.equal(manager.getActiveCustomerCount(), 0);
  assert.equal(paymentCount, 0);
});

test('customer selection skips shelf stock with no unexpired batches', () => {
  const snapshot = new SimulationStore().getSnapshot();
  const stale = snapshot.productIds
    .map((productId) => snapshot.products[productId])
    .find((product) => product.stokEtalase > 0);
  const sellable = snapshot.productIds
    .map((productId) => snapshot.products[productId])
    .find((product) => product.stokEtalase > 0 && product.config.id !== stale?.config.id);
  assert.ok(stale);
  assert.ok(sellable);

  const unavailableProduct = { ...stale, batches: [] };
  const testSnapshot = {
    ...snapshot,
    productIds: [stale.config.id, sellable.config.id],
    products: {
      ...snapshot.products,
      [stale.config.id]: unavailableProduct,
    },
  };
  assert.equal(
    getAvailableCustomerProduct(testSnapshot, [stale.config.fixtureId, sellable.config.fixtureId]),
    sellable.config.id
  );
});

test('customers record each confirmed payment once through the simulation store', () => {
  const store = new SimulationStore();
  const initialSnapshot = store.getSnapshot();
  const rigs = Array.from({ length: 4 }, (_, index) =>
    buildCharacterRig({
      isStaff: false,
      shirtColor: 0x2563eb + index * 0x10101,
      pantsColor: 0x334155,
    })
  );
  const vehicles = [
    createTestVehicle(-8.05, 'car'),
    createTestVehicle(-4.95, 'car'),
    createTestVehicle(4.1, 'motorcycle'),
    createTestVehicle(5.3, 'motorcycle'),
  ];
  let paymentEvents = 0;
  store.onEvents((events) => {
    paymentEvents += events.filter((event) => event.type === 'BARANG_KELUAR').length;
  });
  const manager = new CustomerActivityManager(rigs, vehicles, {
    getAvailableProduct: (fixtureIds) => getAvailableCustomerProduct(store.getSnapshot(), fixtureIds),
    confirmPayment: (productId) =>
      store.recordOutbound(productId, 1, undefined, 'Penjualan pelanggan otomatis').ok,
  });

  store.setSpeed(3);
  store.play();
  for (let frame = 0; frame < 8000; frame += 1) {
    store.advanceClock(0.05);
    manager.update(0.05, true, 3);
    if (frame % 100 === 0) assert.ok(manager.getActiveCustomerCount() <= 4);
  }

  const finalSnapshot = store.getSnapshot();
  const records = finalSnapshot.outboundHistory.filter(
    (record) => record.note === 'Penjualan pelanggan otomatis'
  );
  const salesQty = finalSnapshot.productIds.reduce(
    (total, productId) =>
      total + finalSnapshot.products[productId].totalKeluar - initialSnapshot.products[productId].totalKeluar,
    0
  );
  assert.ok(records.length > 0);
  assert.equal(records.length, paymentEvents);
  assert.equal(records.reduce((total, record) => total + record.qty, 0), salesQty);
  assert.ok(records.every((record) => record.etalaseBefore - record.etalaseAfter === 1));
});
