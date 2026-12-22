import assert from 'node:assert/strict';
import test from 'node:test';
import { getUnexpiredBatchQty, isBatchNearExpiry, SystemDynamicsEngine } from './systemDynamics';
import { PersistedEngineState } from './systemDynamics';
import { ProductState } from '../types/inventory';
import { SimulationStore } from '../store/simulationStore';

function totalPhysicalStock(engine: SystemDynamicsEngine): number {
  return engine.productIds.reduce((total, id) => total + engine.products[id].stokFisik, 0);
}

test('calls returns at 100 eligible units and drains 250 in trips of 100, 100, and 50', () => {
  const engine = new SystemDynamicsEngine();
  engine.params.autoRestock = false;
  const product = engine.products.tisu;
  assert.equal(engine.updateProductConfig(product.config.id, { canReturn: true }).ok, true);
  const beforeInbound = totalPhysicalStock(engine);

  engine.applyBarangMasuk(product.config.id, 500);
  const afterInbound = totalPhysicalStock(engine);
  assert.equal(afterInbound - beforeInbound, 500);

  assert.equal(engine.applyKedaluwarsa(product.config.id, 99, 'test', 'gudang').ok, true);
  assert.equal(engine.expiredTruckCallActive, false);
  assert.equal(engine.applyKedaluwarsa(product.config.id, 1, 'test', 'gudang').ok, true);
  assert.equal(engine.expiredTruckCallActive, true);
  assert.equal(engine.applyKedaluwarsa(product.config.id, 150, 'test', 'gudang').ok, true);
  assert.equal(engine.getReturnableExpiredQty(), 250);
  assert.equal(engine.getCapacityInfo().expiredUsed, 250);
  assert.equal(engine.getCapacityInfo().expiredQueued, 0);
  assert.equal(totalPhysicalStock(engine), afterInbound);

  const trips: number[] = [];
  for (const qty of [100, 100, 50]) {
    const returned = engine.commitExpiredTruckLoad(product.config.id, qty);
    assert.equal(returned.ok, true);
    assert.equal(returned.events[0].type, 'RETUR_KE_SUPPLIER');
    assert.equal(totalPhysicalStock(engine), afterInbound - trips.reduce((sum, item) => sum + item, 0) - qty);
    trips.push(qty);
    engine.completeExpiredTruckCall();
    assert.equal(engine.expiredTruckCallActive, trips.length < 3);
  }
  assert.deepEqual(trips, [100, 100, 50]);
  assert.equal(engine.products[product.config.id].totalRetur, 250);
  assert.equal(engine.logs[0].qty, 50);
  assert.equal(engine.logs[0].productName, product.config.nama);
  assert.equal(totalPhysicalStock(engine), afterInbound - 250);
  assert.equal(engine.commitExpiredTruckLoad(product.config.id, 1).ok, false);

  const restored = new SystemDynamicsEngine();
  assert.equal(restored.hydrate(engine.serialize()), true);
  assert.equal(restored.products[product.config.id].totalRetur, 250);
  assert.equal(restored.logs[0].type, 'RETUR_KE_SUPPLIER');
});

test('returns damaged and misdelivered stock in 100-unit trips and recovers legacy saves', () => {
  const engine = new SystemDynamicsEngine();
  engine.params.autoRestock = false;
  engine.damagedCapacity = 500;
  const product = engine.products.tisu;
  engine.updateProductConfig(product.config.id, { canReturn: false });
  engine.applyBarangMasuk(product.config.id, 300);
  const afterInbound = totalPhysicalStock(engine);

  assert.equal(engine.applyRusak(product.config.id, 99, 'test', 'gudang').ok, true);
  assert.equal(engine.expiredTruckCallActive, false);
  assert.equal(engine.applyRusak(product.config.id, 1, 'test', 'gudang').ok, true);
  assert.equal(engine.expiredTruckCallActive, true);
  assert.equal(engine.applyRusak(product.config.id, 130, 'test', 'gudang').ok, true);
  assert.equal(product.stokRusak, 230);

  const legacyState = engine.serialize();
  legacyState.expiredTruckCallActive = false;
  const restored = new SystemDynamicsEngine();
  assert.equal(restored.hydrate(legacyState), true);
  assert.equal(restored.expiredTruckCallActive, true);
  assert.equal(restored.getReturnableExpiredQty(), 230);

  const trips: number[] = [];
  for (const qty of [100, 100, 30]) {
    assert.equal(restored.commitExpiredTruckLoad(product.config.id, qty, 'damaged').ok, true);
    trips.push(qty);
    restored.completeExpiredTruckCall();
    assert.equal(restored.expiredTruckCallActive, trips.length < 3);
    assert.ok(restored.products[product.config.id].stokRusak >= 0);
  }
  assert.deepEqual(trips, [100, 100, 30]);
  assert.equal(restored.products[product.config.id].stokRusak, 0);
  assert.equal(restored.products[product.config.id].totalRetur, 230);
  assert.equal(totalPhysicalStock(restored), afterInbound - 230);
});

test('sends only non-returnable expired goods to the bin and calls the waste truck at 100', () => {
  const engine = new SystemDynamicsEngine();
  engine.params.autoRestock = false;
  const product = engine.products.tisu;
  assert.equal(engine.updateProductConfig(product.config.id, { canReturn: false }).ok, true);
  const beforeInbound = totalPhysicalStock(engine);
  engine.applyBarangMasuk(product.config.id, 150);
  const afterInbound = totalPhysicalStock(engine);
  assert.equal(engine.applyKedaluwarsa(product.config.id, 100, 'test', 'gudang').ok, true);
  assert.equal(engine.expiredTruckCallActive, false);
  assert.equal(engine.wasteTruckCallActive, false);

  const rejectedReturn = engine.commitExpiredTruckLoad(product.config.id, 1);
  assert.equal(rejectedReturn.ok, false);
  const firstMove = engine.commitExpiredWasteDisposal(product.config.id, 99);
  assert.equal(firstMove.ok, true);
  assert.equal(firstMove.events[0].type, 'PEMBUANGAN_KE_TEMPAT_SAMPAH');
  assert.equal(engine.products[product.config.id].stokKedaluwarsa, 1);
  assert.equal(engine.products[product.config.id].stokTempatSampah, 99);
  assert.equal(engine.wasteTruckCallActive, false);
  assert.equal(totalPhysicalStock(engine), afterInbound);

  const secondMove = engine.commitExpiredWasteDisposal(product.config.id, 1);
  assert.equal(secondMove.ok, true);
  assert.equal(engine.wasteTruckCallActive, true);
  assert.equal(engine.getWasteTruckManifest()[0].qty, 100);
  assert.equal(totalPhysicalStock(engine), afterInbound);

  const load = engine.commitWasteTruckLoad(engine.getWasteTruckManifest());
  assert.equal(load.ok, true);
  assert.equal(load.qty, 100);
  assert.equal(load.events[0].type, 'PENGANGKUTAN_SAMPAH');
  assert.equal(engine.products[product.config.id].stokTempatSampah, 0);
  assert.equal(engine.products[product.config.id].stokKedaluwarsa, 0);
  assert.equal(totalPhysicalStock(engine), afterInbound - 100);
  engine.completeWasteTruckCall();
  assert.equal(engine.wasteTruckCallActive, false);
  assert.equal(beforeInbound + 150, afterInbound);
});

test('continues a 200-unit return cycle as two serialized trips', () => {
  const engine = new SystemDynamicsEngine();
  engine.params.autoRestock = false;
  const product = engine.products.tisu;
  engine.updateProductConfig(product.config.id, { canReturn: true });
  engine.applyBarangMasuk(product.config.id, 200);
  engine.applyKedaluwarsa(product.config.id, 200, 'test', 'gudang');
  const trips: number[] = [];

  while (engine.expiredTruckCallActive) {
    const qty = Math.min(100, product.stokKedaluwarsa);
    assert.equal(engine.commitExpiredTruckLoad(product.config.id, qty).ok, true);
    trips.push(qty);
    engine.completeExpiredTruckCall();
  }

  assert.deepEqual(trips, [100, 100]);
  assert.equal(product.stokKedaluwarsa, 0);
});

test('limits the multi-product return manifest to 100 units per trip', () => {
  const store = new SimulationStore();
  const productIds = ['tisu', 'pasta_gigi', 'deterjen', 'makanan_kaleng'] as const;
  for (const productId of productIds) {
    assert.equal(store.updateProductConfig(productId, { canReturn: true }).ok, true);
  }
  for (const productId of productIds) {
    const qty = store.getSnapshot().products[productId].stokGudang;
    assert.ok(qty > 0);
    assert.equal(store.triggerKedaluwarsa(productId, qty, 'gudang').ok, true);
  }

  const manifest = store.getExpiredTruckManifest();
  assert.equal(manifest.reduce((sum, item) => sum + item.qty, 0), 100);
  const firstItem = manifest[0];
  assert.ok(firstItem);
  assert.equal(store.commitExpiredTruckLoad(firstItem.productId, firstItem.qty).ok, true);
  assert.equal(
    store.getExpiredTruckManifest().reduce((sum, item) => sum + item.qty, 0),
    100 - firstItem.qty
  );
});

test('return manifest includes damaged stock and commits it from the correct area', () => {
  const store = new SimulationStore();
  const snapshot = store.getSnapshot();
  const products = snapshot.productIds
    .map((productId) => snapshot.products[productId])
    .sort((a, b) => {
      const aStock = Math.max(getUnexpiredBatchQty(a.warehouseBatches), getUnexpiredBatchQty(a.batches));
      const bStock = Math.max(getUnexpiredBatchQty(b.warehouseBatches), getUnexpiredBatchQty(b.batches));
      return bStock - aStock;
    });
  let remaining = 100;
  for (const product of products) {
    if (remaining === 0) break;
    const warehouseQty = getUnexpiredBatchQty(product.warehouseBatches);
    const shelfQty = getUnexpiredBatchQty(product.batches);
    const source = warehouseQty > 0 ? 'gudang' : 'etalase';
    const qty = Math.min(remaining, source === 'gudang' ? warehouseQty : shelfQty);
    if (qty === 0) continue;
    assert.equal(store.updateProductConfig(product.config.id, { canReturn: false }).ok, true);
    assert.equal(store.triggerRusak(product.config.id, qty, source).ok, true);
    remaining -= qty;
  }
  assert.equal(remaining, 0);
  assert.equal(store.getSnapshot().expiredTruckCallActive, true);

  const manifest = store.getExpiredTruckManifest();
  assert.equal(manifest.reduce((sum, item) => sum + item.qty, 0), 100);
  assert.ok(manifest.every((item) => item.source === 'damaged'));
  const item = manifest[0];
  assert.ok(item);
  const before = store.getSnapshot().products[item.productId];
  assert.equal(store.commitExpiredTruckLoad(item.productId, item.qty, item.source).ok, true);
  const after = store.getSnapshot().products[item.productId];
  assert.equal(after.stokRusak, before.stokRusak - item.qty);
  assert.equal(after.totalRetur, item.qty);
});

test('keeps pause, resume, speed options, one-hour stepping, and reset functional', () => {
  const store = new SimulationStore();
  store.advanceClock(100);
  assert.equal(store.getSnapshot().tick, 0);

  store.resume();
  store.setSpeed(0.5);
  store.advanceClock(4.2);
  assert.equal(store.getSnapshot().tick, 0);
  store.advanceClock(4.2);
  assert.equal(store.getSnapshot().tick, 1);

  store.pause();
  store.advanceClock(100);
  assert.equal(store.getSnapshot().tick, 1);
  assert.equal(store.getSnapshot().paused, true);

  for (const speed of [0.5, 1, 2, 3]) {
    store.setSpeed(speed);
    assert.equal(store.getSnapshot().speed, speed);
  }
  store.resume();
  store.setSpeed(3);
  store.advanceClock(1.41);
  assert.equal(store.getSnapshot().tick, 2);

  store.stepOnce();
  assert.equal(store.getSnapshot().tick, 3);
  store.reset();
  assert.equal(store.getSnapshot().tick, 0);
  assert.equal(store.getSnapshot().paused, true);
});

test('restocks earliest-expiring batches first and rejects expired sales', () => {
  const engine = new SystemDynamicsEngine();
  engine.params.autoRestock = false;
  const product = engine.products.roti;
  product.stokGudang = 6;
  product.warehouseBatches = [
    { qty: 3, ageTicks: 100, shelfLifeTicks: 1000 },
    { qty: 3, ageTicks: 800, shelfLifeTicks: 1000 },
  ];
  product.stokEtalase = 0;
  product.batches = [];

  const restock = engine.applyRestock(product.config.id, 3);
  assert.equal(restock.ok, true);
  assert.equal(product.batches[0].ageTicks, 800);

  product.batches[0].ageTicks = product.batches[0].shelfLifeTicks;
  assert.equal(getUnexpiredBatchQty(product.batches), 0);
  const sale = engine.recordOutbound(product.config.id, 1, undefined, undefined, 'SITI');
  assert.equal(sale.ok, false);
  assert.match(sale.error ?? '', /kedaluwarsa/i);
});

test('migrates v2 stock, batches and over-capacity expired goods without loss', () => {
  const source = new SystemDynamicsEngine();
  const legacy = JSON.parse(JSON.stringify(source.serialize())) as PersistedEngineState;
  legacy.version = 2;
  delete (legacy as Partial<PersistedEngineState>).expiredTruckCallActive;
  delete (legacy as Partial<PersistedEngineState>).expiredTruckLoadQty;
  delete (legacy as Partial<PersistedEngineState>).wasteTruckCallActive;
  delete (legacy as Partial<PersistedEngineState>).simulationStartDate;

  for (const id of legacy.productIds) {
    const product = legacy.products[id] as ProductState;
    product.config.shelfLifeTicks /= 24;
    for (const batch of product.batches) {
      batch.ageTicks /= 24;
      batch.shelfLifeTicks /= 24;
    }
    delete (product as { warehouseBatches?: unknown }).warehouseBatches;
    delete (product as { stokAntreanKedaluwarsa?: number }).stokAntreanKedaluwarsa;
    delete (product as Partial<ProductState>).stokTempatSampah;
    delete (product as Partial<ProductState>).totalRetur;
    delete (product as Partial<ProductState>).totalPemusnahan;
    delete (product as Partial<ProductState>).totalPembuangan;
    delete (product as Partial<ProductState>).totalSampahDiangkut;
  }
  const target = legacy.products.tisu;
  target.config.canReturn = true;
  target.stokKedaluwarsa = 422;
  target.stokFisik += 422;

  const engine = new SystemDynamicsEngine();
  assert.equal(engine.hydrate(legacy), true);
  assert.equal(engine.getCapacityInfo().expiredUsed, 400);
  assert.equal(engine.getCapacityInfo().expiredQueued, 22);
  assert.equal(engine.expiredTruckCallActive, true);
  assert.equal(engine.products.tisu.totalRetur, 0);
  assert.equal(engine.products.tisu.totalPemusnahan, 0);
  assert.equal(engine.products.tisu.warehouseBatches.reduce((sum, batch) => sum + batch.qty, 0), engine.products.tisu.stokGudang);
  assert.equal(engine.products.tisu.config.shelfLifeTicks, 60 * 24);

  const savedV3 = source.serialize();
  savedV3.version = 3;
  for (const id of savedV3.productIds) {
    delete (savedV3.products[id] as Partial<ProductState>).totalRetur;
    delete (savedV3.products[id] as Partial<ProductState>).totalPemusnahan;
    delete (savedV3.products[id] as Partial<ProductState>).stokTempatSampah;
    delete (savedV3.products[id] as Partial<ProductState>).totalPembuangan;
    delete (savedV3.products[id] as Partial<ProductState>).totalSampahDiangkut;
  }
  const upgradedV3 = new SystemDynamicsEngine();
  assert.equal(upgradedV3.hydrate(savedV3), true);
  assert.equal(upgradedV3.products.tisu.totalRetur, 0);
  assert.equal(upgradedV3.products.tisu.totalPemusnahan, 0);
  assert.equal(upgradedV3.products.tisu.warehouseBatches.reduce((sum, batch) => sum + batch.qty, 0), upgradedV3.products.tisu.stokGudang);
});

test('preserves inventory balance and capacity limits while simulation advances', () => {
  const engine = new SystemDynamicsEngine();
  engine.params.autoDelivery = false;
  const initialPhysical = totalPhysicalStock(engine);

  for (let i = 0; i < 240; i += 1) {
    engine.step();
    assert.ok(engine.getCapacityInfo().expiredUsed <= 400);
    for (const id of engine.productIds) {
      const product = engine.products[id];
      assert.ok(product.stokGudang >= 0);
      assert.ok(product.stokEtalase >= 0);
      assert.ok(product.stokKedaluwarsa >= 0);
      assert.ok(product.stokAntreanKedaluwarsa >= 0);
    }
  }

  assert.equal(totalPhysicalStock(engine), initialPhysical);
});

test('shows near-expiry only within the configured simulation-day window', () => {
  const engine = new SystemDynamicsEngine();
  const batch = { qty: 2, ageTicks: 100, shelfLifeTicks: 800 };
  assert.equal(isBatchNearExpiry(batch, 30), true);
  assert.equal(isBatchNearExpiry(batch, 20), false);
  assert.equal(isBatchNearExpiry({ ...batch, ageTicks: 800 }, 30), false);
  assert.equal(engine.products.roti.config.nearExpiryDays, 30);
});

test('uses received batch expiry dates and persists per-product handling settings', () => {
  const engine = new SystemDynamicsEngine();
  const expiryDate = new Date(Date.parse(`${engine.simulationStartDate}T00:00:00Z`) + 2 * 24 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 10);
  const product = engine.products.tisu;

  engine.commitReceivedCrate({
    productId: product.config.id,
    productName: product.config.nama,
    goodQty: 2,
    badQty: 0,
    condition: 'NORMAL',
    expiryDate,
  });
  const receivedBatch = product.warehouseBatches[product.warehouseBatches.length - 1];
  assert.equal(receivedBatch.expiryDate, expiryDate);
  assert.ok(receivedBatch.shelfLifeTicks >= 65 && receivedBatch.shelfLifeTicks <= 66);

  assert.equal(engine.updateProductConfig(product.config.id, { canReturn: false, nearExpiryDays: 12 }).ok, true);
  assert.equal(product.config.canReturn, false);
  assert.equal(product.config.nearExpiryDays, 12);
});
