// @ts-check
/**
 * Illumination talents (Handbook pp. 227-228) that the module automates. The surge action itself is rolled by the Handbook and
 * sargas-cosmere-infusion tracks any infusion it creates; Endless Illusions, Lingering Lightweavings, Multiplicative Lightweaving,
 * Physical Illusion and Stormlight Reclamation are infusion features (see the README). Disorienting Flash tests the Cognitive defense
 * and Painful Truth the Spiritual one (both are in the list of rules/attack-outcome.js). The Investiture each talent costs is taken by
 * the Handbook action's own consume dialog, so nothing is charged here.
 *
 * - Disorienting Flash: on a success against a target, offers Disoriented through their next turn.
 * - Distracting Illusion: using the talent marks the targeted character (or the user) until a miss or the end of the scene. While
 *   marked, their attackers roll with a disadvantage, and a graze on them is flagged on the card.
 * - Painful Truth: on a success against a target, offers Slowed through their next turn and notes the choice that turn opens with
 *   (pay focus equal to the user's Illumination ranks, or flee).
 * - Spiritual Illumination: using the talent offers Determined and Focused to the targeted ally through their next turn.
 */
import { addMessageNote } from '../../../core/chat-notes.js';
import { registerMissMarker } from '../../../core/attack-outcome.js';
import { applyCondition, removeCondition } from '../../../core/conditions.js';
import { clearMarker, hasMarker, setMarker } from '../../../core/markers.js';
import { registerPromptHandler } from '../../../core/prompt.js';
import { surgeRank } from '../../../core/surges.js';
import { matchFor } from '../../../data/handbook-ids.js';
import { firstTime } from '../../../rules/stances.js';
import { targetedActors } from '../../talents/shared.js';
import { answerKey, isTalentItem, t } from '../../talents/warrior/common.js';

/** The marker kind Distracting Illusion keeps on the character it protects (their own uuid is the target). */
export const ILLUSION_MARKER = 'distracting-illusion';

registerMissMarker(ILLUSION_MARKER);

/** Results already answered. @type {Set<string>} */
const answered = new Set();

/**
 * Applies conditions to a character until the end of their next turn and remembers which were new.
 * @param {any} target
 * @param {string[]} statuses
 * @returns {Promise<{ targetUuid: string, added: string[] }>}
 */
async function applyUntilNextTurnEnds(target, statuses) {
  /** @type {string[]} */
  const added = [];
  for (const status of statuses) {
    const had = !!target.statuses?.has(status);
    const result = await applyCondition(target, status, { untilEndOfNextTurn: true });
    if (!result.ok) {
      for (const done of added) await removeCondition(target, done);
      throw new Error(result.error ?? `could not apply ${status}`);
    }
    if (!had) added.push(status);
  }
  return { targetUuid: target.uuid, added };
}

/** @param {any} undoData */
async function undoConditions(undoData) {
  const target = undoData?.targetUuid ? await fromUuid(undoData.targetUuid) : null;
  if (target) for (const status of undoData.added ?? []) await removeCondition(target, status);
}

/* --- Disorienting Flash --- */

/** Prompt handler of `talent.ill.disorienting-flash.apply`. */
export const flashHandler = {
  async apply({ data }) {
    const target = await fromUuid(data.targetUuid);
    if (!target) throw new Error('the target is gone');
    return applyUntilNextTurnEnds(target, ['disoriented']);
  },
  undo: ({ undoData }) => undoConditions(undoData),
};

registerPromptHandler('talent.ill.disorienting-flash.apply', flashHandler);

/** @type {import('../../../rules/feature-descriptor.js').FeatureDescriptor} */
export const disorientingFlash = {
  id: 'talent.ill.disorienting-flash',
  group: 'surges.illumination',
  match: matchFor('talent.ill.disorienting-flash'),
  defaultMode: 'prompt',
  hooks: {
    testResolved(ctx) {
      if (ctx.outcome !== 'hit' || !isTalentItem(ctx.item, 'talent.ill.disorienting-flash') || !ctx.target?.uuid) return;
      if (!firstTime(answered, answerKey(ctx, 'disorienting-flash', true))) return;
      void ctx.prompt({
        title: t('SARGAS_CA.Talents.DisorientingFlash.Title', { name: ctx.actor.name, target: ctx.target.name }),
        summary: t('SARGAS_CA.Talents.DisorientingFlash.Summary', { target: ctx.target.name }),
        handler: 'talent.ill.disorienting-flash.apply',
        data: { targetUuid: ctx.target.uuid },
      });
    },
  },
};

/* --- Distracting Illusion --- */

/** Prompt handler of `talent.ill.distracting-illusion.mark`. */
export const illusionHandler = {
  async apply({ actor }) {
    const subject = targetedActors()[0] ?? actor;
    if (!(await setMarker(subject, ILLUSION_MARKER, subject, { scope: 'scene' }))) throw new Error(t('SARGAS_CA.Talents.DistractingIllusion.Failed', { name: subject.name }));
    return { subjectUuid: subject.uuid };
  },
  async undo({ undoData }) {
    const subject = undoData?.subjectUuid ? await fromUuid(undoData.subjectUuid) : null;
    if (subject) await clearMarker(subject, ILLUSION_MARKER, subject);
  },
};

registerPromptHandler('talent.ill.distracting-illusion.mark', illusionHandler);

/** @type {import('../../../rules/feature-descriptor.js').FeatureDescriptor} */
export const distractingIllusion = {
  id: 'talent.ill.distracting-illusion',
  group: 'surges.illumination',
  match: matchFor('talent.ill.distracting-illusion'),
  defaultMode: 'auto',
  hooks: {
    useItem(ctx) {
      if (!isTalentItem(ctx.item, 'talent.ill.distracting-illusion') || ctx.item?.actor?.uuid !== ctx.actor.uuid) return;
      void ctx.prompt({
        title: t('SARGAS_CA.Talents.DistractingIllusion.Title', { name: ctx.actor.name }),
        summary: t('SARGAS_CA.Talents.DistractingIllusion.Summary'),
        handler: 'talent.ill.distracting-illusion.mark',
        data: {},
      });
    },
  },
};

/**
 * What the illusion does to attacks against the character it protects. It applies to any character, since the one protected need not
 * have the talent.
 * @type {import('../../../rules/feature-descriptor.js').FeatureDescriptor}
 */
export const distractingIllusionTarget = {
  id: 'surges.distracting-illusion-target',
  group: 'surges.illumination',
  defaultMode: 'auto',
  targetRollMods(ctx) {
    if (!ctx.isAttack || !hasMarker(ctx.actor, ILLUSION_MARKER, ctx.actor)) return null;
    return { disadvantage: 1, label: t('SARGAS_CA.Talents.DistractingIllusion.RollLabel') };
  },
  hooks: {
    attackResolvedAsTarget(ctx) {
      if (ctx.outcome !== 'graze' || !ctx.message || !hasMarker(ctx.actor, ILLUSION_MARKER, ctx.actor)) return;
      ui.notifications.warn(t('SARGAS_CA.Talents.DistractingIllusion.NoGraze', { name: ctx.actor.name }));
      void addMessageNote(ctx.message, 'distracting-illusion-graze', { key: 'SARGAS_CA.Talents.DistractingIllusion.Note', params: { name: ctx.actor.name }, icon: 'fa-solid fa-ban' });
    },
  },
};

/* --- Painful Truth --- */

/** Prompt handler of `talent.ill.painful-truth.apply`. */
export const truthHandler = {
  async apply({ actor, data }) {
    const target = await fromUuid(data.targetUuid);
    if (!target) throw new Error('the target is gone');
    const result = await applyUntilNextTurnEnds(target, ['slowed']);
    const message = data.messageUuid ? await fromUuid(data.messageUuid) : null;
    if (message) await addMessageNote(message, `painful-truth-${target.id ?? 'target'}`, { key: 'SARGAS_CA.Talents.PainfulTruth.Note', params: { target: target.name, focus: surgeRank(actor, 'ill') }, icon: 'fa-solid fa-person-running' });
    return result;
  },
  undo: ({ undoData }) => undoConditions(undoData),
};

registerPromptHandler('talent.ill.painful-truth.apply', truthHandler);

/** @type {import('../../../rules/feature-descriptor.js').FeatureDescriptor} */
export const painfulTruth = {
  id: 'talent.ill.painful-truth',
  group: 'surges.illumination',
  match: matchFor('talent.ill.painful-truth'),
  defaultMode: 'prompt',
  hooks: {
    testResolved(ctx) {
      if (ctx.outcome !== 'hit' || !isTalentItem(ctx.item, 'talent.ill.painful-truth') || !ctx.target?.uuid) return;
      if (!firstTime(answered, answerKey(ctx, 'painful-truth', true))) return;
      void ctx.prompt({
        title: t('SARGAS_CA.Talents.PainfulTruth.Title', { name: ctx.actor.name, target: ctx.target.name }),
        summary: t('SARGAS_CA.Talents.PainfulTruth.Summary', { target: ctx.target.name, focus: surgeRank(ctx.actor, 'ill') }),
        handler: 'talent.ill.painful-truth.apply',
        data: { targetUuid: ctx.target.uuid, messageUuid: ctx.message?.uuid ?? null },
      });
    },
  },
};

/* --- Spiritual Illumination --- */

/** Prompt handler of `talent.ill.spiritual-illumination.apply`. */
export const spiritualHandler = {
  async apply({ actor }) {
    const ally = targetedActors()[0];
    if (!ally) throw new Error(t('SARGAS_CA.Talents.SpiritualIllumination.NoTarget', { name: actor.name }));
    return applyUntilNextTurnEnds(ally, ['determined', 'focused']);
  },
  undo: ({ undoData }) => undoConditions(undoData),
};

registerPromptHandler('talent.ill.spiritual-illumination.apply', spiritualHandler);

/** @type {import('../../../rules/feature-descriptor.js').FeatureDescriptor} */
export const spiritualIllumination = {
  id: 'talent.ill.spiritual-illumination',
  group: 'surges.illumination',
  match: matchFor('talent.ill.spiritual-illumination'),
  defaultMode: 'prompt',
  hooks: {
    useItem(ctx) {
      if (!isTalentItem(ctx.item, 'talent.ill.spiritual-illumination') || ctx.item?.actor?.uuid !== ctx.actor.uuid) return;
      void ctx.prompt({
        title: t('SARGAS_CA.Talents.SpiritualIllumination.Title', { name: ctx.actor.name }),
        summary: t('SARGAS_CA.Talents.SpiritualIllumination.Summary'),
        handler: 'talent.ill.spiritual-illumination.apply',
        data: {},
      });
    },
  },
};
