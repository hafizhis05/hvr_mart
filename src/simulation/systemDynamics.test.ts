import assert from 'node:assert/strict';
import test from 'node:test';
import { getUnexpiredBatchQty, isBatchNearExpiry, SystemDynamicsEngine } from './systemDynamics';
import { PersistedEngineState } from './systemDynamics';
import { ProductState } from '../types/inventory';

function totalPhysicalStock(engine: SystemDynamicsEngine): number {
  return engine.productIds.reduce((total, id) => total + engine.products[id].stokFisik, 0);
}

test('caps expired area at 400, queues overflow, and dispatches at 320', () => {
  const engine = new SystemDynamicsEngine();
  engine.params.autoRestock = false;
  const product = engine.products.tisu;
  const beforeInbound = totalPhysicalStock(engine);

  engine.applyBarangMasuk(product.config.id, 500);
  const afterInbound = totalPhysicalStock(engine);
  assert.equal(afterInbound - beforeInbound, 500);

  assert.equal(engine.applyKedaluwarsa(product.config.id, 321, 'test', 'gudang').ok, true);
  assert.equal(engine.getCapacityInfo().expiredUsed, 321);
  assert.equal(engine.getCapacityInfo().expiredQueued, 0);
  assert.equal(engine.expiredTruckCallActive, true);

  assert.equal(engine.applyKedaluwarsa(product.config.id, 100, 'test', 'gudang').ok, true);
  assert.equal(engine.getCapacityInfo().expiredUsed, 400);
  assert.equal(engine.getCapacityInfo().expiredQueued, 21);
  assert.equal(totalPhysicalStock(engine), afterInbound);

  const disposal = engine.commitExpiredTruckLoad(product.config.id, 100);
  assert.equal(disposal.ok, true);
  assert.equal(engine.getCapacityInfo().expiredUsed, 321);
  assert.equal(engine.getCapacityInfo().expiredQueued, 0);
  assert.equal(disposal.events[0].type, 'PEMUSNAHAN');
  assert.equal(engine.products[product.config.id].totalPemusnahan, 100);
  assert.equal(engine.logs[0].type, 'PEMUSNAHAN');
  assert.equal(totalPhysicalStock(engine), afterInbound - 100);

  assert.equal(engine.updateProductConfig(product.config.id, { canReturn: true }).ok, true);
  const returned = engine.commitExpiredTruckLoad(product.config.id, 5);
  assert.equal(returned.ok, true);
  assert.equal(returned.events[0].type, 'RETUR_KE_SUPPLIER');
  assert.equal(engine.products[product.config.id].totalRetur, 5);
  assert.equal(engine.logs[0].qty, 5);
  assert.equal(engine.logs[0].productName, product.config.nama);
  assert.equal(totalPhysicalStock(engine), afterInbound - 105);

  const restored = new SystemDynamicsEngine();
  assert.equal(restored.hydrate(engine.serialize()), true);
  assert.equal(restored.products[product.config.id].totalRetur, 5);
  assert.equal(restored.products[product.config.id].totalPemusnahan, 100);
  assert.equal(restored.logs[0].type, 'RETUR_KE_SUPPLIER');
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
    delete (product as Partial<ProductState>).totalRetur;
    delete (product as Partial<ProductState>).totalPemusnahan;
  }
  const target = legacy.products.tisu;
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
