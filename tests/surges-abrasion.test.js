import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { slickCombatantDie } from '../scripts/rules/dustbringer.js';
import { slickCombatant, slickHandler, slipperyTarget } from '../scripts/features/surges/abrasion/abrasion.js';
import { clearFeatures } from '../scripts/core/feature-store.js';
import { registry } from '../scripts/core/registry.js';
import { card, editableCard, resolved, setupDustbringer, teardownDustbringer } from './helpers/dustbringer.js';
import { uninstallGame } from './helpers/talents.js';

test('Slick Combatant rolls a bigger die with each rank in Abrasion', () => {
  assert.deepEqual([0, 1, 2, 3, 4, 5, 6].map(slickCombatantDie), [null, '1d4', '1d6', '1d8', '1d10', '1d12', '1d12']);
});


let dust;
let enemy;
let prompts;

beforeEach(() => {
  clearFeatures();
  ({ dust, enemy, prompts } = setupDustbringer([slickCombatant, slipperyTarget]));
});
afterEach(() => {
  clearFeatures();
  teardownDustbringer();
  uninstallGame();
});

const melee = (id) => ({ type: 'weapon', system: { id, attack: { type: 'melee' } } });

test('Slick Combatant offers the rank die on a melee weapon hit while infused, once per round', () => {
  const attack = (message, item = melee('sword')) => registry.dispatch('attackResolved', [{ attacker: dust, target: enemy, outcome: 'hit', item, message }]);
  attack(card('s1', '1d8'));
  assert.equal(prompts.length, 1);
  assert.deepEqual(prompts[0].data, { messageUuid: 'ChatMessage.s1', dice: '1d6' });
  attack(card('s1', '1d8'));
  assert.equal(prompts.length, 1, 'once per card');
  attack(card('s2', '1d8'), { type: 'weapon', system: { id: 'bow', attack: { type: 'ranged' } } });
  assert.equal(prompts.length, 1, 'melee only');
  dust.flags.infused = [];
  attack(card('s3', '1d8'));
  assert.equal(prompts.length, 1, 'infusion needed');
});

test('Slick Combatant adds its die once per round, then stops offering', async () => {
  const { message } = editableCard('s4', '1d8');
  const out = await slickHandler.apply({ actor: dust, data: { messageUuid: 'ChatMessage.s4', dice: '1d6' } });
  assert.deepEqual(out, { spent: true });
  assert.deepEqual(message.getFlag('x', 'riders.slick-combatant'), { label: 'SARGAS_CA.Talents.SlickCombatant.Label', dice: '1d6' });
  registry.dispatch('attackResolved', [{ attacker: dust, target: enemy, outcome: 'hit', item: melee('sword'), message: card('s5', '1d8') }]);
  assert.equal(prompts.length, 0, 'the use is spent');
  await slickHandler.undo({ actor: dust, undoData: out });
  registry.dispatch('attackResolved', [{ attacker: dust, target: enemy, outcome: 'hit', item: melee('sword'), message: card('s6', '1d8') }]);
  assert.equal(prompts.length, 1, 'undo gives the use back');
});

/* --- Slippery Target --- */

const against = (actor, item) => registry.collect('targetRollMods', actor, { isAttack: true, item, attacker: enemy, target: actor }).map((m) => m.modifier);

test('Slippery Target gives Reactive Strikes against an Abrasion-infused character a disadvantage', () => {
  assert.deepEqual(against(dust, { system: { id: 'reactive_strike' } }).map((m) => m.disadvantage), [1]);
  assert.deepEqual(against(dust, { system: { id: 'strike' } }), []);
  dust.flags.infused = [];
  assert.deepEqual(against(dust, { system: { id: 'reactive_strike' } }), []);
});

test('Slippery Target warns when a graze lands on an infused character, and not otherwise', () => {
  const warnings = [];
  globalThis.ui.notifications.warn = (m) => warnings.push(m);
  registry.dispatch('attackResolvedAsTarget', [resolved(enemy, dust, 'graze', 'strike', card('g1', '1d6'))]);
  assert.equal(warnings.length, 1);
  registry.dispatch('attackResolvedAsTarget', [resolved(enemy, dust, 'hit', 'strike', card('g2', '1d6'))]);
  assert.equal(warnings.length, 1);
  dust.flags.infused = [];
  registry.dispatch('attackResolvedAsTarget', [resolved(enemy, dust, 'graze', 'strike', card('g3', '1d6'))]);
  assert.equal(warnings.length, 1);
});

