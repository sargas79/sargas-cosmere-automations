// @ts-check
/**
 * Cohesive Teamwork (Stoneward, Handbook p. 178). The four Ideals and the shared bond talents (Invested, Deepened Bond, Take Squire,
 * Wound Regeneration) are handled by features/radiant/core; Third Ideal and Fourth Ideal are manual (see the README).
 *
 * - After a Gain Advantage test made with Investiture left (passed or not), a prompt asks which ally gets a one-shot advantage on their
 *   next test against that target (the actor marker `cohesive-teamwork`, read by the always-on feature `radiant.cohesive-teamwork-ally`)
 *   and keeps the Stoneward from being knocked Prone through their next turn (the marker `cohesive-hold`).
 * - While that hold lasts, a Prone that lands on the Stoneward is lifted again once the table confirms they stand on stone. Being moved
 *   against their will is only mentioned in the prompt.
 */
import { alliesOf } from '../../../core/allies.js';
import { removeCondition } from '../../../core/conditions.js';
import { askChoice, askConfirm } from '../../../core/dialogs.js';
import { currentInvestiture } from '../../../core/investiture.js';
import { clearMarker, hasMarker, setMarker } from '../../../core/markers.js';
import { registerPromptHandler } from '../../../core/prompt.js';
import { postActorNote } from '../../../core/stances.js';
import { nextTurnEndExpiry } from '../../../core/timing.js';
import { matchFor } from '../../../data/handbook-ids.js';
import { GAIN_ADVANTAGE_IDS, hasItemId } from '../../../rules/envoy.js';
import { HOLD_MARKER, TEAMWORK_MARKER, teamworkApplies } from '../../../rules/stoneward.js';
import { firstTime } from '../../../rules/stances.js';
import { t } from '../../talents/shared.js';

/** Results already answered. @type {Set<string>} */
const answered = new Set();

/** Prompt handler of `talent.cohesive-teamwork.rally`. */
export const teamworkHandler = {
  async apply({ actor, data }) {
    const target = await fromUuid(data.targetUuid);
    if (!target) throw new Error('the target is gone');
    /** @type {{ allyUuid: string | null, held: boolean }} */
    const done = { allyUuid: null, held: false };
    const near = alliesOf(actor);
    if (near.length === 0) {
      ui.notifications.info(t('SARGAS_CA.Talents.CohesiveTeamwork.NoOne'));
    } else {
      const choice = await askChoice({
        title: t('SARGAS_CA.Talents.CohesiveTeamwork.PickTitle'),
        label: t('SARGAS_CA.Talents.CohesiveTeamwork.PickLabel', { target: target.name }),
        options: near.map((ally) => ({ value: ally.uuid, label: ally.name })),
      });
      const ally = choice ? near.find((candidate) => candidate.uuid === choice) : null;
      if (ally) {
        if (!(await setMarker(ally, TEAMWORK_MARKER, target, { scope: 'scene' }))) throw new Error('could not mark the ally');
        done.allyUuid = ally.uuid;
      }
    }
    const expires = nextTurnEndExpiry(actor);
    done.held = await setMarker(actor, HOLD_MARKER, actor, expires ? { scope: 'duration', expires } : { scope: 'scene' });
    return done;
  },
  async undo({ actor, data, undoData }) {
    const ally = undoData?.allyUuid ? await fromUuid(undoData.allyUuid) : null;
    const target = await fromUuid(data.targetUuid);
    if (ally && target) await clearMarker(ally, TEAMWORK_MARKER, target);
    if (undoData?.held) await clearMarker(actor, HOLD_MARKER, actor);
  },
};

registerPromptHandler('talent.cohesive-teamwork.rally', teamworkHandler);

/**
 * Lifts Prone from a Stoneward whose hold lasts, once the table confirms they stand on stone. Exported for the tests.
 * @param {any} actor
 * @returns {Promise<boolean>} Whether Prone was lifted.
 */
export async function holdFooting(actor) {
  if (!hasMarker(actor, HOLD_MARKER, actor)) return false;
  const onStone = await askConfirm({ title: t('SARGAS_CA.Talents.CohesiveTeamwork.StoneTitle'), text: t('SARGAS_CA.Talents.CohesiveTeamwork.StoneText', { name: actor.name }) });
  if (!onStone || (await removeCondition(actor, 'prone')) === 0) return false;
  await postActorNote(actor, t('SARGAS_CA.Talents.CohesiveTeamwork.Note', { name: actor.name }));
  return true;
}

/** @type {import('../../../rules/feature-descriptor.js').FeatureDescriptor} */
export const cohesiveTeamwork = {
  id: 'talent.cohesive-teamwork',
  group: 'radiant.stoneward',
  match: matchFor('talent.cohesive-teamwork'),
  defaultMode: 'prompt',
  hooks: {
    testResolved(ctx) {
      if (!hasItemId(ctx.item, GAIN_ADVANTAGE_IDS) || !ctx.target?.uuid) return;
      if (!teamworkApplies({ investiture: currentInvestiture(ctx.actor), outcome: ctx.outcome })) return;
      if (!firstTime(answered, { messageId: ctx.message?.id, targetUuid: ctx.target.uuid, stanceId: 'cohesive-teamwork' })) return;
      void ctx.prompt({
        title: t('SARGAS_CA.Talents.CohesiveTeamwork.Title', { name: ctx.actor.name, target: ctx.target.name }),
        summary: t('SARGAS_CA.Talents.CohesiveTeamwork.Summary', { target: ctx.target.name }),
        handler: 'talent.cohesive-teamwork.rally',
        data: { targetUuid: ctx.target.uuid },
      });
    },
    statusApplied(ctx) {
      if (ctx.status === 'prone') void holdFooting(ctx.actor);
    },
  },
};

/**
 * The marked ally's side of Cohesive Teamwork. It applies to every character (the ally owns no talent): advantage on a test against a
 * marked target, and the marker is spent by the first test that is resolved against that target.
 * @type {import('../../../rules/feature-descriptor.js').FeatureDescriptor}
 */
export const cohesiveTeamworkAlly = {
  id: 'radiant.cohesive-teamwork-ally',
  group: 'radiant.stoneward',
  defaultMode: 'auto',
  rollMods: (ctx) => ((ctx.targets ?? []).some((/** @type {any} */ target) => hasMarker(ctx.actor, TEAMWORK_MARKER, target)) ? { advantage: true, label: t('SARGAS_CA.Talents.CohesiveTeamwork.RollLabel') } : null),
  hooks: {
    attackResolved: (ctx) => spend(ctx),
    testResolved: (ctx) => spend(ctx),
  },
};

/** @param {any} ctx */
function spend(ctx) {
  if (ctx.target && hasMarker(ctx.actor, TEAMWORK_MARKER, ctx.target)) void clearMarker(ctx.actor, TEAMWORK_MARKER, ctx.target);
}
