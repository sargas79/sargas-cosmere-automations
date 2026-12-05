// @ts-check
/**
 * Politico specialty talents (Handbook pp. 102-105) that the module automates.
 *
 * - Cutthroat Tactics: an ally may say they raised the stakes instead of rolling the Leader's command die (a button next to
 *   the die on a card with a plot die, core/command-die.js). If that plot die shows a complication, offers the Leader 1 focus
 *   (module hook `commandDieDeclined`).
 * - Shrewd Command: the Leader's command die grows a size and, on Deception, Insight and Leadership tests, 1 focus adds their
 *   own die (core/command-die.js draws the button).
 * - Tactical Ploy: after a hit with its Deception test against Cognitive defense, offers a chat note that the target loses a
 *   reaction and a one-shot marker: the target's next cognitive or spiritual test is at a disadvantage
 *   (`leader.tactical-ploy-disadvantage`, spent by that test).
 *
 * Well Dressed is shared with the Envoy path (talents/envoy/diplomat.js); Baleful is shared and manual. Grand Deception,
 * Rumormonger and Set at Odds are manual (see the README).
 */
import { MODULE_ID } from '../../../constants.js';
import { giveFocus } from '../../../core/focus.js';
import { clearMarker, markedTargets, setMarker } from '../../../core/markers.js';
import { registerPromptHandler } from '../../../core/prompt.js';
import { postActorNote } from '../../../core/stances.js';
import { matchFor } from '../../../data/handbook-ids.js';
import { notesInclude } from '../../../rules/envoy.js';
import { PLOYED_BY, isMindTest } from '../../../rules/leader.js';
import { firstTime } from '../../../rules/stances.js';
import { t } from '../shared.js';

/** Results already answered, by talent, message and target. @type {Set<string>} */
const answered = new Set();

/* --- Cutthroat Tactics --- */

/** Prompt handler of `talent.cutthroat-tactics.recover`. */
export const cutthroatHandler = {
  async apply({ actor }) {
    const { gained } = await giveFocus(actor, 1);
    return { gained };
  },
};

registerPromptHandler('talent.cutthroat-tactics.recover', cutthroatHandler);

/** @type {import('../../../rules/feature-descriptor.js').FeatureDescriptor} */
export const cutthroatTactics = {
  id: 'talent.cutthroat-tactics',
  group: 'talents.leader',
  match: matchFor('talent.cutthroat-tactics'),
  defaultMode: 'prompt',
  hooks: {
    commandDieDeclined(ctx) {
      if (!ctx.complication) return;
      void ctx.prompt({
        title: t('SARGAS_CA.Talents.CutthroatTactics.Title', { name: ctx.actor.name }),
        summary: t('SARGAS_CA.Talents.CutthroatTactics.Summary', { ally: ctx.ally?.name ?? '' }),
        handler: 'talent.cutthroat-tactics.recover',
        data: {},
      });
    },
  },
};

/* --- Shrewd Command --- */

/** @type {import('../../../rules/feature-descriptor.js').FeatureDescriptor} */
export const shrewdCommand = {
  id: 'talent.shrewd-command',
  group: 'talents.leader',
  match: matchFor('talent.shrewd-command'),
  defaultMode: 'prompt',
};

/* --- Tactical Ploy --- */

/** Prompt handler of `talent.tactical-ploy.land`. */
export const ployHandler = {
  async apply({ actor, data }) {
    const target = await fromUuid(data.targetUuid);
    if (!target) throw new Error('the target is gone');
    if (!(await setMarker(target, PLOYED_BY, actor, { scope: 'scene' }))) throw new Error('could not mark the target');
    await postActorNote(actor, t('SARGAS_CA.Talents.TacticalPloy.Note', { name: actor.name, target: target.name }));
    return {};
  },
  async undo({ actor, data }) {
    const target = await fromUuid(data.targetUuid);
    if (target) await clearMarker(target, PLOYED_BY, actor);
  },
};

registerPromptHandler('talent.tactical-ploy.land', ployHandler);

/** @type {import('../../../rules/feature-descriptor.js').FeatureDescriptor} */
export const tacticalPloy = {
  id: 'talent.tactical-ploy',
  group: 'talents.leader',
  match: matchFor('talent.tactical-ploy'),
  defaultMode: 'prompt',
  hooks: {
    attackResolved(ctx) {
      if (ctx.outcome !== 'hit' || ctx.item?.system?.id !== matchFor('talent.tactical-ploy').id) return;
      if (!firstTime(answered, { messageId: ctx.message?.id, targetUuid: ctx.target?.uuid, stanceId: 'tactical-ploy' })) return;
      void ctx.prompt({
        title: t('SARGAS_CA.Talents.TacticalPloy.Title', { name: ctx.actor.name, target: ctx.target?.name ?? '' }),
        summary: t('SARGAS_CA.Talents.TacticalPloy.Summary', { target: ctx.target?.name ?? '' }),
        handler: 'talent.tactical-ploy.land',
        data: { targetUuid: ctx.target?.uuid },
      });
    },
  },
};

const PLOY_FEATURE = 'leader.tactical-ploy-disadvantage';

/** Spends the marker when the roll carried the disadvantage. @param {any} ctx */
function spendPloy(ctx) {
  if (!notesInclude(ctx.roll?.options?.[MODULE_ID]?.notes, PLOY_FEATURE)) return;
  for (const leaderUuid of markedTargets(ctx.actor, PLOYED_BY)) void clearMarker(ctx.actor, PLOYED_BY, { uuid: leaderUuid });
}

/**
 * The target's side of Tactical Ploy. It applies to every character (the target owns no talent): one cognitive or spiritual test
 * at a disadvantage, and the marker is spent by that roll.
 * @type {import('../../../rules/feature-descriptor.js').FeatureDescriptor}
 */
export const tacticalPloyDisadvantage = {
  id: PLOY_FEATURE,
  group: 'talents.leader',
  defaultMode: 'auto',
  rollMods: (ctx) => (isMindTest(ctx.attributeId) && markedTargets(ctx.actor, PLOYED_BY).length > 0 ? { disadvantage: true, label: t('SARGAS_CA.Talents.TacticalPloy.RollLabel') } : null),
  hooks: { skillRolled: spendPloy, itemRolled: spendPloy },
};
