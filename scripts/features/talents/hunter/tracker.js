// @ts-check
/**
 * Tracker specialty talents (Handbook pp. 96-97) that the module automates.
 *
 * - Animal Bond: all three defenses +1 while the linked companion's token is within 10 feet (a managed effect; the companion is
 *   linked from the sheet button, core/companion.js). A companion's Track action makes its pick the Hunter's quarry.
 * - Protective Bond: sends the companion to guard an ally within 30 feet (an actor marker held through the scene). While the
 *   companion stands with that ally the Hunter loses the Animal Bond bonus and the ally has it (`hunter.bond-ally`).
 * - Feral Connection: the companion's maximum health rises by 5 per tier and its defenses by 2 (a managed effect on the
 *   companion), and its tests gain the Hunter's Survival ranks.
 * - Hunter's Edge: the companion has advantage on tests against the Hunter's quarry.
 * - Pack Hunting: buttons on an ally's attack card against the quarry; 1 focus adds the Hunter's Survival ranks to the attack
 *   total or to the damage.
 *
 * Deadly Trap and Experienced Trapper are manual (see the README). Surefooted is shared with the Agent path (talents/agent/thief.js).
 * The companion-side talents match every actor and check whose companion it is, so the features carry no `match`.
 */
import { alliesOf } from '../../../core/allies.js';
import { clearMarker, markedTargets, setMarker } from '../../../core/markers.js';
import { companionNear, companionWithin, getCompanion, ownersOf } from '../../../core/companion.js';
import { addDamageRider, hasRider } from '../../../core/damage-riders.js';
import { askChoice } from '../../../core/dialogs.js';
import { allActors } from '../../../core/effects.js';
import { currentFocus, refundFocus, spendFocus } from '../../../core/focus.js';
import { registerPromptHandler } from '../../../core/prompt.js';
import { getQuarry } from '../../../core/quarry.js';
import { matchFor } from '../../../data/handbook-ids.js';
import { SYSTEM_ID } from '../../../constants.js';
import { add } from '../../../rules/effect-changes.js';
import { canAfford } from '../../../rules/focus.js';
import { BOND_DEFENSE, BOND_RANGE, DEFENSE_GROUPS, FERAL_DEFENSE, PACK_HUNTING_COST, PROTECTING, PROTECT_RANGE, PROTECT_REACH, allyGetsBond, feralHealth, hunterKeepsBond, targetsQuarry } from '../../../rules/hunter.js';
import { PATHS } from '../../../rules/paths.js';
import { dropProvidedChanges, hasActiveTalent, skillRank, t, targetedActors } from '../shared.js';

/** @param {number} value */
const defenseChanges = (value) => DEFENSE_GROUPS.map((group) => add(PATHS.defenseBonus(group), value));

/** The ally the Hunter's companion was sent to guard, or null. @param {any} hunter */
function guardedAlly(hunter) {
  const uuid = markedTargets(hunter, PROTECTING)[0];
  return uuid ? (fromUuidSync(uuid, { strict: false }) ?? null) : null;
}

/* --- Animal Bond --- */

/** @type {import('../../../rules/feature-descriptor.js').FeatureDescriptor} */
export const animalBond = {
  id: 'talent.animal-bond',
  group: 'talents.hunter',
  match: matchFor('talent.animal-bond'),
  defaultMode: 'auto',
  effects(ctx) {
    const hunter = ctx.actor;
    if (!getCompanion(hunter)) return [];
    const ally = guardedAlly(hunter);
    const keeps = hunterKeepsBond({ companionNear: companionWithin(hunter, BOND_RANGE), assigned: !!ally, guardNear: !!ally && companionNear(hunter, ally, PROTECT_REACH) });
    return keeps ? dropProvidedChanges(ctx, [{ key: 'defense', name: t('SARGAS_CA.Talents.AnimalBond.EffectName'), changes: defenseChanges(BOND_DEFENSE) }]) : [];
  },
};

/**
 * Track: the companion (or the Hunter, when the talent's action sits on them) picks a target, who becomes the Hunter's quarry.
 * Always on for every actor; it only reacts to a Track action of a companion whose owner has Animal Bond.
 * @type {import('../../../rules/feature-descriptor.js').FeatureDescriptor}
 */
export const companionTrack = {
  id: 'hunter.companion-track',
  group: 'talents.hunter',
  defaultMode: 'auto',
  hooks: {
    useItem(ctx) {
      if (ctx.item?.system?.id !== 'track') return;
      const hunter = hasActiveTalent(ctx.actor, 'talent.animal-bond') ? ctx.actor : ownersOf(ctx.actor).find((owner) => hasActiveTalent(owner, 'talent.animal-bond'));
      if (!hunter) return;
      const [target] = targetedActors().filter((actor) => actor.uuid !== hunter.uuid && actor.uuid !== ctx.actor.uuid);
      if (!target) {
        ui.notifications.info(t('SARGAS_CA.Talents.AnimalBond.NeedTarget'));
        return;
      }
      void ctx.prompt({
        actor: hunter,
        title: t('SARGAS_CA.Talents.AnimalBond.TrackTitle', { name: hunter.name }),
        summary: t('SARGAS_CA.Talents.AnimalBond.TrackSummary', { target: target.name }),
        handler: 'talent.seek-quarry.set',
        data: { targetUuid: target.uuid },
      });
    },
  },
};

/* --- Protective Bond --- */

/** Prompt handler of `talent.protective-bond.assign`. */
export const protectiveHandler = {
  async apply({ actor }) {
    if (!getCompanion(actor)) throw new Error(t('SARGAS_CA.Talents.ProtectiveBond.NoCompanion', { name: actor.name }));
    const current = guardedAlly(actor);
    const companion = getCompanion(actor);
    const allies = alliesOf(actor, { within: PROTECT_RANGE }).filter((candidate) => candidate.uuid !== companion.uuid);
    /** @type {Array<{ value: string, label: string }>} */
    const options = allies.map((ally) => ({ value: ally.uuid, label: ally.name }));
    if (current) options.push({ value: '', label: t('SARGAS_CA.Talents.ProtectiveBond.End', { name: current.name }) });
    if (options.length === 0) {
      ui.notifications.info(t('SARGAS_CA.Talents.ProtectiveBond.NoOne', { range: PROTECT_RANGE }));
      return { allyUuid: null, previousUuid: current?.uuid ?? null };
    }
    const choice = await askChoice({ title: t('SARGAS_CA.Talents.ProtectiveBond.PickTitle'), label: t('SARGAS_CA.Talents.ProtectiveBond.PickLabel'), options });
    if (choice === null) throw new Error(t('SARGAS_CA.Talents.ProtectiveBond.Cancelled'));
    const ally = choice ? allies.find((candidate) => candidate.uuid === choice) : null;
    if (current) await clearMarker(actor, PROTECTING, current);
    if (ally && !(await setMarker(actor, PROTECTING, ally, { scope: 'scene' }))) throw new Error('could not mark the ally');
    return { allyUuid: ally?.uuid ?? null, previousUuid: current?.uuid ?? null };
  },
  async undo({ actor, undoData }) {
    const ally = undoData?.allyUuid ? await fromUuid(undoData.allyUuid) : null;
    const previous = undoData?.previousUuid ? await fromUuid(undoData.previousUuid) : null;
    if (ally) await clearMarker(actor, PROTECTING, ally);
    if (previous) await setMarker(actor, PROTECTING, previous, { scope: 'scene' });
  },
};

registerPromptHandler('talent.protective-bond.assign', protectiveHandler);

/** @type {import('../../../rules/feature-descriptor.js').FeatureDescriptor} */
export const protectiveBond = {
  id: 'talent.protective-bond',
  group: 'talents.hunter',
  match: matchFor('talent.protective-bond'),
  defaultMode: 'prompt',
  hooks: {
    useItem(ctx) {
      if (ctx.item?.system?.id !== matchFor('talent.protective-bond').id) return;
      void ctx.prompt({
        title: t('SARGAS_CA.Talents.ProtectiveBond.Title', { name: ctx.actor.name }),
        summary: t('SARGAS_CA.Talents.ProtectiveBond.Summary', { range: PROTECT_RANGE }),
        handler: 'talent.protective-bond.assign',
        data: {},
      });
    },
  },
};

/**
 * The guarded ally's side of Protective Bond: the Animal Bond defense bonus while a Hunter's companion stands with them.
 * Applies to every character (the ally owns no talent).
 * @type {import('../../../rules/feature-descriptor.js').FeatureDescriptor}
 */
export const bondAlly = {
  id: 'hunter.bond-ally',
  group: 'talents.hunter',
  defaultMode: 'auto',
  effects(ctx) {
    const ally = ctx.actor;
    const guarded = allActors().some((hunter) => {
      if (hunter.uuid === ally.uuid || !hasActiveTalent(hunter, 'talent.animal-bond')) return false;
      const assigned = guardedAlly(hunter);
      return allyGetsBond({ assigned: assigned?.uuid === ally.uuid, guardNear: assigned?.uuid === ally.uuid && companionNear(hunter, ally, PROTECT_REACH) });
    });
    return guarded ? [{ key: 'defense', name: t('SARGAS_CA.Talents.ProtectiveBond.EffectName'), changes: defenseChanges(BOND_DEFENSE) }] : [];
  },
};

/* --- Feral Connection --- */

/** The owners of a companion who have this talent switched on. @param {any} companion @param {string} key */
const ownersWith = (companion, key) => ownersOf(companion).filter((owner) => hasActiveTalent(owner, key));

/**
 * Feral Connection acts on the companion; it matches every actor and looks for an owner with the talent.
 * @type {import('../../../rules/feature-descriptor.js').FeatureDescriptor}
 */
export const feralConnection = {
  id: 'talent.feral-connection',
  group: 'talents.hunter',
  defaultMode: 'auto',
  effects(ctx) {
    const [owner] = ownersWith(ctx.actor, 'talent.feral-connection');
    if (!owner) return [];
    return [
      {
        key: 'scaling',
        name: t('SARGAS_CA.Talents.FeralConnection.EffectName'),
        changes: [add(PATHS.resourceMaxBonus('hea'), feralHealth(Number(owner.system?.tier))), ...defenseChanges(FERAL_DEFENSE)],
      },
    ];
  },
  rollMods(ctx) {
    const [owner] = ownersWith(ctx.actor, 'talent.feral-connection');
    const ranks = owner ? skillRank(owner, 'sur') : 0;
    return ranks > 0 ? { bonus: ranks, label: t('SARGAS_CA.Talents.FeralConnection.RollLabel') } : null;
  },
};

/* --- Hunter's Edge --- */

/**
 * Hunter's Edge acts on the companion; it matches every actor and looks for an owner with the talent whose quarry is targeted.
 * @type {import('../../../rules/feature-descriptor.js').FeatureDescriptor}
 */
export const huntersEdge = {
  id: 'talent.hunters-edge',
  group: 'talents.hunter',
  defaultMode: 'auto',
  rollMods(ctx) {
    const targets = (ctx.targets ?? []).map((/** @type {any} */ target) => target?.uuid);
    const edged = ownersWith(ctx.actor, 'talent.hunters-edge').some((owner) => targetsQuarry(targets, getQuarry(owner)?.uuid));
    return edged ? { advantage: true, label: t('SARGAS_CA.Talents.HuntersEdge.RollLabel') } : null;
  },
};

/* --- Pack Hunting --- */

/**
 * Pays 1 focus and adds the Hunter's Survival ranks to an ally's card. Exported for the tests.
 * @param {{ actor: any, message: any, roll: 'd20' | 'damage' }} input
 */
export async function packHunt({ actor, message, roll }) {
  if (hasRider(message, 'pack-hunting')) throw new Error(t('SARGAS_CA.Talents.PackHunting.Used'));
  const amount = skillRank(actor, 'sur');
  if (amount < 1) throw new Error(t('SARGAS_CA.Talents.PackHunting.NoRanks', { name: actor.name }));
  if (!(await spendFocus(actor, PACK_HUNTING_COST))) throw new Error(t('SARGAS_CA.Talents.PackHunting.NoFocus', { name: actor.name, cost: PACK_HUNTING_COST }));
  const result = await addDamageRider(message, { id: 'pack-hunting', label: t('SARGAS_CA.Talents.PackHunting.Label', { name: actor.name }), amount, roll });
  if (!result.ok) {
    await refundFocus(actor, PACK_HUNTING_COST);
    throw new Error(result.error ?? 'could not add the bonus');
  }
  return { amount };
}

/** @type {import('../../../rules/feature-descriptor.js').FeatureDescriptor} */
export const packHunting = {
  id: 'talent.pack-hunting',
  group: 'talents.hunter',
  match: matchFor('talent.pack-hunting'),
  defaultMode: 'prompt',
  hooks: {
    allyTest(ctx) {
      const quarry = getQuarry(ctx.actor);
      if (!quarry || !canAfford(currentFocus(ctx.actor), PACK_HUNTING_COST) || skillRank(ctx.actor, 'sur') < 1) return;
      const targets = (ctx.message?.getFlag?.(SYSTEM_ID, 'message.targets') ?? []).map((/** @type {any} */ target) => target?.uuid);
      if (!targetsQuarry(targets, quarry.uuid) || hasRider(ctx.message, 'pack-hunting')) return;
      const ranks = skillRank(ctx.actor, 'sur');
      ctx.addButton({
        id: 'pack-hunting-attack',
        label: t('SARGAS_CA.Talents.PackHunting.Attack', { name: ctx.roller.name, ranks, cost: PACK_HUNTING_COST }),
        icon: 'fa-solid fa-paw',
        run: () => packHunt({ actor: ctx.actor, message: ctx.message, roll: 'd20' }),
      });
      if (ctx.isAttack) {
        ctx.addButton({
          id: 'pack-hunting-damage',
          label: t('SARGAS_CA.Talents.PackHunting.Damage', { name: ctx.roller.name, ranks, cost: PACK_HUNTING_COST }),
          icon: 'fa-solid fa-paw',
          run: () => packHunt({ actor: ctx.actor, message: ctx.message, roll: 'damage' }),
        });
      }
    },
  },
};

