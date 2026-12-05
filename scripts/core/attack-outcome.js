// @ts-check
/**
 * Attack outcome service: tells features what an attack did to each target, which the system never records.
 *
 * Fires `sargas-cosmere-automations.attackResolved` with `{ attacker, target, outcome, item, message }` where outcome is
 * `hit`, `miss` or `graze`. Features use it through the registry hook keys `attackResolved` (the subject actor is the
 * attacker) and `attackResolvedAsTarget` (the subject is the target: "when I am missed").
 *
 * How it detects the result (cosmere-rpg 3.1.2, see rules/attack-outcome.js):
 * - `createChatMessage` for an action card with a d20 test, damage and targets: on the client that made the attack,
 *   the d20 total is compared with each target's stored defense of the attack's type, exactly as the card's check and
 *   cross icons do. That fires `hit` or `miss`, once per target.
 * - `cosmere-rpg.chatMessageInteract` when damage is applied from the card with the graze switch on (the switch is the
 *   `useGraze` field of the message object; the system does not pass it on): `graze` for the card targets the damage
 *   goes to, once per target. So a missed target can report `miss` first and `graze` later; features that treat both
 *   alike should de-duplicate (`firstTime` in rules/stances.js).
 *
 * It also fires `testResolved` for a d20 test with targets that is not an attack (a `hit` there means the total reached the
 * defense the test aims at: the item's `defense` flag, else the talent list in rules/attack-outcome.js, else the group of
 * the test's attribute). Talents such as Get 'Em Talking, which have no damage, are resolved this way too.
 *
 * Limits: the system has no field for the defense an attack tests (its cards show all three), so Physical is assumed
 * unless the item carries `flags.sargas-cosmere-automations.defense` or is in the talent list. Attacks rolled without an action card (the bare
 * `rollAttack` helper) carry no targets and are not reported.
 */
import { MODULE_HOOKS, MODULE_ID, SYSTEM_HOOKS, SYSTEM_ID } from '../constants.js';
import { defenseForTest, defenseTypeFor, finalOutcome, grazedTargets, isAttackMessage, isDamageApplication, isListedTestItem, isTestMessage, reportOnce, resolveTargets } from '../rules/attack-outcome.js';
import { clearMarker } from './markers.js';
import { error } from './log.js';

/** @type {Set<string>} */
const reported = new Set();
/** @type {Set<string>} */
const reportedTests = new Set();

/** @param {any} message */
function itemOf(message) {
  try {
    if (message.itemSource) return message.itemSource;
    const uuid = message.getFlag?.(SYSTEM_ID, 'message.item');
    return uuid ? (fromUuidSync(uuid, { strict: false }) ?? null) : null;
  } catch {
    return null;
  }
}

/** @param {any} message */
function attackerOf(message) {
  return message.actorSource ?? message.speakerActor ?? ChatMessage.getSpeakerActor?.(message.speaker) ?? null;
}

/**
 * The facts the pure functions need, read from a chat message.
 * @param {any} message
 */
function factsOf(message) {
  const rolls = Array.from(message.rolls ?? []);
  const d20 = /** @type {any} */ (message.d20Rolls?.[0] ?? rolls.find((/** @type {any} */ r) => r?.terms?.[0]?.faces === 20));
  const damageRolls = message.damageRolls?.length ?? rolls.filter((/** @type {any} */ r) => r !== d20).length;
  const item = itemOf(message);
  return {
    type: message.getFlag?.(SYSTEM_ID, 'message.type') ?? null,
    d20Total: typeof d20?.total === 'number' ? d20.total : null,
    damageRolls,
    targets: message.getFlag?.(SYSTEM_ID, 'message.targets') ?? [],
    hasAttackItem: !!item?.hasAttack?.() || isListedTestItem(item?.system?.id),
    attributeId: d20?.data?.skill?.attribute ?? d20?.options?.data?.skill?.attribute ?? null,
    item,
  };
}

/**
 * Marker kinds that a target carries about itself and loses the first time an attack misses it (Distracting Illusion).
 * @type {Set<string>}
 */
const missMarkerKinds = new Set();

/**
 * Asks the service to drop this marker kind (`setMarker(actor, kind, actor)`) from a character when an attack misses them.
 * @param {string} kind
 */
export function registerMissMarker(kind) {
  missMarkerKinds.add(kind);
}

/**
 * Clears the registered miss markers a target holds for itself.
 * @param {any} target
 * @returns {Promise<void>}
 */
async function clearMissMarkers(target) {
  for (const kind of missMarkerKinds) {
    if (target?.getFlag?.(MODULE_ID, `markers.${kind}`)?.length) await clearMarker(target, kind, target);
  }
}

/**
 * @param {any} message
 * @param {any} item
 * @param {string} targetUuid
 * @param {import('../rules/attack-outcome.js').Outcome} outcome
 */
function report(message, item, targetUuid, outcome) {
  if (!reportOnce(reported, message.id ?? message.uuid, targetUuid, outcome)) return;
  const target = fromUuidSync(targetUuid, { strict: false });
  const attacker = attackerOf(message);
  if (!target || !attacker) return;
  Hooks.callAll(MODULE_HOOKS.attackResolved, { attacker, target, outcome, item, message });
  if (outcome === 'miss') clearMissMarkers(target).catch((err) => error('Could not clear a marker after a miss', err));
}

/**
 * Reports the result of a d20 test against one target (attack or not), measured against the defense the test aims at.
 * @param {any} message
 * @param {{ item: any, attributeId: string | null }} facts
 * @param {string} targetUuid
 * @param {'hit' | 'miss'} outcome
 */
function reportTest(message, facts, targetUuid, outcome) {
  if (!reportOnce(reportedTests, message.id ?? message.uuid, targetUuid, outcome)) return;
  const target = fromUuidSync(targetUuid, { strict: false });
  const attacker = attackerOf(message);
  if (!target || !attacker) return;
  Hooks.callAll(MODULE_HOOKS.testResolved, { attacker, target, outcome, item: facts.item, message, attributeId: facts.attributeId });
}

/**
 * Works out the result of a card against each target and reports it. A result that was already reported is not reported again.
 * @param {any} message
 */
function resolveCard(message) {
  const facts = factsOf(message);
  const override = facts.item?.getFlag?.(MODULE_ID, 'defense');
  const itemId = facts.item?.system?.id;
  if (!isAttackMessage(facts)) {
    if (!isTestMessage(facts)) return;
    const testDefense = defenseForTest(override, itemId, facts.attributeId);
    for (const { uuid, outcome } of resolveTargets({ total: /** @type {number} */ (facts.d20Total), targets: facts.targets, defenseType: testDefense })) {
      reportTest(message, facts, uuid, outcome);
    }
    return;
  }
  const defenseType = defenseTypeFor(override, itemId);
  for (const { uuid, outcome } of resolveTargets({ total: /** @type {number} */ (facts.d20Total), targets: facts.targets, defenseType })) {
    report(message, facts.item, uuid, finalOutcome(outcome, false));
  }
}

/**
 * Reads a card again after something changed its d20 (a replaced or rerolled die). A target whose result is now different is announced
 * with the new result; what features did for the earlier result is not taken back.
 * @param {any} message
 */
export function reconsiderOutcomes(message) {
  resolveCard(message);
}

/**
 * A new chat message: report the hit or miss of an attack made by this client's user.
 * @param {any} message
 * @param {any} _options
 * @param {string} userId
 */
function onCreateMessage(message, _options, userId) {
  try {
    if (userId !== game.user.id) return;
    resolveCard(message);
  } catch (err) {
    error('Could not work out the outcome of an attack', err);
  }
}

/**
 * A button on a chat card was pressed. Reports a graze when damage is applied with the graze switch on.
 * Never cancels the press.
 * @param {any} message
 * @param {any} event
 */
function onInteract(message, event) {
  try {
    const button = /** @type {HTMLElement | undefined} */ (event?.currentTarget);
    if (!button?.dataset || !isDamageApplication(button.dataset) || message.useGraze !== true) return undefined;
    const facts = factsOf(message);
    if (!isAttackMessage(facts)) return undefined;
    const tokens = new Set([...(canvas?.tokens?.controlled ?? []), ...(game.user?.targets ?? [])]);
    const applied = Array.from(tokens, (/** @type {any} */ token) => token.actor?.uuid).filter(Boolean);
    for (const uuid of grazedTargets(facts.targets, applied)) report(message, facts.item, uuid, 'graze');
  } catch (err) {
    error('Could not work out a graze', err);
  }
  return undefined;
}

/**
 * What the module reads off an attack card: total, targets, item (null for anything but an attack-like card).
 * @param {any} message
 */
export const attackFacts = (message) => factsOf(message);

/**
 * Reports a result that something decided after the card was drawn (a reaction that turned a hit into a graze or a miss), so the
 * features of the attacker and of the target hear it like any other outcome.
 * @param {any} message The attack card.
 * @param {string} targetUuid
 * @param {import('../rules/attack-outcome.js').Outcome} outcome
 */
export function reportOutcome(message, targetUuid, outcome) {
  report(message, factsOf(message).item, targetUuid, outcome);
}

/** Hooks the chat events. Call once from the `init` hook. */
export function initAttackOutcome() {
  Hooks.on('createChatMessage', onCreateMessage);
  Hooks.on(SYSTEM_HOOKS.chatMessageInteract, onInteract);
}

/** Exposed for tests only. */
export const _testing = { onCreateMessage, onInteract, reported, reportedTests, factsOf, clearMissMarkers, missMarkerKinds };
