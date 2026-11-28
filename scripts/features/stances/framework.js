// @ts-check
/**
 * The stance framework (Handbook pp. 115-121).
 *
 * `defineStance(...)` builds the descriptor of one stance. Whatever the stance declares (managed effects, roll
 * modifiers, cost changes, triggers) is only asked for while that stance is the actor's active one, so when the
 * stance ends or another is entered the old stance's bonuses vanish and the new one's appear in the same sync pass
 * (core/status-sync.js reconciles on every mode change).
 *
 * Managed effects never duplicate what the stance item already does: a change whose path the stance's own items
 * (the talent and the action it grants) already carry is dropped from our effect (see rules/stances.js).
 *
 * The framework feature `stance.framework` handles what concerns every stance: refusing a stance out of combat unless
 * the character has Practiced Kata, a chat note when a stance starts and ends, and ending the stance at scene end.
 */
import { registerPromptHandler } from '../../core/prompt.js';
import { postCard } from '../../core/condition-cards.js';
import { findItem } from '../../core/match.js';
import { currentStanceId, endStance, enterStance, inStartedCombat, isStanceActive, postActorNote, stanceItemEffects } from '../../core/stances.js';
import { isActiveGM } from '../../core/env.js';
import { matchFor } from '../../data/handbook-ids.js';
import { END_STANCE_ID, STANCE_MODALITY, checkStanceEntry, coveredKeys, dropCovered } from '../../rules/stances.js';

/** @param {string} key @param {Record<string, string | number>} [data] */
export const t = (key, data) => (data ? game.i18n.format(key, data) : game.i18n.localize(key));

/** @param {any} item Is this item a stance (the talent or its granted action)? */
export const isStanceItem = (item) => item?.system?.modality === STANCE_MODALITY && typeof item?.system?.id === 'string' && item.system.id !== END_STANCE_ID;

/**
 * Wraps a handler so it only runs while the actor is in the stance.
 * @param {string} stanceId
 * @param {(ctx: any) => any} fn
 */
const whileActive = (stanceId, fn) => (/** @type {any} */ ctx) => (isStanceActive(ctx.actor, stanceId) ? fn(ctx) : undefined);

/**
 * @typedef {Object} StanceDefinition
 * @property {string} stance Handbook id key, for example `flamestance` (looked up as `stance.<stance>` in data/handbook-ids.js).
 * @property {'auto' | 'prompt'} [defaultMode] `auto` when omitted: passive bonuses need no question.
 * @property {(ctx: any) => any} [effects] Managed effect specs while active.
 * @property {(ctx: any) => any} [rollMods] Roll modifiers while active.
 * @property {(ctx: any) => any} [targetRollMods] Modifiers on attacks against the character while active.
 * @property {(ctx: any) => any} [consumptionMods] Cost changes while active.
 * @property {string} [reminderKey] Language key of a reminder card posted when the stance starts.
 * @property {Record<string, Function>} [hooks] Triggers; each only runs while the stance is active.
 */

/**
 * Builds a stance feature descriptor.
 * @param {StanceDefinition} def
 * @returns {import('../../rules/feature-descriptor.js').FeatureDescriptor}
 */
export function defineStance(def) {
  const stanceId = matchFor(`stance.${def.stance}`).id;
  /** @type {Record<string, any>} */
  const descriptor = {
    id: `stance.${def.stance}`,
    group: 'stances',
    match: matchFor(`stance.${def.stance}`),
    defaultMode: def.defaultMode ?? 'auto',
    stanceId,
  };
  const effects = def.effects;
  if (effects) {
    descriptor.effects = (/** @type {any} */ ctx) => {
      if (!isStanceActive(ctx.actor, stanceId)) return [];
      const specs = [effects(ctx)].flat().filter(Boolean);
      return dropCovered(specs, coveredKeys(stanceItemEffects(ctx.actor, stanceId)));
    };
  }
  for (const key of /** @type {const} */ (['rollMods', 'targetRollMods', 'consumptionMods'])) {
    const fn = def[key];
    if (fn) descriptor[key] = whileActive(stanceId, fn);
  }
  /** @type {Record<string, Function>} */
  const hooks = {};
  for (const [key, fn] of Object.entries(def.hooks ?? {})) hooks[key] = whileActive(stanceId, /** @type {(ctx: any) => any} */ (fn));
  if (def.reminderKey) {
    const reminderKey = def.reminderKey;
    // Hooks of one key can only be given once, so a reminder shares `modeActivateItem` with the stance's own handler.
    const own = hooks.modeActivateItem;
    hooks.modeActivateItem = (/** @type {any} */ ctx) => {
      if (ctx.item?.system?.id === stanceId && isActiveGM() && isStanceActive(ctx.actor, stanceId)) {
        void postCard({ actor: ctx.actor, title: t('SARGAS_CA.Stances.ReminderTitle', { stance: ctx.item.name }), summary: t(reminderKey) });
      }
      return own?.(ctx);
    };
  }
  if (Object.keys(hooks).length) descriptor.hooks = hooks;
  return /** @type {import('../../rules/feature-descriptor.js').FeatureDescriptor} */ (descriptor);
}

/* --- Ending a stance at scene end --- */

registerPromptHandler('stance.end', {
  async apply({ actor }) {
    const previous = currentStanceId(actor);
    await endStance(actor);
    return { previous };
  },
  async undo({ actor, undoData }) {
    if (typeof undoData?.previous === 'string') await enterStance(actor, undoData.previous);
  },
});

/** @type {import('../../rules/feature-descriptor.js').FeatureDescriptor} */
export const stanceFramework = {
  id: 'stance.framework',
  group: 'stances',
  match: { modality: STANCE_MODALITY },
  defaultMode: 'auto',
  hooks: {
    // Out of combat a stance needs Practiced Kata. The check runs on the client that is changing the stance.
    preModeActivateItem(ctx) {
      if (!isStanceItem(ctx.item)) return undefined;
      const hasKata = !!findItem(ctx.actor, matchFor('stance.practiced-kata'));
      const verdict = checkStanceEntry({ inCombat: inStartedCombat(ctx.actor), hasPracticedKata: hasKata, focus: Infinity, stanceId: ctx.item.system.id });
      if (verdict.allowed) return undefined;
      ui.notifications.warn(t('SARGAS_CA.Stances.NeedsKata', { name: ctx.actor.name, stance: ctx.item.name }));
      return false;
    },
    modeActivateItem(ctx) {
      if (!isStanceItem(ctx.item) || !isActiveGM()) return;
      void postActorNote(ctx.actor, t('SARGAS_CA.Stances.Started', { name: ctx.actor.name, stance: ctx.item.name }));
    },
    modeDeactivateItem(ctx) {
      if (!isStanceItem(ctx.item) || !isActiveGM()) return;
      void postActorNote(ctx.actor, t('SARGAS_CA.Stances.Ended', { name: ctx.actor.name, stance: ctx.item.name }));
    },
    sceneEnd(ctx) {
      const stanceId = currentStanceId(ctx.actor);
      if (!stanceId) return;
      void ctx.prompt({
        title: t('SARGAS_CA.Stances.SceneEndTitle', { name: ctx.actor.name }),
        summary: t('SARGAS_CA.Stances.SceneEndSummary'),
        handler: 'stance.end',
        data: {},
      });
    },
  },
};
