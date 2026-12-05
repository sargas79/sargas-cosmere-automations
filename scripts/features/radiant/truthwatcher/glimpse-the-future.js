// @ts-check
/**
 * Glimpse the Future (Truthwatcher, Handbook p. 188). When a d20 test card of the character is drawn and they have Investiture, a prompt
 * offers to spend N Investiture and reroll N of the card's dice (the d20 and the plot die) once per round. The new numbers replace the
 * old ones on the card (core/d20-pool.js `editD20`), and the attack outcome is read again. The Investiture comes off through
 * `chargeUnlessConsumed`; the action's own consumption is a different price, so it never counts against this one.
 */
import { MODULE_ID } from '../../../constants.js';
import { askNumber, askPick } from '../../../core/dialogs.js';
import { editD20 } from '../../../core/d20-pool.js';
import { chargeUnlessConsumed, currentInvestiture, refundInvestiture } from '../../../core/investiture.js';
import { registerPromptHandler } from '../../../core/prompt.js';
import { run as relayRun } from '../../../core/relay.js';
import { refundUse, spendUse, usesLeft } from '../../../core/uses.js';
import { matchFor } from '../../../data/handbook-ids.js';
import { EDITED_FLAG, editKey, isEdited } from '../../../rules/d20-pool.js';
import { firstTime } from '../../../rules/stances.js';
import { GLIMPSE_USE, rerollLimit, rerollable } from '../../../rules/truthwatcher.js';
import { d20Of, isMine, testFacts } from '../../talents/scholar/common.js';
import { t } from '../../talents/shared.js';

/** Cards already offered. @type {Set<string>} */
const offered = new Set();

/** The dice of a card that Glimpse could reroll. @param {any} message @returns {Array<'d20' | 'plot'>} */
export function cardDice(message) {
  const roll = d20Of(message);
  return rerollable({ d20: !!roll?.terms?.[0]?.results?.length, plot: !!roll?.terms?.some((/** @type {any} */ term) => term?.isPlotDie === true) });
}

/** Rolls a new face for each die. @param {Array<'d20' | 'plot'>} dice @returns {Promise<Array<{ die: 'd20' | 'plot', value: number }>>} */
async function rollFaces(dice) {
  const roll = await new Roll(dice.map((die) => (die === 'd20' ? '1d20' : '1d6')).join(' + ')).evaluate();
  // @ts-ignore the Dice So Nice module may or may not be there
  if (game.dice3d?.showForRoll) void game.dice3d.showForRoll(roll, game.user, true);
  return dice.map((die, index) => ({ die, value: Number(roll.dice[index]?.total) }));
}

/** Prompt handler of `talent.glimpse-the-future.reroll`. */
export const glimpseHandler = {
  async apply({ actor, data }) {
    const message = await fromUuid(data.messageUuid);
    if (!message) throw new Error('the card is gone');
    const dice = cardDice(message);
    const limit = rerollLimit(currentInvestiture(actor), dice.length);
    if (limit < 1) throw new Error(t('SARGAS_CA.Talents.GlimpseTheFuture.NoInvestiture', { name: actor.name }));
    const count = limit === 1 ? 1 : await askNumber({ title: t('SARGAS_CA.Talents.GlimpseTheFuture.CountTitle'), label: t('SARGAS_CA.Talents.GlimpseTheFuture.CountLabel', { max: limit }), value: 1, min: 1, max: limit });
    if (!count) throw new Error(t('SARGAS_CA.Talents.GlimpseTheFuture.Cancelled'));
    /** @type {Array<'d20' | 'plot'>} */
    let chosen = dice;
    if (count < dice.length) {
      const picked = await askPick({
        title: t('SARGAS_CA.Talents.GlimpseTheFuture.PickTitle'),
        label: t('SARGAS_CA.Talents.GlimpseTheFuture.PickLabel'),
        options: dice.map((die) => ({ value: die, label: t(die === 'd20' ? 'SARGAS_CA.Talents.GlimpseTheFuture.DieD20' : 'SARGAS_CA.Talents.GlimpseTheFuture.DiePlot') })),
        max: count,
        checked: dice.slice(0, count),
      });
      if (!picked) throw new Error(t('SARGAS_CA.Talents.GlimpseTheFuture.Cancelled'));
      chosen = /** @type {Array<'d20' | 'plot'>} */ ([...picked, ...dice.filter((die) => !picked.includes(die))].slice(0, count));
    }
    if (!(await spendUse(actor, GLIMPSE_USE, { scope: 'round' }))) throw new Error(t('SARGAS_CA.Talents.GlimpseTheFuture.UsedThisRound', { name: actor.name }));
    const paid = await chargeUnlessConsumed(actor, null, { consumedInvestiture: 0 }, count);
    if (!paid.ok) {
      await refundUse(actor, GLIMPSE_USE);
      throw new Error(t('SARGAS_CA.Talents.GlimpseTheFuture.NoInvestiture', { name: actor.name }));
    }
    const key = editKey(actor.uuid, 'glimpse');
    const result = await editD20(message, await rollFaces(chosen), { noteId: key, noteKey: 'SARGAS_CA.Talents.GlimpseTheFuture.Note', noteParams: { name: actor.name, count }, key });
    if (!result.ok) {
      await refundInvestiture(actor, paid.charged);
      await refundUse(actor, GLIMPSE_USE);
      throw new Error(result.error ?? 'the reroll failed');
    }
    return { charged: paid.charged, edits: result.edits ?? [], key };
  },
  async undo({ actor, data, undoData }) {
    const message = await fromUuid(data.messageUuid);
    if (message && undoData?.edits?.length) {
      await editD20(message, undoData.edits.map((/** @type {any} */ edit) => ({ die: edit.die, value: edit.from })), { noteId: undoData.key, noteKey: 'SARGAS_CA.Talents.GlimpseTheFuture.NoteUndone', noteParams: { name: actor.name } });
      await relayRun('setFlag', { uuid: message.uuid, scope: MODULE_ID, key: `${EDITED_FLAG}.${undoData.key}`, value: null });
      await relayRun('setFlag', { uuid: message.uuid, scope: MODULE_ID, key: `notes.${undoData.key}`, value: null });
    }
    if (undoData?.charged > 0) await refundInvestiture(actor, undoData.charged);
    await refundUse(actor, GLIMPSE_USE);
  },
};

registerPromptHandler('talent.glimpse-the-future.reroll', glimpseHandler);

/** @type {import('../../../rules/feature-descriptor.js').FeatureDescriptor} */
export const glimpseTheFuture = {
  id: 'talent.glimpse-the-future',
  group: 'radiant.truthwatcher',
  match: matchFor('talent.glimpse-the-future'),
  defaultMode: 'prompt',
  hooks: {
    renderChatMessage(ctx) {
      const message = ctx.message;
      if (!isMine(message) || !testFacts(message).isTest || currentInvestiture(ctx.actor) < 1) return;
      if (isEdited(message.getFlag?.(MODULE_ID, EDITED_FLAG), editKey(ctx.actor.uuid, 'glimpse')) || usesLeft(ctx.actor, GLIMPSE_USE, { scope: 'round' }) < 1) return;
      if (!firstTime(offered, { messageId: message.id, targetUuid: '', stanceId: 'glimpse-the-future' })) return;
      void ctx.prompt({
        title: t('SARGAS_CA.Talents.GlimpseTheFuture.Title', { name: ctx.actor.name }),
        summary: t('SARGAS_CA.Talents.GlimpseTheFuture.Summary'),
        handler: 'talent.glimpse-the-future.reroll',
        data: { messageUuid: message.uuid },
      });
    },
  },
};
