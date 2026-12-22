import assert from 'node:assert/strict';
import test from 'node:test';
import { SimulationStore } from './simulationStore';

test('simulation clock fraction advances at the selected speed and freezes on pause', () => {
  const store = new SimulationStore();
  store.setSpeed(2);
  store.play();
  store.advanceClock(0.5);

  const fraction = store.getClockFraction();
  assert.ok(Math.abs(fraction - 0.5 / (4.2 / 2)) < 0.0001);

  store.pause();
  store.advanceClock(2);
  assert.equal(store.getClockFraction(), fraction);
});
