import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { applyCostMods } from '../scripts/rules/consumption.js';
import { clearFeatures } from '../scripts/core/feature-store.js';
import { registry } from '../scripts/core/registry.js';
import { edgedancersGrace } from '../scripts/features/radiant/edgedancer/edgedancers-grace.js';
import { installWorld, worldActor } from './helpers/envoy.js';
import { uninstallGame } from './helpers/talents.js';

let dancer;

beforeEach(() => {
  clearFeatures();
  dancer = worldActor({ uuid: 'Actor.dancer', name: 'Dancer', talents: ['edgedancers-grace'], system: { resources: { inv: { value: 2, max: { value: 5 } } } } });
  installWorld([dancer]);
  registry.register(edgedancersGrace);
});
afterEach(() => {
  clearFeatures();
  uninstallGame();
});

const dodge = { system: { id: 'dodge' } };
const entries = () => [{ type: 'resource', resource: 'foc', value: { min: 1, max: 1, actual: 1 } }];
const costs = (actor, item = dodge) => registry.collect('consumptionMods', actor, { item }).map((c) => c.modifier);

test("Edgedancer's Grace makes Dodge free of focus while there is Investiture", () => {
  const list = entries();
  assert.equal(applyCostMods(list, costs(dancer)), true);
  assert.equal(list[0].value.min, 0);
  dancer.system.resources.inv.value = 0;
  assert.deepEqual(costs(dancer), [], 'no Investiture: the usual cost');
});

test("Edgedancer's Grace leaves other actions and characters without the talent alone", () => {
  assert.deepEqual(costs(dancer, { system: { id: 'avoid_danger' } }), []);
  assert.deepEqual(costs(dancer, { system: { id: 'enhance' } }), []);
  const other = worldActor({ uuid: 'Actor.other', system: { resources: { inv: { value: 3 } } } });
  assert.deepEqual(costs(other), []);
});

test("Edgedancer's Grace defaults to Auto and sits in the Edgedancer group", () => {
  assert.equal(edgedancersGrace.defaultMode, 'auto');
  assert.equal(edgedancersGrace.group, 'radiant.edgedancer');
});
