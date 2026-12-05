// @ts-check
/**
 * Officer specialty talents (Handbook pp. 101-102) that the module automates.
 *
 * - Authority: doubles the reach and the number of allies of the Leader's talents. It has no code of its own; the Leader
 *   features ask for it (`factorOf` in common.js), so switching it off removes the doubling.
 * - Confident Command: the Leader's command die grows a size and, on Intimidation, Leadership and Persuasion tests, 1 focus adds
 *   their own die (core/command-die.js draws the button).
 * - Relentless March: after Decisive Command, offers each ally +10 feet of walking movement through the end of their next turn,
 *   with a chat note that Exhausted, Slowed and Surprised do not count against them in that time.
 * - Synchronized Assault: after its Leadership test against Cognitive defense, offers a note naming the allies who get the extra
 *   Strike against the enemy: up to the Leadership ranks after a success, one ally after a failure (Authority doubles both).
 *
 * Composed and Customary Garb are shared with the Envoy path (talents/envoy/faithful.js). Through the Fray and Well Supplied are
 * manual (see the README).
 */
import { alliesOf } from '../../../core/allies.js';
import { applyEffect } from '../../../core/effects.js';
import { askPick } from '../../../core/dialogs.js';
import { registerPromptHandler } from '../../../core/prompt.js';
import { run as relayRun } from '../../../core/relay.js';
import { postActorNote } from '../../../core/stances.js';
import { nextTurnEndExpiry } from '../../../core/timing.js';
import { matchFor } from '../../../data/handbook-ids.js';
import { expiryAtSceneEnd } from '../../../rules/duration.js';
import { add } from '../../../rules/effect-changes.js';
import { MARCH_BONUS, assaultAllies } from '../../../rules/leader.js';
import { PATHS } from '../../../rules/paths.js';
import { firstTime } from '../../../rules/stances.js';
import { t } from '../shared.js';
import { factorOf, skillRank } from './common.js';

/** Results already answered, by talent, message and target. @type {Set<string>} */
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

/* --- Authority --- */

/** @type {import('../../../rules/feature-descriptor.js').FeatureDescriptor} */
export const authority = {
  id: 'talent.authority',
  group: 'talents.leader',
  match: matchFor('talent.authority'),
  defaultMode: 'auto',
};

/* --- Confident Command --- */

/** @type {import('../../../rules/feature-descriptor.js').FeatureDescriptor} */
export const confidentCommand = {
  id: 'talent.confident-command',
  group: 'talents.leader',
  match: matchFor('talent.confident-command'),
  defaultMode: 'prompt',
};

/* --- Relentless March --- */

/** Prompt handler of `talent.relentless-march.rally`. */
export const marchHandler = {
  async apply({ actor, data }) {
    const targets = await resolve(data.targetUuids);
    if (targets.length === 0) throw new Error('the allies are gone');
    /** @type {Array<{ targetUuid: string, effectId: string }>} */
    const effects = [];
    for (const target of targets) {
      const expires = nextTurnEndExpiry(target) ?? expiryAtSceneEnd();
      const result = await applyEffect(target, {
        feature: 'talent.relentless-march',
        origin: 'applied',
        key: 'march',
        name: t('SARGAS_CA.Talents.RelentlessMarch.EffectName', { bonus: MARCH_BONUS }),
        changes: [add(PATHS.movementRateBonus('walk'), MARCH_BONUS)],
        expires,
      });
      if (result.ok && result.id) effects.push({ targetUuid: target.uuid, effectId: result.id });
    }
    await postActorNote(actor, t('SARGAS_CA.Talents.RelentlessMarch.Note', { name: actor.name, targets: targets.map((target) => target.name).join(', '), bonus: MARCH_BONUS }));
    return { effects };
  },
  async undo({ undoData }) {
    for (const { targetUuid, effectId } of undoData?.effects ?? []) {
      const target = await fromUuid(targetUuid);
      const effect = target?.effects?.get(effectId);
      if (effect) await relayRun('deleteEffect', { effectUuid: effect.uuid });
    }
  },
};

registerPromptHandler('talent.relentless-march.rally', marchHandler);

/** @type {import('../../../rules/feature-descriptor.js').FeatureDescriptor} */
export const relentlessMarch = {
  id: 'talent.relentless-march',
  group: 'talents.leader',
  match: matchFor('talent.relentless-march'),
  defaultMode: 'prompt',
  hooks: {
    commandGiven(ctx) {
      const targets = ctx.targets ?? [];
      if (targets.length === 0) return;
      void ctx.prompt({
        title: t('SARGAS_CA.Talents.RelentlessMarch.Title', { name: ctx.actor.name }),
        summary: t('SARGAS_CA.Talents.RelentlessMarch.Summary', { targets: targets.map((/** @type {any} */ a) => a.name).join(', '), bonus: MARCH_BONUS }),
        handler: 'talent.relentless-march.rally',
        data: { targetUuids: targets.map((/** @type {any} */ a) => a.uuid) },
      });
    },
  },
};

/* --- Synchronized Assault --- */

/** Prompt handler of `talent.synchronized-assault.name`. */
export const assaultHandler = {
  async apply({ actor, data }) {
    const candidates = alliesOf(actor);
    if (candidates.length === 0) throw new Error(t('SARGAS_CA.Talents.SynchronizedAssault.NoOne'));
    const max = assaultAllies({ success: data.outcome === 'hit', leadershipRanks: skillRank(actor, 'lea'), factor: factorOf(actor) });
    const picked = await askPick({
      title: t('SARGAS_CA.Talents.SynchronizedAssault.PickTitle'),
      label: t('SARGAS_CA.Talents.SynchronizedAssault.PickLabel', { target: data.targetName }),
      options: candidates.map((ally) => ({ value: ally.uuid, label: ally.name })),
      max,
    });
    const allies = await resolve(picked ?? []);
    if (allies.length === 0) throw new Error(t('SARGAS_CA.Talents.SynchronizedAssault.NoneChosen'));
    await postActorNote(actor, t('SARGAS_CA.Talents.SynchronizedAssault.Note', { name: actor.name, allies: allies.map((ally) => ally.name).join(', '), target: data.targetName }));
    return {};
  },
};

registerPromptHandler('talent.synchronized-assault.name', assaultHandler);

/** @type {import('../../../rules/feature-descriptor.js').FeatureDescriptor} */
export const synchronizedAssault = {
  id: 'talent.synchronized-assault',
  group: 'talents.leader',
  match: matchFor('talent.synchronized-assault'),
  defaultMode: 'prompt',
  hooks: {
    attackResolved(ctx) {
      if ((ctx.outcome !== 'hit' && ctx.outcome !== 'miss') || ctx.item?.system?.id !== matchFor('talent.synchronized-assault').id) return;
      if (!firstTime(answered, { messageId: ctx.message?.id, targetUuid: ctx.target?.uuid, stanceId: 'synchronized-assault' })) return;
      const success = ctx.outcome === 'hit';
      void ctx.prompt({
        title: t('SARGAS_CA.Talents.SynchronizedAssault.Title', { name: ctx.actor.name, target: ctx.target?.name ?? '' }),
        summary: t(success ? 'SARGAS_CA.Talents.SynchronizedAssault.SummaryHit' : 'SARGAS_CA.Talents.SynchronizedAssault.SummaryMiss', {
          target: ctx.target?.name ?? '',
          count: assaultAllies({ success, leadershipRanks: skillRank(ctx.actor, 'lea'), factor: factorOf(ctx.actor) }),
        }),
        handler: 'talent.synchronized-assault.name',
        data: { outcome: ctx.outcome, targetName: ctx.target?.name ?? '' },
      });
    },
  },
};
