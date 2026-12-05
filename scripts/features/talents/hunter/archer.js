// @ts-check
/**
 * Archer specialty talents (Handbook pp. 93-94) that the module automates.
 *
 * - Tagging Shot: after a hit or graze with its ranged attack, offers to make the target the quarry.
 * - Backstep: after a ranged weapon attack, offers the Disengage for 2 focus (a chat note; moving is the player's).
 * - Combat Training: the first graze of a round after a missed weapon attack costs no focus. The system never charges that
 *   focus, so Auto mode only records the use and says so; Prompt mode offers to give 1 focus back for tables that paid by hand.
 * - Sharp Eye: after a hit with its Perception test, asks which fact to learn about the target and whispers it to the user.
 * - Steady Aim: using it starts a "steady" state until the end of the turn (with the lengthened ranges in a chat note); a hit with
 *   a ranged weapon attack in that state offers extra damage equal to the Perception ranks.
 *
 * Exploit Weakness and Unrelenting Salvo are manual (see the README). Hardy is shared with the Agent path (talents/agent/hardy.js).
 * Combat Training is shared with the Warrior path; later milestones only verify it.
 */
import { addDamageRider, hasRider } from '../../../core/damage-riders.js';
import { askChoice } from '../../../core/dialogs.js';
import { currentFocus, refundFocus, spendFocus } from '../../../core/focus.js';
import { clearMarker, hasMarker, setMarker } from '../../../core/markers.js';
import { registerPromptHandler } from '../../../core/prompt.js';
import { postActorNote } from '../../../core/stances.js';
import { thisTurnEndExpiry } from '../../../core/timing.js';
import { refundUse, spendUse, usesLeft } from '../../../core/uses.js';
import { matchFor } from '../../../data/handbook-ids.js';
import { attackFacts, isWeaponOrUnarmedAttack } from '../../../rules/attacks.js';
import { canAfford } from '../../../rules/focus.js';
import { BACKSTEP_COST, SHARP_EYE_CHOICES, STEADY_AIM, isRangedAttack, lostMoreThanHalf, lowestOf, steadierRange } from '../../../rules/hunter.js';
import { escapeHtml, firstTime } from '../../../rules/stances.js';
import { skillRank, t } from '../shared.js';

/** Results already answered, by talent, message and target. @type {Set<string>} */
const answered = new Set();

/** @param {any} ctx @param {string} talent @param {boolean} [perTarget] */
const answerKey = (ctx, talent, perTarget = false) => ({ messageId: ctx.message?.id, targetUuid: perTarget ? ctx.target?.uuid : '', stanceId: talent });

/** Is the card's item the talent's own action? @param {any} item @param {string} key */
const isTalentItem = (item, key) => item?.system?.id === matchFor(key).id;

/* --- Tagging Shot --- */

/** @type {import('../../../rules/feature-descriptor.js').FeatureDescriptor} */
export const taggingShot = {
  id: 'talent.tagging-shot',
  group: 'talents.hunter',
  match: matchFor('talent.tagging-shot'),
  defaultMode: 'auto',
  hooks: {
    attackResolved(ctx) {
      if (ctx.outcome === 'miss' || !isTalentItem(ctx.item, 'talent.tagging-shot') || !firstTime(answered, answerKey(ctx, 'tagging-shot', true))) return;
      void ctx.prompt({
        title: t('SARGAS_CA.Talents.TaggingShot.Title', { name: ctx.actor.name, target: ctx.target?.name ?? '' }),
        summary: t('SARGAS_CA.Talents.TaggingShot.Summary', { target: ctx.target?.name ?? '' }),
        handler: 'talent.seek-quarry.set',
        data: { targetUuid: ctx.target?.uuid },
      });
    },
  },
};

/* --- Backstep --- */

/** Prompt handler of `talent.backstep.disengage`. */
export const backstepHandler = {
  async apply({ actor }) {
    if (!(await spendFocus(actor, BACKSTEP_COST))) throw new Error(t('SARGAS_CA.Talents.Backstep.NoFocus', { name: actor.name, cost: BACKSTEP_COST }));
    await postActorNote(actor, t('SARGAS_CA.Talents.Backstep.Note', { name: actor.name }));
    return { cost: BACKSTEP_COST };
  },
  async undo({ actor, undoData }) {
    await refundFocus(actor, Number(undoData?.cost ?? BACKSTEP_COST));
  },
};

registerPromptHandler('talent.backstep.disengage', backstepHandler);

/** @type {import('../../../rules/feature-descriptor.js').FeatureDescriptor} */
export const backstep = {
  id: 'talent.backstep',
  group: 'talents.hunter',
  match: matchFor('talent.backstep'),
  defaultMode: 'prompt',
  hooks: {
    attackResolved(ctx) {
      if (!isRangedAttack(ctx.item) || !isWeaponOrUnarmedAttack(attackFacts(ctx.item)) || !canAfford(currentFocus(ctx.actor), BACKSTEP_COST)) return;
      if (!firstTime(answered, answerKey(ctx, 'backstep'))) return;
      void ctx.prompt({
        title: t('SARGAS_CA.Talents.Backstep.Title', { name: ctx.actor.name }),
        summary: t('SARGAS_CA.Talents.Backstep.Summary', { cost: BACKSTEP_COST }),
        handler: 'talent.backstep.disengage',
        data: {},
      });
    },
  },
};

/* --- Combat Training --- */

/** The uses-tracker key of the free graze. */
export const COMBAT_TRAINING_USE = 'combat-training';

/** Prompt handler of `talent.combat-training.free`. `data.refund` says to give 1 focus back. */
export const combatTrainingHandler = {
  async apply({ actor, data }) {
    if (!(await spendUse(actor, COMBAT_TRAINING_USE))) {
      ui.notifications.info(t('SARGAS_CA.Talents.CombatTraining.NoUse', { name: actor.name }));
      return { refunded: false, spent: false };
    }
    if (data?.refund) await refundFocus(actor, 1);
    else ui.notifications.info(t('SARGAS_CA.Talents.CombatTraining.Free', { name: actor.name }));
    return { refunded: !!data?.refund, spent: true };
  },
  async undo({ actor, undoData }) {
    if (undoData?.spent) await refundUse(actor, COMBAT_TRAINING_USE);
    if (undoData?.refunded) await spendFocus(actor, 1);
  },
};

registerPromptHandler('talent.combat-training.free', combatTrainingHandler);

/** @type {import('../../../rules/feature-descriptor.js').FeatureDescriptor} */
export const combatTraining = {
  id: 'talent.combat-training',
  group: 'talents.hunter',
  match: matchFor('talent.combat-training'),
  defaultMode: 'auto',
  hooks: {
    attackResolved(ctx) {
      if (ctx.outcome !== 'graze' || !isWeaponOrUnarmedAttack(attackFacts(ctx.item)) || usesLeft(ctx.actor, COMBAT_TRAINING_USE) < 1) return;
      if (!firstTime(answered, answerKey(ctx, 'combat-training'))) return;
      void ctx.prompt({
        title: t('SARGAS_CA.Talents.CombatTraining.Title', { name: ctx.actor.name }),
        summary: t(ctx.mode === 'prompt' ? 'SARGAS_CA.Talents.CombatTraining.SummaryRefund' : 'SARGAS_CA.Talents.CombatTraining.Summary'),
        handler: 'talent.combat-training.free',
        data: { refund: ctx.mode === 'prompt' },
      });
    },
  },
};

/* --- Sharp Eye --- */

const ATTRIBUTES = ['str', 'spd', 'int', 'wil', 'awa', 'pre'];
const DEFENSES = ['phy', 'cog', 'spi'];

/**
 * The sentence Sharp Eye whispers for a choice.
 * @param {any} target
 * @param {string} choice One of SHARP_EYE_CHOICES.
 */
export function sharpEyeFact(target, choice) {
  const name = target.name ?? '';
  const names = (/** @type {string} */ prefix, /** @type {string[]} */ ids) => ids.map((id) => t(`SARGAS_CA.${prefix}.${id}`)).join(', ');
  if (choice === 'attribute') {
    const scores = Object.fromEntries(ATTRIBUTES.map((id) => [id, Number(target.system?.attributes?.[id]?.value)]));
    const ids = lowestOf(scores);
    return t('SARGAS_CA.Talents.SharpEye.Attribute', { name, what: names('Attributes', ids), value: ids.length ? scores[ids[0]] : '?' });
  }
  if (choice === 'defense') {
    const scores = Object.fromEntries(DEFENSES.map((id) => [id, Number(target.system?.defenses?.[id]?.value)]));
    const ids = lowestOf(scores);
    return t('SARGAS_CA.Talents.SharpEye.Defense', { name, what: names('Defenses', ids), value: ids.length ? scores[ids[0]] : '?' });
  }
  const resource = target.system?.resources?.[choice];
  const max = resource?.max?.value ?? resource?.max;
  const lost = lostMoreThanHalf(Number(resource?.value), Number(max));
  return t(lost ? 'SARGAS_CA.Talents.SharpEye.ResourceLow' : 'SARGAS_CA.Talents.SharpEye.ResourceOk', { name, what: t(`SARGAS_CA.Resources.${choice}`) });
}

/** Prompt handler of `talent.sharp-eye.reveal`. */
export const sharpEyeHandler = {
  async apply({ actor, data }) {
    const target = await fromUuid(data.targetUuid);
    if (!target) throw new Error('the target is gone');
    const choice = await askChoice({
      title: t('SARGAS_CA.Talents.SharpEye.DialogTitle', { target: target.name }),
      label: t('SARGAS_CA.Talents.SharpEye.DialogLabel'),
      options: SHARP_EYE_CHOICES.map((value) => ({ value, label: t(`SARGAS_CA.Talents.SharpEye.Choice.${value}`) })),
    });
    if (!choice) throw new Error(t('SARGAS_CA.Talents.SharpEye.Cancelled'));
    await ChatMessage.create({
      speaker: ChatMessage.getSpeaker({ actor }),
      whisper: [game.user.id],
      content: `<p>${escapeHtml(sharpEyeFact(target, choice))}</p>`,
    });
    return {};
  },
};

registerPromptHandler('talent.sharp-eye.reveal', sharpEyeHandler);

/** @type {import('../../../rules/feature-descriptor.js').FeatureDescriptor} */
export const sharpEye = {
  id: 'talent.sharp-eye',
  group: 'talents.hunter',
  match: matchFor('talent.sharp-eye'),
  defaultMode: 'prompt',
  hooks: {
    attackResolved(ctx) {
      if (ctx.outcome !== 'hit' || !isTalentItem(ctx.item, 'talent.sharp-eye') || !firstTime(answered, answerKey(ctx, 'sharp-eye', true))) return;
      void ctx.prompt({
        title: t('SARGAS_CA.Talents.SharpEye.Title', { name: ctx.actor.name, target: ctx.target?.name ?? '' }),
        summary: t('SARGAS_CA.Talents.SharpEye.Summary'),
        handler: 'talent.sharp-eye.reveal',
        data: { targetUuid: ctx.target?.uuid },
      });
    },
  },
};

/* --- Steady Aim --- */

/** The ranged weapons the actor holds, with their longer ranges, as one line of text. @param {any} actor */
function rangeLine(actor) {
  const parts = [];
  for (const item of Array.from(actor?.items ?? [])) {
    const weapon = /** @type {any} */ (item);
    if (weapon.type !== 'weapon' || weapon.system?.equipped !== true || !isRangedAttack(weapon)) continue;
    const short = steadierRange(Number(weapon.system?.attack?.range?.value));
    const long = steadierRange(Number(weapon.system?.attack?.range?.long));
    if (short === null) continue;
    parts.push(`${weapon.name}: ${short}${long === null ? '' : `/${long}`}`);
  }
  return parts.join('; ');
}

/** Prompt handler of `talent.steady-aim.start`. */
export const steadyAimStartHandler = {
  async apply({ actor }) {
    const expires = thisTurnEndExpiry(actor);
    if (!(await setMarker(actor, STEADY_AIM, actor, expires ? { scope: 'duration', expires } : { scope: 'scene' }))) throw new Error('could not start Steady Aim');
    const line = rangeLine(actor);
    await postActorNote(actor, t(line ? 'SARGAS_CA.Talents.SteadyAim.NoteRanges' : 'SARGAS_CA.Talents.SteadyAim.Note', { name: actor.name, ranges: line }));
    return {};
  },
  async undo({ actor }) {
    await clearMarker(actor, STEADY_AIM, actor);
  },
};

registerPromptHandler('talent.steady-aim.start', steadyAimStartHandler);

/** Prompt handler of `talent.steady-aim.damage`. */
export const steadyAimDamageHandler = {
  async apply({ actor, data }) {
    const message = await fromUuid(data.messageUuid);
    if (!message?.damageRolls?.length) throw new Error('the card has no damage');
    if (hasRider(message, 'steady-aim')) return {};
    const amount = skillRank(actor, 'prc');
    if (amount < 1) {
      ui.notifications.info(t('SARGAS_CA.Talents.SteadyAim.NoRanks', { name: actor.name }));
      return {};
    }
    const result = await addDamageRider(message, { id: 'steady-aim', label: t('SARGAS_CA.Talents.SteadyAim.Label'), amount });
    if (!result.ok) throw new Error(result.error ?? 'could not add the damage');
    return { amount };
  },
};

registerPromptHandler('talent.steady-aim.damage', steadyAimDamageHandler);

/** @type {import('../../../rules/feature-descriptor.js').FeatureDescriptor} */
export const steadyAim = {
  id: 'talent.steady-aim',
  group: 'talents.hunter',
  match: matchFor('talent.steady-aim'),
  defaultMode: 'prompt',
  hooks: {
    useItem(ctx) {
      if (!isTalentItem(ctx.item, 'talent.steady-aim')) return;
      void ctx.prompt({
        title: t('SARGAS_CA.Talents.SteadyAim.Title', { name: ctx.actor.name }),
        summary: t('SARGAS_CA.Talents.SteadyAim.Summary'),
        handler: 'talent.steady-aim.start',
        data: {},
      });
    },
    attackResolved(ctx) {
      if (ctx.outcome !== 'hit' || !hasMarker(ctx.actor, STEADY_AIM, ctx.actor) || !isRangedAttack(ctx.item) || !isWeaponOrUnarmedAttack(attackFacts(ctx.item))) return;
      if (!ctx.message?.damageRolls?.length || hasRider(ctx.message, 'steady-aim') || !firstTime(answered, answerKey(ctx, 'steady-aim'))) return;
      void ctx.prompt({
        title: t('SARGAS_CA.Talents.SteadyAim.DamageTitle', { name: ctx.actor.name }),
        summary: t('SARGAS_CA.Talents.SteadyAim.DamageSummary', { ranks: skillRank(ctx.actor, 'prc') }),
        handler: 'talent.steady-aim.damage',
        data: { messageUuid: ctx.message.uuid },
      });
    },
  },
};
