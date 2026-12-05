// @ts-check
/**
 * Champion specialty talents (Handbook pp. 100-101) that the module automates.
 *
 * - Combat Coordination: after a weapon or unarmed Strike, offers Decisive Command with no action cost (1 focus after a hit,
 *   none after a miss).
 * - Demonstrative Command: the Leader's command die grows a size and, on Athletics, Agility and Leadership tests, 1 focus adds
 *   their own die (core/command-die.js draws the button).
 * - Resilient Hero: once per scene, damage that would drop the character to 0 health leaves them at their Athletics modifier
 *   instead. Auto changes the damage before it is applied (`preApplyDamage`); Prompt waits for the damage and then offers to
 *   set the health and lift Unconscious.
 * - Valiant Intervention: after a hit with its Athletics test against Spiritual defense, offers a marker on the target that
 *   gives it disadvantage on tests against the Leader's allies through the end of its next turn (`leader.valiant-disadvantage`).
 *   Fires the module hook `valiantLanded`.
 * - Resolute Stand: charges 1 focus for each extra Valiant Intervention target (up to the Leadership ranks) and, when the
 *   intervention lands, offers a note that the target cannot make Reactive Strikes against the Leader's allies.
 *
 * Hardy and Mighty are shared with the Agent path (talents/agent). Imposing Posture is manual (see the README).
 */
import { MODULE_HOOKS } from '../../../constants.js';
import { isAlly } from '../../../core/allies.js';
import { removeCondition, applyCondition } from '../../../core/conditions.js';
import { currentFocus, refundFocus, spendFocus } from '../../../core/focus.js';
import { clearMarker, markedTargets, setMarker } from '../../../core/markers.js';
import { registerPromptHandler } from '../../../core/prompt.js';
import { run as relayRun } from '../../../core/relay.js';
import { postActorNote } from '../../../core/stances.js';
import { nextTurnEndExpiry } from '../../../core/timing.js';
import { refundUse, spendUse, usesLeft } from '../../../core/uses.js';
import { matchFor } from '../../../data/handbook-ids.js';
import { attackFacts, isWeaponOrUnarmedAttack } from '../../../rules/attacks.js';
import { canAfford } from '../../../rules/focus.js';
import { RESILIENT_USE, VALIANT_BY, coordinationCost, droppedToZero, resilientDamage, valiantApplies } from '../../../rules/leader.js';
import { planTargets } from '../../../rules/envoy.js';
import { PATHS } from '../../../rules/paths.js';
import { firstTime } from '../../../rules/stances.js';
import { t } from '../shared.js';
import { skillRank, targetedActors } from './common.js';
import { offerDecisive } from './decisive-command.js';

/** Results already answered, by talent, message and target. @type {Set<string>} */
const answered = new Set();

/** @param {any} item @param {string} key */
const isTalentItem = (item, key) => item?.system?.id === matchFor(key).id;

/* --- Combat Coordination --- */

/** @type {import('../../../rules/feature-descriptor.js').FeatureDescriptor} */
export const combatCoordination = {
  id: 'talent.combat-coordination',
  group: 'talents.leader',
  match: matchFor('talent.combat-coordination'),
  defaultMode: 'prompt',
  hooks: {
    attackResolved(ctx) {
      if (ctx.outcome === 'graze' || !isWeaponOrUnarmedAttack(attackFacts(ctx.item))) return;
      const cost = coordinationCost(ctx.outcome);
      if (cost > 0 && !canAfford(currentFocus(ctx.actor), cost)) return;
      if (!firstTime(answered, { messageId: ctx.message?.id, targetUuid: '', stanceId: 'combat-coordination' })) return;
      offerDecisive(ctx, { source: 'combat-coordination', focusCost: cost, title: t('SARGAS_CA.Talents.CombatCoordination.Title', { name: ctx.actor.name }) });
    },
  },
};

/* --- Demonstrative Command --- */

/**
 * The die and its button are drawn by core/command-die.js, which asks whether the talent is on; the entry exists so the
 * talent can be switched off.
 * @type {import('../../../rules/feature-descriptor.js').FeatureDescriptor}
 */
export const demonstrativeCommand = {
  id: 'talent.demonstrative-command',
  group: 'talents.leader',
  match: matchFor('talent.demonstrative-command'),
  defaultMode: 'prompt',
};

/* --- Resilient Hero --- */

/** Athletics modifier of an actor. @param {any} actor */
const athletics = (actor) => Math.trunc(Number(actor?.system?.skills?.ath?.mod?.value ?? 0)) || 0;
/** Current health of an actor. @param {any} actor */
const health = (actor) => Number(actor?.system?.resources?.hea?.value ?? 0);

/** Prompt handler of `talent.resilient-hero.rise`: sets health to the Athletics modifier and lifts Unconscious. */
export const resilientHandler = {
  async apply({ actor }) {
    const mod = athletics(actor);
    if (!(mod > 0)) throw new Error(t('SARGAS_CA.Talents.ResilientHero.NoModifier', { name: actor.name }));
    if (!(await spendUse(actor, RESILIENT_USE, { scope: 'scene' }))) throw new Error(t('SARGAS_CA.Talents.ResilientHero.Used', { name: actor.name }));
    const before = health(actor);
    const wasDown = !!actor.statuses?.has('unconscious');
    const result = await relayRun('updateActor', { actorUuid: actor.uuid, changes: { [PATHS.resourceValue('hea')]: mod } });
    if (!result.ok) {
      await refundUse(actor, RESILIENT_USE);
      throw new Error(result.error ?? 'could not set the health');
    }
    if (wasDown) await removeCondition(actor, 'unconscious');
    return { before, wasDown };
  },
  async undo({ actor, undoData }) {
    await relayRun('updateActor', { actorUuid: actor.uuid, changes: { [PATHS.resourceValue('hea')]: Number(undoData?.before ?? 0) } });
    if (undoData?.wasDown) await applyCondition(actor, 'unconscious');
    await refundUse(actor, RESILIENT_USE);
  },
};

registerPromptHandler('talent.resilient-hero.rise', resilientHandler);

/** @type {import('../../../rules/feature-descriptor.js').FeatureDescriptor} */
export const resilientHero = {
  id: 'talent.resilient-hero',
  group: 'talents.leader',
  match: matchFor('talent.resilient-hero'),
  defaultMode: 'prompt',
  hooks: {
    preApplyDamage(ctx) {
      if (ctx.mode !== 'auto' || usesLeft(ctx.actor, RESILIENT_USE, { scope: 'scene' }) < 1) return undefined;
      const adjusted = resilientDamage({ health: health(ctx.actor), calculated: ctx.damage?.calculated, athletics: athletics(ctx.actor) });
      if (adjusted === null) return undefined;
      ctx.damage.calculated = adjusted;
      void spendUse(ctx.actor, RESILIENT_USE, { scope: 'scene' });
      void postActorNote(ctx.actor, t('SARGAS_CA.Talents.ResilientHero.Note', { name: ctx.actor.name, health: athletics(ctx.actor) }));
      return undefined;
    },
    applyDamage(ctx) {
      if (ctx.mode !== 'prompt' || !droppedToZero({ health: health(ctx.actor), dealt: ctx.damage?.dealt }) || usesLeft(ctx.actor, RESILIENT_USE, { scope: 'scene' }) < 1) return;
      if (!(athletics(ctx.actor) > 0)) return;
      void ctx.prompt({
        title: t('SARGAS_CA.Talents.ResilientHero.Title', { name: ctx.actor.name }),
        summary: t('SARGAS_CA.Talents.ResilientHero.Summary', { health: athletics(ctx.actor) }),
        handler: 'talent.resilient-hero.rise',
        data: {},
      });
    },
  },
};

/* --- Valiant Intervention --- */

/** Prompt handler of `talent.valiant-intervention.land`. */
export const valiantHandler = {
  async apply({ actor, data }) {
    const target = await fromUuid(data.targetUuid);
    if (!target) throw new Error('the target is gone');
    const expires = nextTurnEndExpiry(target);
    if (!(await setMarker(target, VALIANT_BY, actor, expires ? { scope: 'duration', expires } : { scope: 'scene' }))) throw new Error('could not mark the target');
    Hooks.callAll(MODULE_HOOKS.valiantLanded, { actor, target });
    return {};
  },
  async undo({ actor, data }) {
    const target = await fromUuid(data.targetUuid);
    if (target) await clearMarker(target, VALIANT_BY, actor);
  },
};

registerPromptHandler('talent.valiant-intervention.land', valiantHandler);

/** @type {import('../../../rules/feature-descriptor.js').FeatureDescriptor} */
export const valiantIntervention = {
  id: 'talent.valiant-intervention',
  group: 'talents.leader',
  match: matchFor('talent.valiant-intervention'),
  defaultMode: 'prompt',
  hooks: {
    attackResolved(ctx) {
      if (ctx.outcome !== 'hit' || !isTalentItem(ctx.item, 'talent.valiant-intervention') || !firstTime(answered, { messageId: ctx.message?.id, targetUuid: ctx.target?.uuid, stanceId: 'valiant' })) return;
      void ctx.prompt({
        title: t('SARGAS_CA.Talents.ValiantIntervention.Title', { name: ctx.actor.name, target: ctx.target?.name ?? '' }),
        summary: t('SARGAS_CA.Talents.ValiantIntervention.Summary', { target: ctx.target?.name ?? '' }),
        handler: 'talent.valiant-intervention.land',
        data: { targetUuid: ctx.target?.uuid },
      });
    },
  },
};

/**
 * The enemy's side of Valiant Intervention. It applies to every character (the enemy owns no talent): disadvantage on a test
 * with an ally of a marked Leader as a target. The marker ends with the enemy's next turn.
 * @type {import('../../../rules/feature-descriptor.js').FeatureDescriptor}
 */
export const valiantDisadvantage = {
  id: 'leader.valiant-disadvantage',
  group: 'talents.leader',
  defaultMode: 'auto',
  rollMods(ctx) {
    const leaders = markedTargets(ctx.actor, VALIANT_BY);
    if (leaders.length === 0 || !(ctx.targets ?? []).length) return null;
    const isAllyOf = (/** @type {string} */ leaderUuid, /** @type {string} */ targetUuid) => isAlly(fromUuidSync(leaderUuid, { strict: false }), fromUuidSync(targetUuid, { strict: false }));
    return valiantApplies({ leaders, targets: ctx.targets, isAllyOf }) ? { disadvantage: true, label: t('SARGAS_CA.Talents.ValiantIntervention.RollLabel') } : null;
  },
};

/* --- Resolute Stand --- */

/** Prompt handler of `talent.resolute-stand.charge`. */
export const chargeHandler = {
  async apply({ actor, data }) {
    if (!(await spendFocus(actor, data.count))) throw new Error(t('SARGAS_CA.Talents.ResoluteStand.NoFocus', { name: actor.name, count: data.count }));
    return {};
  },
  async undo({ actor, data }) {
    await refundFocus(actor, data.count);
  },
};

registerPromptHandler('talent.resolute-stand.charge', chargeHandler);

/** Prompt handler of `talent.resolute-stand.note`. */
export const noteHandler = {
  async apply({ actor, data }) {
    await postActorNote(actor, t('SARGAS_CA.Talents.ResoluteStand.Note', { name: actor.name, target: data.targetName }));
    return {};
  },
};

registerPromptHandler('talent.resolute-stand.note', noteHandler);

/** @type {import('../../../rules/feature-descriptor.js').FeatureDescriptor} */
export const resoluteStand = {
  id: 'talent.resolute-stand',
  group: 'talents.leader',
  match: matchFor('talent.resolute-stand'),
  defaultMode: 'prompt',
  hooks: {
    useItem(ctx) {
      if (!isTalentItem(ctx.item, 'talent.valiant-intervention')) return;
      const plan = planTargets({ requested: targetedActors().length, extraAllowed: skillRank(ctx.actor, 'lea') });
      if (plan.ignored > 0) ui.notifications.info(t('SARGAS_CA.Talents.ResoluteStand.Ignored', { count: plan.ignored }));
      if (plan.extra === 0) return;
      void ctx.prompt({
        title: t('SARGAS_CA.Talents.ResoluteStand.Title', { name: ctx.actor.name }),
        summary: t('SARGAS_CA.Talents.ResoluteStand.Summary', { count: plan.extra }),
        handler: 'talent.resolute-stand.charge',
        data: { count: plan.extra },
      });
    },
    valiantLanded(ctx) {
      void ctx.prompt({
        title: t('SARGAS_CA.Talents.ResoluteStand.NoteTitle', { name: ctx.actor.name, target: ctx.target?.name ?? '' }),
        summary: t('SARGAS_CA.Talents.ResoluteStand.NoteSummary', { target: ctx.target?.name ?? '' }),
        handler: 'talent.resolute-stand.note',
        data: { targetName: ctx.target?.name ?? '' },
      });
    },
  },
};
