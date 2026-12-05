// @ts-check
/**
 * Mentor specialty talents (Handbook pp. 88-89) that the module automates.
 *
 * - Instill Confidence: a switch that lets Rousing Presence give Focused instead of Determined (rousing-presence.js asks).
 * - Lessons in Patience: a Rousing Presence rider, each target recovers 1 focus.
 * - Rallying Shout: a Rousing Presence rider on Unconscious targets: wakes them and, at 0 health, heals their recovery die
 *   plus the Envoy's Leadership ranks.
 * - Practical Demonstration: after a hit or a successful Gain Advantage, offers a Rousing Presence with no action cost.
 * - Sound Advice: a button on an ally's test card that offers Rousing Presence on them for 1 focus.
 * - Guiding Oration: after a successful Gain Advantage, offers an ally within 10 feet of the target a one-shot advantage on their
 *   next test against that target (the actor marker `guided-advantage`, read by the always-on feature `envoy.guided-advantage`).
 *
 * Foresight is manual (see the README). Mighty is shared with the Agent path (talents/agent/spy.js).
 */
import { alliesOf } from '../../../core/allies.js';
import { removeCondition } from '../../../core/conditions.js';
import { askChoice } from '../../../core/dialogs.js';
import { canAfford } from '../../../rules/focus.js';
import { currentFocus, giveFocus } from '../../../core/focus.js';
import { clearMarker, hasMarker, setMarker } from '../../../core/markers.js';
import { registerPromptHandler } from '../../../core/prompt.js';
import { consumeRecoveryBlock } from '../../../core/recovery-block.js';
import { rollRecoveryDie } from '../../../core/recovery.js';
import { run as relayRun } from '../../../core/relay.js';
import { nextTurnEndExpiry } from '../../../core/timing.js';
import { matchFor } from '../../../data/handbook-ids.js';
import { mayHaveFailed } from '../../../rules/ally-tests.js';
import { FOCUS_COST, GAIN_ADVANTAGE_IDS, GUIDED_ADVANTAGE, GUIDING_RANGE, hasItemId, rallyHeal } from '../../../rules/envoy.js';
import { firstTime } from '../../../rules/stances.js';
import { t } from '../shared.js';
import { skillRank } from './common.js';
import { offerRousing } from './rousing-presence.js';

/** Results already answered, by message and talent. @type {Set<string>} */
const answered = new Set();

/** @param {string[]} uuids @returns {Promise<any[]>} */
async function resolve(uuids) {
  const found = [];
  for (const uuid of uuids) {
    const actor = await fromUuid(uuid);
    if (actor) found.push(actor);
  }
  return found;
}

/* --- Instill Confidence --- */

/** @type {import('../../../rules/feature-descriptor.js').FeatureDescriptor} */
export const instillConfidence = {
  id: 'talent.instill-confidence',
  group: 'talents.envoy',
  match: matchFor('talent.instill-confidence'),
  defaultMode: 'auto',
};

/* --- Lessons in Patience --- */

/** Prompt handler of `talent.lessons-in-patience.recover`. */
export const lessonsHandler = {
  async apply({ actor, data }) {
    let total = 0;
    for (const target of await resolve(data.targetUuids)) total += (await giveFocus(target, 1, { source: actor })).gained;
    return { total };
  },
};

registerPromptHandler('talent.lessons-in-patience.recover', lessonsHandler);

/** @type {import('../../../rules/feature-descriptor.js').FeatureDescriptor} */
export const lessonsInPatience = {
  id: 'talent.lessons-in-patience',
  group: 'talents.envoy',
  match: matchFor('talent.lessons-in-patience'),
  defaultMode: 'auto',
  hooks: {
    rousingPresence(ctx) {
      const targets = ctx.targets ?? [];
      if (targets.length === 0) return;
      void ctx.prompt({
        title: t('SARGAS_CA.Talents.LessonsInPatience.Title', { name: ctx.actor.name }),
        summary: t('SARGAS_CA.Talents.LessonsInPatience.Summary', { targets: targets.map((/** @type {any} */ a) => a.name).join(', ') }),
        handler: 'talent.lessons-in-patience.recover',
        data: { targetUuids: targets.map((/** @type {any} */ a) => a.uuid) },
      });
    },
  },
};

/* --- Rallying Shout --- */

/** Prompt handler of `talent.rallying-shout.revive`. */
export const rallyingHandler = {
  async apply({ actor, data }) {
    const healed = [];
    for (const target of await resolve(data.targetUuids)) {
      if (!target.statuses?.has('unconscious')) continue;
      await removeCondition(target, 'unconscious');
      if (Number(target.system?.resources?.hea?.value ?? 0) > 0) continue;
      if (await consumeRecoveryBlock(target)) continue;
      const rolled = await rollRecoveryDie(target, { flavor: t('SARGAS_CA.Talents.RallyingShout.Flavor', { name: target.name, envoy: actor.name }) });
      const amount = rallyHeal(rolled?.total ?? 0, skillRank(actor, 'lea'));
      if (amount < 1) continue;
      const result = await relayRun('applyDamage', { actorUuid: target.uuid, instances: [{ amount, type: 'heal' }], chatMessage: false });
      if (!result.ok) throw new Error(result.error ?? 'could not heal');
      healed.push({ uuid: target.uuid, amount });
    }
    return { healed };
  },
};

registerPromptHandler('talent.rallying-shout.revive', rallyingHandler);

/** @type {import('../../../rules/feature-descriptor.js').FeatureDescriptor} */
export const rallyingShout = {
  id: 'talent.rallying-shout',
  group: 'talents.envoy',
  match: matchFor('talent.rallying-shout'),
  defaultMode: 'prompt',
  hooks: {
    rousingPresence(ctx) {
      const down = (ctx.targets ?? []).filter((/** @type {any} */ target) => target.statuses?.has('unconscious'));
      if (down.length === 0) return;
      void ctx.prompt({
        title: t('SARGAS_CA.Talents.RallyingShout.Title', { name: ctx.actor.name }),
        summary: t('SARGAS_CA.Talents.RallyingShout.Summary', { targets: down.map((/** @type {any} */ a) => a.name).join(', '), ranks: skillRank(ctx.actor, 'lea') }),
        handler: 'talent.rallying-shout.revive',
        data: { targetUuids: down.map((/** @type {any} */ a) => a.uuid) },
      });
    },
  },
};

/* --- Practical Demonstration --- */

/** @param {any} ctx @param {string} id */
const firstOffer = (ctx, id) => firstTime(answered, { messageId: ctx.message?.id, targetUuid: '', stanceId: id });

/** @param {any} ctx */
function offerDemonstration(ctx) {
  offerRousing(ctx, { source: 'practical-demonstration', targets: [], title: t('SARGAS_CA.Talents.PracticalDemonstration.Title', { name: ctx.actor.name }) });
}

/** @type {import('../../../rules/feature-descriptor.js').FeatureDescriptor} */
export const practicalDemonstration = {
  id: 'talent.practical-demonstration',
  group: 'talents.envoy',
  match: matchFor('talent.practical-demonstration'),
  defaultMode: 'prompt',
  hooks: {
    attackResolved(ctx) {
      if (ctx.outcome === 'hit' && firstOffer(ctx, 'practical-demonstration')) offerDemonstration(ctx);
    },
    testResolved(ctx) {
      if (ctx.outcome === 'hit' && hasItemId(ctx.item, GAIN_ADVANTAGE_IDS) && firstOffer(ctx, 'practical-demonstration')) offerDemonstration(ctx);
    },
  },
};

/* --- Sound Advice --- */

/** @type {import('../../../rules/feature-descriptor.js').FeatureDescriptor} */
export const soundAdvice = {
  id: 'talent.sound-advice',
  group: 'talents.envoy',
  match: matchFor('talent.sound-advice'),
  defaultMode: 'prompt',
  hooks: {
    allyTest(ctx) {
      if (!mayHaveFailed(ctx.outcome) || !canAfford(currentFocus(ctx.actor), FOCUS_COST)) return;
      ctx.addButton({
        id: 'sound-advice',
        label: t('SARGAS_CA.Talents.SoundAdvice.Button', { name: ctx.roller.name, cost: FOCUS_COST }),
        icon: 'fa-solid fa-comments',
        run: () => offerRousing(ctx, { source: 'sound-advice', focusCost: FOCUS_COST, targets: [ctx.roller], title: t('SARGAS_CA.Talents.SoundAdvice.Title', { name: ctx.actor.name, ally: ctx.roller.name }) }),
      });
    },
  },
};

/* --- Guiding Oration --- */

/** Prompt handler of `talent.guiding-oration.guide`. */
export const guidingHandler = {
  async apply({ actor, data }) {
    const target = await fromUuid(data.targetUuid);
    if (!target) throw new Error('the target is gone');
    const near = alliesOf(actor, { within: GUIDING_RANGE, of: target });
    if (near.length === 0) {
      ui.notifications.info(t('SARGAS_CA.Talents.GuidingOration.NoOne', { range: GUIDING_RANGE }));
      return {};
    }
    const choice = await askChoice({
      title: t('SARGAS_CA.Talents.GuidingOration.PickTitle'),
      label: t('SARGAS_CA.Talents.GuidingOration.PickLabel', { target: target.name }),
      options: near.map((ally) => ({ value: ally.uuid, label: ally.name })),
    });
    const ally = choice ? near.find((candidate) => candidate.uuid === choice) : null;
    if (!ally) throw new Error(t('SARGAS_CA.Talents.GuidingOration.Cancelled'));
    const expires = nextTurnEndExpiry(ally);
    if (!(await setMarker(ally, GUIDED_ADVANTAGE, target, expires ? { scope: 'duration', expires } : { scope: 'scene' }))) throw new Error('could not mark the ally');
    return { allyUuid: ally.uuid };
  },
  async undo({ data, undoData }) {
    const ally = undoData?.allyUuid ? await fromUuid(undoData.allyUuid) : null;
    const target = await fromUuid(data.targetUuid);
    if (ally && target) await clearMarker(ally, GUIDED_ADVANTAGE, target);
  },
};

registerPromptHandler('talent.guiding-oration.guide', guidingHandler);

/** @type {import('../../../rules/feature-descriptor.js').FeatureDescriptor} */
export const guidingOration = {
  id: 'talent.guiding-oration',
  group: 'talents.envoy',
  match: matchFor('talent.guiding-oration'),
  defaultMode: 'prompt',
  hooks: {
    testResolved(ctx) {
      if (ctx.outcome !== 'hit' || !hasItemId(ctx.item, GAIN_ADVANTAGE_IDS) || !firstTime(answered, { messageId: ctx.message?.id, targetUuid: ctx.target?.uuid, stanceId: 'guiding-oration' })) return;
      void ctx.prompt({
        title: t('SARGAS_CA.Talents.GuidingOration.Title', { name: ctx.actor.name, target: ctx.target?.name ?? '' }),
        summary: t('SARGAS_CA.Talents.GuidingOration.Summary', { target: ctx.target?.name ?? '', range: GUIDING_RANGE }),
        handler: 'talent.guiding-oration.guide',
        data: { targetUuid: ctx.target?.uuid },
      });
    },
  },
};

/**
 * The marked ally's side of Guiding Oration. It applies to every character (the ally owns no talent): advantage on a test
 * against a marked target, and the marker is spent by the first test that is resolved against that target.
 * @type {import('../../../rules/feature-descriptor.js').FeatureDescriptor}
 */
export const guidedAdvantage = {
  id: 'envoy.guided-advantage',
  group: 'talents.envoy',
  defaultMode: 'auto',
  rollMods: (ctx) => ((ctx.targets ?? []).some((/** @type {any} */ target) => hasMarker(ctx.actor, GUIDED_ADVANTAGE, target)) ? { advantage: true, label: t('SARGAS_CA.Talents.GuidingOration.RollLabel') } : null),
  hooks: {
    attackResolved: (ctx) => spendGuide(ctx),
    testResolved: (ctx) => spendGuide(ctx),
  },
};

/** @param {any} ctx */
function spendGuide(ctx) {
  if (ctx.target && hasMarker(ctx.actor, GUIDED_ADVANTAGE, ctx.target)) void clearMarker(ctx.actor, GUIDED_ADVANTAGE, ctx.target);
}
