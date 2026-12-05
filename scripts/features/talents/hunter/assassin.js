// @ts-check
/**
 * Assassin specialty talents (Handbook pp. 94-96) that the module automates.
 *
 * - Cold Eyes: when the quarry drops to 0 health (the module hook `quarryDown`), offers 1 focus and a new quarry chosen from the
 *   enemies on the scene.
 * - Fatal Thrust: two advantages when a Discreet weapon is held; after a hit, offers the extra damage dice for the tier (unless the
 *   action's own damage formula already has them) and notes how much the injury roll drops by for each die on its highest face.
 * - Shadowing: advantage on Stealth tests with the quarry targeted, and the quarry's Perception tests against the Hunter get a
 *   disadvantage (the target roll modifiers now run for every test). The focus option for a new quarry is left to the table.
 * - Startling Blow: after a hit or graze with its Cognitive-defense attack, offers Surprised on the target.
 * - Swift Strikes: a button on the Hunter's latest Strike card repeats the Strike with the same weapon for 1 focus, once per
 *   weapon each turn.
 *
 * Killing Edge and Sidestep are manual (see the README). Mighty is shared with the Agent path (talents/agent/spy.js).
 * Swift Strikes is shared with the Warrior path; later milestones only verify it.
 */
import { MODULE_ID } from '../../../constants.js';
import { error } from '../../../core/log.js';
import { addMessageNote } from '../../../core/chat-notes.js';
import { applyCondition, removeCondition } from '../../../core/conditions.js';
import { addDamageRider, hasRider } from '../../../core/damage-riders.js';
import { askChoice } from '../../../core/dialogs.js';
import { currentFocus, giveFocus, refundFocus, spendFocus } from '../../../core/focus.js';
import { isAlly, sceneActors } from '../../../core/allies.js';
import { registerPromptHandler } from '../../../core/prompt.js';
import { clearQuarry, getQuarry, isQuarry, setQuarry } from '../../../core/quarry.js';
import { refundUse, spendUse, usesLeft } from '../../../core/uses.js';
import { matchFor } from '../../../data/handbook-ids.js';
import { formulaIncludes } from '../../../rules/damage-riders.js';
import { canAfford } from '../../../rules/focus.js';
import { COLD_EYES_FOCUS, STEALTH, SWIFT_STRIKES_COST, countMaxDice, fatalThrustDice, injuryPenalty, isDiscreet, isSensingTest, targetsQuarry, wieldsDiscreetWeapon } from '../../../rules/hunter.js';
import { firstTime } from '../../../rules/stances.js';
import { t } from '../shared.js';

/** Results already answered, by talent, message and target. @type {Set<string>} */
const answered = new Set();

/** @param {any} ctx @param {string} talent @param {boolean} [perTarget] */
const answerKey = (ctx, talent, perTarget = false) => ({ messageId: ctx.message?.id, targetUuid: perTarget ? ctx.target?.uuid : '', stanceId: talent });

/** Is the card's item the talent's own action? @param {any} item @param {string} key */
const isTalentItem = (item, key) => item?.system?.id === matchFor(key).id;

/** Current health of an actor. @param {any} actor */
const health = (actor) => Number(actor?.system?.resources?.hea?.value ?? 0);

/* --- Cold Eyes --- */

/**
 * The enemies a new quarry may be chosen from: other actors on the scene that are not allies of the Hunter and still stand.
 * @param {any} hunter @param {string} quarryUuid
 */
function nextQuarryCandidates(hunter, quarryUuid) {
  return sceneActors().filter((actor) => actor.uuid !== hunter.uuid && actor.uuid !== quarryUuid && !isAlly(hunter, actor) && health(actor) > 0);
}

/** Prompt handler of `talent.cold-eyes.next`. */
export const coldEyesHandler = {
  async apply({ actor, data }) {
    const previous = getQuarry(actor);
    const { gained } = await giveFocus(actor, COLD_EYES_FOCUS);
    const candidates = nextQuarryCandidates(actor, data.quarryUuid);
    /** @type {string | null} */
    let chosen = null;
    if (candidates.length > 0) {
      const none = '';
      chosen = await askChoice({
        title: t('SARGAS_CA.Talents.ColdEyes.PickTitle'),
        label: t('SARGAS_CA.Talents.ColdEyes.PickLabel'),
        options: [...candidates.map((candidate) => ({ value: candidate.uuid, label: candidate.name })), { value: none, label: t('SARGAS_CA.Talents.ColdEyes.Keep') }],
      });
    }
    const next = chosen ? candidates.find((candidate) => candidate.uuid === chosen) : null;
    if (next && !(await setQuarry(actor, next))) throw new Error('could not set the quarry');
    return { gained, previousUuid: previous?.uuid ?? null, chosenUuid: next?.uuid ?? null };
  },
  async undo({ actor, undoData }) {
    if (undoData?.gained > 0) await spendFocus(actor, Math.min(undoData.gained, currentFocus(actor)));
    if (!undoData?.chosenUuid) return;
    const previous = undoData.previousUuid ? await fromUuid(undoData.previousUuid) : null;
    if (previous) await setQuarry(actor, previous);
    else await clearQuarry(actor);
  },
};

registerPromptHandler('talent.cold-eyes.next', coldEyesHandler);

/** @type {import('../../../rules/feature-descriptor.js').FeatureDescriptor} */
export const coldEyes = {
  id: 'talent.cold-eyes',
  group: 'talents.hunter',
  match: matchFor('talent.cold-eyes'),
  defaultMode: 'prompt',
  hooks: {
    quarryDown(ctx) {
      if (!ctx.quarry?.uuid) return;
      void ctx.prompt({
        title: t('SARGAS_CA.Talents.ColdEyes.Title', { name: ctx.actor.name, quarry: ctx.quarry.name }),
        summary: t('SARGAS_CA.Talents.ColdEyes.Summary', { focus: COLD_EYES_FOCUS }),
        handler: 'talent.cold-eyes.next',
        data: { quarryUuid: ctx.quarry.uuid },
      });
    },
  },
};

/* --- Fatal Thrust --- */

/**
 * Does the Hunter hold a Discreet weapon for this attack? The weapon the Strike belongs to when there is one, else any
 * equipped weapon.
 * @param {any} actor @param {any} item
 */
function usesDiscreetWeapon(actor, item) {
  if (item?.parent?.type === 'weapon') return isDiscreet(item.parent);
  return wieldsDiscreetWeapon(Array.from(actor?.items ?? []));
}

/**
 * Adds the extra dice (unless already in the formula) and a note on the injury roll. Exported for the tests.
 * @param {{ actor: any, data: { messageUuid: string, dice: string } }} context
 */
export async function addFatalThrust({ actor, data }) {
  const message = await fromUuid(data.messageUuid);
  const roll = message?.damageRolls?.[0];
  if (!roll) throw new Error('the card has no damage');
  if (hasRider(message, 'fatal-thrust')) return {};
  let maxDice;
  if (formulaIncludes(roll.formula, data.dice)) {
    maxDice = countMaxDice(roll.terms);
  } else {
    const result = await addDamageRider(message, { id: 'fatal-thrust', label: t('SARGAS_CA.Talents.FatalThrust.Label'), dice: data.dice });
    if (!result.ok) throw new Error(result.error ?? 'could not add the damage');
    maxDice = result.maxDice ?? 0;
  }
  await addMessageNote(message, 'fatal-thrust-injury', {
    key: 'SARGAS_CA.Talents.FatalThrust.Injury',
    params: { name: actor.name, dice: maxDice, penalty: injuryPenalty(maxDice) },
    icon: 'fa-solid fa-skull',
  });
  return { maxDice };
}

registerPromptHandler('talent.fatal-thrust.add', { apply: addFatalThrust });

/** @type {import('../../../rules/feature-descriptor.js').FeatureDescriptor} */
export const fatalThrust = {
  id: 'talent.fatal-thrust',
  group: 'talents.hunter',
  match: matchFor('talent.fatal-thrust'),
  defaultMode: 'prompt',
  rollMods: (ctx) => (isTalentItem(ctx.item, 'talent.fatal-thrust') && usesDiscreetWeapon(ctx.actor, ctx.item) ? { advantage: 2, label: t('SARGAS_CA.Talents.FatalThrust.RollLabel') } : null),
  hooks: {
    attackResolved(ctx) {
      if (ctx.outcome !== 'hit' || !isTalentItem(ctx.item, 'talent.fatal-thrust') || !ctx.message?.damageRolls?.length || hasRider(ctx.message, 'fatal-thrust')) return;
      if (!firstTime(answered, answerKey(ctx, 'fatal-thrust'))) return;
      const dice = fatalThrustDice(Number(ctx.actor.system?.tier ?? 1));
      void ctx.prompt({
        title: t('SARGAS_CA.Talents.FatalThrust.Title', { name: ctx.actor.name }),
        summary: t('SARGAS_CA.Talents.FatalThrust.Summary', { dice }),
        handler: 'talent.fatal-thrust.add',
        data: { messageUuid: ctx.message.uuid, dice },
      });
    },
  },
};

/* --- Shadowing --- */

/** @type {import('../../../rules/feature-descriptor.js').FeatureDescriptor} */
export const shadowing = {
  id: 'talent.shadowing',
  group: 'talents.hunter',
  match: matchFor('talent.shadowing'),
  defaultMode: 'auto',
  rollMods(ctx) {
    if (ctx.skillId !== STEALTH) return null;
    const targets = (ctx.targets ?? []).map((/** @type {any} */ target) => target?.uuid);
    return targetsQuarry(targets, getQuarry(ctx.actor)?.uuid) ? { advantage: true, label: t('SARGAS_CA.Talents.Shadowing.RollLabel') } : null;
  },
  // The Hunter is the target of the test; the quarry is the one rolling to notice them.
  targetRollMods: (ctx) => (isSensingTest(ctx.skillId) && ctx.attacker && isQuarry(ctx.actor, ctx.attacker) ? { disadvantage: true, label: t('SARGAS_CA.Talents.Shadowing.TargetLabel') } : null),
};

/* --- Startling Blow --- */

/** Prompt handler of `talent.startling-blow.surprise`. */
export const startlingHandler = {
  async apply({ data }) {
    const target = await fromUuid(data.targetUuid);
    if (!target) throw new Error('the target is gone');
    const result = await applyCondition(target, 'surprised');
    if (!result.ok) throw new Error(result.error ?? `could not surprise ${target.name}`);
    return { created: result.action === 'created' };
  },
  async undo({ data, undoData }) {
    const target = await fromUuid(data.targetUuid);
    if (target && undoData?.created) await removeCondition(target, 'surprised');
  },
};

registerPromptHandler('talent.startling-blow.surprise', startlingHandler);

/** @type {import('../../../rules/feature-descriptor.js').FeatureDescriptor} */
export const startlingBlow = {
  id: 'talent.startling-blow',
  group: 'talents.hunter',
  match: matchFor('talent.startling-blow'),
  defaultMode: 'prompt',
  hooks: {
    attackResolved(ctx) {
      if (ctx.outcome === 'miss' || !isTalentItem(ctx.item, 'talent.startling-blow') || !firstTime(answered, answerKey(ctx, 'startling-blow', true))) return;
      void ctx.prompt({
        title: t('SARGAS_CA.Talents.StartlingBlow.Title', { name: ctx.actor.name, target: ctx.target?.name ?? '' }),
        summary: t('SARGAS_CA.Talents.StartlingBlow.Summary', { target: ctx.target?.name ?? '' }),
        handler: 'talent.startling-blow.surprise',
        data: { targetUuid: ctx.target?.uuid },
      });
    },
  },
};

/* --- Swift Strikes --- */

/** The uses-tracker key of a weapon's second Strike this turn. @param {any} strike */
export const swiftKey = (strike) => `swift-strikes-${String(strike?.parent?.id ?? strike?.system?.id ?? 'strike').replace(/[^A-Za-z0-9_-]/g, '')}`;

/**
 * Does the card get a Swift Strikes button? It must be a Strike card of this actor, made by the viewing user, the actor's
 * latest one, with the weapon's second Strike still available this turn and the focus to pay for it.
 * @param {{ actor: any, message: any, strike: any, latestId: string | null }} input
 */
export function swiftApplies({ actor, message, strike, latestId }) {
  if (!strike?.isStrikeAction || !actor?.isOwner) return false;
  if (message?.author?.id !== game.user?.id || latestId !== message?.id) return false;
  return usesLeft(actor, swiftKey(strike), { scope: 'turn' }) > 0 && canAfford(currentFocus(actor), SWIFT_STRIKES_COST);
}

/**
 * Pays for and makes the second Strike. A failure, or a Strike the player cancels, gives the focus and the use back. Exported for the tests.
 * @param {any} actor @param {any} strike The Strike action the card came from.
 */
export async function swiftStrike(actor, strike) {
  const key = swiftKey(strike);
  if (!(await spendUse(actor, key, { scope: 'turn' }))) {
    ui.notifications.warn(t('SARGAS_CA.Talents.SwiftStrikes.NoUse', { name: actor.name }));
    return false;
  }
  if (!(await spendFocus(actor, SWIFT_STRIKES_COST))) {
    await refundUse(actor, key);
    ui.notifications.warn(t('SARGAS_CA.Talents.SwiftStrikes.NoFocus', { name: actor.name, cost: SWIFT_STRIKES_COST }));
    return false;
  }
  /** @type {unknown} */
  let rolled = null;
  try {
    rolled = await strike.use({ actor });
  } catch (err) {
    await refundFocus(actor, SWIFT_STRIKES_COST);
    await refundUse(actor, key);
    throw err;
  }
  if (!rolled) {
    // The system returns nothing when the Strike was cancelled: nothing was made, so nothing is charged.
    await refundFocus(actor, SWIFT_STRIKES_COST);
    await refundUse(actor, key);
    return false;
  }
  return true;
}

/** The newest chat message made by this actor with a Strike action. @param {any} actor @returns {string | null} */
function latestStrikeId(actor) {
  const messages = Array.from(game.messages ?? []);
  for (let i = messages.length - 1; i >= 0; i--) {
    const message = /** @type {any} */ (messages[i]);
    if (message.speakerActor?.uuid === actor.uuid && message.itemSource?.isStrikeAction) return message.id;
  }
  return null;
}

/** @type {import('../../../rules/feature-descriptor.js').FeatureDescriptor} */
export const swiftStrikes = {
  id: 'talent.swift-strikes',
  group: 'talents.hunter',
  match: matchFor('talent.swift-strikes'),
  defaultMode: 'prompt',
  hooks: {
    renderChatMessage(ctx) {
      const { message, html, actor } = ctx;
      const strike = message?.itemSource;
      if (!html || !swiftApplies({ actor, message, strike, latestId: latestStrikeId(actor) })) return;
      const target = html.querySelector('.message-content') ?? html;
      if (target.querySelector('.sargas-ca-swift-strikes')) return;
      const row = document.createElement('div');
      row.className = 'sargas-ca-ally-actions sargas-ca-swift-strikes';
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.module = MODULE_ID;
      const icon = document.createElement('i');
      icon.className = 'fa-solid fa-forward';
      button.append(icon, ` ${t('SARGAS_CA.Talents.SwiftStrikes.Button', { cost: SWIFT_STRIKES_COST })}`);
      button.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        button.disabled = true;
        swiftStrike(actor, strike).then(
          (done) => {
            if (!done) button.disabled = false;
          },
          (err) => {
            button.disabled = false;
            ui.notifications.error(t('SARGAS_CA.Talents.SwiftStrikes.Failed'));
            error('Swift Strikes failed', err);
          },
        );
      });
      row.append(button);
      target.append(row);
    },
  },
};
