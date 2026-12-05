import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { LIVING_ADHESION_KEY, carriesLivingAdhesion } from '../scripts/rules/adhesion.js';
import { clearFeatures } from '../scripts/core/feature-store.js';
import { registry } from '../scripts/core/registry.js';
import { livingAdhesionTarget } from '../scripts/features/surges/adhesion/adhesion.js';
import { installWorld, worldActor } from './helpers/envoy.js';
import { uninstallGame } from './helpers/talents.js';

const MOD = 'sargas-cosmere-infusion';
const sub = (key, extra = {}) => ({ disabled: false, flags: { [MOD]: { sub: { infusionId: 'i1', casterUuid: 'Actor.binder', key } } }, ...extra });

test('only a live restrained sub-effect counts as Living Adhesion', () => {
  assert.equal(LIVING_ADHESION_KEY, 'restrained');
  assert.equal(carriesLivingAdhesion([sub('restrained')], MOD), true);
  assert.equal(carriesLivingAdhesion([sub('restrained', { disabled: true })], MOD), false);
  assert.equal(carriesLivingAdhesion([sub('regrowth')], MOD), false);
  assert.equal(carriesLivingAdhesion([{ flags: {} }, null], MOD), false);
  assert.equal(carriesLivingAdhesion(undefined, MOD), false);
});

let foe;
beforeEach(() => {
  clearFeatures();
  foe = worldActor({ uuid: 'Actor.foe', name: 'Foe' });
  installWorld([foe]);
  registry.register(livingAdhesionTarget);
});
afterEach(() => {
  clearFeatures();
  uninstallGame();
});

const mods = (isAttack = true) =>  registry.collect('targetRollMods', foe, { isAttack }).map((c) => c.modifier);

test('attacks against a stuck character gain an advantage, other tests do not', () => {
  assert.equal(mods().length, 0);
  foe.effects.push(sub('restrained'));
  assert.equal(mods()[0].advantage, true);
  assert.equal(mods(false).length, 0);
});
