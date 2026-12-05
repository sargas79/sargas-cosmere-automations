import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { _testing } from '../scripts/core/roll-mods.js';
import { registry } from '../scripts/core/registry.js';
import { clearFeatures } from '../scripts/core/feature-store.js';

const MOD = 'sargas-cosmere-automations';
const { onPreRoll, onAttackConfiguration, onRenderDialog, onRenderChat } = _testing;

class OperatorTerm { constructor({ operator }) { this.operator = operator; } }
class NumericTerm { constructor({ number }) { this.number = number; } }

/** A D20Roll stand-in with the pieces the pipeline touches, behaving like the system's configureModifiers. */
function fakeRoll({ advantageMode = 'none', opportunity, data = {} } = {}) {
  const roll = {
    terms: [{ faces: 20, number: 1, modifiers: [] }, new OperatorTerm({ operator: '+' }), new NumericTerm({ number: 5 })],
    options: { advantageMode, opportunity },
    data,
    _evaluated: false,
    _formula: '1d20 + 5',
    configureModifiers() {
      const d20 = roll.terms[0];
      d20.modifiers = [];
      d20.number = roll.options.advantageMode === 'none' ? 1 : 2;
      if (roll.options.advantageMode === 'advantage') d20.modifiers.push('kh');
      if (roll.options.advantageMode === 'disadvantage') d20.modifiers.push('kl');
    },
    resetFormula() {
      roll._formula = roll.terms.map((t) => (t.operator ?? (t.faces ? `${t.number}d20` : t.number))).join(' ');
    },
  };
  return roll;
}

const actorOwning = (...ids) => ({ name: 'Actor', documentName: 'Actor', items: ids.map((id) => ({ type: 'talent', system: { id } })) });

let targets;

beforeEach(() => {
  clearFeatures();
  targets = [];
  globalThis.Hooks = { on() {} };
  globalThis.game = {
    user: { get targets() { return targets; } },
    settings: { get: () => ({}) },
    i18n: { has: () => false, localize: (k) => k, format: (k) => k },
  };
  globalThis.foundry = { dice: { terms: { OperatorTerm, NumericTerm } } };
  globalThis.document = {
    createElement: () => ({ className: '', textContent: '', remove() {} }),
  };
});

afterEach(() => {
  for (const key of ['Hooks', 'game', 'foundry', 'document']) delete globalThis[key];
  clearFeatures();
});

/** Registers a feature owned by actors with a talent id `has-<id>`. */
function feature(id, mods, { mode = 'auto', targetMods } = {}) {
  const descriptor = { id, group: 'dev', match: { type: 'talent', id: `has-${id}` }, defaultMode: mode, rollMods: mods };
  if (targetMods) descriptor.targetRollMods = targetMods;
  registry.register(descriptor);
}

const skillConfig = (actor) => ({ data: { context: 'Skill', source: actor, skill: { id: 'ath', attribute: 'str' } } });

test('fast-forward skill test: a flat bonus and advantage are applied in preRoll', () => {
  feature('plus', () => [{ bonus: 2 }, { advantage: true }]);
  const actor = actorOwning('has-plus');
  const roll = fakeRoll({ data: { context: 'Skill', source: actor, skill: { id: 'ath', attribute: 'str' } } });
  onPreRoll(roll, actor, skillConfig(actor));

  assert.equal(roll.options.advantageMode, 'advantage');
  assert.equal(roll.terms[0].number, 2);
  assert.deepEqual(roll.terms[0].modifiers, ['kh']);
  assert.equal(roll.terms.length, 5);
  assert.equal(roll.terms[4].number, 2);
  assert.equal(roll._formula, '2d20 + 5 + 2');
  assert.equal(roll.options[MOD].applied, true);
  assert.equal(roll.options[MOD].notes.length, 2);
});

test('a penalty appends a minus term', () => {
  feature('minus', () => ({ bonus: -3 }));
  const actor = actorOwning('has-minus');
  const roll = fakeRoll({ data: { context: 'Skill', source: actor } });
  onPreRoll(roll, actor, { data: roll.data });
  assert.equal(roll.terms[3].operator, '-');
  assert.equal(roll.terms[4].number, 3);
});

test('the modifier context says what is being rolled', () => {
  let seen;
  feature('ctx', (ctx) => { seen = ctx; return null; });
  const actor = actorOwning('has-ctx');
  const roll = fakeRoll({ data: { context: 'Skill', source: actor, skill: { id: 'ath', attribute: 'str' } } });
  onPreRoll(roll, actor, { data: roll.data });
  assert.equal(seen.context, 'Skill');
  assert.equal(seen.skillId, 'ath');
  assert.equal(seen.attributeId, 'str');
  assert.equal(seen.isAttack, false);
  assert.equal(seen.actor, actor);
});

test('opportunity range is widened on the roll options', () => {
  feature('wide', () => ({ opportunity: 2 }));
  const actor = actorOwning('has-wide');
  const roll = fakeRoll({ data: { context: 'Skill', source: actor } });
  onPreRoll(roll, actor, { data: roll.data });
  assert.equal(roll.options.opportunity, 18);
});

test('advantage and disadvantage from two features cancel', () => {
  feature('adv', () => ({ advantage: true }));
  feature('dis', () => ({ disadvantage: true }));
  const actor = actorOwning('has-adv', 'has-dis');
  const roll = fakeRoll({ data: { context: 'Skill', source: actor } });
  onPreRoll(roll, actor, { data: roll.data });
  assert.equal(roll.options.advantageMode, 'none');
  assert.equal(roll.terms[0].number, 1);
  // The note still names both, so the player sees why nothing happened.
  assert.equal(roll.options[MOD].notes.length, 2);
});

test('an advantage key held for the roll is combined with the features', () => {
  feature('dis', () => ({ disadvantage: true }));
  const actor = actorOwning('has-dis');
  const roll = fakeRoll({ advantageMode: 'advantage', data: { context: 'Skill', source: actor } });
  roll.terms[0].number = 2;
  roll.terms[0].modifiers = ['kh'];
  onPreRoll(roll, actor, { data: roll.data });
  assert.equal(roll.options.advantageMode, 'none');
  assert.equal(roll.terms[0].number, 1);
});

test('features that are off, or whose actor lacks the matching item, change nothing', () => {
  feature('off', () => ({ bonus: 9 }), { mode: 'off' });
  feature('other', () => ({ bonus: 9 }));
  const actor = actorOwning('has-off');
  const roll = fakeRoll({ data: { context: 'Skill', source: actor } });
  onPreRoll(roll, actor, { data: roll.data });
  assert.equal(roll.terms.length, 3);
  assert.equal(roll.options[MOD], undefined);
});

test('prompt mode applies the modifier too', () => {
  feature('prompty', () => ({ bonus: 1 }), { mode: 'prompt' });
  const actor = actorOwning('has-prompty');
  const roll = fakeRoll({ data: { context: 'Skill', source: actor } });
  onPreRoll(roll, actor, { data: roll.data });
  assert.equal(roll.terms.length, 5);
});

test('a throwing feature does not stop the roll', () => {
  feature('boom', () => { throw new Error('boom'); });
  feature('fine', () => ({ bonus: 1 }));
  const actor = actorOwning('has-boom', 'has-fine');
  const roll = fakeRoll({ data: { context: 'Skill', source: actor } });
  onPreRoll(roll, actor, { data: roll.data });
  assert.equal(roll.terms.length, 5);
});

test('an item test without damage reads the actor from the item', () => {
  feature('item', (ctx) => (ctx.context === 'Item' ? { bonus: 1 } : null));
  const actor = actorOwning('has-item');
  const item = { documentName: 'Item', actor, system: {} };
  const roll = fakeRoll({ data: { context: 'Item', source: item } });
  onPreRoll(roll, item, { data: roll.data, actor });
  assert.equal(roll.terms.length, 5);
});

test('attack, fast-forward: the roll is modified in preRoll, with target modifiers', () => {
  feature('atk', (ctx) => (ctx.isAttack ? { advantage: true } : null));
  feature('guard', undefined, { targetMods: (ctx) => ({ bonus: -1, label: `against ${ctx.target.name}` }) });
  const attacker = actorOwning('has-atk');
  const defender = { ...actorOwning('has-guard'), name: 'Defender' };
  targets = [{ actor: defender }];
  const item = { documentName: 'Item', actor: attacker, system: {} };
  const roll = fakeRoll({ data: { context: 'Attack', source: item } });
  onPreRoll(roll, item, { data: roll.data, actor: attacker });
  assert.equal(roll.options.advantageMode, 'advantage');
  assert.equal(roll.terms.at(-1).number, 1);
  assert.equal(roll.terms.at(-2).operator, '-');
  assert.deepEqual(roll.options[MOD].notes.map((n) => n.label), ['atk', 'against Defender']);
});

test('attack with the dialog: the configuration hook edits config.skillTest, then preRoll does not apply twice', () => {
  feature('atk', () => ({ advantage: true, bonus: 2, opportunity: 1 }));
  const attacker = actorOwning('has-atk');
  const item = { documentName: 'Item', actor: attacker, system: { skillTest: { opportunity: 19 } } };
  const options = { actor: attacker, skillTest: { advantageMode: 'none', parts: ['@mod'] } };

  onAttackConfiguration(options, item);
  assert.equal(options.skillTest.advantageMode, 'advantage');
  assert.deepEqual(options.skillTest.parts, ['@mod', '2']);
  assert.equal(options.skillTest.opportunity, 18);
  assert.equal(options.skillTest[MOD].applied, true);

  // The roll built from that configuration carries the marker in its options and already has the advantage.
  const roll = fakeRoll({ advantageMode: 'advantage', opportunity: 18, data: { context: 'Attack', source: item } });
  roll.options[MOD] = options.skillTest[MOD];
  const termsBefore = roll.terms.length;
  onPreRoll(roll, item, { data: roll.data, actor: attacker, ...options.skillTest });
  assert.equal(roll.terms.length, termsBefore);
  assert.equal(roll.options.opportunity, 18);
});

test('attack configuration without any modifier leaves the options alone', () => {
  const attacker = actorOwning();
  const options = { actor: attacker, skillTest: { advantageMode: 'none', parts: [] } };
  onAttackConfiguration(options, { actor: attacker, system: {} });
  assert.deepEqual(options, { actor: attacker, skillTest: { advantageMode: 'none', parts: [] } });
});

test('dialog path: the dialog opens pre-filled with the net advantage and a note', () => {
  feature('adv', () => ({ advantage: true, bonus: 1 }));
  const actor = actorOwning('has-adv');
  const data = { context: 'Skill', source: actor };
  const roll = fakeRoll({ data });
  onPreRoll(roll, actor, { data });

  let rendered = 0;
  const appended = [];
  const element = { querySelectorAll: () => [], querySelector: () => null, append: (node) => appended.push(node) };
  const app = { data: { skillTest: { data, parts: [] } }, render: () => { rendered++; } };

  onRenderDialog(app, element);
  assert.equal(app.data.skillTest.advantageMode, 'advantage');
  assert.equal(rendered, 1);
  assert.equal(appended.length, 0);

  // The re-render triggers the hook again: now the note is added, and no further render is requested.
  onRenderDialog(app, element);
  assert.equal(rendered, 1);
  assert.equal(appended.length, 1);
  assert.ok(appended[0].textContent.includes('adv ('));
});

test('dialog path: a dialog the user already set to a mode is left alone', () => {
  feature('adv', () => ({ advantage: true }));
  const actor = actorOwning('has-adv');
  const data = { context: 'Skill', source: actor };
  onPreRoll(fakeRoll({ data }), actor, { data });
  const app = { data: { skillTest: { data, parts: [], advantageMode: 'disadvantage' } }, render: () => { throw new Error('should not render'); } };
  onRenderDialog(app, { querySelectorAll: () => [], querySelector: () => null, append() {} });
  assert.equal(app.data.skillTest.advantageMode, 'disadvantage');
});

test('other dialogs are ignored', () => {
  assert.doesNotThrow(() => onRenderDialog({ data: { skillTest: { data: {} } } }, {}));
  assert.doesNotThrow(() => onRenderDialog({}, {}));
});

test('chat message: the stored notes become a note on the card, once', () => {
  const appended = [];
  const content = { querySelector: () => null, append: (n) => appended.push(n) };
  const html = { querySelector: () => content };
  const message = { rolls: [{ options: { [MOD]: { notes: [{ featureId: 'f', label: 'Feature', effects: [{ type: 'bonus', value: 2 }] }] } } }, { options: {} }] };
  onRenderChat(message, html);
  assert.equal(appended.length, 1);
  assert.match(appended[0].textContent, /Feature \(\+2\)/);
  onRenderChat({ rolls: [] }, html);
  assert.equal(appended.length, 1);
});

test('an evaluated roll or a non-d20 roll is left alone', () => {
  feature('plus', () => ({ bonus: 2 }));
  const actor = actorOwning('has-plus');
  const done = fakeRoll({ data: { context: 'Skill', source: actor } });
  done._evaluated = true;
  onPreRoll(done, actor, { data: done.data });
  assert.equal(done.terms.length, 3);
  const notD20 = { terms: [{ faces: 6 }], options: {}, data: { context: 'Skill', source: actor } };
  assert.doesNotThrow(() => onPreRoll(notD20, actor, { data: notD20.data }));
});

test('a plain skill test with a target also asks the target for its modifiers, and says whether it is an attack', () => {
  const seen = [];
  feature('guard', undefined, { targetMods: (ctx) => { seen.push({ isAttack: ctx.isAttack, attacker: ctx.attacker?.name, skillId: ctx.skillId }); return { disadvantage: true, label: 'against the guard' }; } });
  const roller = { ...actorOwning(), name: 'Roller' };
  const defender = { ...actorOwning('has-guard'), name: 'Defender' };
  targets = [{ actor: defender }];
  const roll = fakeRoll({ data: { context: 'Skill', source: roller, skill: { id: 'prc', attribute: 'awa' } } });
  onPreRoll(roll, roller, { data: roll.data, actor: roller });
  assert.deepEqual(seen, [{ isAttack: false, attacker: 'Roller', skillId: 'prc' }]);
  assert.equal(roll.options.advantageMode, 'disadvantage');
  assert.deepEqual(roll.options[MOD].notes.map((n) => n.label), ['against the guard']);
});

test('a target feature that only concerns attacks can tell a plain test apart', () => {
  feature('guard', undefined, { targetMods: (ctx) => (ctx.isAttack ? { bonus: -1 } : null) });
  const roller = actorOwning();
  targets = [{ actor: actorOwning('has-guard') }];
  const roll = fakeRoll({ data: { context: 'Skill', source: roller } });
  onPreRoll(roll, roller, { data: roll.data, actor: roller });
  assert.equal(roll.options[MOD], undefined, 'nothing to apply');
});
