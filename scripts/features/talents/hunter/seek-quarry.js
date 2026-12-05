// @ts-check
/**
 * Seek Quarry (Hunter key talent, Handbook p. 91).
 *
 * - Using the talent with a token targeted offers to make that character the quarry (an actor marker, core/quarry.js). A
 *   header button on the sheet does the same without the action, and ends the pursuit. `api.quarry.get(actor)` reads it.
 * - While the quarry is among the roller's targets, the Hunter has advantage on attacks, Gain Advantage and the skill tests
 *   that find or study a creature (Perception, Survival, Insight, Deduction).
 *
 * The quarry's own talents (Tagging Shot, Cold Eyes, Shadowing, Hunter's Edge, Pack Hunting) read the same marker.
 */
import { clearQuarry, getQuarry, setQuarry } from '../../../core/quarry.js';
import { registerPromptHandler } from '../../../core/prompt.js';
import { matchFor } from '../../../data/handbook-ids.js';
import { quarryAdvantage } from '../../../rules/hunter.js';
import { t, targetedActors } from '../shared.js';

/** The `system.id` of the talent and its action. */
export const SEEK_QUARRY_ID = matchFor('talent.seek-quarry').id;

/**
 * Prompt handler of `talent.seek-quarry.set` (shared by the talents that make a target the quarry): the target becomes the
 * quarry; Undo brings the earlier one back.
 */
export const setQuarryHandler = {
  async apply({ actor, data }) {
    const target = await fromUuid(data.targetUuid);
    if (!target) throw new Error('the target is gone');
    const previous = getQuarry(actor);
    if (!(await setQuarry(actor, target))) throw new Error('could not set the quarry');
    return { previousUuid: previous?.uuid ?? null };
  },
  async undo({ actor, undoData }) {
    const previous = undoData?.previousUuid ? await fromUuid(undoData.previousUuid) : null;
    if (previous) await setQuarry(actor, previous);
    else await clearQuarry(actor);
  },
};

registerPromptHandler('talent.seek-quarry.set', setQuarryHandler);

/** @type {import('../../../rules/feature-descriptor.js').FeatureDescriptor} */
export const seekQuarry = {
  id: 'talent.seek-quarry',
  group: 'talents.hunter',
  match: matchFor('talent.seek-quarry'),
  defaultMode: 'auto',
  rollMods(ctx) {
    const quarry = getQuarry(ctx.actor);
    const test = { isAttack: ctx.isAttack, itemId: ctx.item?.system?.id, skillId: ctx.skillId };
    const targets = (ctx.targets ?? []).map((/** @type {any} */ target) => target?.uuid);
    return quarryAdvantage(test, targets, quarry?.uuid) ? { advantage: true, label: t('SARGAS_CA.Talents.SeekQuarry.RollLabel') } : null;
  },
  hooks: {
    useItem(ctx) {
      if (ctx.item?.system?.id !== SEEK_QUARRY_ID) return;
      const [target] = targetedActors().filter((actor) => actor.uuid !== ctx.actor.uuid);
      if (!target) {
        ui.notifications.info(t('SARGAS_CA.Talents.SeekQuarry.NeedTarget'));
        return;
      }
      void ctx.prompt({
        title: t('SARGAS_CA.Talents.SeekQuarry.Title', { name: ctx.actor.name }),
        summary: t('SARGAS_CA.Talents.SeekQuarry.Summary', { target: target.name }),
        handler: 'talent.seek-quarry.set',
        data: { targetUuid: target.uuid },
      });
    },
  },
};
