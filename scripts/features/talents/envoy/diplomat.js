// @ts-check
/**
 * Diplomat specialty talents (Handbook pp. 84-85) that the module automates.
 *
 * - Steadfast Challenge: after a hit with its Discipline vs Spiritual test, offers Disoriented on the target through their next
 *   turn, plus a marker that makes the target test at a disadvantage against the Envoy through that turn (every test they make against the Envoy, via
 *   `targetRollMods`). Fires the module hook `steadfastLanded`.
 * - Calm Appeal: when Steadfast Challenge lands, offers to pacify the target for 1 focus (the actor marker `pacified`, kept to
 *   the end of the scene); when the target resists, offers to drain the target's focus by the Envoy's Discipline ranks.
 *   Whether a pacified character stops being pacified (attacked, an ally hurt) is left to the table: clear the marker by hand.
 * - Peaceful Solution: once every non-minion enemy of the combat is pacified by the Envoy, posts a notice to the owner and GM.
 * - Practiced Oratory: charges 1 focus for each extra Steadfast Challenge target (Rousing Presence reads the same allowance).
 * - Well Dressed: advantage on the earliest social test of a scene (Deception, Leadership, Persuasion) while dressed for it.
 *
 * Collected is shared with the Agent path (talents/agent/spy.js). Withering Retort and High Society Contacts are manual (see the README).
 */
import { MODULE_HOOKS, MODULE_ID } from '../../../constants.js';
import { postCard } from '../../../core/condition-cards.js';
import { applyCondition } from '../../../core/conditions.js';
import { loseFocus, refundFocus, spendFocus } from '../../../core/focus.js';
import { clearMarker, hasMarker, markedTargets, setMarker } from '../../../core/markers.js';
import { isFashionable } from '../../../core/outfit.js';
import { registerPromptHandler } from '../../../core/prompt.js';
import { run as relayRun } from '../../../core/relay.js';
import { nextTurnEndExpiry } from '../../../core/timing.js';
import { spendUse, usesLeft } from '../../../core/uses.js';
import { matchFor } from '../../../data/handbook-ids.js';
import { CHALLENGED_BY, FOCUS_COST, PACIFIED, allNonMinionsPacified, enemiesIn, hasItemId, isMinion, notesInclude, planTargets, wellDressedApplies } from '../../../rules/envoy.js';
import { firstTime } from '../../../rules/stances.js';
import { t } from '../shared.js';
import { extraTargetAllowance, skillRank, targetedActors } from './common.js';

const STEADFAST_ID = matchFor('talent.steadfast-challenge').id;
/** @param {any} item */
const isSteadfast = (item) => hasItemId(item, [STEADFAST_ID]);

/** Steadfast results already answered, by message and target. @type {Set<string>} */
const answered = new Set();

/* --- Steadfast Challenge --- */

/** Prompt handler of `talent.steadfast-challenge.land`. */
export const steadfastHandler = {
  async apply({ actor, data }) {
    const target = await fromUuid(data.targetUuid);
    if (!target) throw new Error('the target is gone');
    const expires = nextTurnEndExpiry(target);
    if (!expires) {
      ui.notifications.info(t('SARGAS_CA.Talents.SteadfastChallenge.NeedsCombat', { name: target.name }));
      return {};
    }
    const result = await applyCondition(target, 'disoriented', { untilEndOfNextTurn: true });
    if (!result.ok) throw new Error(result.error ?? `could not disorient ${target.name}`);
    await setMarker(target, CHALLENGED_BY, actor, { scope: 'duration', expires });
    Hooks.callAll(MODULE_HOOKS.steadfastLanded, { actor, target });
    return { effectId: result.id ?? null };
  },
  async undo({ actor, data, undoData }) {
    const target = await fromUuid(data.targetUuid);
    if (!target) return;
    const effect = undoData?.effectId ? target.effects?.get(undoData.effectId) : null;
    if (effect) await relayRun('deleteEffect', { effectUuid: effect.uuid });
    await clearMarker(target, CHALLENGED_BY, actor);
  },
};

registerPromptHandler('talent.steadfast-challenge.land', steadfastHandler);

/** @type {import('../../../rules/feature-descriptor.js').FeatureDescriptor} */
export const steadfastChallenge = {
  id: 'talent.steadfast-challenge',
  group: 'talents.envoy',
  match: matchFor('talent.steadfast-challenge'),
  defaultMode: 'prompt',
  // The challenged enemy tests at a disadvantage against the Envoy (attacks and other tests) until the end of its next turn.
  targetRollMods: (ctx) => (ctx.attacker && hasMarker(ctx.attacker, CHALLENGED_BY, ctx.actor) ? { disadvantage: true, label: t('SARGAS_CA.Talents.SteadfastChallenge.RollLabel') } : null),
  hooks: {
    attackResolved(ctx) {
      if (ctx.outcome !== 'hit' || !isSteadfast(ctx.item) || !firstTime(answered, { messageId: ctx.message?.id, targetUuid: ctx.target?.uuid, stanceId: 'steadfast-hit' })) return;
      void ctx.prompt({
        title: t('SARGAS_CA.Talents.SteadfastChallenge.Title', { name: ctx.actor.name, target: ctx.target?.name ?? '' }),
        summary: t('SARGAS_CA.Talents.SteadfastChallenge.Summary', { target: ctx.target?.name ?? '' }),
        handler: 'talent.steadfast-challenge.land',
        data: { targetUuid: ctx.target?.uuid },
      });
    },
  },
};

/* --- Calm Appeal --- */

/** Prompt handler of `talent.calm-appeal.pacify`. */
export const pacifyHandler = {
  async apply({ actor, data }) {
    const target = await fromUuid(data.targetUuid);
    if (!target) throw new Error('the target is gone');
    if (!(await spendFocus(actor, FOCUS_COST))) throw new Error(t('SARGAS_CA.Talents.CalmAppeal.NoFocus', { name: actor.name }));
    if (!(await setMarker(actor, PACIFIED, target, { scope: 'scene' }))) {
      await refundFocus(actor, FOCUS_COST);
      throw new Error('could not mark the target');
    }
    Hooks.callAll(MODULE_HOOKS.pacified, { actor, target });
    return {};
  },
  async undo({ actor, data }) {
    const target = await fromUuid(data.targetUuid);
    if (target) await clearMarker(actor, PACIFIED, target);
    await refundFocus(actor, FOCUS_COST);
  },
};

registerPromptHandler('talent.calm-appeal.pacify', pacifyHandler);

/** Prompt handler of `talent.calm-appeal.drain`. */
export const drainHandler = {
  async apply({ actor, data }) {
    const target = await fromUuid(data.targetUuid);
    if (!target) throw new Error('the target is gone');
    const lost = await loseFocus(target, skillRank(actor, 'dis'));
    ui.notifications.info(t('SARGAS_CA.Talents.CalmAppeal.Drained', { target: target.name, lost }));
    return {};
  },
};

registerPromptHandler('talent.calm-appeal.drain', drainHandler);

/** @type {import('../../../rules/feature-descriptor.js').FeatureDescriptor} */
export const calmAppeal = {
  id: 'talent.calm-appeal',
  group: 'talents.envoy',
  match: matchFor('talent.calm-appeal'),
  defaultMode: 'prompt',
  hooks: {
    steadfastLanded(ctx) {
      void ctx.prompt({
        title: t('SARGAS_CA.Talents.CalmAppeal.Title', { name: ctx.actor.name, target: ctx.target?.name ?? '' }),
        summary: t('SARGAS_CA.Talents.CalmAppeal.Summary', { target: ctx.target?.name ?? '', cost: FOCUS_COST }),
        handler: 'talent.calm-appeal.pacify',
        data: { targetUuid: ctx.target?.uuid },
      });
    },
    attackResolved(ctx) {
      if (ctx.outcome !== 'miss' || !isSteadfast(ctx.item) || !firstTime(answered, { messageId: ctx.message?.id, targetUuid: ctx.target?.uuid, stanceId: 'steadfast-miss' })) return;
      void ctx.prompt({
        title: t('SARGAS_CA.Talents.CalmAppeal.DrainTitle', { name: ctx.actor.name, target: ctx.target?.name ?? '' }),
        summary: t('SARGAS_CA.Talents.CalmAppeal.DrainSummary', { target: ctx.target?.name ?? '', ranks: skillRank(ctx.actor, 'dis') }),
        handler: 'talent.calm-appeal.drain',
        data: { targetUuid: ctx.target?.uuid },
      });
    },
  },
};

/* --- Peaceful Solution --- */

/** The combatants of the started combat the actor fights in, as plain facts. @param {any} actor */
function combatFacts(actor) {
  for (const combat of game.combats ?? []) {
    if (!combat.started || !Array.from(combat.combatants ?? []).some((/** @type {any} */ c) => c.actor?.uuid === actor.uuid)) continue;
    return Array.from(combat.combatants, (/** @type {any} */ c) => ({ uuid: c.actor?.uuid, disposition: c.token?.disposition, minion: isMinion(c.actor) }));
  }
  return null;
}

/** @type {import('../../../rules/feature-descriptor.js').FeatureDescriptor} */
export const peacefulSolution = {
  id: 'talent.peaceful-solution',
  group: 'talents.envoy',
  match: matchFor('talent.peaceful-solution'),
  defaultMode: 'prompt',
  hooks: {
    pacified(ctx) {
      const combatants = combatFacts(ctx.actor);
      if (!combatants || !allNonMinionsPacified(enemiesIn(ctx.actor.uuid, combatants), markedTargets(ctx.actor, PACIFIED))) return;
      void postCard({
        actor: ctx.actor,
        title: t('SARGAS_CA.Talents.PeacefulSolution.Title', { name: ctx.actor.name }),
        summary: t('SARGAS_CA.Talents.PeacefulSolution.Summary'),
      });
    },
  },
};

/* --- Practiced Oratory --- */

/** Prompt handler of `talent.practiced-oratory.charge`. */
export const chargeHandler = {
  async apply({ actor, data }) {
    if (!(await spendFocus(actor, data.count))) throw new Error(t('SARGAS_CA.Talents.PracticedOratory.NoFocus', { name: actor.name, count: data.count }));
    return {};
  },
  async undo({ actor, data }) {
    await refundFocus(actor, data.count);
  },
};

registerPromptHandler('talent.practiced-oratory.charge', chargeHandler);

/** @type {import('../../../rules/feature-descriptor.js').FeatureDescriptor} */
export const practicedOratory = {
  id: 'talent.practiced-oratory',
  group: 'talents.envoy',
  match: matchFor('talent.practiced-oratory'),
  defaultMode: 'prompt',
  // Rousing Presence charges its own extra targets (rousing-presence.js); this covers Steadfast Challenge.
  hooks: {
    useItem(ctx) {
      if (!isSteadfast(ctx.item)) return;
      const plan = planTargets({ requested: targetedActors().length, extraAllowed: extraTargetAllowance(ctx.actor) });
      if (plan.ignored > 0) ui.notifications.info(t('SARGAS_CA.Talents.PracticedOratory.Ignored', { count: plan.ignored }));
      if (plan.extra === 0) return;
      void ctx.prompt({
        title: t('SARGAS_CA.Talents.PracticedOratory.Title', { name: ctx.actor.name }),
        summary: t('SARGAS_CA.Talents.PracticedOratory.Summary', { count: plan.extra }),
        handler: 'talent.practiced-oratory.charge',
        data: { count: plan.extra },
      });
    },
  },
};

/* --- Well Dressed --- */

const WELL_DRESSED = 'well-dressed';

/** Spends the scene's use when the roll carried the Well Dressed advantage. @param {any} ctx */
function spendWellDressed(ctx) {
  if (notesInclude(ctx.roll?.options?.[MODULE_ID]?.notes, 'talent.well-dressed')) void spendUse(ctx.actor, WELL_DRESSED, { scope: 'scene' });
}

/** @type {import('../../../rules/feature-descriptor.js').FeatureDescriptor} */
export const wellDressed = {
  id: 'talent.well-dressed',
  group: 'talents.envoy',
  match: matchFor('talent.well-dressed'),
  defaultMode: 'auto',
  rollMods: (ctx) =>
    wellDressedApplies({ skillId: ctx.skillId, dressed: isFashionable(ctx.actor), usesLeft: usesLeft(ctx.actor, WELL_DRESSED, { scope: 'scene' }) })
      ? { advantage: true, label: t('SARGAS_CA.Talents.WellDressed.RollLabel') }
      : null,
  hooks: { skillRolled: spendWellDressed, itemRolled: spendWellDressed },
};
