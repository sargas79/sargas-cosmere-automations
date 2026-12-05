// @ts-check
/**
 * Reactions that answer an attack before it lands: Soulcast Defense, Realmic Evasion (and Tension Parry later).
 *
 * Every time an attack card is drawn, each character the viewing user may act for gets the module hook `reactionDefense` with the
 * card. A feature registers `hooks.reactionDefense(ctx)` and calls
 *
 *   ctx.offer({ id, label, icon, skill: 'trs', cost: 1, allies: false })
 *
 * when its talent applies to this attack (`ctx.kind` is `melee` or `ranged`, `ctx.item` the attacking item). The card then shows a
 * button for the defender, and one for each ally in reach when `allies` is on, for the targets the attack hit.
 *
 * Pressing it: pays `cost` Investiture, rolls the skill (as a reaction, so roll modifiers can tell), compares the total with the
 * attack's, and decides the target's result for the card: a pass is a miss, a failure a graze. The decision is stored on the card,
 * shown there as a note, announced like any other outcome (`attackResolved` with `miss` or `graze`), and any damage already
 * applied to that target after the card was drawn is offered back (the system's own Undo does the same arithmetic).
 *
 * The attack's own damage card can still be applied by hand: for a graze the table applies the graze damage, for a miss nothing.
 */
import { MODULE_HOOKS, MODULE_ID, SYSTEM_ID } from '../constants.js';
import { defenseTypeFor, isAttackMessage, resolveTargets } from '../rules/attack-outcome.js';
import { raisedOutcome } from '../rules/stoneward.js';
import { DEFAULT_REACH, OUTCOME_FLAG, USED_FLAG, appliedDamageSince, attackKind, flagKey, healthAfterUndo, isUsed, protectable, reactionOutcome } from '../rules/reaction-defense.js';
import { inReach } from '../rules/allies.js';
import { PATHS } from '../rules/paths.js';
import { isAlly } from './allies.js';
import { viewerActors } from './ally-tests.js';
import { attackFacts, reportOutcome } from './attack-outcome.js';
import { askConfirm } from './dialogs.js';
import { addMessageNote } from './chat-notes.js';
import { currentInvestiture, refundInvestiture, spendInvestiture } from './investiture.js';
import { error } from './log.js';
import { distanceBetween } from './plot-die.js';
import { run as relayRun } from './relay.js';

/** Actors rolling a reaction test right now, so roll modifiers can tell it from a plain test. @type {Set<string>} */
const reacting = new Set();

/** Is this actor in the middle of a reaction's test? Used by talents that help "tests made as part of a reaction". @param {any} actor */
export const isReactionRoll = (actor) => !!actor?.uuid && reacting.has(actor.uuid);

/**
 * The kind of attack an item makes: its own type, else its weapon's.
 * @param {any} item
 */
export const kindOf = (item) => attackKind({ attackType: item?.system?.attack?.type, parentAttackType: item?.parent?.system?.attack?.type });

/** @param {string} key @param {Record<string, string | number>} [data] */
const t = (key, data) => (data ? game.i18n.format(key, data) : game.i18n.localize(key));

/**
 * Gives back damage applied to a target after an attack card, once the table agrees.
 * @param {any} message The attack card.
 * @param {any} target
 * @returns {Promise<number>} Health given back.
 */
async function undoAppliedDamage(message, target) {
  const cards = Array.from(game.messages?.contents ?? [])
    .map((/** @type {any} */ card) => ({ id: card.id, timestamp: Number(card.timestamp ?? 0), taken: card.getFlag?.(SYSTEM_ID, 'taken'), card }))
    .filter((entry) => entry.taken);
  const landed = appliedDamageSince(cards, { targetUuid: target.uuid, since: Number(message.timestamp ?? 0) });
  if (!landed.length) return 0;
  const max = Number(target.system?.resources?.hea?.max?.value ?? 0) || null;
  const { restored, health } = healthAfterUndo(Number(target.system?.resources?.hea?.value ?? 0), landed, max);
  if (restored <= 0) return 0;
  if (!(await askConfirm({ title: t('SARGAS_CA.Reactions.UndoTitle'), text: t('SARGAS_CA.Reactions.UndoText', { name: target.name, amount: restored }) }))) return 0;
  const result = await relayRun('updateActor', { actorUuid: target.uuid, changes: { [PATHS.resourceValue('hea')]: health } });
  if (!result.ok) return 0;
  // The system's own Undo icon on those cards would give the health back a second time.
  for (const entry of /** @type {any[]} */ (landed)) {
    try {
      if (entry.card.canUserModify?.(game.user, 'update')) await entry.card.setFlag(SYSTEM_ID, 'taken.undo', false);
    } catch {
      // the icon stays; the note on the attack card says what was given back
    }
  }
  return restored;
}

/**
 * Decides the result of a target and records it on the attack card: the flag, a note, an announcement, and the damage given back.
 * @param {any} message The attack card.
 * @param {any} target Who the reaction protected.
 * @param {'miss' | 'graze'} outcome
 * @param {{ defender: any, label: string, total: number, attackTotal: number, raised?: boolean }} detail `raised`: the result came from a raised defense, not a test.
 */
export async function decideOutcome(message, target, outcome, { defender, label, total, attackTotal, raised = false }) {
  const key = flagKey(target.uuid);
  await relayRun('setFlag', { uuid: message.uuid, scope: MODULE_ID, key: `${OUTCOME_FLAG}.${key}`, value: { outcome, by: defender.uuid, label, total, attackTotal } });
  const restored = await undoAppliedDamage(message, target);
  const params = { label, defender: defender.name, target: target.name, total, attackTotal, amount: restored };
  await addMessageNote(message, `reaction-${key}`, {
    key: `SARGAS_CA.Reactions.Note${raised ? 'Raised' : ''}${outcome === 'miss' ? 'Miss' : 'Graze'}${restored > 0 ? 'Restored' : ''}`,
    params,
    icon: 'fa-solid fa-shield-halved',
  });
  reportOutcome(message, target.uuid, outcome);
}

/**
 * The reaction that raises a defense: the Investiture is already paid; the attack misses when its total falls below the raised defense.
 * @param {any} message @param {any} defender @param {any} target
 * @param {{ cost: number, label: string, defenseBonus?: number, defense?: number }} spec
 * @param {number} attackTotal
 * @returns {Promise<boolean>}
 */
async function raiseDefense(message, defender, target, spec, attackTotal) {
  const raisedTo = Number(spec.defense ?? 10) + Number(spec.defenseBonus);
  if (raisedOutcome(attackTotal, Number(spec.defense ?? 10), Number(spec.defenseBonus)) === 'miss') {
    await decideOutcome(message, target, 'miss', { defender, label: spec.label, total: raisedTo, attackTotal, raised: true });
  } else {
    await addMessageNote(message, `reaction-${flagKey(target.uuid)}`, { key: 'SARGAS_CA.Reactions.NoteStillHits', params: { label: spec.label, target: target.name, total: raisedTo, attackTotal }, icon: 'fa-solid fa-shield-halved' });
  }
  return true;
}

/**
 * One reaction: pay, test, decide.
 * @param {any} message
 * @param {any} defender
 * @param {any} target Who the attack would hit.
 * @param {{ skill?: string, cost: number, label: string, defenseBonus?: number, defense?: number }} spec
 * @param {number} attackTotal
 * @returns {Promise<boolean>} False when nothing happened (could not pay, test cancelled).
 */
async function react(message, defender, target, spec, attackTotal) {
  if (currentInvestiture(defender) < spec.cost || !(await spendInvestiture(defender, spec.cost))) {
    ui.notifications.warn(t('SARGAS_CA.Reactions.NoInvestiture', { name: defender.name, cost: spec.cost }));
    return false;
  }
  if (typeof spec.defenseBonus === 'number') return raiseDefense(message, defender, target, spec, attackTotal);
  reacting.add(defender.uuid);
  let roll = null;
  try {
    roll = await defender.rollSkill(spec.skill);
  } finally {
    reacting.delete(defender.uuid);
  }
  const total = Number(roll?.total);
  if (!roll || !Number.isFinite(total)) {
    await refundInvestiture(defender, spec.cost);
    return false;
  }
  await decideOutcome(message, target, reactionOutcome(total, attackTotal), { defender, label: spec.label, total, attackTotal });
  return true;
}

/**
 * Draws the buttons of an attack card.
 * @param {any} message
 * @param {HTMLElement} html
 */
function onRender(message, html) {
  try {
    const facts = attackFacts(message);
    if (!isAttackMessage(facts)) return;
    const defenders = viewerActors();
    if (!defenders.length) return;
    const attacker = message.actorSource ?? message.speakerActor ?? null;
    const decided = message.getFlag?.(MODULE_ID, OUTCOME_FLAG);
    const used = message.getFlag?.(MODULE_ID, USED_FLAG);
    const attackTotal = /** @type {number} */ (facts.d20Total);
    const override = facts.item?.getFlag?.(MODULE_ID, 'defense');
    const results = resolveTargets({ total: attackTotal, targets: facts.targets, defenseType: defenseTypeFor(override, facts.item?.system?.id) });
    const kind = kindOf(facts.item);
    const defenseType = defenseTypeFor(override, facts.item?.system?.id);
    /** @param {string} uuid */
    const defenseOf = (uuid) => facts.targets.find((entry) => entry.uuid === uuid)?.def?.[defenseType];
    if (!kind || !results.some((result) => result.outcome === 'hit')) return;

    /** @type {Array<{ defender: any, target: any, key: string, spec: any }>} */
    const buttons = [];
    for (const defender of defenders) {
      if (attacker && defender.uuid === attacker.uuid) continue;
      /** @param {{ id: string, label: string, icon?: string, skill?: string, cost?: number, allies?: boolean, reach?: number, defenseBonus?: number, tooltip?: string }} spec */
      const offer = (spec) => {
        const reach = spec.reach ?? DEFAULT_REACH;
        const uuids = protectable({
          defender: defender.uuid,
          targets: results,
          allies: !!spec.allies,
          isAllyInReach: (uuid) => {
            const other = fromUuidSync(uuid, { strict: false });
            return !!other && isAlly(defender, other) && inReach(distanceBetween(defender, other), reach);
          },
          decided,
        });
        for (const uuid of uuids) {
          const key = flagKey(spec.id, defender.uuid, uuid);
          const target = /** @type {any} */ (fromUuidSync(uuid, { strict: false }));
          if (target && !isUsed(used, key)) buttons.push({ defender, target, key, spec: { ...spec, cost: spec.cost ?? 1, defense: defenseOf(uuid) } });
        }
      };
      Hooks.callAll(MODULE_HOOKS.reactionDefense, { actor: defender, message, kind, defenseType, attackTotal, item: facts.item, attacker, offer });
    }
    if (!buttons.length) return;

    const container = html.querySelector('.message-content') ?? html;
    if (container.querySelector('.sargas-ca-reaction-actions')) return;
    const row = document.createElement('div');
    row.className = 'sargas-ca-reaction-actions';
    for (const { defender, target, key, spec } of buttons) {
      const button = document.createElement('button');
      button.type = 'button';
      if (spec.icon) {
        const icon = document.createElement('i');
        icon.className = spec.icon;
        button.append(icon, ' ');
      }
      button.append(target.uuid === defender.uuid ? spec.label : t('SARGAS_CA.Reactions.ForAlly', { label: spec.label, name: target.name }));
      button.title = spec.tooltip ?? t('SARGAS_CA.Reactions.Tooltip', { cost: spec.cost, dc: attackTotal });
      button.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        button.disabled = true;
        void use(message, key, button, () => react(message, defender, target, spec, attackTotal));
      });
      row.append(button);
    }
    container.append(row);
  } catch (err) {
    error('Could not add reaction buttons to an attack card', err);
  }
}

/**
 * Marks the button used, runs it, and gives the button back when nothing came of it.
 * @param {any} message @param {string} key @param {HTMLButtonElement} button @param {() => Promise<boolean>} run
 */
async function use(message, key, button, run) {
  const mark = (/** @type {true | null} */ value) => relayRun('setFlag', { uuid: message.uuid, scope: MODULE_ID, key: `${USED_FLAG}.${key}`, value });
  try {
    await mark(true);
    if (!(await run())) {
      await mark(null);
      button.disabled = false;
    }
  } catch (err) {
    error('A reaction button failed', err);
    ui.notifications.error('SARGAS_CA.Reactions.Failed', { localize: true });
    await mark(null).catch(() => {});
    button.disabled = false;
  }
}

/** Draws the buttons when a chat message renders. Call once from the `init` hook. */
export function initReactionDefense() {
  Hooks.on('renderChatMessageHTML', onRender);
}

/** Exposed for tests only. */
export const _testing = { onRender, react, decideOutcome, reacting };
