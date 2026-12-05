// @ts-check
/**
 * Singer form talents (Handbook pp. 31-37). A form is an action item; the system keeps the active one in the actor flag
 * `mode.singer-form` and switches on that form's own effects, so attribute, focus and deflect bonuses are not repeated here (core/forms.js).
 * Each feature below adds only what an effect cannot, and only while its form is the active one.
 *
 * - Forms of Finesse: Artform has advantage on Crafting tests, and on any other test when the roll dialog's entertaining switch is on.
 * - Forms of Resolve: Workform ignores Exhausted (core/condition-ignore.js). The Warform jump is manual.
 * - Forms of Wisdom: Mediationform makes Aid cost no focus. Scholarform's borrowed expertise and skill rank are manual.
 * - Forms of Destruction: after a hit with Unleash Lightning in Stormform, offers Disoriented through the target's next turn. The Direform grapple is manual.
 * - Forms of Expansion: Relayform ignores Slowed, and the roll dialog offers 1 focus for advantage on Agility, Stealth and Thievery tests.
 *   The Envoyform insight advantage is manual.
 * - Forms of Mystery: Nightform keeps a pool of two prerolled d20s (core/d20-pool.js) that replace an enemy's or ally's d20; Decayform's
 *   Decaying Touch blocks a character's next recovery (core/recovery-block.js).
 *
 * Change Form, Dullform and Mateform need no code (see the README).
 */
import { MODULE_ID } from '../../../constants.js';
import { poolHooks, poolValues, refillPool, registerD20Pool } from '../../../core/d20-pool.js';
import { applyCondition, removeCondition } from '../../../core/conditions.js';
import { askChoice } from '../../../core/dialogs.js';
import { currentFocus, refundFocus, spendFocus } from '../../../core/focus.js';
import { currentFormId, isFormActive } from '../../../core/forms.js';
import { chargeUnlessConsumed, currentInvestiture, refundInvestiture, useRecord } from '../../../core/investiture.js';
import { error } from '../../../core/log.js';
import { registerPromptHandler } from '../../../core/prompt.js';
import { blockRecovery, liftRecoveryBlock } from '../../../core/recovery-block.js';
import { matchFor } from '../../../data/handbook-ids.js';
import { notesInclude } from '../../../rules/envoy.js';
import { firstTime } from '../../../rules/stances.js';
import { NIGHT_POOL, NIGHT_SIZE, RELAY_COST, artformMod, relayMod } from '../../../rules/singer.js';
import { answerKey, isTalentItem } from '../../talents/warrior/common.js';
import { t, targetedActors } from '../../talents/shared.js';

/** Results already answered. @type {Set<string>} */
const answered = new Set();

/** The `system.id` of a form. @param {string} name Form key without the `form.` prefix. */
const formId = (name) => matchFor(`form.${name}`).id;

/* --- Forms of Finesse --- */

/** @type {import('../../../rules/feature-descriptor.js').FeatureDescriptor} */
export const formsOfFinesse = {
  id: 'talent.forms-of-finesse',
  group: 'ancestry.singer',
  match: matchFor('talent.forms-of-finesse'),
  defaultMode: 'auto',
  rollMods: (ctx) =>
    isFormActive(ctx.actor, formId('artform'))
      ? artformMod(ctx, { label: t('SARGAS_CA.Talents.FormsOfFinesse.RollLabel'), optionLabel: t('SARGAS_CA.Talents.FormsOfFinesse.Entertaining') })
      : null,
};

/* --- Forms of Resolve --- */

/** @type {import('../../../rules/feature-descriptor.js').FeatureDescriptor} */
export const formsOfResolve = {
  id: 'talent.forms-of-resolve',
  group: 'ancestry.singer',
  match: matchFor('talent.forms-of-resolve'),
  defaultMode: 'auto',
  ignoresConditions: (ctx) => (isFormActive(ctx.actor, formId('workform')) ? 'exhausted' : null),
};

/* --- Forms of Wisdom --- */

/** @type {import('../../../rules/feature-descriptor.js').FeatureDescriptor} */
export const formsOfWisdom = {
  id: 'talent.forms-of-wisdom',
  group: 'ancestry.singer',
  match: matchFor('talent.forms-of-wisdom'),
  defaultMode: 'auto',
  consumptionMods: (ctx) =>
    isFormActive(ctx.actor, formId('mediationform')) && ctx.item?.system?.id === matchFor('action.aid').id
      ? { resource: 'foc', delta: 0, set: 0, label: t('SARGAS_CA.Talents.FormsOfWisdom.CostLabel') }
      : null,
};

/* --- Forms of Destruction --- */

/** Prompt handler of `talent.forms-of-destruction.disorient`. */
export const lightningHandler = {
  async apply({ data }) {
    const target = await fromUuid(data.targetUuid);
    if (!target) throw new Error('the target is gone');
    const had = !!target.statuses?.has('disoriented');
    const result = await applyCondition(target, 'disoriented', { untilEndOfNextTurn: true });
    if (!result.ok) throw new Error(result.error ?? `could not disorient ${target.name}`);
    return { created: !had };
  },
  async undo({ data, undoData }) {
    const target = await fromUuid(data.targetUuid);
    if (target && undoData?.created) await removeCondition(target, 'disoriented');
  },
};

registerPromptHandler('talent.forms-of-destruction.disorient', lightningHandler);

/** @type {import('../../../rules/feature-descriptor.js').FeatureDescriptor} */
export const formsOfDestruction = {
  id: 'talent.forms-of-destruction',
  group: 'ancestry.singer',
  match: matchFor('talent.forms-of-destruction'),
  defaultMode: 'prompt',
  hooks: {
    attackResolved(ctx) {
      if (ctx.outcome !== 'hit' || !isTalentItem(ctx.item, 'action.unleash-lightning') || !isFormActive(ctx.actor, formId('stormform'))) return;
      if (!firstTime(answered, answerKey(ctx, 'unleash-lightning', true))) return;
      void ctx.prompt({
        title: t('SARGAS_CA.Talents.FormsOfDestruction.Title', { name: ctx.actor.name, target: ctx.target?.name ?? '' }),
        summary: t('SARGAS_CA.Talents.FormsOfDestruction.Summary', { target: ctx.target?.name ?? '' }),
        handler: 'talent.forms-of-destruction.disorient',
        data: { targetUuid: ctx.target?.uuid },
      });
    },
  },
};

/* --- Forms of Expansion --- */

/** Prompt handler of `talent.forms-of-expansion.focus`: the focus the advantage cost. */
export const relayFocusHandler = {
  async apply({ actor }) {
    if (!(await spendFocus(actor, RELAY_COST))) throw new Error(t('SARGAS_CA.Talents.FormsOfExpansion.NoFocus', { name: actor.name }));
    return { cost: RELAY_COST };
  },
  async undo({ actor, undoData }) {
    if (undoData?.cost > 0) await refundFocus(actor, undoData.cost);
  },
};

registerPromptHandler('talent.forms-of-expansion.focus', relayFocusHandler);

/** Charges the focus once a test rolled with Relayform's advantage. @param {any} ctx */
function chargeRelay(ctx) {
  if (!notesInclude(ctx.roll?.options?.[MODULE_ID]?.notes, 'talent.forms-of-expansion')) return;
  void ctx.prompt({
    title: t('SARGAS_CA.Talents.FormsOfExpansion.Title', { name: ctx.actor.name }),
    summary: t('SARGAS_CA.Talents.FormsOfExpansion.Summary', { cost: RELAY_COST }),
    handler: 'talent.forms-of-expansion.focus',
    data: {},
  });
}

/** @type {import('../../../rules/feature-descriptor.js').FeatureDescriptor} */
export const formsOfExpansion = {
  id: 'talent.forms-of-expansion',
  group: 'ancestry.singer',
  match: matchFor('talent.forms-of-expansion'),
  defaultMode: 'prompt',
  ignoresConditions: (ctx) => (isFormActive(ctx.actor, formId('relayform')) ? 'slowed' : null),
  rollMods: (ctx) =>
    isFormActive(ctx.actor, formId('relayform'))
      ? relayMod(ctx, currentFocus(ctx.actor), { label: t('SARGAS_CA.Talents.FormsOfExpansion.RollLabel'), optionLabel: t('SARGAS_CA.Talents.FormsOfExpansion.Option', { cost: RELAY_COST }) })
      : null,
  hooks: { skillRolled: chargeRelay, itemRolled: chargeRelay },
};

/* --- Forms of Mystery --- */

registerD20Pool({
  id: NIGHT_POOL,
  featureId: 'talent.forms-of-mystery',
  label: 'SARGAS_CA.Talents.FormsOfMystery.PoolLabel',
  size: () => NIGHT_SIZE,
  refill: 'long-rest',
  who: ['ally', 'enemy'],
  active: (actor) => isFormActive(actor, formId('nightform')),
});

/** Prompt handler of `talent.forms-of-mystery.touch`: pays and blocks the target's next recovery. */
export const touchHandler = {
  async apply({ actor, data }) {
    const target = await fromUuid(data.targetUuid);
    if (!target) throw new Error('the target is gone');
    const options = [];
    if (currentFocus(actor) >= 1) options.push({ value: 'foc', label: t('SARGAS_CA.Talents.FormsOfMystery.PayFocus') });
    if (currentInvestiture(actor) >= 1) options.push({ value: 'inv', label: t('SARGAS_CA.Talents.FormsOfMystery.PayInvestiture') });
    if (!options.length) throw new Error(t('SARGAS_CA.Talents.FormsOfMystery.NoResource', { name: actor.name }));
    const choice = options.length === 1 ? options[0].value : await askChoice({ title: t('SARGAS_CA.Talents.FormsOfMystery.PayTitle'), label: t('SARGAS_CA.Talents.FormsOfMystery.PayLabel'), options });
    if (!choice) throw new Error(t('SARGAS_CA.Talents.FormsOfMystery.Cancelled'));
    /** @type {{ resource: string, amount: number }} */
    let paid = { resource: choice, amount: 1 };
    if (choice === 'foc') {
      if (!(await spendFocus(actor, 1))) throw new Error(t('SARGAS_CA.Talents.FormsOfMystery.NoResource', { name: actor.name }));
    } else {
      const charged = await chargeUnlessConsumed(actor, null, data?.use, 1);
      if (!charged.ok) throw new Error(t('SARGAS_CA.Talents.FormsOfMystery.NoResource', { name: actor.name }));
      paid = { resource: 'inv', amount: charged.charged };
    }
    if (!(await blockRecovery(target, actor))) {
      await refundPayment(actor, paid);
      throw new Error(t('SARGAS_CA.Talents.FormsOfMystery.Failed'));
    }
    return { paid };
  },
  async undo({ actor, data, undoData }) {
    const target = await fromUuid(data.targetUuid);
    if (target) await liftRecoveryBlock(target, actor);
    if (undoData?.paid) await refundPayment(actor, undoData.paid);
  },
};

/** @param {any} actor @param {{ resource: string, amount: number }} paid */
async function refundPayment(actor, paid) {
  if (paid.amount <= 0) return;
  if (paid.resource === 'foc') await refundFocus(actor, paid.amount);
  else await refundInvestiture(actor, paid.amount);
}

registerPromptHandler('talent.forms-of-mystery.touch', touchHandler);

/** @type {import('../../../rules/feature-descriptor.js').FeatureDescriptor} */
export const formsOfMystery = {
  id: 'talent.forms-of-mystery',
  group: 'ancestry.singer',
  match: matchFor('talent.forms-of-mystery'),
  defaultMode: 'prompt',
  hooks: {
    ...poolHooks(NIGHT_POOL),
    // Taking the form with no numbers left rolls a new pair, since a long rest may have passed without the form.
    modeActivateItem(ctx) {
      if (ctx.item?.system?.id !== formId('nightform') || currentFormId(ctx.actor) !== formId('nightform') || poolValues(ctx.actor, NIGHT_POOL).length > 0) return;
      void refillPool(ctx.actor, NIGHT_POOL).catch((err) => error('Could not roll the Nightform d20s', err));
    },
    useItem(ctx) {
      if (!isTalentItem(ctx.item, 'action.decaying-touch') || ctx.item?.actor?.uuid !== ctx.actor.uuid || !isFormActive(ctx.actor, formId('decayform'))) return;
      const target = targetedActors().find((actor) => actor.uuid !== ctx.actor.uuid);
      if (!target) {
        ui.notifications.warn(t('SARGAS_CA.Talents.FormsOfMystery.NoTarget', { name: ctx.actor.name }));
        return;
      }
      void ctx.prompt({
        title: t('SARGAS_CA.Talents.FormsOfMystery.Title', { name: ctx.actor.name, target: target.name }),
        summary: t('SARGAS_CA.Talents.FormsOfMystery.Summary', { target: target.name }),
        handler: 'talent.forms-of-mystery.touch',
        data: { targetUuid: target.uuid, use: useRecord(ctx.item, ctx.options) },
      });
    },
  },
};
