// @ts-check
/**
 * Soldier specialty talents (Handbook pp. 120-121) that the module automates.
 *
 * - Defensive Position: while the character is Bracing (the Brace marker, core/brace.js), attacks against them get two disadvantages.
 * - Formation Drills: the same for a Bracing ally within 10 feet of the talent's owner (an always-on helper entry reads the owner).
 * - Devastating Blow: after a hit, adds the extra dice for the tier unless the action's own damage already has them.
 * - Wary: a Surprised that lands on the character while they have focus is lifted again (with a note), and an involuntary focus
 *   loss is cut by their Discipline ranks (never below 1), through core/focus.js.
 *
 * Cautious Advance is manual (see the README). Combat Training, Hardy and Swift Strikes are shared with other paths
 * (talents/hunter/archer.js, talents/agent/hardy.js, talents/hunter/assassin.js); later milestones only verify them.
 */
import { isAlly, sceneActors } from '../../../core/allies.js';
import { isBracing } from '../../../core/brace.js';
import { addDamageRider, hasRider } from '../../../core/damage-riders.js';
import { removeCondition } from '../../../core/conditions.js';
import { currentFocus, registerFocusLossReducer } from '../../../core/focus.js';
import { distanceBetween } from '../../../core/plot-die.js';
import { registerPromptHandler } from '../../../core/prompt.js';
import { postActorNote } from '../../../core/stances.js';
import { matchFor } from '../../../data/handbook-ids.js';
import { inReach } from '../../../rules/allies.js';
import { formulaIncludes } from '../../../rules/damage-riders.js';
import { firstTime } from '../../../rules/stances.js';
import { DEFENSIVE_POSITION_DISADVANTAGES, FORMATION_RANGE, devastatingBlowDice } from '../../../rules/warrior.js';
import { hasActiveTalent } from '../shared.js';
import { answerKey, isTalentItem, skillRank, t } from './common.js';

/** Results already answered, by talent, message and target. @type {Set<string>} */
const answered = new Set();

/* --- Defensive Position and Formation Drills --- */

/** @type {import('../../../rules/feature-descriptor.js').FeatureDescriptor} */
export const defensivePosition = {
  id: 'talent.defensive-position',
  group: 'talents.warrior',
  match: matchFor('talent.defensive-position'),
  defaultMode: 'auto',
  targetRollMods: (ctx) => (ctx.isAttack && isBracing(ctx.actor) ? { disadvantage: DEFENSIVE_POSITION_DISADVANTAGES, label: t('SARGAS_CA.Talents.DefensivePosition.RollLabel') } : null),
};

/**
 * Is there a character with Formation Drills near the target, on its side?
 * @param {any} target
 */
function drilledBy(target) {
  return sceneActors().some((owner) => owner.uuid !== target.uuid && hasActiveTalent(owner, 'talent.formation-drills') && isAlly(owner, target) && inReach(distanceBetween(owner, target), FORMATION_RANGE));
}

/** @type {import('../../../rules/feature-descriptor.js').FeatureDescriptor} */
export const formationDrills = {
  id: 'talent.formation-drills',
  group: 'talents.warrior',
  match: matchFor('talent.formation-drills'),
  defaultMode: 'auto',
};

/**
 * The ally's side of Formation Drills. It applies to every character (the ally owns no talent): a Bracing character without
 * Defensive Position of their own, with a Formation Drills owner within 10 feet, gets the same disadvantages on attacks.
 * @type {import('../../../rules/feature-descriptor.js').FeatureDescriptor}
 */
export const formationDrillsAlly = {
  id: 'warrior.formation-drills-ally',
  group: 'talents.warrior',
  defaultMode: 'auto',
  targetRollMods(ctx) {
    if (!ctx.isAttack || !isBracing(ctx.actor) || hasActiveTalent(ctx.actor, 'talent.defensive-position') || !drilledBy(ctx.actor)) return null;
    return { disadvantage: DEFENSIVE_POSITION_DISADVANTAGES, label: t('SARGAS_CA.Talents.FormationDrills.RollLabel') };
  },
};

/* --- Devastating Blow --- */

/**
 * Adds the extra dice unless the formula has them. Exported for the tests.
 * @param {{ data: { messageUuid: string, dice: string } }} context
 */
export async function addDevastatingBlow({ data }) {
  const message = await fromUuid(data.messageUuid);
  const roll = message?.damageRolls?.[0];
  if (!roll) throw new Error('the card has no damage');
  if (hasRider(message, 'devastating-blow') || formulaIncludes(roll.formula, data.dice)) return {};
  const result = await addDamageRider(message, { id: 'devastating-blow', label: t('SARGAS_CA.Talents.DevastatingBlow.Label'), dice: data.dice });
  if (!result.ok) throw new Error(result.error ?? 'could not add the damage');
  return {};
}

registerPromptHandler('talent.devastating-blow.add', { apply: addDevastatingBlow });

/** @type {import('../../../rules/feature-descriptor.js').FeatureDescriptor} */
export const devastatingBlow = {
  id: 'talent.devastating-blow',
  group: 'talents.warrior',
  match: matchFor('talent.devastating-blow'),
  defaultMode: 'auto',
  hooks: {
    attackResolved(ctx) {
      if (ctx.outcome !== 'hit' || !isTalentItem(ctx.item, 'talent.devastating-blow') || !ctx.message?.damageRolls?.length || hasRider(ctx.message, 'devastating-blow')) return;
      const dice = devastatingBlowDice(Number(ctx.actor.system?.tier ?? 1));
      // The action's own damage formula usually holds the dice already.
      if (formulaIncludes(ctx.message.damageRolls[0].formula, dice)) return;
      if (!firstTime(answered, answerKey(ctx, 'devastating-blow'))) return;
      void ctx.prompt({
        title: t('SARGAS_CA.Talents.DevastatingBlow.Title', { name: ctx.actor.name }),
        summary: t('SARGAS_CA.Talents.DevastatingBlow.Summary', { dice }),
        handler: 'talent.devastating-blow.add',
        data: { messageUuid: ctx.message.uuid, dice },
      });
    },
  },
};

/* --- Wary --- */

/** Handler-free helper: lifts Surprised from a character with focus. Exported for the tests. @param {any} actor */
export async function refuseSurprise(actor) {
  if (currentFocus(actor) < 1) return false;
  const removed = await removeCondition(actor, 'surprised');
  if (removed > 0) await postActorNote(actor, t('SARGAS_CA.Talents.Wary.Note', { name: actor.name }));
  return removed > 0;
}

// Involuntary focus loss is cut by the Discipline ranks of a character with Wary.
registerFocusLossReducer((actor) => (hasActiveTalent(actor, 'talent.wary') ? skillRank(actor, 'dis') : 0));

/** @type {import('../../../rules/feature-descriptor.js').FeatureDescriptor} */
export const wary = {
  id: 'talent.wary',
  group: 'talents.warrior',
  match: matchFor('talent.wary'),
  defaultMode: 'auto',
  hooks: {
    statusApplied(ctx) {
      if (ctx.status !== 'surprised') return;
      void refuseSurprise(ctx.actor);
    },
  },
};
