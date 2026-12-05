// @ts-check
/**
 * d20 pools: results rolled ahead of time and kept on an actor, which the owner can put in place of a d20 on another character's
 * test card (Alter Fortune, later Nightform). Also the editing of a card's dice that Glimpse the Future's rerolls share.
 *
 *   registerD20Pool({ id: 'alter-fortune', featureId: 'talent.alter-fortune', label: 'SARGAS_CA...', size: (actor) => 1 + tier,
 *                     refill: 'long-rest', who: ['ally', 'enemy'] })
 *
 * - Size and refill timing are the pool's own (`refill` is one of rules/d20-pool.js `REFILL_TIMINGS`). The feature that owns the pool
 *   puts `...poolHooks(id)` among its hooks, so the registry only refills for actors that have the talent and a mode that is not off.
 * - The numbers live in the actor flag `flags.sargas-cosmere-automations.d20Pools.<id>`.
 * - On a d20 test card the viewing user sees a *Replace d20* button for each character they control whose pool has numbers left, when
 *   the roller is someone the pool's `who` allows (self, ally, enemy) and no immunity provider covers the roller against that owner.
 *   Pressing it asks which number (when there are several), spends it and puts it on the die that counts. Once per owner and pool per card.
 * - `registerRerollImmunity(fn)` adds a provider `fn({ roller, by }) => boolean` ("roller refuses what `by` does to their dice"), which
 *   Vision Void uses. Only effects of enemies are asked about.
 * - `editD20(message, edits, options)` is the shared card edit: it writes new faces on the counted d20 / plot die through the relay,
 *   recomputes the total and re-reads the attack outcome (core/attack-outcome.js).
 */
import { MODULE_ID, SYSTEM_ID } from '../constants.js';
import { buttonKey, isTestCard } from '../rules/ally-tests.js';
import { EDITED_FLAG, POOL_FLAG, REFILL_TIMINGS, checkEdits, editKey, isEdited, mayReplaceFor, normalizePool, refillsOn, relationOf, setD20Result, setPlotResult, withoutValue } from '../rules/d20-pool.js';
import { isUuid } from '../rules/relay-validate.js';
import { isAlly } from './allies.js';
import { viewerActors } from './ally-tests.js';
import { reconsiderOutcomes } from './attack-outcome.js';
import { askChoice } from './dialogs.js';
import { error } from './log.js';
import { actorHasMatch } from './match.js';
import { registry } from './registry.js';
import { registerOperation, run as relayRun } from './relay.js';

/**
 * @typedef {Object} PoolSpec
 * @property {string} id Letters, digits and dashes.
 * @property {string} featureId The feature that owns the pool; it must be active and match the actor.
 * @property {string} label Language key of the pool's name, shown on the button and in notes.
 * @property {(actor: any) => number} size How many d20s a refill rolls.
 * @property {string} refill One of `REFILL_TIMINGS`.
 * @property {readonly string[]} who Whose d20s the owner may replace: `self`, `ally`, `enemy`.
 * @property {string} [icon] Font Awesome classes of the button.
 */

/** @type {Map<string, PoolSpec>} */
const pools = new Map();

/** @param {PoolSpec} spec */
export function registerD20Pool(spec) {
  if (!/^[A-Za-z0-9-]+$/.test(spec?.id ?? '')) throw new Error('a d20 pool needs an id of letters, digits and dashes');
  if (!REFILL_TIMINGS.includes(spec.refill)) throw new Error(`unknown refill timing "${spec.refill}"`);
  if (pools.has(spec.id)) throw new Error(`d20 pool "${spec.id}" is already registered`);
  pools.set(spec.id, { icon: 'fa-solid fa-dice-d20', ...spec });
}

/** @param {string} id */
export const poolSpec = (id) => pools.get(id) ?? null;

/** @param {string} key @param {Record<string, string | number>} [data] */
const t = (key, data) => (data ? game.i18n.format(key, data) : game.i18n.localize(key));

/** The numbers an actor holds in a pool. @param {any} actor @param {string} id */
export const poolValues = (actor, id) => normalizePool(actor?.getFlag?.(MODULE_ID, `${POOL_FLAG}.${id}`));

/** Does the actor have the pool's feature on and match it? @param {any} actor @param {PoolSpec} spec */
function ownsPool(actor, spec) {
  const feature = registry.get(spec.featureId);
  return !!feature && registry.isActive(feature) && actorHasMatch(actor, feature.match) && (spec.active ? spec.active(actor) : true);
}

/**
 * Rolls a fresh set of d20s for the pool and stores them, replacing what was left. A whispered roll shows the numbers to the owners.
 * @param {any} actor
 * @param {string} id
 * @returns {Promise<number[]>} The new numbers.
 */
export async function refillPool(actor, id) {
  const spec = pools.get(id);
  if (!spec) throw new Error(`unknown d20 pool "${id}"`);
  const count = Math.max(0, Math.trunc(Number(spec.size(actor))) || 0);
  /** @type {number[]} */
  let values = [];
  if (count > 0) {
    const roll = await new Roll(`${count}d20`).evaluate();
    values = normalizePool(roll.dice[0]?.results?.map((/** @type {any} */ r) => r.result));
    const whisper = Array.from(game.users ?? []).filter((/** @type {any} */ user) => actor.testUserPermission?.(user, 'OWNER')).map((/** @type {any} */ user) => user.id);
    await roll.toMessage({ speaker: ChatMessage.getSpeaker({ actor }), flavor: t('SARGAS_CA.D20Pool.RollFlavor', { label: t(spec.label), name: actor.name }), whisper });
  }
  await relayRun('setFlag', { uuid: actor.uuid, scope: MODULE_ID, key: `${POOL_FLAG}.${id}`, value: values });
  return values;
}

/**
 * Hook handlers for the feature that owns a pool: they refill it at the pool's timing. Spread into the descriptor's `hooks`.
 * @param {string} id
 * (A pool with an `active` check only refills while the owner passes it.)
 * @returns {{ rest: Function, roundStart: Function, turnStart: Function }}
 */
export function poolHooks(id) {
  /** @param {{ event: 'rest' | 'roundStart' | 'turnStart', restType?: string }} what */
  const handler = (what) => (/** @type {any} */ ctx) => {
    const spec = pools.get(id);
    if (!spec || (spec.active && !spec.active(ctx.actor)) || !refillsOn(spec.refill, { ...what, restType: what.event === 'rest' ? ctx.restType : undefined })) return;
    void refillPool(ctx.actor, id).catch((err) => error(`Could not refill the d20 pool "${id}"`, err));
  };
  return { rest: handler({ event: 'rest' }), roundStart: handler({ event: 'roundStart' }), turnStart: handler({ event: 'turnStart' }) };
}

/* --- Immunity --- */

/** @type {Array<(info: { roller: any, by: any }) => boolean>} */
const immunityProviders = [];

/** @param {(info: { roller: any, by: any }) => boolean} provider */
export function registerRerollImmunity(provider) {
  immunityProviders.push(provider);
}

/**
 * Does the roller refuse what this character does to their dice? Only an enemy's effects are asked about.
 * @param {any} roller @param {any} by
 */
export function isImmuneToRerolls(roller, by) {
  if (!roller?.uuid || !by?.uuid || roller.uuid === by.uuid || isAlly(by, roller)) return false;
  return immunityProviders.some((provider) => {
    try {
      return provider({ roller, by }) === true;
    } catch {
      return false;
    }
  });
}

/* --- Editing a card's dice --- */

/** @param {any} message */
const d20RollOf = (message) => message?.d20Rolls?.[0] ?? Array.from(message?.rolls ?? []).find((/** @type {any} */ r) => r?.terms?.[0]?.faces === 20);

/** The roller of a card. @param {any} message */
const rollerOf = (message) => message?.speakerActor ?? message?.actorSource ?? null;

/**
 * @typedef {Object} EditOptions
 * @property {string} noteId Id of the note drawn under the card.
 * @property {string} noteKey Language key of the note; it gets `from`, `to` (of the first edit) and `total` besides `noteParams`.
 * @property {Record<string, string | number>} [noteParams]
 * @property {string} [key] Marks the card as edited under this key; a second edit under the same key is refused.
 * @property {{ ownerUuid: string, poolId: string, value: number }} [spend] A pool number to take (the owner's flag is checked, then written).
 */

registerOperation('editD20', {
  validate: (p) => {
    if (!isUuid(p?.messageUuid)) return 'messageUuid is required';
    const problem = checkEdits(p.edits);
    if (problem) return problem;
    if (typeof p.noteId !== 'string' || !/^[A-Za-z0-9_-]+$/.test(p.noteId) || typeof p.noteKey !== 'string') return 'a note is required';
    if (p.key !== undefined && !/^[A-Za-z0-9_-]+$/.test(String(p.key))) return 'the edit key must be flag-safe';
    if (p.spend !== undefined && (!isUuid(p.spend?.ownerUuid) || !pools.has(p.spend?.poolId) || !Number.isInteger(p.spend?.value))) return 'the spent number is not valid';
    return null;
  },
  async canRunLocally(p) {
    const message = await fromUuid(p.messageUuid);
    if (!message?.canUserModify(game.user, 'update')) return false;
    if (!p.spend) return true;
    const owner = await fromUuid(p.spend.ownerUuid);
    return !!owner?.canUserModify(game.user, 'update');
  },
  async run(p) {
    const message = await fromUuid(p.messageUuid);
    const roll = d20RollOf(message);
    if (!message || !roll) throw new Error('the card has no d20 roll');
    if (p.key && isEdited(message.getFlag(MODULE_ID, EDITED_FLAG), p.key)) throw new Error('this card was already edited that way');
    /** @type {any} */
    let owner = null;
    /** @type {number[]} */
    let remaining = [];
    if (p.spend) {
      owner = await fromUuid(p.spend.ownerUuid);
      const values = poolValues(owner, p.spend.poolId);
      if (!values.includes(p.spend.value)) throw new Error('that number is not in the pool');
      if (isImmuneToRerolls(rollerOf(message), owner)) throw new Error('the roller is immune to that');
      remaining = withoutValue(values, p.spend.value);
    }
    /** @type {Array<{ die: string, from: number, to: number }>} */
    const done = [];
    for (const edit of p.edits) {
      const term = edit.die === 'd20' ? roll.terms[0] : roll.terms.find((/** @type {any} */ x) => x?.isPlotDie === true);
      const swapped = term && Array.isArray(term.results) ? (edit.die === 'd20' ? setD20Result(term.results, edit.value) : setPlotResult(term.results, edit.value)) : null;
      if (swapped) done.push({ die: edit.die, from: swapped.from, to: edit.value });
    }
    if (!done.length) throw new Error('the card has no die to edit');
    roll._total = roll._evaluateTotal();
    const first = done[0];
    await message.update({
      rolls: message.rolls,
      ...(p.key ? { [`flags.${MODULE_ID}.${EDITED_FLAG}.${p.key}`]: { by: owner?.uuid ?? null, edits: done } } : {}),
      [`flags.${MODULE_ID}.notes.${p.noteId}`]: { key: p.noteKey, params: { ...(p.noteParams ?? {}), from: first.from, to: first.to, total: roll.total }, icon: 'fa-solid fa-dice-d20' },
    });
    if (owner) await owner.setFlag(MODULE_ID, `${POOL_FLAG}.${p.spend.poolId}`, remaining);
    return { total: roll.total, edits: done };
  },
});

/**
 * Writes new faces on the counted dice of a test card. Re-reads the attack outcome afterwards.
 * @param {any} message
 * @param {Array<{ die: 'd20' | 'plot', value: number }>} edits
 * @param {EditOptions} options
 * @returns {Promise<{ ok: boolean, total?: number, edits?: Array<{ die: string, from: number, to: number }>, error?: string }>}
 */
export async function editD20(message, edits, options) {
  const result = await relayRun('editD20', { messageUuid: message.uuid, edits, noteId: options.noteId, noteKey: options.noteKey, noteParams: options.noteParams, key: options.key, spend: options.spend });
  if (result.ok) {
    try {
      reconsiderOutcomes(message);
    } catch (err) {
      error('Could not re-read the outcome after a d20 edit', err);
    }
  }
  return { ok: result.ok, total: result.result?.total, edits: result.result?.edits, error: result.error };
}

/* --- The Replace d20 button --- */

/**
 * @param {any} message
 * @param {HTMLElement} html
 */
function onRender(message, html) {
  try {
    if (!pools.size) return;
    const d20 = d20RollOf(message);
    const facts = { type: message?.getFlag?.(SYSTEM_ID, 'message.type') ?? null, d20Total: typeof d20?.total === 'number' ? d20.total : null };
    if (!isTestCard(facts)) return;
    const roller = rollerOf(message);
    if (!roller) return;
    const edited = message.getFlag(MODULE_ID, EDITED_FLAG);
    /** @type {Array<{ owner: any, spec: PoolSpec, values: number[], key: string }>} */
    const buttons = [];
    for (const owner of viewerActors()) {
      for (const spec of pools.values()) {
        const values = poolValues(owner, spec.id);
        const key = editKey(owner.uuid, spec.id);
        if (!values.length || isEdited(edited, key) || !ownsPool(owner, spec)) continue;
        const relation = relationOf({ sameActor: owner.uuid === roller.uuid, allied: isAlly(owner, roller) });
        if (!mayReplaceFor(spec.who, relation) || isImmuneToRerolls(roller, owner)) continue;
        buttons.push({ owner, spec, values, key });
      }
    }
    if (!buttons.length) return;
    const container = html.querySelector('.message-content') ?? html;
    if (container.querySelector('.sargas-ca-pool-actions')) return;
    const row = document.createElement('div');
    row.className = 'sargas-ca-pool-actions';
    for (const entry of buttons) {
      const button = document.createElement('button');
      button.type = 'button';
      const icon = document.createElement('i');
      icon.className = entry.spec.icon ?? '';
      button.append(icon, ' ', t('SARGAS_CA.D20Pool.Button', { label: t(entry.spec.label), name: entry.owner.name }));
      button.title = t('SARGAS_CA.D20Pool.Tooltip', { values: [...entry.values].sort((a, b) => b - a).join(', ') });
      button.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        button.disabled = true;
        void replace(message, entry).then((done) => {
          if (!done) button.disabled = false;
        });
      });
      row.append(button);
    }
    container.append(row);
  } catch (err) {
    error('Could not add Replace d20 buttons to a roll card', err);
  }
}

/**
 * Asks which number, then replaces the d20.
 * @param {any} message
 * @param {{ owner: any, spec: PoolSpec, values: number[], key: string }} entry
 * @returns {Promise<boolean>} False when nothing was replaced.
 */
async function replace(message, { owner, spec, values, key }) {
  try {
    const distinct = [...new Set(values)].sort((a, b) => b - a);
    const picked = distinct.length === 1 ? String(distinct[0]) : await askChoice({
      title: t('SARGAS_CA.D20Pool.PickTitle', { label: t(spec.label) }),
      label: t('SARGAS_CA.D20Pool.PickLabel'),
      options: distinct.map((value) => ({ value: String(value), label: String(value) })),
    });
    if (!picked) return false;
    const value = Number(picked);
    const result = await editD20(message, [{ die: 'd20', value }], {
      noteId: `d20-${key}`,
      noteKey: 'SARGAS_CA.D20Pool.Note',
      noteParams: { label: t(spec.label), name: owner.name },
      key,
      spend: { ownerUuid: owner.uuid, poolId: spec.id, value },
    });
    if (!result.ok) throw new Error(result.error ?? 'the replacement failed');
    return true;
  } catch (err) {
    error('A Replace d20 button failed', err);
    ui.notifications.error('SARGAS_CA.D20Pool.Failed', { localize: true });
    return false;
  }
}

/** Draws the buttons when a chat message renders. Call once from the `init` hook. */
export function initD20Pool() {
  Hooks.on('renderChatMessageHTML', onRender);
}

/** Exposed for tests only. */
export const _testing = { pools, immunityProviders, onRender, buttonKey };
