// @ts-check
/**
 * Rousing Presence (Handbook p. 83), the Envoy key talent, and the machinery the talents that build on it use.
 *
 * Using the talent with an ally targeted offers Determined on each target through the end of the scene. The module hook
 * `sargas-cosmere-automations.rousingPresence` then fires with `{ actor, targets, condition, source }`, so Devoted Presence,
 * Stalwart Presence, Lessons in Patience and Rallying Shout can offer their riders (registry key `rousingPresence`).
 *
 * `offerRousing` is how every other route raises the same offer: Practical Demonstration (no action cost), Sound Advice and
 * Sage Counsel (1 focus). Targets are the user's targeted tokens; with none, the player picks allies when applying.
 * Extra targets beyond the first cost 1 focus each and need Practiced Oratory (up to Persuasion ranks).
 * Instill Confidence lets the player pick Focused instead of Determined.
 */
import { MODULE_HOOKS } from '../../../constants.js';
import { alliesOf } from '../../../core/allies.js';
import { applyCondition } from '../../../core/conditions.js';
import { askChoice, askPick } from '../../../core/dialogs.js';
import { refundFocus, spendFocus } from '../../../core/focus.js';
import { registerPromptHandler } from '../../../core/prompt.js';
import { run as relayRun } from '../../../core/relay.js';
import { matchFor } from '../../../data/handbook-ids.js';
import { planTargets } from '../../../rules/envoy.js';
import { hasActiveTalent, t } from '../shared.js';
import { extraTargetAllowance, targetedActors } from './common.js';

/** The `system.id` of the talent and its action. */
export const ROUSING_PRESENCE_ID = matchFor('talent.rousing-presence').id;

/** @param {any} item */
export const isRousingItem = (item) => item?.system?.id === ROUSING_PRESENCE_ID;

/**
 * @typedef {Object} RousingData What the prompt card carries.
 * @property {string[]} targetUuids Actors that get it; empty means the player picks on Apply.
 * @property {number} cost Focus paid on Apply (a trigger's own cost plus extra targets already chosen).
 * @property {'use' | 'practical-demonstration' | 'sound-advice' | 'sage-counsel'} source How this Rousing Presence came about.
 */

/**
 * Raises the offer of a Rousing Presence for the actor of a feature context.
 * @param {any} ctx A feature handler context (`ctx.actor`, `ctx.prompt`).
 * @param {{ source: RousingData['source'], focusCost?: number, targets?: any[], title?: string }} options `targets`: defaults to the user's targeted tokens.
 */
export function offerRousing(ctx, { source, focusCost = 0, targets = targetedActors(), title }) {
  const plan = planTargets({ requested: targets.length, extraAllowed: extraTargetAllowance(ctx.actor) });
  const chosen = targets.slice(0, plan.count);
  if (plan.ignored > 0) ui.notifications.info(t('SARGAS_CA.Talents.RousingPresence.Ignored', { count: plan.ignored }));
  const cost = focusCost + plan.extra;
  void ctx.prompt({
    title: title ?? t('SARGAS_CA.Talents.RousingPresence.Title', { name: ctx.actor.name }),
    summary: chosen.length
      ? t('SARGAS_CA.Talents.RousingPresence.Summary', { targets: chosen.map((a) => a.name).join(', '), cost })
      : t('SARGAS_CA.Talents.RousingPresence.SummaryPick', { cost }),
    handler: 'talent.rousing-presence.apply',
    data: /** @type {RousingData} */ ({ targetUuids: chosen.map((a) => a.uuid), cost, source }),
  });
}

/** @param {string[]} uuids @returns {Promise<any[]>} */
async function resolve(uuids) {
  const found = [];
  for (const uuid of uuids) {
    const actor = await fromUuid(uuid);
    if (actor) found.push(actor);
  }
  return found;
}

/** Prompt handler of `talent.rousing-presence.apply`. */
export const rousingHandler = {
  async apply({ actor, data }) {
    /** @type {any[]} */
    let targets = await resolve(data.targetUuids ?? []);
    let cost = Number(data.cost ?? 0);

    if (targets.length === 0) {
      const options = alliesOf(actor).map((ally) => ({ value: ally.uuid, label: ally.name }));
      const max = 1 + extraTargetAllowance(actor);
      const picked = await askPick({ title: t('SARGAS_CA.Talents.RousingPresence.PickTitle'), label: t('SARGAS_CA.Talents.RousingPresence.PickLabel'), options, max });
      targets = await resolve(picked ?? []);
      if (targets.length === 0) throw new Error(t('SARGAS_CA.Talents.RousingPresence.NoTarget'));
      cost += targets.length - 1;
    }

    let condition = 'determined';
    if (hasActiveTalent(actor, 'talent.instill-confidence')) {
      const options = [
        { value: 'determined', label: t('SARGAS_CA.Talents.RousingPresence.Determined') },
        { value: 'focused', label: t('SARGAS_CA.Talents.RousingPresence.Focused') },
      ];
      const choice = await askChoice({ title: t('SARGAS_CA.Talents.RousingPresence.ChoiceTitle'), label: t('SARGAS_CA.Talents.RousingPresence.ChoiceLabel'), options });
      if (!choice) throw new Error(t('SARGAS_CA.Talents.RousingPresence.Cancelled'));
      condition = choice;
    }

    if (cost > 0 && !(await spendFocus(actor, cost))) throw new Error(t('SARGAS_CA.Talents.RousingPresence.NoFocus', { cost }));

    /** @type {Array<{ targetUuid: string, effectId: string }>} */
    const effects = [];
    for (const target of targets) {
      const result = await applyCondition(target, condition, { untilSceneEnd: true });
      if (!result.ok) {
        ui.notifications.warn(t('SARGAS_CA.Talents.RousingPresence.NotApplied', { name: target.name }));
        continue;
      }
      if (result.id) effects.push({ targetUuid: target.uuid, effectId: result.id });
    }
    Hooks.callAll(MODULE_HOOKS.rousingPresence, { actor, targets, condition, source: data.source });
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

registerPromptHandler('talent.rousing-presence.apply', rousingHandler);

/** @type {import('../../../rules/feature-descriptor.js').FeatureDescriptor} */
export const rousingPresence = {
  id: 'talent.rousing-presence',
  group: 'talents.envoy',
  match: matchFor('talent.rousing-presence'),
  defaultMode: 'prompt',
  hooks: {
    useItem(ctx) {
      if (isRousingItem(ctx.item)) offerRousing(ctx, { source: 'use' });
    },
  },
};
