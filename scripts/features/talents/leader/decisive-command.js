// @ts-check
/**
 * Decisive Command (Handbook p. 99), the Leader key talent, and the machinery the talents that build on it use.
 *
 * Using the talent offers a command die to an ally (core/command-die.js): the ally's next test card gets an *Add command die*
 * button. Targets are the user's targeted tokens that are allies within reach; with none, the player picks on Apply. Authority
 * doubles both the reach and the number of allies. The module hook `sargas-cosmere-automations.commandGiven`
 * `{ actor, targets, size, source }` then fires so Relentless March can offer its rider.
 *
 * `offerDecisive` is how every other route raises the same offer: Combat Coordination (after a Strike, free of the action's cost and
 * of focus when the Strike missed).
 */
import { MODULE_HOOKS } from '../../../constants.js';
import { alliesOf } from '../../../core/allies.js';
import { giveCommandDie, takeCommandDie } from '../../../core/command-die.js';
import { askPick } from '../../../core/dialogs.js';
import { refundFocus, spendFocus } from '../../../core/focus.js';
import { registerPromptHandler } from '../../../core/prompt.js';
import { matchFor } from '../../../data/handbook-ids.js';
import { planAllies } from '../../../rules/leader.js';
import { t } from '../shared.js';
import { factorOf, inCommand, rangeOf, targetedActors } from './common.js';

/** The `system.id` of the talent and its action. */
export const DECISIVE_COMMAND_ID = matchFor('talent.decisive-command').id;

/** @param {any} item */
export const isDecisiveItem = (item) => item?.system?.id === DECISIVE_COMMAND_ID;

/**
 * @typedef {Object} DecisiveData What the prompt card carries.
 * @property {string[]} targetUuids Allies that get a die; empty means the player picks on Apply.
 * @property {number} cost Focus paid on Apply.
 * @property {'use' | 'combat-coordination'} source How this Decisive Command came about.
 */

/**
 * Raises the offer of a Decisive Command for the actor of a feature context.
 * @param {any} ctx A feature handler context (`ctx.actor`, `ctx.prompt`).
 * @param {{ source: DecisiveData['source'], focusCost?: number, targets?: any[], title?: string }} options `targets`: the allies already known; with none the player picks on Apply.
 */
export function offerDecisive(ctx, { source, focusCost = 0, targets = [], title }) {
  const reachable = targets.filter((ally) => inCommand(ctx.actor, ally));
  const plan = planAllies({ requested: reachable.length, factor: factorOf(ctx.actor) });
  const chosen = reachable.slice(0, plan.count);
  if (targets.length > chosen.length) ui.notifications.info(t('SARGAS_CA.Talents.DecisiveCommand.Ignored', { count: targets.length - chosen.length, range: rangeOf(ctx.actor) }));
  void ctx.prompt({
    title: title ?? t('SARGAS_CA.Talents.DecisiveCommand.Title', { name: ctx.actor.name }),
    summary: chosen.length
      ? t('SARGAS_CA.Talents.DecisiveCommand.Summary', { targets: chosen.map((a) => a.name).join(', '), cost: focusCost })
      : t('SARGAS_CA.Talents.DecisiveCommand.SummaryPick', { cost: focusCost }),
    handler: 'talent.decisive-command.give',
    data: /** @type {DecisiveData} */ ({ targetUuids: chosen.map((a) => a.uuid), cost: focusCost, source }),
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

/** Prompt handler of `talent.decisive-command.give`. */
export const decisiveHandler = {
  async apply({ actor, data }) {
    /** @type {any[]} */
    let targets = await resolve(data.targetUuids ?? []);
    if (targets.length === 0) {
      const options = alliesOf(actor, { within: rangeOf(actor) }).map((ally) => ({ value: ally.uuid, label: ally.name }));
      if (options.length === 0) throw new Error(t('SARGAS_CA.Talents.DecisiveCommand.NoOne', { range: rangeOf(actor) }));
      const max = planAllies({ requested: options.length, factor: factorOf(actor) }).count;
      const picked = await askPick({ title: t('SARGAS_CA.Talents.DecisiveCommand.PickTitle'), label: t('SARGAS_CA.Talents.DecisiveCommand.PickLabel'), options, max: Math.max(1, max) });
      targets = await resolve(picked ?? []);
      if (targets.length === 0) throw new Error(t('SARGAS_CA.Talents.DecisiveCommand.NoTarget'));
    }
    const cost = Number(data.cost ?? 0);
    if (cost > 0 && !(await spendFocus(actor, cost))) throw new Error(t('SARGAS_CA.Talents.DecisiveCommand.NoFocus', { cost }));

    /** @type {string[]} */
    const given = [];
    let size = 0;
    for (const target of targets) {
      const result = await giveCommandDie(actor, target);
      size = result.size;
      if (!result.ok) {
        ui.notifications.warn(t('SARGAS_CA.Talents.DecisiveCommand.NotGiven', { name: target.name }));
        continue;
      }
      given.push(target.uuid);
    }
    if (given.length === 0) {
      if (cost > 0) await refundFocus(actor, cost);
      throw new Error(t('SARGAS_CA.Talents.DecisiveCommand.NoTarget'));
    }
    Hooks.callAll(MODULE_HOOKS.commandGiven, { actor, targets: targets.filter((target) => given.includes(target.uuid)), size, source: data.source });
    return { given, cost };
  },
  async undo({ actor, undoData }) {
    for (const uuid of undoData?.given ?? []) {
      const target = await fromUuid(uuid);
      if (target) await takeCommandDie(actor, target);
    }
    if (undoData?.cost > 0) await refundFocus(actor, undoData.cost);
  },
};

registerPromptHandler('talent.decisive-command.give', decisiveHandler);

/** @type {import('../../../rules/feature-descriptor.js').FeatureDescriptor} */
export const decisiveCommand = {
  id: 'talent.decisive-command',
  group: 'talents.leader',
  match: matchFor('talent.decisive-command'),
  defaultMode: 'auto',
  hooks: {
    useItem(ctx) {
      if (isDecisiveItem(ctx.item)) offerDecisive(ctx, { source: 'use', targets: targetedActors() });
    },
  },
};
