import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createRegistry } from '../scripts/core/registry.js';
import { clearFeatures } from '../scripts/core/feature-store.js';

/** A stand-in for Foundry's Hooks that records listeners and lets a test fire an event. */
function fakeHooks() {
  /** @type {Record<string, Function[]>} */
  const listeners = {};
  return {
    on(event, fn) {
      (listeners[event] ??= []).push(fn);
    },
    listenerCount: (event) => (listeners[event] ?? []).length,
    /** Mimics Hooks.call / callAll: returns false when a listener returned false. */
    fire(event, ...args) {
      let result;
      for (const fn of listeners[event] ?? []) {
        if (fn(...args) === false) result = false;
      }
      return result;
    },
  };
}

const talent = (id, extra = {}) => ({ type: 'talent', name: id, system: { id, ...extra } });
const sampleItem = talent('sample-talent');
const otherItem = talent('other-talent');
const actorWith = (...items) => ({ name: 'Actor', items });

/** Registry with injectable modes and active modules. */
function setup({ modes = {}, active = [] } = {}) {
  const hooks = fakeHooks();
  const errors = [];
  const registry = createRegistry({
    hooks,
    getMode: (id) => modes[id] ?? 'auto',
    isModuleActive: (id) => active.includes(id),
    onError: (message, err) => errors.push({ message, err }),
  });
  return { registry, hooks, errors, modes };
}

beforeEach(() => clearFeatures());

test('a sample descriptor reacts to useItem for a matching item and ignores others', () => {
  const { registry, hooks } = setup();
  const seen = [];
  registry.register({
    id: 'dev.sample',
    group: 'dev',
    match: { type: 'talent', id: 'sample-talent' },
    hookSubject: 'item',
    hooks: { useItem: (ctx) => seen.push(ctx.item.system.id) },
  });
  const actor = actorWith(sampleItem, otherItem);

  hooks.fire('cosmere-rpg.useItem', { ...sampleItem, actor }, {});
  hooks.fire('cosmere-rpg.useItem', { ...otherItem, actor }, {});
  assert.deepEqual(seen, ['sample-talent']);
});

test('an actor without a matching item is ignored, but a feature without match applies to everyone', () => {
  const { registry, hooks } = setup();
  const seen = [];
  registry.register({ id: 'needs.item', group: 'g', match: { id: 'sample-talent' }, hooks: { applyDamage: (c) => seen.push(['needs', c.actor.name]) } });
  registry.register({ id: 'for.all', group: 'g', hooks: { applyDamage: (c) => seen.push(['all', c.actor.name]) } });

  hooks.fire('cosmere-rpg.applyDamage', { name: 'Plain', items: [otherItem] }, { calculated: 3 });
  hooks.fire('cosmere-rpg.applyDamage', { name: 'Fancy', items: [sampleItem] }, { calculated: 3 });
  assert.deepEqual(seen, [['all', 'Plain'], ['needs', 'Fancy'], ['all', 'Fancy']]);
});

test('each hook is bound to Foundry once, however many features use it', () => {
  const { registry, hooks } = setup();
  registry.register({ id: 'a', group: 'g', hooks: { useItem() {} } });
  registry.register({ id: 'b', group: 'g', hooks: { useItem() {}, applyDamage() {} } });
  assert.equal(hooks.listenerCount('cosmere-rpg.useItem'), 1);
  assert.equal(hooks.listenerCount('cosmere-rpg.applyDamage'), 1);
  assert.deepEqual(registry.boundHooks().sort(), ['applyDamage', 'useItem']);
});

test('features that are off do not run, and mode changes apply immediately', () => {
  const { registry, hooks, modes } = setup({ modes: { a: 'off' } });
  let calls = 0;
  registry.register({ id: 'a', group: 'g', hooks: { rest: () => calls++ } });
  hooks.fire('cosmere-rpg.rest', { items: [] }, 'long');
  assert.equal(calls, 0);
  modes.a = 'prompt';
  hooks.fire('cosmere-rpg.rest', { items: [] }, 'long');
  assert.equal(calls, 1);
});

test('skipIf skips the feature while one of the listed modules is active', () => {
  const skipped = setup({ active: ['sargas-cosmere-infusion'] });
  let calls = 0;
  skipped.registry.register({ id: 'a', group: 'g', skipIf: ['sargas-cosmere-infusion'], hooks: { rest: () => calls++ } });
  skipped.hooks.fire('cosmere-rpg.rest', { items: [] }, 'long');
  assert.equal(calls, 0);
  assert.equal(skipped.registry.isActive(skipped.registry.get('a')), false);

  clearFeatures();
  const free = setup({ active: [] });
  free.registry.register({ id: 'a', group: 'g', skipIf: ['sargas-cosmere-infusion'], hooks: { rest: () => calls++ } });
  free.hooks.fire('cosmere-rpg.rest', { items: [] }, 'long');
  assert.equal(calls, 1);
});

test('a throwing feature is logged and does not stop other features', () => {
  const { registry, hooks, errors } = setup();
  const seen = [];
  registry.register({ id: 'bad', group: 'g', hooks: { rest() { throw new Error('boom'); } } });
  registry.register({ id: 'good', group: 'g', hooks: { rest: () => seen.push('good') } });
  assert.doesNotThrow(() => hooks.fire('cosmere-rpg.rest', { items: [] }, 'long'));
  assert.deepEqual(seen, ['good']);
  assert.equal(errors.length, 1);
  assert.match(errors[0].message, /bad/);
});

test('a rejected promise from an async handler is logged, not thrown', async () => {
  const { registry, hooks, errors } = setup();
  registry.register({ id: 'async.bad', group: 'g', hooks: { rest: async () => { throw new Error('later'); } } });
  hooks.fire('cosmere-rpg.rest', { items: [] }, 'long');
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(errors.length, 1);
  assert.match(errors[0].message, /async\.bad/);
});

test('a pre hook can cancel by returning false; a throwing handler does not cancel', () => {
  const { registry, hooks } = setup();
  registry.register({ id: 'cancel', group: 'g', hooks: { preApplyDamage: () => false } });
  assert.equal(hooks.fire('cosmere-rpg.preApplyDamage', { items: [] }, { calculated: 1 }), false);

  clearFeatures();
  const other = setup();
  other.registry.register({ id: 'throws', group: 'g', hooks: { preApplyDamage() { throw new Error('x'); } } });
  other.registry.register({ id: 'passes', group: 'g', hooks: { preApplyDamage: () => true } });
  assert.notEqual(other.hooks.fire('cosmere-rpg.preApplyDamage', { items: [] }, { calculated: 1 }), false);
});

test('the handler context carries the feature, mode, actor, matched items and raw args', () => {
  const { registry, hooks } = setup({ modes: { 'ctx.check': 'prompt' } });
  let captured;
  registry.register({ id: 'ctx.check', group: 'g', match: { id: 'sample-talent' }, hooks: { applyDamage: (ctx) => (captured = ctx) } });
  const actor = actorWith(sampleItem, otherItem);
  const damage = { calculated: 4 };
  hooks.fire('cosmere-rpg.applyDamage', actor, damage);
  assert.equal(captured.feature.id, 'ctx.check');
  assert.equal(captured.mode, 'prompt');
  assert.equal(captured.actor, actor);
  assert.deepEqual(captured.matched, [sampleItem]);
  assert.equal(captured.damage, damage);
  assert.equal(captured.hookKey, 'applyDamage');
});

test('a context binder can add helpers to every context', () => {
  const { registry, hooks } = setup();
  registry.setContextBinder((ctx) => { ctx.helper = () => ctx.feature.id; });
  let value;
  registry.register({ id: 'with.helper', group: 'g', hooks: { rest: (ctx) => (value = ctx.helper()) } });
  hooks.fire('cosmere-rpg.rest', { items: [] }, 'short');
  assert.equal(value, 'with.helper');
});

test('module timing hooks dispatch to the actor or to the actors in the payload', () => {
  const { registry, hooks } = setup();
  const seen = [];
  registry.register({
    id: 'turns',
    group: 'g',
    match: { id: 'sample-talent' },
    hooks: { turnStart: (c) => seen.push(['turn', c.actor.name]), roundStart: (c) => seen.push(['round', c.actor.name]) },
  });
  const a = { name: 'A', items: [sampleItem] };
  const b = { name: 'B', items: [otherItem] };
  hooks.fire('sargas-cosmere-automations.turnStart', { actor: a, round: 1 });
  hooks.fire('sargas-cosmere-automations.turnStart', { actor: b, round: 1 });
  hooks.fire('sargas-cosmere-automations.roundStart', { actors: [a, b], round: 2 });
  assert.deepEqual(seen, [['turn', 'A'], ['round', 'A']]);
});

test('system round hooks dispatch once per distinct combatant actor', () => {
  const { registry, hooks } = setup();
  const seen = [];
  registry.register({ id: 'rounds', group: 'g', hooks: { combatRoundStart: (c) => seen.push([c.actor.name, c.newRound]) } });
  const a = { name: 'A', items: [] };
  const combat = { combatants: [{ actor: a }, { actor: a }, { actor: { name: 'B', items: [] } }] };
  hooks.fire('cosmere-rpg.combatRoundStart', combat, { newRound: 3 });
  assert.deepEqual(seen, [['A', 3], ['B', 3]]);
});

test('invalid, duplicate and unknown-hook descriptors are rejected at registration', () => {
  const { registry } = setup();
  assert.throws(() => registry.register({ id: 'Bad ID', group: 'g' }), /Invalid feature/);
  assert.throws(() => registry.register({ id: 'by.name', group: 'g', match: { name: 'Vigilant Stance' } }), /never by name/);
  assert.throws(() => registry.register({ id: 'made.up', group: 'g', hooks: { notAHook() {} } }), /not a hook/);
  registry.register({ id: 'dup', group: 'g' });
  assert.throws(() => registry.register({ id: 'dup', group: 'g' }), /already registered/);
});

test('a status feature runs only for actors that have the status and exposes the status effects', () => {
  const { registry, hooks } = setup();
  const seen = [];
  registry.register({ id: 'cond.prone', group: 'conditions', match: { status: 'prone' }, hooks: { applyDamage: (c) => seen.push([c.actor.name, c.matched.length]) } });
  const effect = { statuses: new Set(['prone']), disabled: false };
  const prone = { name: 'Prone', items: [], effects: [effect], statuses: new Set(['prone']) };
  const upright = { name: 'Upright', items: [], effects: [], statuses: new Set() };
  hooks.fire('cosmere-rpg.applyDamage', prone, { calculated: 1 });
  hooks.fire('cosmere-rpg.applyDamage', upright, { calculated: 1 });
  assert.deepEqual(seen, [['Prone', 1]]);
  prone.statuses = new Set();
  prone.effects = [];
  hooks.fire('cosmere-rpg.applyDamage', prone, { calculated: 1 });
  assert.equal(seen.length, 1);
});

test('status features work for rollMods and targetRollMods collection', () => {
  const { registry } = setup();
  registry.register({ id: 'cond.prone', group: 'conditions', match: { status: 'prone' }, targetRollMods: () => ({ advantage: true }) });
  const prone = { items: [], effects: [], statuses: new Set(['prone']) };
  assert.equal(registry.collect('targetRollMods', prone).length, 1);
  assert.equal(registry.collect('targetRollMods', { items: [], statuses: new Set() }).length, 0);
});
