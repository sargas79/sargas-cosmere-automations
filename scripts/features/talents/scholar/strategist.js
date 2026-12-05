// @ts-check
/**
 * Strategist specialty talents (Handbook pp. 110-111) that the module automates.
 *
 * - Contingency: on an ally's card whose plot die shows a complication, a button for a Scholar within 20 feet that pays 2 focus
 *   and sets the die to a blank face (the plot die service, core/plot-die.js, writes the card and notes it). A complication
 *   rolled on the d20 itself cannot be edited, so it is not offered.
 * - Keen Insight: after a successful Gain Advantage, offers a marker on the target: disadvantage on its next test
 *   (`scholar.keen-insight-disadvantage`, spent by that test). Skipping the card is the target resisting.
 * - Know Your Moment: from each round start until the character's next turn starts, all three defenses +2 (a managed effect
 *   that the timing service removes at the turn start, or at the end of the scene).
 * - Strategize: after a successful Gain Advantage with a skill from Erudition, offers to give its advantage to an ally instead
 *   (the Guiding Oration marker, `envoy.guided-advantage`); 2 more focus adds a chat note that the target cannot react against
 *   that ally until the end of the Scholar's next turn.
 * - Turning Point: charges 2 focus and the once-per-scene use when the action is used, gives advantage on its Deduction test
 *   after a slow turn, and after a hit offers a chat note about the extra action for the Scholar and allies. The test is
 *   judged against Cognitive defense (rules/attack-outcome.js).
 *
 * Composed is shared with the Envoy path (talents/envoy/faithful.js); Mind and Body and Deep Contemplation are part of
 * Erudition (scholar/erudition.js).
 */
import { MODULE_ID } from '../../../constants.js';
import { alliesOf } from '../../../core/allies.js';
import { askChoice, askConfirm } from '../../../core/dialogs.js';
import { applyEffect, removeEffects } from '../../../core/effects.js';
import { currentPicks } from '../../../core/erudition.js';
import { currentFocus, refundFocus, spendFocus } from '../../../core/focus.js';
import { clearMarker, markedTargets, setMarker } from '../../../core/markers.js';
import { isAllyWithin } from '../../../core/plot-die.js';
import { registerPromptHandler } from '../../../core/prompt.js';
import { postActorNote } from '../../../core/stances.js';
import { nextTurnEndExpiry, ownTurnPosition } from '../../../core/timing.js';
import { refundUse, spendUse, usesLeft } from '../../../core/uses.js';
import { matchFor } from '../../../data/handbook-ids.js';
import { add } from '../../../rules/effect-changes.js';
import { GAIN_ADVANTAGE_IDS, GUIDED_ADVANTAGE, hasItemId, notesInclude } from '../../../rules/envoy.js';
import { canAfford } from '../../../rules/focus.js';
import { PATHS } from '../../../rules/paths.js';
import { faceKind } from '../../../rules/plot-die.js';
import { CONTINGENCY_FACE, CONTINGENCY_RANGE, FOCUS, KEEN_BY, TURNING_POINT_USE, isEruditionSkill, isTurningPoint, tookSlowTurn } from '../../../rules/scholar.js';
import { firstTime } from '../../../rules/stances.js';
import { t } from '../shared.js';
import { testFacts } from './common.js';

/** Results already answered, by talent, message and target. @type {Set<string>} */
const answered = new Set();

/* --- Contingency --- */

/** @type {import('../../../rules/feature-descriptor.js').FeatureDescriptor} */
export const contingency = {
  id: 'talent.contingency',
  group: 'talents.scholar',
  match: matchFor('talent.contingency'),
  defaultMode: 'prompt',
  plotDieActions(ctx) {
    const actor = ctx.actor;
    if (!ctx.roller || ctx.roller.uuid === actor.uuid || faceKind(ctx.face) !== 'complication') return [];
    if (!isAllyWithin(actor, ctx.roller, CONTINGENCY_RANGE) || !canAfford(currentFocus(actor), FOCUS.contingency)) return [];
    const label = t('SARGAS_CA.Talents.Contingency.Button', { cost: FOCUS.contingency });
    return {
      id: 'contingency.remove',
      label,
      icon: 'fa-solid fa-shield-halved',
      confirm: ctx.mode === 'prompt' ? { title: label, text: t('SARGAS_CA.Talents.Contingency.Confirm', { cost: FOCUS.contingency, ally: ctx.roller.name }) } : undefined,
      async run(/** @type {any} */ handle) {
        if (!(await spendFocus(actor, FOCUS.contingency))) {
          ui.notifications.warn(t('SARGAS_CA.Talents.Contingency.NoFocus', { name: actor.name, cost: FOCUS.contingency }));
          return;
        }
        try {
          await handle.set(CONTINGENCY_FACE, { by: actor.uuid });
        } catch (err) {
          await refundFocus(actor, FOCUS.contingency);
          throw err;
        }
      },
    };
  },
};

/* --- Keen Insight --- */

/** Prompt handler of `talent.keen-insight.mark`. */
export const keenHandler = {
  async apply({ actor, data }) {
    const target = await fromUuid(data.targetUuid);
    if (!target) throw new Error('the target is gone');
    if (!(await setMarker(target, KEEN_BY, actor, { scope: 'scene' }))) throw new Error('could not mark the target');
    return {};
  },
  async undo({ actor, data }) {
    const target = await fromUuid(data.targetUuid);
    if (target) await clearMarker(target, KEEN_BY, actor);
  },
};

registerPromptHandler('talent.keen-insight.mark', keenHandler);

/** @type {import('../../../rules/feature-descriptor.js').FeatureDescriptor} */
export const keenInsight = {
  id: 'talent.keen-insight',
  group: 'talents.scholar',
  match: matchFor('talent.keen-insight'),
  defaultMode: 'prompt',
  hooks: {
    testResolved(ctx) {
      if (ctx.outcome !== 'hit' || !hasItemId(ctx.item, GAIN_ADVANTAGE_IDS) || !firstTime(answered, { messageId: ctx.message?.id, targetUuid: ctx.target?.uuid, stanceId: 'keen-insight' })) return;
      void ctx.prompt({
        title: t('SARGAS_CA.Talents.KeenInsight.Title', { name: ctx.actor.name, target: ctx.target?.name ?? '' }),
        summary: t('SARGAS_CA.Talents.KeenInsight.Summary', { target: ctx.target?.name ?? '' }),
        handler: 'talent.keen-insight.mark',
        data: { targetUuid: ctx.target?.uuid },
      });
    },
  },
};

const KEEN_FEATURE = 'scholar.keen-insight-disadvantage';

/** Spends the marker when the roll carried the disadvantage. @param {any} ctx */
function spendKeen(ctx) {
  if (!notesInclude(ctx.roll?.options?.[MODULE_ID]?.notes, KEEN_FEATURE)) return;
  for (const scholarUuid of markedTargets(ctx.actor, KEEN_BY)) void clearMarker(ctx.actor, KEEN_BY, { uuid: scholarUuid });
}

/**
 * The target's side of Keen Insight. It applies to every character (the target owns no talent): one test at a disadvantage,
 * and the marker is spent by that roll.
 * @type {import('../../../rules/feature-descriptor.js').FeatureDescriptor}
 */
export const keenInsightDisadvantage = {
  id: KEEN_FEATURE,
  group: 'talents.scholar',
  defaultMode: 'auto',
  rollMods: (ctx) => (markedTargets(ctx.actor, KEEN_BY).length > 0 ? { disadvantage: true, label: t('SARGAS_CA.Talents.KeenInsight.RollLabel') } : null),
  hooks: { skillRolled: spendKeen, itemRolled: spendKeen },
};

/* --- Know Your Moment --- */

const DEFENSE_KEYS = Object.freeze(['phy', 'cog', 'spi'].map((group) => PATHS.defenseBonus(group)));

/**
 * Does an item of the talent already carry an enabled effect on the defenses? The Handbook item ships one that is switched off
 * (it is for adding by hand), which does not count.
 * @param {any} ctx
 */
function providedByItem(ctx) {
  const effects = (ctx.matched ?? []).flatMap((/** @type {any} */ item) => Array.from(item?.effects ?? []));
  return effects.some((/** @type {any} */ effect) => !effect.disabled && effect.transfer !== false && (effect.changes ?? []).some((/** @type {any} */ c) => DEFENSE_KEYS.includes(c?.key)));
}

/** @type {import('../../../rules/feature-descriptor.js').FeatureDescriptor} */
export const knowYourMoment = {
  id: 'talent.know-your-moment',
  group: 'talents.scholar',
  match: matchFor('talent.know-your-moment'),
  defaultMode: 'auto',
  hooks: {
    roundStart(ctx) {
      if (providedByItem(ctx)) return;
      void applyEffect(ctx.actor, {
        feature: ctx.feature.id,
        origin: 'round',
        key: 'defenses',
        name: t('SARGAS_CA.Talents.KnowYourMoment.EffectName'),
        changes: DEFENSE_KEYS.map((key) => add(key, 2)),
        expires: { kind: 'turnStart', round: ctx.round },
      });
    },
    sceneEnd(ctx) {
      void removeEffects(ctx.actor, { feature: ctx.feature.id });
    },
  },
};

/* --- Strategize --- */

/** Prompt handler of `talent.strategize.give`: names the ally and, for 2 focus more, notes the target's lost reactions. */
export const strategizeHandler = {
  async apply({ actor, data }) {
    const target = await fromUuid(data.targetUuid);
    if (!target) throw new Error('the target is gone');
    const allies = alliesOf(actor);
    if (allies.length === 0) {
      ui.notifications.info(t('SARGAS_CA.Talents.Strategize.NoOne'));
      return {};
    }
    const choice = await askChoice({
      title: t('SARGAS_CA.Talents.Strategize.PickTitle'),
      label: t('SARGAS_CA.Talents.Strategize.PickLabel', { target: target.name }),
      options: allies.map((ally) => ({ value: ally.uuid, label: ally.name })),
    });
    const ally = choice ? allies.find((candidate) => candidate.uuid === choice) : null;
    if (!ally) throw new Error(t('SARGAS_CA.Talents.Strategize.Cancelled'));
    const expires = nextTurnEndExpiry(ally);
    if (!(await setMarker(ally, GUIDED_ADVANTAGE, target, expires ? { scope: 'duration', expires } : { scope: 'scene' }))) throw new Error('could not mark the ally');

    let paid = false;
    if (canAfford(currentFocus(actor), FOCUS.strategizeExtra) && (await askConfirm({ title: t('SARGAS_CA.Talents.Strategize.ExtraTitle'), text: t('SARGAS_CA.Talents.Strategize.ExtraText', { cost: FOCUS.strategizeExtra, target: target.name, ally: ally.name }) }))) {
      paid = await spendFocus(actor, FOCUS.strategizeExtra);
      if (paid) await postActorNote(actor, t('SARGAS_CA.Talents.Strategize.Note', { name: actor.name, target: target.name, ally: ally.name }));
    }
    return { allyUuid: ally.uuid, paid };
  },
  async undo({ actor, data, undoData }) {
    const ally = undoData?.allyUuid ? await fromUuid(undoData.allyUuid) : null;
    const target = await fromUuid(data.targetUuid);
    if (ally && target) await clearMarker(ally, GUIDED_ADVANTAGE, target);
    if (undoData?.paid) await refundFocus(actor, FOCUS.strategizeExtra);
  },
};

registerPromptHandler('talent.strategize.give', strategizeHandler);

/** @type {import('../../../rules/feature-descriptor.js').FeatureDescriptor} */
export const strategize = {
  id: 'talent.strategize',
  group: 'talents.scholar',
  match: matchFor('talent.strategize'),
  defaultMode: 'prompt',
  hooks: {
    testResolved(ctx) {
      if (ctx.outcome !== 'hit' || !hasItemId(ctx.item, GAIN_ADVANTAGE_IDS)) return;
      if (!isEruditionSkill(testFacts(ctx.message).skillId, currentPicks(ctx.actor).skills)) return;
      if (!firstTime(answered, { messageId: ctx.message?.id, targetUuid: ctx.target?.uuid, stanceId: 'strategize' })) return;
      void ctx.prompt({
        title: t('SARGAS_CA.Talents.Strategize.Title', { name: ctx.actor.name, target: ctx.target?.name ?? '' }),
        summary: t('SARGAS_CA.Talents.Strategize.Summary', { target: ctx.target?.name ?? '', cost: FOCUS.strategizeExtra }),
        handler: 'talent.strategize.give',
        data: { targetUuid: ctx.target?.uuid },
      });
    },
  },
};

/* --- Turning Point --- */

/** Has the actor taken a slow turn this round? Only a started combat can say. @param {any} actor */
function tookSlowTurnNow(actor) {
  for (const combat of game.combats ?? []) {
    if (!combat.started) continue;
    const combatant = /** @type {any} */ (Array.from(combat.combatants ?? []).find((/** @type {any} */ c) => c.actor?.uuid === actor?.uuid));
    if (combatant) return tookSlowTurn({ turnSpeed: combatant.turnSpeed, position: ownTurnPosition(combat, actor) });
  }
  return false;
}

/** Prompt handler of `talent.turning-point.pay`: the focus and the scene use. */
export const turningPayHandler = {
  async apply({ actor }) {
    if (!(await spendUse(actor, TURNING_POINT_USE, { scope: 'scene' }))) throw new Error(t('SARGAS_CA.Talents.TurningPoint.Used', { name: actor.name }));
    if (!(await spendFocus(actor, FOCUS.turningPoint))) {
      await refundUse(actor, TURNING_POINT_USE);
      throw new Error(t('SARGAS_CA.Talents.TurningPoint.NoFocus', { name: actor.name, cost: FOCUS.turningPoint }));
    }
    return {};
  },
  async undo({ actor }) {
    await refundFocus(actor, FOCUS.turningPoint);
    await refundUse(actor, TURNING_POINT_USE);
  },
};

registerPromptHandler('talent.turning-point.pay', turningPayHandler);

/** Prompt handler of `talent.turning-point.note`. */
export const turningNoteHandler = {
  async apply({ actor }) {
    await postActorNote(actor, t('SARGAS_CA.Talents.TurningPoint.Note', { name: actor.name }));
    return {};
  },
};

registerPromptHandler('talent.turning-point.note', turningNoteHandler);

/** @type {import('../../../rules/feature-descriptor.js').FeatureDescriptor} */
export const turningPoint = {
  id: 'talent.turning-point',
  group: 'talents.scholar',
  match: matchFor('talent.turning-point'),
  defaultMode: 'prompt',
  rollMods: (ctx) => (isTurningPoint(ctx.item) && tookSlowTurnNow(ctx.actor) ? { advantage: true, label: t('SARGAS_CA.Talents.TurningPoint.RollLabel') } : null),
  hooks: {
    useItem(ctx) {
      if (!isTurningPoint(ctx.item) || usesLeft(ctx.actor, TURNING_POINT_USE, { scope: 'scene' }) < 1) return;
      void ctx.prompt({
        title: t('SARGAS_CA.Talents.TurningPoint.PayTitle', { name: ctx.actor.name }),
        summary: t('SARGAS_CA.Talents.TurningPoint.PaySummary', { cost: FOCUS.turningPoint }),
        handler: 'talent.turning-point.pay',
        data: {},
      });
    },
    attackResolved(ctx) {
      if (ctx.outcome !== 'hit' || !isTurningPoint(ctx.item) || !firstTime(answered, { messageId: ctx.message?.id, targetUuid: ctx.target?.uuid, stanceId: 'turning-point' })) return;
      void ctx.prompt({
        title: t('SARGAS_CA.Talents.TurningPoint.NoteTitle', { name: ctx.actor.name }),
        summary: t('SARGAS_CA.Talents.TurningPoint.NoteSummary', { target: ctx.target?.name ?? '' }),
        handler: 'talent.turning-point.note',
        data: {},
      });
    },
  },
};
