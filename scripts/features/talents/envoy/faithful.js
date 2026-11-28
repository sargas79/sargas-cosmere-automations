// @ts-check
/**
 * Faithful specialty talents (Handbook pp. 86-88) that the module automates.
 *
 * - Applied Motivation: when one of the module's features makes another character recover focus because of the Envoy,
 *   half the Envoy's Lore ranks (rounded up) are added (core/focus.js `giveFocus`).
 * - Composed: maximum focus (and current focus when it rises) +tier, a managed effect that follows tier changes.
 * - Customary Garb: Physical and Spiritual defense +2 while wearing Presentable armor or with the "suits their station"
 *   outfit toggle on (core/outfit.js).
 * - Devoted Presence: a Rousing Presence rider, 1 focus per target to lift Prone, Slowed, Stunned and Surprised.
 * - Stalwart Presence: a Rousing Presence rider, 1 focus per target for +2 to a chosen defense through the next round.
 * - Galvanize: on use, rolls the targeted ally's recovery die and restores that much focus.
 * - Inspired Zeal: when an ally uses Determined, offers the Envoy to pick other allies (up to Discipline ranks) who recover 1 focus.
 * - Sage Counsel: when the Envoy uses Aid on an ally, offers Rousing Presence on that ally for 1 focus.
 *
 * Collected and High Society Contacts are shared with the Agent path; Composed and Customary Garb are shared with other paths.
 */
import { applyEffect } from '../../../core/effects.js';
import { askChoice, askPick } from '../../../core/dialogs.js';
import { alliesOf } from '../../../core/allies.js';
import { removeCondition } from '../../../core/conditions.js';
import { giveFocus, refundFocus, registerFocusBonus, spendFocus } from '../../../core/focus.js';
import { isAppropriatelyDressed } from '../../../core/outfit.js';
import { registerPromptHandler } from '../../../core/prompt.js';
import { rollRecoveryDie } from '../../../core/recovery.js';
import { run as relayRun } from '../../../core/relay.js';
import { nextRoundEndExpiry } from '../../../core/timing.js';
import { matchFor } from '../../../data/handbook-ids.js';
import { add } from '../../../rules/effect-changes.js';
import { DEFENSE_GROUPS, FOCUS_COST, STALWART_BONUS, appliedMotivationBonus, devotedTargets, hasItemId, zealCandidates } from '../../../rules/envoy.js';
import { PATHS } from '../../../rules/paths.js';
import { firstTime } from '../../../rules/stances.js';
import { dropProvidedChanges, hasActiveTalent, t } from '../shared.js';
import { skillRank, targetedActors } from './common.js';
import { offerRousing } from './rousing-presence.js';

/** Determined uses already answered, by message and Envoy. @type {Set<string>} */
const answered = new Set();

/** @param {string[]} uuids @returns {Promise<any[]>} */
async function resolve(uuids) {
  const found = [];
  for (const uuid of uuids) {
    const actor = await fromUuid(uuid);
    if (actor) found.push(actor);
  }
  return found;
}

/* --- Applied Motivation --- */

registerFocusBonus(({ source }) => (hasActiveTalent(source, 'talent.applied-motivation') ? appliedMotivationBonus(skillRank(source, 'lor')) : 0));

/** @type {import('../../../rules/feature-descriptor.js').FeatureDescriptor} */
export const appliedMotivation = {
  id: 'talent.applied-motivation',
  group: 'talents.envoy',
  match: matchFor('talent.applied-motivation'),
  defaultMode: 'auto',
};

/* --- Composed --- */

/** @type {import('../../../rules/feature-descriptor.js').FeatureDescriptor} */
export const composed = {
  id: 'talent.composed',
  group: 'talents.envoy',
  match: matchFor('talent.composed'),
  defaultMode: 'auto',
  effects(ctx) {
    const tier = Math.floor(Number(ctx.actor?.system?.tier));
    if (!(tier > 0)) return [];
    return dropProvidedChanges(ctx, [{ key: 'max-focus', name: t('SARGAS_CA.Talents.Composed.EffectName'), changes: [add(PATHS.resourceMaxBonus('foc'), tier)] }]);
  },
};

/* --- Customary Garb --- */

/** @type {import('../../../rules/feature-descriptor.js').FeatureDescriptor} */
export const customaryGarb = {
  id: 'talent.customary-garb',
  group: 'talents.envoy',
  match: matchFor('talent.customary-garb'),
  defaultMode: 'auto',
  effects(ctx) {
    if (!isAppropriatelyDressed(ctx.actor)) return [];
    return dropProvidedChanges(ctx, [{ key: 'defense', name: t('SARGAS_CA.Talents.CustomaryGarb.EffectName'), changes: [add(PATHS.defenseBonus('phy'), 2), add(PATHS.defenseBonus('spi'), 2)] }]);
  },
};

/* --- Devoted Presence --- */

/** Prompt handler of `talent.devoted-presence.lift`. */
export const devotedHandler = {
  async apply({ actor, data }) {
    const targets = await resolve(data.targetUuids);
    const plan = devotedTargets(targets.map((target) => ({ uuid: target.uuid, statuses: target.statuses ?? [] })));
    if (plan.length === 0) return { cost: 0 };
    const cost = plan.length * FOCUS_COST;
    if (!(await spendFocus(actor, cost))) throw new Error(t('SARGAS_CA.Talents.DevotedPresence.NoFocus', { cost }));
    for (const { uuid, conditions } of plan) {
      const target = targets.find((candidate) => candidate.uuid === uuid);
      for (const status of conditions) await removeCondition(target, status);
    }
    return { cost };
  },
};

registerPromptHandler('talent.devoted-presence.lift', devotedHandler);

/** @type {import('../../../rules/feature-descriptor.js').FeatureDescriptor} */
export const devotedPresence = {
  id: 'talent.devoted-presence',
  group: 'talents.envoy',
  match: matchFor('talent.devoted-presence'),
  defaultMode: 'prompt',
  hooks: {
    rousingPresence(ctx) {
      const plan = devotedTargets((ctx.targets ?? []).map((/** @type {any} */ target) => ({ uuid: target.uuid, statuses: target.statuses ?? [] })));
      if (plan.length === 0) return;
      void ctx.prompt({
        title: t('SARGAS_CA.Talents.DevotedPresence.Title', { name: ctx.actor.name }),
        summary: t('SARGAS_CA.Talents.DevotedPresence.Summary', { targets: plan.map(({ uuid }) => ctx.targets.find((/** @type {any} */ a) => a.uuid === uuid)?.name).join(', '), cost: plan.length * FOCUS_COST }),
        handler: 'talent.devoted-presence.lift',
        data: { targetUuids: plan.map(({ uuid }) => uuid) },
      });
    },
  },
};

/* --- Stalwart Presence --- */

/** Prompt handler of `talent.stalwart-presence.bolster`. */
export const stalwartHandler = {
  async apply({ actor, data }) {
    const targets = await resolve(data.targetUuids);
    if (targets.length === 0) throw new Error('the targets are gone');
    const expires = nextRoundEndExpiry(targets[0]);
    if (!expires) {
      ui.notifications.info(t('SARGAS_CA.Talents.StalwartPresence.NeedsCombat'));
      return {};
    }
    const group = await askChoice({
      title: t('SARGAS_CA.Talents.StalwartPresence.ChoiceTitle'),
      label: t('SARGAS_CA.Talents.StalwartPresence.ChoiceLabel'),
      options: DEFENSE_GROUPS.map((value) => ({ value, label: t(`SARGAS_CA.Talents.StalwartPresence.Defense.${value}`) })),
    });
    if (!group) throw new Error(t('SARGAS_CA.Talents.StalwartPresence.Cancelled'));
    const cost = targets.length * FOCUS_COST;
    if (!(await spendFocus(actor, cost))) throw new Error(t('SARGAS_CA.Talents.StalwartPresence.NoFocus', { cost }));

    /** @type {Array<{ targetUuid: string, effectId: string }>} */
    const effects = [];
    for (const target of targets) {
      const result = await applyEffect(target, {
        feature: 'talent.stalwart-presence',
        origin: 'applied',
        key: `bolster-${foundry.utils.randomID(8)}`,
        name: t('SARGAS_CA.Talents.StalwartPresence.EffectName', { defense: t(`SARGAS_CA.Talents.StalwartPresence.Defense.${group}`), bonus: STALWART_BONUS }),
        changes: [add(PATHS.defenseBonus(group), STALWART_BONUS)],
        expires,
      });
      if (result.ok && result.id) effects.push({ targetUuid: target.uuid, effectId: result.id });
    }
    return { effects, cost };
  },
  async undo({ actor, undoData }) {
    for (const { targetUuid, effectId } of undoData?.effects ?? []) {
      const target = await fromUuid(targetUuid);
      const effect = target?.effects?.get(effectId);
      if (effect) await relayRun('deleteEffect', { effectUuid: effect.uuid });
    }
    if (undoData?.cost > 0) await refundFocus(actor, undoData.cost);
  },
};

registerPromptHandler('talent.stalwart-presence.bolster', stalwartHandler);

/** @type {import('../../../rules/feature-descriptor.js').FeatureDescriptor} */
export const stalwartPresence = {
  id: 'talent.stalwart-presence',
  group: 'talents.envoy',
  match: matchFor('talent.stalwart-presence'),
  defaultMode: 'prompt',
  hooks: {
    rousingPresence(ctx) {
      const targets = ctx.targets ?? [];
      if (targets.length === 0) return;
      void ctx.prompt({
        title: t('SARGAS_CA.Talents.StalwartPresence.Title', { name: ctx.actor.name }),
        summary: t('SARGAS_CA.Talents.StalwartPresence.Summary', { targets: targets.map((/** @type {any} */ a) => a.name).join(', '), cost: targets.length * FOCUS_COST, bonus: STALWART_BONUS }),
        handler: 'talent.stalwart-presence.bolster',
        data: { targetUuids: targets.map((/** @type {any} */ a) => a.uuid) },
      });
    },
  },
};

/* --- Galvanize --- */

const GALVANIZE_ID = matchFor('talent.galvanize').id;

/** Prompt handler of `talent.galvanize.recover`. */
export const galvanizeHandler = {
  async apply({ actor, data }) {
    let target = data.targetUuid ? await fromUuid(data.targetUuid) : null;
    if (!target) {
      const choice = await askChoice({
        title: t('SARGAS_CA.Talents.Galvanize.PickTitle'),
        label: t('SARGAS_CA.Talents.Galvanize.PickLabel'),
        options: alliesOf(actor).map((ally) => ({ value: ally.uuid, label: ally.name })),
      });
      target = choice ? await fromUuid(choice) : null;
    }
    if (!target) throw new Error(t('SARGAS_CA.Talents.Galvanize.NoTarget'));
    const rolled = await rollRecoveryDie(target, { flavor: t('SARGAS_CA.Talents.Galvanize.Flavor', { name: target.name, envoy: actor.name }) });
    if (!rolled) throw new Error(t('SARGAS_CA.Talents.Galvanize.NoDie', { name: target.name }));
    const { gained } = await giveFocus(target, rolled.total, { source: actor });
    ui.notifications.info(t('SARGAS_CA.Talents.Galvanize.Result', { name: target.name, gained }));
    return { gained };
  },
};

registerPromptHandler('talent.galvanize.recover', galvanizeHandler);

/** @type {import('../../../rules/feature-descriptor.js').FeatureDescriptor} */
export const galvanize = {
  id: 'talent.galvanize',
  group: 'talents.envoy',
  match: matchFor('talent.galvanize'),
  defaultMode: 'prompt',
  hooks: {
    useItem(ctx) {
      if (!hasItemId(ctx.item, [GALVANIZE_ID])) return;
      const [target] = targetedActors();
      void ctx.prompt({
        title: t('SARGAS_CA.Talents.Galvanize.Title', { name: ctx.actor.name }),
        summary: target ? t('SARGAS_CA.Talents.Galvanize.Summary', { target: target.name }) : t('SARGAS_CA.Talents.Galvanize.SummaryPick'),
        handler: 'talent.galvanize.recover',
        data: { targetUuid: target?.uuid ?? null },
      });
    },
  },
};

/* --- Inspired Zeal --- */

/** Prompt handler of `talent.inspired-zeal.share`. */
export const zealHandler = {
  async apply({ actor, data }) {
    const max = skillRank(actor, 'dis');
    const options = zealCandidates(alliesOf(actor), data.userUuid).map((ally) => ({ value: ally.uuid, label: ally.name }));
    if (max === 0 || options.length === 0) {
      ui.notifications.info(t('SARGAS_CA.Talents.InspiredZeal.NoOne'));
      return {};
    }
    const picked = await askPick({ title: t('SARGAS_CA.Talents.InspiredZeal.PickTitle'), label: t('SARGAS_CA.Talents.InspiredZeal.PickLabel'), options, max });
    if (!picked?.length) return {};
    for (const ally of await resolve(picked)) await giveFocus(ally, 1, { source: actor });
    return { count: picked.length };
  },
};

registerPromptHandler('talent.inspired-zeal.share', zealHandler);

/** @type {import('../../../rules/feature-descriptor.js').FeatureDescriptor} */
export const inspiredZeal = {
  id: 'talent.inspired-zeal',
  group: 'talents.envoy',
  match: matchFor('talent.inspired-zeal'),
  defaultMode: 'prompt',
  hooks: {
    determinedUsed(ctx) {
      if (!ctx.user || ctx.user.uuid === ctx.actor.uuid || !firstTime(answered, { messageId: ctx.message?.id, targetUuid: ctx.actor.uuid, stanceId: 'inspired-zeal' })) return;
      void ctx.prompt({
        title: t('SARGAS_CA.Talents.InspiredZeal.Title', { name: ctx.actor.name, ally: ctx.user.name }),
        summary: t('SARGAS_CA.Talents.InspiredZeal.Summary', { ally: ctx.user.name, max: skillRank(ctx.actor, 'dis') }),
        handler: 'talent.inspired-zeal.share',
        data: { userUuid: ctx.user.uuid },
      });
    },
  },
};

/* --- Sage Counsel --- */

/** `system.id` of the basic Aid action. */
const AID_IDS = Object.freeze(['aid']);

/** @type {import('../../../rules/feature-descriptor.js').FeatureDescriptor} */
export const sageCounsel = {
  id: 'talent.sage-counsel',
  group: 'talents.envoy',
  match: matchFor('talent.sage-counsel'),
  defaultMode: 'prompt',
  hooks: {
    useItem(ctx) {
      if (!hasItemId(ctx.item, AID_IDS)) return;
      const aided = targetedActors().filter((target) => target.uuid !== ctx.actor.uuid).slice(0, 1);
      if (aided.length === 0) return;
      offerRousing(ctx, { source: 'sage-counsel', focusCost: FOCUS_COST, targets: aided, title: t('SARGAS_CA.Talents.SageCounsel.Title', { name: ctx.actor.name, ally: aided[0].name }) });
    },
  },
};
