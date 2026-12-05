/** Stand-ins for the world the Envoy talent tests act in: actors that can take effects, conditions and healing. */
import { fakeActor, installGame } from './talents.js';

/** An effect list that also answers `get(id)` like a Foundry collection. */
function effectList() {
  const list = [];
  list.get = (id) => list.find((effect) => effect.id === id);
  return list;
}

/**
 * A fake actor that can be given managed effects and statuses through the relay, and healed.
 * @param {Parameters<typeof fakeActor>[0] & { type?: string }} [options]
 */
export function worldActor(options = {}) {
  const actor = fakeActor(options);
  actor.type = options.type ?? 'character';
  actor.effects = effectList();
  actor.healed = [];
  actor.createEmbeddedDocuments = async (_type, [data]) => {
    const id = `eff${actor.effects.length + 1}`;
    const effect = {
      id,
      uuid: `${actor.uuid}.ActiveEffect.${id}`,
      documentName: 'ActiveEffect',
      parent: actor,
      name: data.name,
      flags: data.flags,
      changes: data.changes,
      statuses: new Set(data.statuses ?? []),
      canUserModify: () => true,
      async delete() {
        const at = actor.effects.indexOf(effect);
        if (at >= 0) actor.effects.splice(at, 1);
        for (const status of effect.statuses) actor.statuses.delete(status);
      },
    };
    actor.effects.push(effect);
    for (const status of effect.statuses) actor.statuses.add(status);
    world.documents.set(effect.uuid, effect);
    return [effect];
  };
  actor.toggleStatusEffect = async (id, { active = true } = {}) => {
    if (active) actor.statuses.add(id);
    else actor.statuses.delete(id);
  };
  actor.applyDamage = async (instances) => {
    actor.healed.push(...instances);
  };
  return actor;
}

/** Documents by uuid for `fromUuid`. */
const world = { documents: new Map() };

/**
 * Installs the game stand-ins with these actors, plus a status list and a random id helper for the conditions service.
 * @param {any[]} actors
 * @param {Parameters<typeof installGame>[0]} [options]
 */
export function installWorld(actors, options = {}) {
  const env = installGame({ actors, ...options });
  world.documents = new Map(actors.map((actor) => [actor.uuid, actor]));
  globalThis.fromUuid = async (uuid) => world.documents.get(uuid) ?? null;
  globalThis.fromUuidSync = (uuid) => world.documents.get(uuid) ?? null;
  globalThis.CONFIG = {
    queries: {},
    statusEffects: ['determined', 'focused', 'disoriented', 'prone', 'slowed', 'stunned', 'surprised', 'unconscious'].map((id) => ({ id, name: id, img: '' })),
  };
  globalThis.foundry = { utils: { randomID: () => Math.random().toString(36).slice(2, 10) } };
  globalThis.Hooks = { on() {}, callAll: (...args) => env.hooks.push(args) };
  env.hooks = [];
  return env;
}

/**
 * Puts a status on an actor the way the system does: as an effect that carries it, which the conditions service removes again.
 * @param {any} actor @param {string} status
 */
export function giveStatus(actor, status) {
  const effect = {
    id: `cond${status}`,
    uuid: `${actor.uuid}.ActiveEffect.cond${status}`,
    documentName: 'ActiveEffect',
    parent: actor,
    flags: {},
    statuses: new Set([status]),
    canUserModify: () => true,
    async delete() {
      const at = actor.effects.indexOf(effect);
      if (at >= 0) actor.effects.splice(at, 1);
      actor.statuses.delete(status);
    },
  };
  actor.effects.push(effect);
  actor.statuses.add(status);
  world.documents.set(effect.uuid, effect);
  return effect;
}
