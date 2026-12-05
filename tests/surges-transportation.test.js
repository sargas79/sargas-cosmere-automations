import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { PASSENGER_COST, STEP_COST, STEP_COST_WATER, destinationProblem, isTalentTransportRoll, stepCost } from '../scripts/rules/transportation.js';
import { clearFeatures } from '../scripts/core/feature-store.js';
import { registry } from '../scripts/core/registry.js';
import { currentInvestiture } from '../scripts/core/investiture.js';
import { pickDestination } from '../scripts/core/placement.js';
import { noteRealmwalker, realmicEvasion, realmicStep, realmwalker, sharedHandler, sharedTransportation, stepHandler } from '../scripts/features/surges/transportation/transportation.js';
import { installWorld, worldActor } from './helpers/envoy.js';
import { uninstallGame } from './helpers/talents.js';

test('the Step costs 2, or 1 over a large body of water, and each passenger 1', () => {
  assert.deepEqual([stepCost(false), stepCost(true), STEP_COST, STEP_COST_WATER, PASSENGER_COST], [2, 1, 2, 1, 1]);
});

test('Realmwalker covers d20 tests made by Transportation talents only', () => {
  assert.equal(isTalentTransportRoll({ itemType: 'talent', power: 'trp', skillId: 'trp' }), true);
  assert.equal(isTalentTransportRoll({ itemType: 'talent', power: 'trp' }), true);
  assert.equal(isTalentTransportRoll({ itemType: 'talent', power: 'trp', skillId: 'ath' }), false);
  assert.equal(isTalentTransportRoll({ itemType: 'action', power: 'trp', skillId: 'trp' }), false);
  assert.equal(isTalentTransportRoll({ itemType: 'talent', power: 'trs', skillId: 'trs' }), false);
});

test('a destination must be free and within range', () => {
  assert.equal(destinationProblem({ distance: 25, range: 30, occupied: false }), 'ok');
  assert.equal(destinationProblem({ distance: 35, range: 30, occupied: false }), 'far');
  assert.equal(destinationProblem({ distance: null, range: 30, occupied: false }), 'far');
  assert.equal(destinationProblem({ distance: 5, range: 30, occupied: true }), 'occupied');
});

let walker;
let token;
let prompts;
let answers;
let confirms;
let docs;
let stage;
let tokens;

beforeEach(() => {
  clearFeatures();
  docs = new Map();
  walker = worldActor({
    uuid: 'Actor.walker',
    name: 'Walker',
    talents: ['realmic-evasion', 'realmic-step', 'realmwalker', 'shared-transportation'],
    system: { resources: { inv: { value: 5, max: { value: 6 } } } },
  });
  for (const item of walker.items) item.system.power = 'trp';
  token = {
    id: 't1',
    center: { x: 0, y: 0 },
    w: 100,
    h: 100,
    bounds: { contains: () => false },
    document: {
      uuid: 'Scene.s.Token.t1',
      x: 0,
      y: 0,
      async update(changes) {
        Object.assign(this, changes);
      },
    },
  };
  token.document.update = token.document.update.bind(token.document);
  walker.getActiveTokens = () => [token];
  docs.set(token.document.uuid, token.document);
  installWorld([walker]);
  const byUuid = globalThis.fromUuid;
  globalThis.fromUuid = async (uuid) => docs.get(uuid) ?? byUuid(uuid);
  tokens = [token];
  stage = {
    handler: null,
    on(_event, fn) {
      this.handler = fn;
    },
    off() {
      this.handler = null;
    },
  };
  globalThis.canvas = {
    stage,
    tokens: { get placeables() { return tokens; } },
    grid: { getSnappedPoint: (point) => point, measurePath: ([a, b]) => ({ distance: Math.hypot(a.x - b.x, a.y - b.y) }) },
    scene: { tokens: [] },
  };
  globalThis.CONST = { GRID_SNAPPING_MODES: { CENTER: 1 } };
  globalThis.window = { addEventListener() {}, removeEventListener() {} };
  prompts = [];
  answers = [];
  confirms = [];
  globalThis.foundry = { ...globalThis.foundry, applications: { api: { DialogV2: { prompt: async () => answers.shift(), confirm: async () => confirms.shift() } } } };
  registry.setContextBinder((ctx) => {
    ctx.prompt = (options) => prompts.push({ ...options, featureId: ctx.feature.id });
  });
  for (const feature of [realmicEvasion, realmicStep, realmwalker, sharedTransportation]) registry.register(feature);
});
afterEach(() => {
  clearFeatures();
  registry.setContextBinder(() => {});
  delete globalThis.canvas;
  delete globalThis.CONST;
  delete globalThis.window;
  uninstallGame();
});

const click = (x, y, button = 0) => stage.handler({ button, getLocalPosition: () => ({ x, y }) });
const tick = () => new Promise((resolve) => setImmediate(resolve));
const talent = (id) => ({ actor: walker, type: 'talent', system: { id, power: 'trp' } });

test('picking a destination accepts a free spot in range, and keeps waiting after a bad one', async () => {
  const picked = pickDestination(token, { range: 30, hint: 'go' });
  click(100, 0);
  assert.equal(stage.handler !== null, true, 'too far: still waiting');
  tokens = [token, { id: 't2', bounds: { contains: () => true } }];
  click(10, 0);
  assert.equal(stage.handler !== null, true, 'occupied: still waiting');
  tokens = [token];
  click(20, 10);
  assert.deepEqual(await picked, { x: -30, y: -40 });
  assert.equal(stage.handler, null);
});

test('a right click gives up on the destination', async () => {
  const picked = pickDestination(token, { range: 30, hint: 'go' });
  click(10, 0, 2);
  assert.equal(await picked, null);
});

test('Realmic Step pays 2 Investiture, moves the token and undo puts everything back', async () => {
  confirms.push(false);
  const run = stepHandler.apply({ actor: walker, data: { use: { consumedInvestiture: 0 } } });
  await tick();
  click(20, 0);
  answers.push(0);
  const out = await run;
  assert.equal(currentInvestiture(walker), 3);
  assert.deepEqual([token.document.x, token.document.y], [-30, -50]);
  assert.equal(out.charged, 2);
  await stepHandler.undo({ actor: walker, undoData: out });
  assert.equal(currentInvestiture(walker), 5);
  assert.deepEqual([token.document.x, token.document.y], [0, 0]);
});

test('over water Realmic Step costs 1, and Shared Transportation adds a passenger fee', async () => {
  confirms.push(true);
  answers.push(2);
  const run = stepHandler.apply({ actor: walker, data: { use: { consumedInvestiture: 0 } } });
  await tick();
  click(20, 0);
  const out = await run;
  assert.equal(out.passengers, 2);
  assert.equal(out.charged, 3);
  assert.equal(currentInvestiture(walker), 2);
});

test('Realmic Step charges only what the action did not already take', async () => {
  confirms.push(false);
  const run = stepHandler.apply({ actor: walker, data: { use: { consumedInvestiture: 2 } } });
  await tick();
  click(20, 0);
  answers.push(0);
  const out = await run;
  assert.equal(out.charged, 0);
  assert.equal(currentInvestiture(walker), 5);
});

test('Realmic Step stops without paying when there is no spot chosen or no Investiture', async () => {
  confirms.push(false);
  const run = stepHandler.apply({ actor: walker, data: {} });
  await tick();
  click(20, 0, 2);
  await assert.rejects(() => run, /Cancelled/);
  assert.equal(currentInvestiture(walker), 5);
  walker.system.resources.inv.value = 1;
  confirms.push(false);
  await assert.rejects(() => stepHandler.apply({ actor: walker, data: {} }), /NoInvestiture/);
});

test('using Realmic Step or Shared Transportation raises their prompts for those talents only', () => {
  registry.dispatch('useItem', [talent('realmic-step'), {}]);
  registry.dispatch('useItem', [talent('shared-transportation'), {}]);
  registry.dispatch('useItem', [talent('realmwalker'), {}]);
  assert.deepEqual(prompts.map((p) => p.handler), ['talent.trp.realmic-step.move', 'talent.trp.shared-transportation.pay']);
});

test('Shared Transportation charges 1 Investiture for each extra passenger and refunds on undo', async () => {
  answers.push(3);
  const out = await sharedHandler.apply({ actor: walker, data: { use: { consumedInvestiture: 0 } } });
  assert.deepEqual(out, { passengers: 3, charged: 3 });
  assert.equal(currentInvestiture(walker), 2);
  await sharedHandler.undo({ actor: walker, undoData: out });
  assert.equal(currentInvestiture(walker), 5);
  answers.push(0);
  await assert.rejects(() => sharedHandler.apply({ actor: walker, data: {} }), /Cancelled/);
});

test('Realmic Evasion offers its button on any attack, for the character only', () => {
  const found = [];
  registry.dispatch('reactionDefense', [{ actor: walker, kind: 'melee', item: {}, offer: (spec) => found.push(spec) }]);
  assert.equal(found.length, 1);
  assert.deepEqual([found[0].id, found[0].skill, found[0].cost, found[0].allies], ['realmic-evasion', 'trp', 1, false]);
  walker.system.resources.inv.value = 0;
  registry.dispatch('reactionDefense', [{ actor: walker, kind: 'ranged', item: {}, offer: (spec) => found.push(spec) }]);
  assert.equal(found.length, 1, 'no Investiture, no button');
});

const d20 = () => ({ terms: [{ faces: 20 }], options: {}, data: {} });

test('Realmwalker adds its note to a Transportation talent roll once', () => {
  const roll = d20();
  const item = { type: 'talent', system: { power: 'trp' } };
  assert.equal(noteRealmwalker(roll, item, { data: { skill: { id: 'trp' } } }), true);
  assert.equal(roll.options['sargas-cosmere-automations'].notes[0].featureId, 'talent.trp.realmwalker');
  assert.equal(noteRealmwalker(roll, item, {}), false, 'once');
  assert.equal(noteRealmwalker(d20(), { type: 'talent', system: { power: 'trs' } }, {}), false);
  assert.equal(noteRealmwalker({ terms: [{ faces: 6 }], options: {} }, item, {}), false);
});

test('the hook adds the note only for the talent owner and keeps notes other features made', () => {
  const roll = d20();
  roll.options['sargas-cosmere-automations'] = { applied: true, notes: [{ featureId: 'other', label: 'x', effects: [] }] };
  registry.dispatch('itemRolled', [roll, { documentName: 'Item', type: 'talent', actor: walker, system: { power: 'trp' } }, {}]);
  assert.equal(roll.options['sargas-cosmere-automations'].notes.length, 2);
  const other = worldActor({ uuid: 'Actor.other', name: 'Other' });
  const second = d20();
  registry.dispatch('itemRolled', [second, { documentName: 'Item', type: 'talent', actor: other, system: { power: 'trp' } }, {}]);
  assert.equal(second.options['sargas-cosmere-automations'], undefined);
});

test('the Transportation features sit in their group with the specified modes', () => {
  assert.deepEqual([realmicEvasion, realmicStep, realmwalker, sharedTransportation].map((f) => [f.group, f.defaultMode]), [
    ['surges.transportation', 'prompt'],
    ['surges.transportation', 'prompt'],
    ['surges.transportation', 'auto'],
    ['surges.transportation', 'prompt'],
  ]);
});
