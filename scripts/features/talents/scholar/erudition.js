// @ts-check
/**
 * Scholar key talent Erudition and the talents that widen it (Handbook pp. 107-113).
 *
 * The system ships the Erudition dialog and stores the picks itself (core/erudition.js has the details). The module adds:
 *
 * - Erudition: after a long rest, offers to reopen the dialog so the picks can be reassigned (the library is the table's call).
 *   It also keeps the pick limits in step with the talents below whenever an item is added or removed.
 * - Deep Study: one more expertise and two more skills. Mind and Body: one more skill, physical skills allowed. Emotional
 *   Intelligence: one more skill, spiritual skills allowed. They have no code of their own; core/erudition.js reads whether
 *   they are on. (The weapon expertise of Mind and Body and the Diagnosis expertise of Emotional Intelligence are build choices.)
 * - Deep Contemplation: the system's dialog reassigns every pick, so a card after the dialog counts what changed and says when
 *   it is more than the talent allows.
 */
import { eruditionApi, snapshotPicks, currentPicks, syncSafely } from '../../../core/erudition.js';
import { registerPromptHandler } from '../../../core/prompt.js';
import { matchFor } from '../../../data/handbook-ids.js';
import { DEEP_CONTEMPLATION_LIMIT, changedPicks } from '../../../rules/scholar.js';
import { hasActiveTalent, t } from '../shared.js';

/**
 * The widening talents that apply to an actor, or null when it has no Erudition.
 * @param {any} actor
 */
export function eruditionOwned(actor) {
  if (!hasActiveTalent(actor, 'talent.erudition')) return null;
  return {
    deepStudy: hasActiveTalent(actor, 'talent.deep-study'),
    mindAndBody: hasActiveTalent(actor, 'talent.mind-and-body'),
    emotionalIntelligence: hasActiveTalent(actor, 'talent.emotional-intelligence'),
  };
}

/** @param {any} actor */
function resync(actor) {
  const owned = eruditionOwned(actor);
  if (owned) void syncSafely(actor, owned);
}

/** Prompt handler of `talent.erudition.reassign`: opens the system's Erudition dialog. */
export const reassignHandler = {
  async apply({ actor }) {
    const api = eruditionApi();
    if (!api) throw new Error(t('SARGAS_CA.Talents.Erudition.NoApi'));
    await api.choose(actor);
    return {};
  },
};

registerPromptHandler('talent.erudition.reassign', reassignHandler);

/** @type {import('../../../rules/feature-descriptor.js').FeatureDescriptor} */
export const erudition = {
  id: 'talent.erudition',
  group: 'talents.scholar',
  match: matchFor('talent.erudition'),
  defaultMode: 'prompt',
  hooks: {
    rest(ctx) {
      if (ctx.restType !== 'long') return;
      resync(ctx.actor);
      void ctx.prompt({
        title: t('SARGAS_CA.Talents.Erudition.Title', { name: ctx.actor.name }),
        summary: t('SARGAS_CA.Talents.Erudition.Summary'),
        handler: 'talent.erudition.reassign',
        data: {},
      });
    },
    itemAdded: (ctx) => resync(ctx.actor),
    itemRemoved: (ctx) => resync(ctx.actor),
  },
};

/** @type {import('../../../rules/feature-descriptor.js').FeatureDescriptor} */
export const deepStudy = { id: 'talent.deep-study', group: 'talents.scholar', match: matchFor('talent.deep-study'), defaultMode: 'auto' };

/** @type {import('../../../rules/feature-descriptor.js').FeatureDescriptor} */
export const mindAndBody = { id: 'talent.mind-and-body', group: 'talents.scholar', match: matchFor('talent.mind-and-body'), defaultMode: 'auto' };

/** @type {import('../../../rules/feature-descriptor.js').FeatureDescriptor} */
export const emotionalIntelligence = { id: 'talent.emotional-intelligence', group: 'talents.scholar', match: matchFor('talent.emotional-intelligence'), defaultMode: 'auto' };

/** Prompt handler of `talent.deep-contemplation.check`: compares the picks with the ones the card saw at the start. */
export const contemplationHandler = {
  async apply({ actor, data }) {
    const changed = changedPicks(data.before, currentPicks(actor));
    if (changed > DEEP_CONTEMPLATION_LIMIT) throw new Error(t('SARGAS_CA.Talents.DeepContemplation.TooMany', { changed, limit: DEEP_CONTEMPLATION_LIMIT }));
    return { changed };
  },
};

registerPromptHandler('talent.deep-contemplation.check', contemplationHandler);

/** @type {import('../../../rules/feature-descriptor.js').FeatureDescriptor} */
export const deepContemplation = {
  id: 'talent.deep-contemplation',
  group: 'talents.scholar',
  match: matchFor('talent.deep-contemplation'),
  defaultMode: 'prompt',
  hooks: {
    useItem(ctx) {
      if (ctx.item?.system?.id !== matchFor('talent.deep-contemplation').id) return;
      void ctx.prompt({
        title: t('SARGAS_CA.Talents.DeepContemplation.Title', { name: ctx.actor.name }),
        summary: t('SARGAS_CA.Talents.DeepContemplation.Summary', { limit: DEEP_CONTEMPLATION_LIMIT }),
        handler: 'talent.deep-contemplation.check',
        data: { before: snapshotPicks(ctx.actor) },
      });
    },
  },
};
