/** Stand-ins for the Dustbringer feature tests: a Dustbringer with every talent, an enemy and an ally on a scene. */
import { registry } from '../../scripts/core/registry.js';
import { installWorld, worldActor } from './envoy.js';

export class Term {
  constructor(data) {
    Object.assign(this, data);
  }
}

export const token = (x, disposition = 1) => ({ center: { x, y: 0 }, document: { disposition } });
export const card = (id, formula, extra = {}) => ({ id, uuid: `ChatMessage.${id}`, damageRolls: [{ formula }], getFlag: () => undefined, ...extra });
export const resolved = (attacker, target, outcome, id, message, power) => ({ attacker, target, outcome, item: { type: 'action', system: { id, ...(power ? { power } : {}) } }, message });

/** A card whose damage roll the rider code can edit. */
export function editableCard(id, formula) {
  const roll = {
    formula,
    terms: [{ total: 7 }],
    _total: 7,
    resetFormula() {},
    _evaluateTotal() {
      return this.terms.reduce((sum, t) => sum + (t.number ?? t.total ?? 0), 0);
    },
    get total() {
      return this._total;
    },
  };
  const riders = {};
  const message = {
    id,
    uuid: `ChatMessage.${id}`,
    rolls: [roll],
    damageRolls: [roll],
    canUserModify: () => true,
    getFlag: (scope, key) => (key.startsWith('riders.') ? riders[key.slice(7)] : undefined),
    async update(data) {
      for (const [key, value] of Object.entries(data)) if (key.includes('.riders.')) riders[key.split('.riders.')[1]] = value;
    },
  };
  const before = globalThis.fromUuid;
  globalThis.fromUuid = async (uuid) => (uuid === message.uuid ? message : before(uuid));
  return { message, roll };
}

/**
 * Builds the world and registers the features. Returns the actors and the lists the tests read.
 * @param {any[]} features
 */
export function setupDustbringer(features) {
  const dust = worldActor({
    uuid: 'Actor.dust',
    name: 'Dust',
    talents: ['searing-dust-storm', 'slick-combatant', 'slippery-target', 'bodily-decay', 'devastating-division', 'eroding-escape', 'igniting-division'],
    tokens: [token(0)],
    flags: { infused: ['abr'] },
    system: { tier: 2, skills: { dis: { rank: 3 }, abr: { rank: 2 }, dvs: { rank: 2 } }, resources: { inv: { value: 5, max: { value: 6 } }, hea: { value: 10 }, foc: { value: 4 } } },
  });
  for (const item of dust.items) {
    if (['slick-combatant', 'slippery-target'].includes(item.system.id)) item.system.power = 'abr';
    if (['bodily-decay', 'devastating-division', 'eroding-escape', 'igniting-division'].includes(item.system.id)) item.system.power = 'dvs';
  }
  dust.getSkillMod = (key) => ({ dvs: 4 })[key] ?? 0;
  const notes = [];
  const enemy = worldActor({ uuid: 'Actor.enemy', name: 'Enemy', type: 'adversary', tokens: [token(10, -1)] });
  enemy.rollInjury = async () => notes.push('injury');
  const ally = worldActor({ uuid: 'Actor.ally', name: 'Ally', tokens: [token(5)] });
  installWorld([dust, enemy, ally]);
  globalThis.CONFIG.statusEffects.push({ id: 'afflicted', name: 'afflicted', img: '' }, { id: 'restrained', name: 'restrained', img: '' }, { id: 'immobilized', name: 'immobilized', img: '' });
  const combat = { started: true, round: 1, combatants: [dust, enemy, ally].map((actor, i) => ({ id: `c${i}`, actor })), getFlag: () => undefined };
  globalThis.game.combats = [combat];
  globalThis.game.combat = combat;
  globalThis.game.user.targets = new Set();
  globalThis.canvas = { scene: { tokens: [{ actor: dust }, { actor: enemy }, { actor: ally }] }, grid: { measurePath: ([a, b]) => ({ distance: Math.abs(a.x - b.x) }) } };
  globalThis.ChatMessage = { create: async () => {}, getSpeaker: () => ({}) };
  const answers = [];
  globalThis.foundry = { ...globalThis.foundry, dice: { terms: { OperatorTerm: Term, NumericTerm: Term } }, applications: { api: { DialogV2: { prompt: async () => answers.shift() } } } };
  globalThis.Roll = class {
    constructor(formula) {
      this.formula = formula;
    }
    async evaluate() {
      this.terms = [new Term({ number: 2 })];
      return this;
    }
  };
  const prompts = [];
  registry.setContextBinder((ctx) => {
    ctx.prompt = (options) => prompts.push({ ...options, featureId: ctx.feature.id });
  });
  for (const feature of features) registry.register(feature);
  return { dust, enemy, ally, notes, answers, prompts };
}

export function teardownDustbringer() {
  registry.setContextBinder(() => {});
  delete globalThis.canvas;
  delete globalThis.ChatMessage;
  delete globalThis.Roll;
}
