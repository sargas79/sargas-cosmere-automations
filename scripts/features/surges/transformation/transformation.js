// @ts-check
/**
 * Transformation talents (Handbook pp. 233-236) that the module automates. The surge action itself is rolled by the Handbook and
 * sargas-cosmere-infusion tracks any infusion it creates; Distant Surgebinding, Flamecasting and Persistent Transformation are manual
 * (see the README).
 *
 * - Bloodcasting: using the talent offers to take 5 days off a temporary injury of the targeted character (or the user). Whether the
 *   test succeeded and the poison ending are the table's call.
 * - Expansive Transmuter: Soulcasting costs 2 less Investiture in the consume dialog, never below 1. The module cannot tell living
 *   from non-living material, and Living Soulcasting is a separate action it does not touch.
 * - Living Soulcasting: when damage from a hit of that attack takes a character to 0 health, offers the Dead status.
 * - Soulcast Defense and Soulcast Parry: a button on attack cards (core/reaction-defense.js) for the character and allies in reach:
 *   ranged attacks for the first, melee weapon attacks for the second.
 */
import { prompt, registerPromptHandler } from '../../../core/prompt.js';
import { sceneActors } from '../../../core/allies.js';
import { askChoice } from '../../../core/dialogs.js';
import { currentInvestiture } from '../../../core/investiture.js';
import { listInjuries, shortenInjury } from '../../../core/injuries.js';
import { clearMarker, hasMarker, setMarker } from '../../../core/markers.js';
import { run as relayRun } from '../../../core/relay.js';
import { matchFor } from '../../../data/handbook-ids.js';
import { attackFacts, isWeaponOrUnarmedAttack } from '../../../rules/attacks.js';
import { BLOODCASTING_DAYS, EXPANSIVE_CUT, EXPANSIVE_FLOOR, TRANSFORMATION, isSoulcastAction, livingSoulcastKills, shortenable } from '../../../rules/transformation.js';
import { isHealing } from '../../../rules/unconscious.js';
import { hasActiveTalent, targetedActors } from '../../talents/shared.js';
import { isTalentItem, t } from '../../talents/warrior/common.js';

/** The character a touch talent acts on: the one targeted (not the user), else the user. @param {any} actor */
const touchTarget = (actor) => targetedActors().find((other) => other.uuid !== actor.uuid) ?? actor;

/* --- Bloodcasting --- */

/** Prompt handler of `talent.trs.bloodcasting.shorten`. */
export const bloodcastingHandler = {
  async apply({ actor }) {
    const patient = touchTarget(actor);
    const options = shortenable(listInjuries(patient, { kind: 'temporary' }));
    if (options.length === 0) throw new Error(t('SARGAS_CA.Talents.Bloodcasting.Nothing', { name: patient.name }));
    const picked = await askChoice({
      title: t('SARGAS_CA.Talents.Bloodcasting.PickTitle', { name: patient.name }),
      label: t('SARGAS_CA.Talents.Bloodcasting.PickLabel', { days: BLOODCASTING_DAYS }),
      options: options.map((injury) => ({ value: injury.uuid, label: t('SARGAS_CA.Talents.Bloodcasting.Option', { name: injury.name, days: injury.remaining ?? 0 }) })),
    });
    const choice = options.find((injury) => injury.uuid === picked);
    if (!choice) throw new Error(t('SARGAS_CA.Talents.Bloodcasting.Cancelled'));
    const result = await shortenInjury(choice.item, BLOODCASTING_DAYS);
    if (!result.ok) throw new Error(t('SARGAS_CA.Talents.Bloodcasting.Failed'));
    return { injuryUuid: choice.uuid, name: choice.name, before: choice.remaining, removed: result.removed, remaining: result.remaining };
  },
};

registerPromptHandler('talent.trs.bloodcasting.shorten', bloodcastingHandler);

/** @type {import('../../../rules/feature-descriptor.js').FeatureDescriptor} */
export const bloodcasting = {
  id: 'talent.trs.bloodcasting',
  group: 'surges.transformation',
  match: matchFor('talent.trs.bloodcasting'),
  defaultMode: 'prompt',
  hooks: {
    useItem(ctx) {
      if (!isTalentItem(ctx.item, 'talent.trs.bloodcasting') || ctx.item?.actor?.uuid !== ctx.actor.uuid) return;
      void ctx.prompt({
        title: t('SARGAS_CA.Talents.Bloodcasting.Title', { name: ctx.actor.name }),
        summary: t('SARGAS_CA.Talents.Bloodcasting.Summary', { days: BLOODCASTING_DAYS }),
        handler: 'talent.trs.bloodcasting.shorten',
        data: {},
      });
    },
  },
};

/* --- Expansive Transmuter --- */

/** @type {import('../../../rules/feature-descriptor.js').FeatureDescriptor} */
export const expansiveTransmuter = {
  id: 'talent.trs.expansive-transmuter',
  group: 'surges.transformation',
  match: matchFor('talent.trs.expansive-transmuter'),
  defaultMode: 'auto',
  consumptionMods(ctx) {
    const item = ctx.item;
    if (!isSoulcastAction({ id: item?.system?.id, power: item?.system?.power, type: item?.type })) return null;
    return { resource: 'inv', delta: -EXPANSIVE_CUT, floor: EXPANSIVE_FLOOR, label: t('SARGAS_CA.Talents.ExpansiveTransmuter.CostLabel') };
  },
};

/* --- Living Soulcasting --- */

/** The marker kind a Living Soulcasting hit leaves on the attacker for its target. */
export const LIVING_HIT = 'living-soulcast';

/** Prompt handler of `talent.trs.living-soulcasting.kill`. */
export const killHandler = {
  async apply({ data }) {
    const target = await fromUuid(data.targetUuid);
    if (!target) throw new Error('the target is gone');
    const result = await relayRun('toggleStatus', { actorUuid: target.uuid, statusId: 'dead', active: true });
    if (!result.ok) throw new Error(t('SARGAS_CA.Talents.LivingSoulcasting.Failed', { name: target.name }));
    return { targetUuid: target.uuid };
  },
  async undo({ undoData }) {
    const target = undoData?.targetUuid ? await fromUuid(undoData.targetUuid) : null;
    if (target) await relayRun('toggleStatus', { actorUuid: target.uuid, statusId: 'dead', active: false });
  },
};

registerPromptHandler('talent.trs.living-soulcasting.kill', killHandler);

/** @type {import('../../../rules/feature-descriptor.js').FeatureDescriptor} */
export const livingSoulcasting = {
  id: 'talent.trs.living-soulcasting',
  group: 'surges.transformation',
  match: matchFor('talent.trs.living-soulcasting'),
  defaultMode: 'prompt',
  hooks: {
    // A hit or graze of the talent's attack: remember it for the target until damage from it lands.
    attackResolved(ctx) {
      if (ctx.outcome === 'miss' || !isTalentItem(ctx.item, 'talent.trs.living-soulcasting') || !ctx.target?.uuid) return;
      void setMarker(ctx.actor, LIVING_HIT, ctx.target, { scope: 'scene' });
    },
  },
};

/**
 * Offers the Dead status to the Soulcaster whose Living Soulcasting hit is marked on a character that damage just took to 0 health.
 * Exported for the tests.
 * @param {{ actor: any, damage: any }} ctx The damaged character and the damage.
 * @param {(options: any) => unknown} ask Raises a prompt card (the prompt service).
 * @returns {boolean} Whether an offer was made.
 */
export function offerKill(ctx, ask) {
  const health = Number(ctx.actor?.system?.resources?.hea?.value ?? 1);
  const owner = sceneActors().find((candidate) => hasActiveTalent(candidate, 'talent.trs.living-soulcasting') && hasMarker(candidate, LIVING_HIT, ctx.actor));
  if (!owner || !livingSoulcastKills({ health, healing: isHealing(ctx.damage), marked: true })) return false;
  void clearMarker(owner, LIVING_HIT, ctx.actor);
  void ask({
    actor: owner,
    featureId: 'talent.trs.living-soulcasting',
    title: t('SARGAS_CA.Talents.LivingSoulcasting.Title', { name: owner.name, target: ctx.actor.name }),
    summary: t('SARGAS_CA.Talents.LivingSoulcasting.Summary', { target: ctx.actor.name }),
    handler: 'talent.trs.living-soulcasting.kill',
    data: { targetUuid: ctx.actor.uuid },
  });
  return true;
}

/**
 * The damage side. It applies to every character (the target owns no talent).
 * @type {import('../../../rules/feature-descriptor.js').FeatureDescriptor}
 */
export const livingSoulcastKill = {
  id: 'surges.living-soulcasting-kill',
  group: 'surges.transformation',
  defaultMode: 'prompt',
  hooks: {
    applyDamage(ctx) {
      offerKill(ctx, prompt);
    },
  },
};

/* --- Soulcast Defense and Soulcast Parry --- */

/** What the reaction button offers. @param {any} ctx */
const offerDefense = (ctx) =>
  ctx.offer({ id: 'soulcast-defense', label: t('SARGAS_CA.Talents.SoulcastDefense.Button'), icon: 'fa-solid fa-gem', skill: TRANSFORMATION, cost: 1, allies: true });

/** @type {import('../../../rules/feature-descriptor.js').FeatureDescriptor} */
export const soulcastDefense = {
  id: 'talent.trs.soulcast-defense',
  group: 'surges.transformation',
  match: matchFor('talent.trs.soulcast-defense'),
  defaultMode: 'prompt',
  hooks: {
    reactionDefense(ctx) {
      if (ctx.kind === 'ranged' && currentInvestiture(ctx.actor) >= 1) offerDefense(ctx);
    },
  },
};

/** @type {import('../../../rules/feature-descriptor.js').FeatureDescriptor} */
export const soulcastParry = {
  id: 'talent.trs.soulcast-parry',
  group: 'surges.transformation',
  match: matchFor('talent.trs.soulcast-parry'),
  defaultMode: 'prompt',
  hooks: {
    reactionDefense(ctx) {
      if (ctx.kind === 'melee' && isWeaponOrUnarmedAttack(attackFacts(ctx.item)) && currentInvestiture(ctx.actor) >= 1) offerDefense(ctx);
    },
  },
};
