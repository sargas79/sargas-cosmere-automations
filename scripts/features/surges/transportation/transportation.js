// @ts-check
/**
 * Transportation talents (Handbook pp. 237-239) that the module automates. The surge action itself is rolled by the Handbook and
 * sargas-cosmere-infusion tracks any infusion it creates; Cognitive Farsight, Cognitive Vision, Elsecalling and Elsegate are manual
 * (see the README).
 *
 * - Realmic Evasion: a button on attack cards that hit the character (core/reaction-defense.js): 1 Investiture and a Transportation
 *   test against the attack's total decide a miss or a graze.
 * - Realmic Step: using the talent offers to pay 2 Investiture (1 over a large body of water), pick a spot within spren bond range and
 *   move the token there. With Shared Transportation it also asks how many extra passengers to pay for.
 * - Realmwalker: a Transportation test made by a Transportation talent gets a note on its card that it succeeds on its own. The roll
 *   itself is left as rolled.
 * - Shared Transportation: using the talent offers to pay 1 Investiture for each extra passenger.
 */
import { MODULE_ID } from '../../../constants.js';
import { askConfirm, askNumber } from '../../../core/dialogs.js';
import { chargeUnlessConsumed, currentInvestiture, refundInvestiture, useRecord } from '../../../core/investiture.js';
import { pickDestination } from '../../../core/placement.js';
import { registerPromptHandler } from '../../../core/prompt.js';
import { sprenBondRange } from '../../../core/surges.js';
import { matchFor } from '../../../data/handbook-ids.js';
import { PASSENGER_COST, isTalentTransportRoll, stepCost } from '../../../rules/transportation.js';
import { TRANSPORTATION } from '../../../rules/elsecaller.js';
import { hasActiveTalent } from '../../talents/shared.js';
import { isTalentItem, t } from '../../talents/warrior/common.js';

/* --- Realmic Evasion --- */

/** @type {import('../../../rules/feature-descriptor.js').FeatureDescriptor} */
export const realmicEvasion = {
  id: 'talent.trp.realmic-evasion',
  group: 'surges.transportation',
  match: matchFor('talent.trp.realmic-evasion'),
  defaultMode: 'prompt',
  hooks: {
    reactionDefense(ctx) {
      if (currentInvestiture(ctx.actor) < 1) return;
      ctx.offer({ id: 'realmic-evasion', label: t('SARGAS_CA.Talents.RealmicEvasion.Button'), icon: 'fa-solid fa-person-through-window', skill: TRANSPORTATION, cost: 1, allies: false });
    },
  },
};

/* --- Shared Transportation --- */

/**
 * Asks how many extra passengers come along and charges Investiture for them.
 * @param {any} actor
 * @param {any} use What the triggering use took (see `useRecord`).
 * @returns {Promise<{ passengers: number, charged: number }>} Nothing is charged when the answer is 0 or the dialog is closed.
 */
async function payPassengers(actor, use) {
  const have = currentInvestiture(actor);
  if (have < PASSENGER_COST) return { passengers: 0, charged: 0 };
  const passengers = await askNumber({ title: t('SARGAS_CA.Talents.SharedTransportation.AskTitle'), label: t('SARGAS_CA.Talents.SharedTransportation.AskLabel', { cost: PASSENGER_COST }), value: 1, min: 0, max: Math.floor(have / PASSENGER_COST) });
  if (!passengers) return { passengers: 0, charged: 0 };
  const paid = await chargeUnlessConsumed(actor, null, use, passengers * PASSENGER_COST);
  if (!paid.ok) throw new Error(t('SARGAS_CA.Talents.SharedTransportation.NoInvestiture', { name: actor.name, cost: passengers * PASSENGER_COST }));
  return { passengers, charged: paid.charged };
}

/** Prompt handler of `talent.trp.shared-transportation.pay`. */
export const sharedHandler = {
  async apply({ actor, data }) {
    const result = await payPassengers(actor, data?.use);
    if (!result.passengers) throw new Error(t('SARGAS_CA.Talents.SharedTransportation.Cancelled'));
    return result;
  },
  async undo({ actor, undoData }) {
    if (undoData?.charged > 0) await refundInvestiture(actor, undoData.charged);
  },
};

registerPromptHandler('talent.trp.shared-transportation.pay', sharedHandler);

/** @type {import('../../../rules/feature-descriptor.js').FeatureDescriptor} */
export const sharedTransportation = {
  id: 'talent.trp.shared-transportation',
  group: 'surges.transportation',
  match: matchFor('talent.trp.shared-transportation'),
  defaultMode: 'prompt',
  hooks: {
    useItem(ctx) {
      if (!isTalentItem(ctx.item, 'talent.trp.shared-transportation') || ctx.item?.actor?.uuid !== ctx.actor.uuid) return;
      void ctx.prompt({
        title: t('SARGAS_CA.Talents.SharedTransportation.Title', { name: ctx.actor.name }),
        summary: t('SARGAS_CA.Talents.SharedTransportation.Summary', { cost: PASSENGER_COST }),
        handler: 'talent.trp.shared-transportation.pay',
        data: { use: useRecord(ctx.item, ctx.options) },
      });
    },
  },
};

/* --- Realmic Step --- */

/** Prompt handler of `talent.trp.realmic-step.move`. */
export const stepHandler = {
  async apply({ actor, data }) {
    const token = actor.getActiveTokens?.()[0];
    if (!token) throw new Error(t('SARGAS_CA.Talents.RealmicStep.NoToken', { name: actor.name }));
    const overWater = await askConfirm({ title: t('SARGAS_CA.Talents.RealmicStep.WaterTitle'), text: t('SARGAS_CA.Talents.RealmicStep.WaterText') });
    const cost = stepCost(overWater);
    if (currentInvestiture(actor) < cost) throw new Error(t('SARGAS_CA.Talents.RealmicStep.NoInvestiture', { name: actor.name, cost }));
    const range = sprenBondRange(actor);
    const spot = await pickDestination(token, { range, hint: t('SARGAS_CA.Talents.RealmicStep.Hint', { range }) });
    if (!spot) throw new Error(t('SARGAS_CA.Talents.RealmicStep.Cancelled'));
    const paid = await chargeUnlessConsumed(actor, null, data?.use, cost);
    if (!paid.ok) throw new Error(t('SARGAS_CA.Talents.RealmicStep.NoInvestiture', { name: actor.name, cost }));
    const from = { x: token.document.x, y: token.document.y };
    try {
      await token.document.update({ x: spot.x, y: spot.y }, { animate: false });
    } catch (err) {
      await refundInvestiture(actor, paid.charged);
      throw err;
    }
    /** @type {{ passengers: number, charged: number }} */
    let extra = { passengers: 0, charged: 0 };
    if (hasActiveTalent(actor, 'talent.trp.shared-transportation')) {
      extra = await payPassengers(actor, { consumedInvestiture: 0 }).catch((/** @type {any} */ err) => {
        ui.notifications.warn(err?.message ?? String(err));
        return extra;
      });
    }
    return { tokenUuid: token.document.uuid, from, charged: paid.charged + extra.charged, passengers: extra.passengers };
  },
  async undo({ actor, undoData }) {
    const token = undoData?.tokenUuid ? await fromUuid(undoData.tokenUuid) : null;
    if (token && undoData.from) await token.update({ x: undoData.from.x, y: undoData.from.y }, { animate: false });
    if (undoData?.charged > 0) await refundInvestiture(actor, undoData.charged);
  },
};

registerPromptHandler('talent.trp.realmic-step.move', stepHandler);

/** @type {import('../../../rules/feature-descriptor.js').FeatureDescriptor} */
export const realmicStep = {
  id: 'talent.trp.realmic-step',
  group: 'surges.transportation',
  match: matchFor('talent.trp.realmic-step'),
  defaultMode: 'prompt',
  hooks: {
    useItem(ctx) {
      if (!isTalentItem(ctx.item, 'talent.trp.realmic-step') || ctx.item?.actor?.uuid !== ctx.actor.uuid) return;
      void ctx.prompt({
        title: t('SARGAS_CA.Talents.RealmicStep.Title', { name: ctx.actor.name }),
        summary: t('SARGAS_CA.Talents.RealmicStep.Summary'),
        handler: 'talent.trp.realmic-step.move',
        data: { use: useRecord(ctx.item, ctx.options) },
      });
    },
  },
};

/* --- Realmwalker --- */

/**
 * Notes on a Transportation talent's d20 roll that it succeeds by itself. Exported for the tests.
 * @param {any} roll
 * @param {any} item
 * @param {any} config
 * @returns {boolean} Whether the note was added.
 */
export function noteRealmwalker(roll, item, config) {
  const skillId = config?.data?.skill?.id ?? roll?.data?.skill?.id ?? null;
  if (roll?.terms?.[0]?.faces !== 20 || !isTalentTransportRoll({ itemType: item?.type, power: item?.system?.power, skillId })) return false;
  roll.options ??= {};
  const mine = (roll.options[MODULE_ID] ??= {});
  const notes = (mine.notes ??= []);
  if (notes.some((/** @type {any} */ note) => note.featureId === 'talent.trp.realmwalker')) return false;
  notes.push({ featureId: 'talent.trp.realmwalker', label: t('SARGAS_CA.Talents.Realmwalker.Note'), effects: [] });
  return true;
}

/** @type {import('../../../rules/feature-descriptor.js').FeatureDescriptor} */
export const realmwalker = {
  id: 'talent.trp.realmwalker',
  group: 'surges.transportation',
  match: matchFor('talent.trp.realmwalker'),
  defaultMode: 'auto',
  hooks: {
    itemRolled(ctx) {
      if (ctx.roll?.options) noteRealmwalker(ctx.roll, ctx.item, ctx.config);
    },
  },
};
