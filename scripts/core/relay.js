// @ts-check
/**
 * GM relay. A player cannot write documents they do not own (an enemy token, an effect on an NPC). This service
 * runs a small whitelist of operations locally when the user may do them, and otherwise asks the active GM client
 * through a Foundry v13 query (`CONFIG.queries` + `User#query`, no socket module).
 *
 * Whitelisted operations: updateActor, createEffect, updateEffect, deleteEffect, toggleStatus, applyDamage, setFlag.
 * Every request is validated (rules/relay-validate.js) on the sending client and again on the GM client.
 * Anything else is refused. Core services can add operations with `registerOperation`.
 */
import { MODULE_ID } from '../constants.js';
import {
  FLAG_DOCUMENT_TYPES,
  checkActorChanges,
  checkDamageInstances,
  checkEffectChanges,
  checkEffectCreateData,
  checkFlagTarget,
  chooseRoute,
  hasManagedFlag,
  isStatusId,
  isUuid,
} from '../rules/relay-validate.js';
import { warn } from './log.js';

export const QUERY_NAME = `${MODULE_ID}.relay`;

/** How long to wait for the GM client to answer, in milliseconds. */
const QUERY_TIMEOUT = 20000;

/**
 * @typedef {Object} OperationContext
 * @property {string} requesterId The user who asked.
 * @property {boolean} viaGM True when this runs on the GM client on behalf of someone else.
 *
 * @typedef {Object} Operation
 * @property {(payload: any) => string | null} validate A problem description, or null when the payload is fine.
 * @property {(payload: any) => boolean | Promise<boolean>} canRunLocally Whether the current user may do it without the GM.
 * @property {(payload: any, ctx: OperationContext) => Promise<any>} run Does the work. Must return JSON-safe data.
 *
 * @typedef {{ ok: boolean, result?: any, error?: string, via?: 'local' | 'gm' | 'none' }} RelayResult
 */

/** @type {Map<string, Operation>} */
const operations = new Map();

/**
 * @param {string} uuid
 * @param {string[]} [types] Allowed document names, for example `['Actor']`.
 */
async function resolveDocument(uuid, types) {
  const doc = await fromUuid(uuid);
  if (!doc) throw new Error(`Document not found: ${uuid}`);
  if (types && !types.includes(doc.documentName)) throw new Error(`${uuid} is a ${doc.documentName}, expected ${types.join(' or ')}`);
  return doc;
}

/** @param {string} uuid @param {string[]} types @param {'update' | 'delete'} [action] */
async function userCanModify(uuid, types, action = 'update') {
  const doc = await resolveDocument(uuid, types);
  return !!doc.canUserModify(game.user, action);
}

/** An effect this module manages, or one of the system's status effects. @param {any} effect */
function isManagedOrStatusEffect(effect) {
  if (hasManagedFlag(effect.flags)) return true;
  return effect.statuses?.size > 0 && String(effect.id).startsWith('cond');
}

/**
 * Adds an operation to the whitelist. For core services only; the built-in list below is what players can rely on.
 * @param {string} name
 * @param {Operation} operation
 */
export function registerOperation(name, operation) {
  if (operations.has(name)) throw new Error(`Relay operation "${name}" is already registered`);
  operations.set(name, operation);
}

/* --- Built-in whitelist --- */

registerOperation('updateActor', {
  validate: (p) => (!isUuid(p?.actorUuid) ? 'actorUuid is required' : (checkActorChanges(p.changes).ok ? null : 'those actor fields may not be changed through the relay')),
  canRunLocally: (p) => userCanModify(p.actorUuid, ['Actor']),
  async run(p) {
    const actor = await resolveDocument(p.actorUuid, ['Actor']);
    const checked = checkActorChanges(p.changes);
    if (!checked.ok) throw new Error('refused');
    await actor.update(checked.changes);
    return { uuid: actor.uuid };
  },
});

registerOperation('createEffect', {
  validate: (p) => (!isUuid(p?.actorUuid) ? 'actorUuid is required' : checkEffectCreateData(p.data)),
  canRunLocally: (p) => userCanModify(p.actorUuid, ['Actor']),
  async run(p) {
    const actor = await resolveDocument(p.actorUuid, ['Actor']);
    const [effect] = await actor.createEmbeddedDocuments('ActiveEffect', [p.data]);
    return { id: effect.id, uuid: effect.uuid };
  },
});

registerOperation('updateEffect', {
  validate: (p) => (!isUuid(p?.effectUuid) ? 'effectUuid is required' : (checkEffectChanges(p.changes).ok ? null : 'those effect fields may not be changed through the relay')),
  canRunLocally: (p) => userCanModify(p.effectUuid, ['ActiveEffect']),
  async run(p) {
    const effect = await resolveDocument(p.effectUuid, ['ActiveEffect']);
    if (!isManagedOrStatusEffect(effect)) throw new Error('only managed or status effects may be updated through the relay');
    const checked = checkEffectChanges(p.changes);
    if (!checked.ok) throw new Error('refused');
    await effect.update(checked.changes);
    return { uuid: effect.uuid };
  },
});

registerOperation('deleteEffect', {
  validate: (p) => (isUuid(p?.effectUuid) ? null : 'effectUuid is required'),
  canRunLocally: (p) => userCanModify(p.effectUuid, ['ActiveEffect'], 'delete'),
  async run(p) {
    const effect = await resolveDocument(p.effectUuid, ['ActiveEffect']);
    if (!isManagedOrStatusEffect(effect)) throw new Error('only managed or status effects may be deleted through the relay');
    await effect.delete();
    return { uuid: p.effectUuid };
  },
});

registerOperation('toggleStatus', {
  validate: (p) => {
    if (!isUuid(p?.actorUuid)) return 'actorUuid is required';
    if (!isStatusId(p.statusId)) return 'statusId is not a status id';
    if (p.active !== undefined && typeof p.active !== 'boolean') return 'active must be true or false';
    return null;
  },
  canRunLocally: (p) => userCanModify(p.actorUuid, ['Actor']),
  async run(p) {
    const actor = await resolveDocument(p.actorUuid, ['Actor']);
    if (!CONFIG.statusEffects.some((/** @type {{ id: string }} */ s) => s.id === p.statusId)) throw new Error(`unknown status "${p.statusId}"`);
    await actor.toggleStatusEffect(p.statusId, p.active === undefined ? {} : { active: p.active });
    return { active: actor.statuses.has(p.statusId) };
  },
});

registerOperation('applyDamage', {
  validate: (p) => (!isUuid(p?.actorUuid) ? 'actorUuid is required' : checkDamageInstances(p.instances)),
  canRunLocally: (p) => userCanModify(p.actorUuid, ['Actor']),
  async run(p) {
    const actor = await resolveDocument(p.actorUuid, ['Actor']);
    await actor.applyDamage(p.instances, { chatMessage: p.chatMessage !== false });
    return { uuid: actor.uuid };
  },
});

registerOperation('setFlag', {
  validate: (p) => {
    if (!isUuid(p?.uuid)) return 'uuid is required';
    const problem = checkFlagTarget(p.scope, p.key);
    if (problem) return problem;
    if (p.value === undefined || typeof p.value === 'function') return 'value must be JSON data';
    return null;
  },
  canRunLocally: (p) => userCanModify(p.uuid, FLAG_DOCUMENT_TYPES),
  async run(p) {
    const doc = await resolveDocument(p.uuid, FLAG_DOCUMENT_TYPES);
    await doc.setFlag(p.scope, p.key, p.value);
    return { uuid: doc.uuid };
  },
});

/* --- Running requests --- */

/**
 * Runs one operation: here when this user may, otherwise on the active GM client.
 * @param {string} name An operation from the whitelist.
 * @param {any} payload
 * @returns {Promise<RelayResult>}
 */
export async function run(name, payload) {
  const operation = operations.get(name);
  if (!operation) {
    warn(`Relay refused "${name}": not a whitelisted operation`);
    return { ok: false, error: 'not-allowed', via: 'none' };
  }
  const problem = operation.validate(payload);
  if (problem) return { ok: false, error: `invalid: ${problem}`, via: 'none' };

  let canRunLocally = false;
  try {
    canRunLocally = await operation.canRunLocally(payload);
  } catch {
    canRunLocally = false;
  }

  const route = chooseRoute({ canRunLocally, isGM: !!game.user?.isGM, hasActiveGM: !!game.users.activeGM });

  if (route === 'local') {
    try {
      const result = await operation.run(payload, { requesterId: game.user.id, viaGM: false });
      return { ok: true, result, via: 'local' };
    } catch (err) {
      warn(`Relay operation "${name}" failed`, err);
      return { ok: false, error: err instanceof Error ? err.message : String(err), via: 'local' };
    }
  }

  if (route === 'no-gm') {
    ui.notifications.warn('SARGAS_CA.Relay.NoGM', { localize: true });
    return { ok: false, error: 'no-gm', via: 'none' };
  }

  try {
    const reply = await game.users.activeGM.query(QUERY_NAME, { op: name, payload, requesterId: game.user.id }, { timeout: QUERY_TIMEOUT });
    return { ...reply, via: 'gm' };
  } catch (err) {
    warn(`Relay request "${name}" to the GM failed`, err);
    ui.notifications.warn('SARGAS_CA.Relay.GMDidNotAnswer', { localize: true });
    return { ok: false, error: 'gm-did-not-answer', via: 'gm' };
  }
}

/**
 * The query handler. Foundry calls it on the GM client when a player's `run` is forwarded.
 * @param {{ op?: string, payload?: any, requesterId?: string }} data
 * @returns {Promise<RelayResult>}
 */
export async function handleQuery(data) {
  if (!game.user.isGM) return { ok: false, error: 'not-gm' };
  const operation = operations.get(String(data?.op));
  if (!operation) {
    warn(`Relay refused "${data?.op}" from ${data?.requesterId}: not a whitelisted operation`);
    return { ok: false, error: 'not-allowed' };
  }
  const problem = operation.validate(data.payload);
  if (problem) {
    warn(`Relay refused "${data.op}" from ${data.requesterId}: ${problem}`);
    return { ok: false, error: `invalid: ${problem}` };
  }
  try {
    const result = await operation.run(data.payload, { requesterId: String(data.requesterId), viaGM: true });
    return { ok: true, result };
  } catch (err) {
    warn(`Relay operation "${data.op}" failed on the GM client`, err);
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

/** Registers the query handler. Call once from the `init` hook. */
export function initRelay() {
  CONFIG.queries[QUERY_NAME] = handleQuery;
}

/** Names of the whitelisted operations. */
export function operationNames() {
  return [...operations.keys()];
}
