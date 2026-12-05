import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { costsInvestiture, investitureConsumed, remainingCharge } from '../scripts/rules/investiture.js';
import { _testing, chargeUnlessConsumed, consumedBy, currentInvestiture, useRecord } from '../scripts/core/investiture.js';
import { installWorld, worldActor } from './helpers/envoy.js';
import { uninstallGame } from './helpers/talents.js';

const costs = [{ type: 'resource', resource: 'inv', value: { min: 1, max: 3 } }];
const response = (actual) => [{ type: 'resource', resource: 'inv', value: { min: 1, max: 3, actual } }];

test('the Investiture a use took is what the dialog confirmed, and only when the item lists that cost', () => {
  assert.equal(investitureConsumed(costs, response(2)), 2);
  assert.equal(investitureConsumed(costs, [...response(1), { type: 'resource', resource: 'foc', value: { actual: 4 } }]), 1);
  assert.equal(investitureConsumed([{ type: 'resource', resource: 'foc' }], response(2)), 0, 'the item has no Investiture cost');
  assert.equal(investitureConsumed(costs, undefined), 0, 'a use that skipped the dialog took nothing');
  assert.equal(investitureConsumed(undefined, response(2)), 0);
  assert.equal(costsInvestiture(costs), true);
  assert.equal(costsInvestiture([]), false);
});

test('what is left to pay never goes below 0', () => {
  assert.equal(remainingCharge(3, 1), 2);
  assert.equal(remainingCharge(2, 2), 0);
  assert.equal(remainingCharge(2, 5), 0);
  assert.equal(remainingCharge(2, 0), 2);
  assert.equal(remainingCharge(Number.NaN, 0), 0);
});

let radiant;
beforeEach(() => {
  radiant = worldActor({ uuid: 'Actor.radiant', system: { resources: { inv: { value: 5, max: { value: 8 } } } } });
  installWorld([radiant]);
  _testing.recentUses.clear();
});
afterEach(() => uninstallGame());

const action = { uuid: 'Item.heal', system: { activation: { consumption: costs } } };

test('a talent charges only the part its action did not already consume', async () => {
  const paid = await chargeUnlessConsumed(radiant, null, useRecord(action, { consumeResponse: response(1) }), 3);
  assert.deepEqual(paid, { ok: true, charged: 2, consumed: 1 });
  assert.equal(currentInvestiture(radiant), 3);
});

test('a talent whose action consumed the whole price charges nothing', async () => {
  const paid = await chargeUnlessConsumed(radiant, action, { consumeResponse: response(3) }, 2);
  assert.deepEqual(paid, { ok: true, charged: 0, consumed: 3 });
  assert.equal(currentInvestiture(radiant), 5);
});

test('without a record the action that triggered the talent is looked up from its latest use', async () => {
  _testing.noteUse(action, { consumeResponse: response(2) });
  assert.equal(useRecord(action, undefined).consumedInvestiture, 2);
  const paid = await chargeUnlessConsumed(radiant, action, undefined, 3);
  assert.equal(paid.charged, 1);
  assert.equal(currentInvestiture(radiant), 4);
});

test('a use that took nothing, or a stale one, leaves the full price', async () => {
  assert.equal(consumedBy(action, {}), 0);
  assert.equal((await chargeUnlessConsumed(radiant, action, undefined, 2)).charged, 2);
  _testing.recentUses.set(action.uuid, { consumed: 2, at: Date.now() - 10 * 60 * 1000 });
  assert.equal(useRecord(action, undefined).consumedInvestiture, 0);
});

test('a payment that cannot be made reports failure and charges nothing', async () => {
  radiant.system.resources.inv.value = 1;
  const paid = await chargeUnlessConsumed(radiant, null, { consumedInvestiture: 0 }, 3);
  assert.equal(paid.ok, false);
  assert.equal(currentInvestiture(radiant), 1);
});
