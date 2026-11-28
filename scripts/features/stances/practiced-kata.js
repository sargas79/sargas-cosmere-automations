// @ts-check
/**
 * Practiced Kata (Handbook pp. 117-118):
 * - Stances may be used out of combat (the framework refuses them without this talent), at a cost of 1 focus each time.
 *   The cost is checked before the change and paid after it, on the client that made the change.
 * - When a combat starts, offer to enter Vigilant Stance for free, unless the character is Surprised. Conversation and
 *   endeavor scenes have no start event in the system, so there the player simply enters the stance and pays the 1 focus
 *   (or the GM runs `api.stances.offerSceneStart(actor)`).
 */
import { prompt, registerPromptHandler } from '../../core/prompt.js';
import { findItem } from '../../core/match.js';
import { run as relayRun } from '../../core/relay.js';
import { allowFreeEntry, currentStanceId, endStance, enterStance, hasFreeEntry, inStartedCombat, postActorNote, setPendingCost, takePendingCost, useFreeEntry } from '../../core/stances.js';
import { matchFor } from '../../data/handbook-ids.js';
import { checkStanceEntry, offerSceneStart } from '../../rules/stances.js';
import { isStanceItem, t } from './framework.js';

const FOCUS_PATH = 'system.resources.foc.value';

/** @param {any} actor */
export function sceneStartOffered(actor) {
  return offerSceneStart({
    surprised: !!actor?.statuses?.has?.('surprised'),
    hasVigilantStance: !!findItem(actor, matchFor('stance.vigilant-stance')),
    activeStance: currentStanceId(actor),
  });
}

const FEATURE_ID = 'stance.practiced-kata';

/**
 * Offers the scene-start Vigilant Stance to one character (for conversation and endeavor scenes, which have no start event).
 * @param {any} actor
 */
export function offerVigilantAtSceneStart(actor) {
  if (!sceneStartOffered(actor) || !findItem(actor, matchFor('stance.practiced-kata'))) return Promise.resolve(null);
  return prompt({
    actor,
    featureId: FEATURE_ID,
    title: t('SARGAS_CA.Stances.Kata.OfferTitle', { name: actor.name }),
    summary: t('SARGAS_CA.Stances.Kata.OfferSummary'),
    handler: 'stance.kata.vigilant',
    data: {},
  });
}

registerPromptHandler('stance.kata.vigilant', {
  async apply({ actor }) {
    const previous = currentStanceId(actor);
    allowFreeEntry(actor);
    try {
      await enterStance(actor, 'vigilant-stance');
    } finally {
      useFreeEntry(actor);
    }
    return { previous };
  },
  async undo({ actor, undoData }) {
    if (typeof undoData?.previous === 'string') await enterStance(actor, undoData.previous);
    else await endStance(actor);
  },
});

/** @type {import('../../rules/feature-descriptor.js').FeatureDescriptor} */
export const practicedKata = {
  id: FEATURE_ID,
  group: 'stances',
  match: matchFor('stance.practiced-kata'),
  defaultMode: 'prompt',
  hooks: {
    preModeActivateItem(ctx) {
      if (!isStanceItem(ctx.item)) return undefined;
      const verdict = checkStanceEntry({
        inCombat: inStartedCombat(ctx.actor),
        hasPracticedKata: true,
        focus: ctx.actor.system?.resources?.foc?.value ?? 0,
        freeEntry: hasFreeEntry(ctx.actor),
        stanceId: ctx.item.system.id,
      });
      if (!verdict.allowed) {
        ui.notifications.warn(t('SARGAS_CA.Stances.Kata.NoFocus', { name: ctx.actor.name, stance: ctx.item.name }));
        setPendingCost(ctx.actor, 0);
        return false;
      }
      setPendingCost(ctx.actor, verdict.cost);
      return undefined;
    },
    modeActivateItem(ctx) {
      const cost = takePendingCost(ctx.actor);
      if (!cost || !isStanceItem(ctx.item)) return;
      const focus = ctx.actor.system?.resources?.foc?.value ?? 0;
      void relayRun('updateActor', { actorUuid: ctx.actor.uuid, changes: { [FOCUS_PATH]: Math.max(0, focus - cost) } }).then((result) => {
        if (result.ok) void postActorNote(ctx.actor, t('SARGAS_CA.Stances.Kata.Paid', { name: ctx.actor.name, cost, stance: ctx.item.name }));
      });
    },
    combatStart(ctx) {
      if (!sceneStartOffered(ctx.actor)) return;
      void ctx.prompt({
        title: t('SARGAS_CA.Stances.Kata.OfferTitle', { name: ctx.actor.name }),
        summary: t('SARGAS_CA.Stances.Kata.OfferSummary'),
        handler: 'stance.kata.vigilant',
        data: {},
      });
    },
  },
};
