// @ts-check
/**
 * Artifabrian specialty talents (Handbook pp. 108-109) that the module automates.
 *
 * - Overwhelm With Detail: after the character's own cognitive or spiritual test (not Lore, not an attack) where the Lore
 *   modifier beats the one that was used, a card offers to swap it for 2 focus. The difference is added to the d20 total
 *   (a rider on the card, core/damage-riders.js), so the result is the one the Lore modifier would have given.
 *
 * Efficient Engineer, Experimental Tinkering, Fine Handiwork, Inventive Design, Overcharge and Prized Acquisition are manual
 * (see the README); Deep Study is part of Erudition (scholar/erudition.js).
 */
import { MODULE_ID } from '../../../constants.js';
import { addDamageRider, hasRider } from '../../../core/damage-riders.js';
import { currentFocus, refundFocus, spendFocus } from '../../../core/focus.js';
import { registerPromptHandler } from '../../../core/prompt.js';
import { run as relayRun } from '../../../core/relay.js';
import { matchFor } from '../../../data/handbook-ids.js';
import { canAfford } from '../../../rules/focus.js';
import { FOCUS, isOverwhelmTest, overwhelmBonus } from '../../../rules/scholar.js';
import { firstTime } from '../../../rules/stances.js';
import { t } from '../shared.js';
import { isMine, skillMod, testFacts } from './common.js';

const RIDER_ID = 'overwhelm-with-detail';

/** Cards already offered the swap. @type {Set<string>} */
const offered = new Set();

/** Prompt handler of `talent.overwhelm-with-detail.swap`: pays the focus and adds the difference to the roll. */
export const overwhelmHandler = {
  async apply({ actor, data }) {
    const message = await fromUuid(data.messageUuid);
    if (!message) throw new Error('the card is gone');
    if (hasRider(message, RIDER_ID)) return {};
    if (!(await spendFocus(actor, FOCUS.overwhelm))) throw new Error(t('SARGAS_CA.Talents.OverwhelmWithDetail.NoFocus', { name: actor.name, cost: FOCUS.overwhelm }));
    const result = await addDamageRider(message, { id: RIDER_ID, label: t('SARGAS_CA.Talents.OverwhelmWithDetail.Label'), amount: data.bonus, roll: 'd20' });
    if (!result.ok) {
      await refundFocus(actor, FOCUS.overwhelm);
      throw new Error(result.error ?? 'could not change the roll');
    }
    return { bonus: data.bonus };
  },
};

registerPromptHandler('talent.overwhelm-with-detail.swap', overwhelmHandler);

/** @type {import('../../../rules/feature-descriptor.js').FeatureDescriptor} */
export const overwhelmWithDetail = {
  id: 'talent.overwhelm-with-detail',
  group: 'talents.scholar',
  match: matchFor('talent.overwhelm-with-detail'),
  defaultMode: 'prompt',
  hooks: {
    renderChatMessage(ctx) {
      const message = ctx.message;
      if (!isMine(message) || message.getFlag?.(MODULE_ID, 'offered.overwhelm') || hasRider(message, RIDER_ID)) return;
      const facts = testFacts(message);
      if (!facts.isTest || !isOverwhelmTest(facts)) return;
      const bonus = overwhelmBonus({ loreMod: skillMod(ctx.actor, 'lor'), skillMod: skillMod(ctx.actor, facts.skillId) });
      if (bonus < 1 || !canAfford(currentFocus(ctx.actor), FOCUS.overwhelm)) return;
      if (!firstTime(offered, { messageId: message.id, targetUuid: '', stanceId: RIDER_ID })) return;
      void relayRun('setFlag', { uuid: message.uuid, scope: MODULE_ID, key: 'offered.overwhelm', value: true });
      void ctx.prompt({
        title: t('SARGAS_CA.Talents.OverwhelmWithDetail.Title', { name: ctx.actor.name }),
        summary: t('SARGAS_CA.Talents.OverwhelmWithDetail.Summary', { bonus, cost: FOCUS.overwhelm }),
        handler: 'talent.overwhelm-with-detail.swap',
        data: { messageUuid: message.uuid, bonus },
      });
    },
  },
};
