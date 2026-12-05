// @ts-check
/**
 * Searing Dust Storm (Dustbringer, Handbook pp. 140-141).
 *
 * sargas-cosmere-infusion does not track this cloud, so the module keeps a small marker of its own:
 * - Using the talent asks how much Investiture to spend (at least 1), pays it and marks the Dustbringer for that many rounds
 *   (until the scene ends outside a combat).
 * - While the mark lasts, a hit on a character who is an enemy of the marked Dustbringer offers a damage rider equal to the
 *   Dustbringer's Discipline ranks, once per round for each target. Which characters stand inside the cloud is not measured:
 *   the prompt asks, so the table decides.
 *
 * Third and Fourth Ideal are manual (README); the four Ideals themselves are in radiant/core/ideals.js.
 */
import { addDamageRider, hasRider } from '../../../core/damage-riders.js';
import { isAlly, sceneActors } from '../../../core/allies.js';
import { askNumber } from '../../../core/dialogs.js';
import { chargeUnlessConsumed, currentInvestiture, refundInvestiture, useRecord } from '../../../core/investiture.js';
import { clearMarker, hasMarker, setMarker } from '../../../core/markers.js';
import { registerPromptHandler } from '../../../core/prompt.js';
import { roundsExpiry } from '../../../core/timing.js';
import { refundUse, spendUse, usesLeft } from '../../../core/uses.js';
import { matchFor } from '../../../data/handbook-ids.js';
import { firstTime } from '../../../rules/stances.js';
import { answerKey, isTalentItem } from '../../talents/warrior/common.js';
import { hasActiveTalent, skillRank, t } from '../../talents/shared.js';

/** The marker kind the cloud leaves on its Dustbringer. */
export const DUST_STORM = 'dust-storm';

/** The use key that limits the bonus to one damage instance per round for each target. */
const USE_KEY = 'searing-dust-storm';

/** Results already answered. @type {Set<string>} */
const answered = new Set();

/** Prompt handler of `talent.searing-dust-storm.start`. */
export const startHandler = {
  async apply({ actor, data }) {
    const have = currentInvestiture(actor);
    if (have < 1) throw new Error(t('SARGAS_CA.Talents.SearingDustStorm.NoInvestiture', { name: actor.name }));
    const rounds = await askNumber({ title: t('SARGAS_CA.Talents.SearingDustStorm.AskTitle'), label: t('SARGAS_CA.Talents.SearingDustStorm.AskLabel'), value: 1, min: 1, max: have });
    if (rounds === null) throw new Error(t('SARGAS_CA.Talents.SearingDustStorm.Cancelled'));
    const paid = await chargeUnlessConsumed(actor, null, data?.use, rounds);
    if (!paid.ok) throw new Error(t('SARGAS_CA.Talents.SearingDustStorm.NoInvestiture', { name: actor.name }));
    const expires = roundsExpiry(actor, rounds);
    if (!(await setMarker(actor, DUST_STORM, actor, expires ? { scope: 'duration', expires } : { scope: 'scene' }))) {
      await refundInvestiture(actor, paid.charged);
      throw new Error(t('SARGAS_CA.Talents.SearingDustStorm.Failed'));
    }
    return { rounds, charged: paid.charged };
  },
  async undo({ actor, undoData }) {
    await clearMarker(actor, DUST_STORM, actor);
    if (undoData?.charged > 0) await refundInvestiture(actor, undoData.charged);
  },
};

registerPromptHandler('talent.searing-dust-storm.start', startHandler);

/** @type {import('../../../rules/feature-descriptor.js').FeatureDescriptor} */
export const searingDustStorm = {
  id: 'talent.searing-dust-storm',
  group: 'radiant.dustbringer',
  match: matchFor('talent.searing-dust-storm'),
  defaultMode: 'prompt',
  hooks: {
    useItem(ctx) {
      if (!isTalentItem(ctx.item, 'talent.searing-dust-storm') || ctx.item?.actor?.uuid !== ctx.actor.uuid) return;
      void ctx.prompt({
        title: t('SARGAS_CA.Talents.SearingDustStorm.Title', { name: ctx.actor.name }),
        summary: t('SARGAS_CA.Talents.SearingDustStorm.Summary'),
        handler: 'talent.searing-dust-storm.start',
        data: { use: useRecord(ctx.item, ctx.options) },
      });
    },
  },
};

/** Prompt handler of `talent.searing-dust-storm.add`. */
export const addHandler = {
  async apply({ actor, data }) {
    const message = await fromUuid(data.messageUuid);
    if (!message?.damageRolls?.length) throw new Error('the card has no damage');
    if (hasRider(message, 'searing-dust-storm')) return {};
    if (!(await spendUse(actor, USE_KEY))) {
      ui.notifications.info(t('SARGAS_CA.Talents.SearingDustStorm.Already', { name: actor.name }));
      return {};
    }
    const result = await addDamageRider(message, { id: 'searing-dust-storm', label: t('SARGAS_CA.Talents.SearingDustStorm.Label'), amount: data.amount });
    if (!result.ok) {
      await refundUse(actor, USE_KEY);
      throw new Error(result.error ?? 'could not add the damage');
    }
    return { spent: true };
  },
  async undo({ actor, undoData }) {
    if (undoData?.spent) await refundUse(actor, USE_KEY);
  },
};

registerPromptHandler('talent.searing-dust-storm.add', addHandler);

/**
 * The Dustbringers whose cloud is up and who are enemies of the character.
 * @param {any} target
 */
export function cloudOwnersAgainst(target) {
  return sceneActors().filter(
    (owner) => owner.uuid !== target.uuid && hasActiveTalent(owner, 'talent.searing-dust-storm') && hasMarker(owner, DUST_STORM, owner) && !isAlly(owner, target),
  );
}

/**
 * The enemy side of the cloud. It applies to every character (the target owns no talent): a hit on an enemy of a Dustbringer whose
 * cloud is up offers the Discipline ranks as extra damage, once per round.
 * @type {import('../../../rules/feature-descriptor.js').FeatureDescriptor}
 */
export const dustStormTarget = {
  id: 'radiant.searing-dust-storm-hit',
  group: 'radiant.dustbringer',
  defaultMode: 'prompt',
  hooks: {
    attackResolvedAsTarget(ctx) {
      if (ctx.outcome !== 'hit' || !ctx.message?.damageRolls?.length || hasRider(ctx.message, 'searing-dust-storm')) return;
      const owner = cloudOwnersAgainst(ctx.actor).find((candidate) => skillRank(candidate, 'dis') > 0);
      if (!owner || usesLeft(ctx.actor, USE_KEY) < 1 || !firstTime(answered, answerKey(ctx, 'searing-dust-storm'))) return;
      const amount = skillRank(owner, 'dis');
      void ctx.prompt({
        title: t('SARGAS_CA.Talents.SearingDustStorm.HitTitle', { name: ctx.actor.name }),
        summary: t('SARGAS_CA.Talents.SearingDustStorm.HitSummary', { owner: owner.name, amount }),
        handler: 'talent.searing-dust-storm.add',
        data: { messageUuid: ctx.message.uuid, amount },
      });
    },
  },
};
