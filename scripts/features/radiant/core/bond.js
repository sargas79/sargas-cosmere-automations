// @ts-check
/**
 * Spren bond talents shared by every Radiant order (Handbook pp. 128 and 135-141).
 *
 * - Invested: maximum Investiture +tier, a managed effect that follows tier changes.
 * - Deepened Bond: the spren bond range becomes 100 feet. Range-based features read `sprenBondRange(actor)` (core/surges.js); this
 *   talent is one of its sources. The cheaper spren task stays manual (see the README).
 * - Take Squire: using the talent links a squire (the targeted character) and chooses which of the Radiant's surges they share
 *   (core/squire.js). A Radiant at the squire limit gets a warning and picks one to dismiss.
 * - Wound Regeneration: after the Regenerate action is used, offers to spend Investiture to heal an injury: 2 for a temporary one,
 *   3 for a permanent one.
 *
 * The talents have the same id in every order, so each is implemented once.
 */
import { askChoice, askPick } from '../../../core/dialogs.js';
import { chargeUnlessConsumed, currentInvestiture, refundInvestiture, useRecord } from '../../../core/investiture.js';
import { listInjuries, removeInjury } from '../../../core/injuries.js';
import { registerPromptHandler } from '../../../core/prompt.js';
import { run as relayRun } from '../../../core/relay.js';
import { SQUIRE_FLAG, normalizeLink } from '../../../rules/squire.js';
import { clearSquire, getSquireLink, setSquire, squireSpace, squiresOf } from '../../../core/squire.js';
import { radiantSurges, registerSprenRange } from '../../../core/surges.js';
import { MODULE_ID } from '../../../constants.js';
import { matchFor } from '../../../data/handbook-ids.js';
import { canAfford } from '../../../rules/focus.js';
import { woundCost, WOUND_COST } from '../../../rules/radiant.js';
import { add } from '../../../rules/effect-changes.js';
import { PATHS } from '../../../rules/paths.js';
import { SPREN_RANGE } from '../../../rules/surges.js';
import { dropProvidedChanges, hasActiveTalent, t, targetedActors } from '../../talents/shared.js';

/** Squires a Radiant may have at least, since Take Squire needs the Third Ideal. */
const TAKE_SQUIRE_MIN_IDEAL = 3;

/* --- Invested --- */

/** @type {import('../../../rules/feature-descriptor.js').FeatureDescriptor} */
export const invested = {
  id: 'talent.invested',
  group: 'radiant.core',
  match: matchFor('talent.invested'),
  defaultMode: 'auto',
  effects(ctx) {
    const tier = Math.floor(Number(ctx.actor?.system?.tier));
    if (!(tier > 0)) return [];
    return dropProvidedChanges(ctx, [{ key: 'max-investiture', name: t('SARGAS_CA.Talents.Invested.EffectName'), changes: [add(PATHS.resourceMaxBonus('inv'), tier)] }]);
  },
};

/* --- Deepened Bond --- */

/** @type {import('../../../rules/feature-descriptor.js').FeatureDescriptor} */
export const deepenedBond = {
  id: 'talent.deepened-bond',
  group: 'radiant.core',
  match: matchFor('talent.deepened-bond'),
  defaultMode: 'auto',
};

registerSprenRange((actor) => (hasActiveTalent(actor, 'talent.deepened-bond') ? SPREN_RANGE.deepened : 0));

/* --- Take Squire --- */

/** Prompt handler of `talent.take-squire.link`. */
export const takeSquireHandler = {
  async apply({ actor }) {
    const targets = targetedActors().filter((candidate) => candidate.uuid !== actor.uuid);
    if (targets.length === 0) throw new Error(t('SARGAS_CA.Talents.TakeSquire.NeedTarget'));
    let squire = targets[0];
    if (targets.length > 1) {
      const uuid = await askChoice({ title: t('SARGAS_CA.Talents.TakeSquire.PickTitle'), label: t('SARGAS_CA.Talents.TakeSquire.PickLabel'), options: targets.map((target) => ({ value: target.uuid, label: target.name })) });
      if (uuid === null) throw new Error(t('SARGAS_CA.Talents.TakeSquire.Cancelled'));
      squire = targets.find((target) => target.uuid === uuid) ?? squire;
    }

    /** @type {{ uuid: string, link: any } | null} */
    let dismissed = null;
    const space = squireSpace(actor, { minIdeal: TAKE_SQUIRE_MIN_IDEAL });
    const already = squiresOf(actor).some((other) => other.uuid === squire.uuid);
    if (space.full && !already) {
      ui.notifications.warn(t('SARGAS_CA.Talents.TakeSquire.Full', { name: actor.name, max: space.max }));
      const current = squiresOf(actor);
      const uuid = await askChoice({ title: t('SARGAS_CA.Talents.TakeSquire.DismissTitle'), label: t('SARGAS_CA.Talents.TakeSquire.DismissLabel'), options: current.map((other) => ({ value: other.uuid, label: other.name })) });
      const out = current.find((other) => other.uuid === uuid);
      if (!out) throw new Error(t('SARGAS_CA.Talents.TakeSquire.Cancelled'));
      dismissed = { uuid: out.uuid, link: getSquireLink(out) };
      await clearSquire(out);
    }

    const owned = radiantSurges(actor);
    /** @type {string[]} */
    let surges = [];
    if (owned.length > 0) {
      const picked = await askPick({
        title: t('SARGAS_CA.Talents.TakeSquire.SurgesTitle', { name: squire.name }),
        label: t('SARGAS_CA.Talents.TakeSquire.SurgesLabel'),
        options: owned.map((key) => ({ value: key, label: t(`SARGAS_CA.Surges.${key}`) })),
        max: owned.length,
      });
      if (picked === null) {
        if (dismissed) await relayRun('setFlag', { uuid: dismissed.uuid, scope: MODULE_ID, key: SQUIRE_FLAG, value: dismissed.link });
        throw new Error(t('SARGAS_CA.Talents.TakeSquire.Cancelled'));
      }
      surges = picked;
    }

    const previous = getSquireLink(squire);
    if (!(await setSquire(actor, squire, surges))) {
      if (dismissed) await relayRun('setFlag', { uuid: dismissed.uuid, scope: MODULE_ID, key: SQUIRE_FLAG, value: dismissed.link });
      throw new Error(t('SARGAS_CA.Talents.TakeSquire.CannotLink', { name: squire.name }));
    }
    ui.notifications.info(t('SARGAS_CA.Talents.TakeSquire.Done', { squire: squire.name, count: surges.length }));
    return { squireUuid: squire.uuid, previous, dismissed };
  },
  async undo({ undoData }) {
    const squire = undoData?.squireUuid ? await fromUuid(undoData.squireUuid) : null;
    if (squire) await relayRun('setFlag', { uuid: squire.uuid, scope: MODULE_ID, key: SQUIRE_FLAG, value: normalizeLink(undoData.previous) });
    if (undoData?.dismissed?.uuid) await relayRun('setFlag', { uuid: undoData.dismissed.uuid, scope: MODULE_ID, key: SQUIRE_FLAG, value: normalizeLink(undoData.dismissed.link) });
  },
};

registerPromptHandler('talent.take-squire.link', takeSquireHandler);

/** @type {import('../../../rules/feature-descriptor.js').FeatureDescriptor} */
export const takeSquire = {
  id: 'talent.take-squire',
  group: 'radiant.core',
  match: matchFor('talent.take-squire'),
  defaultMode: 'prompt',
  hookSubject: 'item',
  hooks: {
    useItem(ctx) {
      if (ctx.item?.system?.id !== matchFor('talent.take-squire').id) return;
      const space = squireSpace(ctx.actor, { minIdeal: TAKE_SQUIRE_MIN_IDEAL });
      void ctx.prompt({
        title: t('SARGAS_CA.Talents.TakeSquire.Title', { name: ctx.actor.name }),
        summary: t('SARGAS_CA.Talents.TakeSquire.Summary', { count: space.count, max: space.max }),
        handler: 'talent.take-squire.link',
        data: {},
      });
    },
  },
};

/* --- Wound Regeneration --- */

/** The injuries the actor can pay to heal right now, each with its Investiture cost. @param {any} actor */
export function healableInjuries(actor) {
  const have = currentInvestiture(actor);
  return listInjuries(actor).flatMap((injury) => {
    const cost = woundCost(injury.kind);
    return cost !== null && canAfford(have, cost) ? [{ injury, cost }] : [];
  });
}

/** Prompt handler of `talent.wound-regeneration.heal`. */
export const woundHandler = {
  async apply({ actor, data }) {
    const options = healableInjuries(actor);
    if (options.length === 0) throw new Error(t('SARGAS_CA.Talents.WoundRegeneration.Nothing'));
    const picked = await askChoice({
      title: t('SARGAS_CA.Talents.WoundRegeneration.PickTitle'),
      label: t('SARGAS_CA.Talents.WoundRegeneration.PickLabel'),
      options: options.map(({ injury, cost }) => ({ value: injury.uuid, label: t('SARGAS_CA.Talents.WoundRegeneration.Option', { name: injury.name, cost }) })),
    });
    const choice = options.find(({ injury }) => injury.uuid === picked);
    if (!choice) throw new Error(t('SARGAS_CA.Talents.WoundRegeneration.Cancelled'));
    const paid = await chargeUnlessConsumed(actor, null, data?.use, choice.cost);
    if (!paid.ok) throw new Error(t('SARGAS_CA.Talents.WoundRegeneration.NoInvestiture', { name: actor.name, cost: choice.cost }));
    if (!(await removeInjury(choice.injury.item))) {
      await refundInvestiture(actor, paid.charged);
      throw new Error(t('SARGAS_CA.Talents.WoundRegeneration.Failed'));
    }
    return { cost: choice.cost, charged: paid.charged, name: choice.injury.name };
  },
};

registerPromptHandler('talent.wound-regeneration.heal', woundHandler);

/** @type {import('../../../rules/feature-descriptor.js').FeatureDescriptor} */
export const woundRegeneration = {
  id: 'talent.wound-regeneration',
  group: 'radiant.core',
  match: matchFor('talent.wound-regeneration'),
  defaultMode: 'prompt',
  hooks: {
    useItem(ctx) {
      if (ctx.item?.system?.id !== matchFor('action.regenerate').id || ctx.item?.actor?.uuid !== ctx.actor.uuid) return;
      if (healableInjuries(ctx.actor).length === 0) return;
      void ctx.prompt({
        title: t('SARGAS_CA.Talents.WoundRegeneration.Title', { name: ctx.actor.name }),
        summary: t('SARGAS_CA.Talents.WoundRegeneration.Summary', WOUND_COST),
        handler: 'talent.wound-regeneration.heal',
        data: { use: useRecord(ctx.item, ctx.options) },
      });
    },
  },
};
