// @ts-check
/**
 * Gravitation talents (Handbook pp. 223-224) that the module automates. The surge action itself is rolled by the Handbook and
 * sargas-cosmere-infusion tracks any infusion it creates; Aerial Squadron, Flying Ace, Group Flight, Master of the Skies and Multiple
 * Lashings are infusion features, and Stable Flight is manual (see the README).
 *
 * - Gravitational Slam: using the talent asks how far the target was moved, rolls impact damage per 10 feet (die size from the
 *   Gravitation ranks) and applies it to the targeted character, after asking whether they avoided the collision (half damage).
 * - Lashing Shot: using the talent asks the distance to the target and sets the Investiture cost in the consume dialog (distance divided by
 *   the gravitation rate, rounded up). When the Handbook item has no Investiture entry, the cost is charged after the use instead.
 */
import { askConfirm, askNumber } from '../../../core/dialogs.js';
import { chargeUnlessConsumed, currentInvestiture, useRecord } from '../../../core/investiture.js';
import { distanceBetween } from '../../../core/plot-die.js';
import { registerPromptHandler } from '../../../core/prompt.js';
import { run as relayRun } from '../../../core/relay.js';
import { surgeRank } from '../../../core/surges.js';
import { restoredHealth } from '../../../rules/afflicted.js';
import { applyCostMods } from '../../../rules/consumption.js';
import { matchFor } from '../../../data/handbook-ids.js';
import { GRAVITATION_RATE, gravitationRate, shotCost, slamDamage, slamFormula } from '../../../rules/gravitation.js';
import { talentItem, targetedActors } from '../../talents/shared.js';
import { isTalentItem, t } from '../../talents/warrior/common.js';

const health = (/** @type {any} */ actor) => actor?.system?.resources?.hea?.value ?? 0;

/* --- Gravitational Slam --- */

/** Prompt handler of `talent.grv.gravitational-slam.slam`. */
export const slamHandler = {
  async apply({ actor }) {
    const target = targetedActors()[0];
    if (!target) throw new Error(t('SARGAS_CA.Talents.GravitationalSlam.NoTarget', { name: actor.name }));
    const feet = await askNumber({ title: t('SARGAS_CA.Talents.GravitationalSlam.AskTitle'), label: t('SARGAS_CA.Talents.GravitationalSlam.AskLabel', { target: target.name }), value: 10, min: 0, max: 500 });
    if (feet === null) throw new Error(t('SARGAS_CA.Talents.GravitationalSlam.Cancelled'));
    const formula = slamFormula(feet, surgeRank(actor, 'grv'));
    if (!formula) throw new Error(t('SARGAS_CA.Talents.GravitationalSlam.NoDice', { feet }));
    const roll = await new Roll(formula).evaluate();
    await roll.toMessage({ speaker: ChatMessage.getSpeaker({ actor }), flavor: t('SARGAS_CA.Talents.GravitationalSlam.Flavor', { target: target.name, feet }) });
    const avoided = await askConfirm({ title: t('SARGAS_CA.Talents.GravitationalSlam.AvoidTitle'), text: t('SARGAS_CA.Talents.GravitationalSlam.AvoidText', { target: target.name }) });
    const amount = slamDamage(roll.total ?? 0, avoided);
    const before = health(target);
    const result = await relayRun('applyDamage', { actorUuid: target.uuid, instances: [{ amount, type: 'impact' }] });
    if (!result.ok) throw new Error(result.error ?? 'damage failed');
    return { targetUuid: target.uuid, restore: restoredHealth(before, health(target)) };
  },
  async undo({ undoData }) {
    if (!undoData?.restore) return;
    await relayRun('applyDamage', { actorUuid: undoData.targetUuid, instances: [{ amount: undoData.restore, type: 'healing' }] });
  },
};

registerPromptHandler('talent.grv.gravitational-slam.slam', slamHandler);

/** @type {import('../../../rules/feature-descriptor.js').FeatureDescriptor} */
export const gravitationalSlam = {
  id: 'talent.grv.gravitational-slam',
  group: 'surges.gravitation',
  match: matchFor('talent.grv.gravitational-slam'),
  defaultMode: 'prompt',
  hooks: {
    useItem(ctx) {
      if (!isTalentItem(ctx.item, 'talent.grv.gravitational-slam') || ctx.item?.actor?.uuid !== ctx.actor.uuid) return;
      void ctx.prompt({
        title: t('SARGAS_CA.Talents.GravitationalSlam.Title', { name: ctx.actor.name }),
        summary: t('SARGAS_CA.Talents.GravitationalSlam.Summary'),
        handler: 'talent.grv.gravitational-slam.slam',
        data: {},
      });
    },
  },
};

/* --- Lashing Shot --- */

/** How long an answered distance stays valid, in milliseconds. */
const SHOT_MS = 120000;

/** The distance answers by actor: `{ feet, cost, at }`. @type {Map<string, { feet: number, cost: number, at: number }>} */
const shots = new Map();

/** @param {any} actor @returns {{ feet: number, cost: number, at: number } | null} */
function pendingShot(actor) {
  const seen = actor?.uuid ? shots.get(actor.uuid) : undefined;
  return seen && Date.now() - seen.at <= SHOT_MS ? seen : null;
}

/** The gravitation rate of an actor, with Flying Ace. @param {any} actor */
export const rateOf = (actor) => gravitationRate(!!talentItem(actor, 'talent.grv.flying-ace'));

/** Does the item's own consumption list charge Investiture? @param {any} item */
const hasInvestitureEntry = (item) => Array.from(item?.system?.activation?.consumption ?? []).some((/** @type {any} */ entry) => entry?.type === 'resource' && entry.resource === 'inv');

/**
 * Puts the cost into a consume dialog for the item that is already open (the answer came after it rendered).
 * @param {any} item
 * @param {number} cost
 * @param {string} label
 */
function patchOpenDialog(item, cost, label) {
  const apps = /** @type {any} */ (globalThis.foundry)?.applications?.instances;
  if (!apps || !item?.uuid) return;
  for (const app of apps.values()) {
    if (app?.item?.uuid !== item.uuid || !Array.isArray(app.consumeData)) continue;
    if (applyCostMods(app.consumeData, [{ resource: 'inv', delta: 0, set: cost, label }])) {
      app._sargasCost ??= { notes: [] };
      app._sargasCost.notes.push(label);
      void app.render();
    }
  }
}

/**
 * Asks how far the target is and remembers the Investiture it costs.
 * @param {any} actor
 * @param {any} item
 * @returns {Promise<number | null>} The cost, or null when the question was closed.
 */
export async function askShot(actor, item) {
  const measured = distanceBetween(actor, targetedActors()[0]);
  const start = measured === null ? GRAVITATION_RATE : Math.max(1, Math.round(measured));
  const rate = rateOf(actor);
  const feet = await askNumber({ title: t('SARGAS_CA.Talents.LashingShot.AskTitle'), label: t('SARGAS_CA.Talents.LashingShot.AskLabel', { rate }), value: start, min: 1, max: 1000 });
  if (feet === null) return null;
  const cost = shotCost(feet, rate);
  shots.set(actor.uuid, { feet, cost, at: Date.now() });
  patchOpenDialog(item, cost, t('SARGAS_CA.Talents.LashingShot.CostLabel', { feet, rate }));
  return cost;
}

/** @type {import('../../../rules/feature-descriptor.js').FeatureDescriptor} */
export const lashingShot = {
  id: 'talent.grv.lashing-shot',
  group: 'surges.gravitation',
  match: matchFor('talent.grv.lashing-shot'),
  defaultMode: 'prompt',
  consumptionMods(ctx) {
    if (!isTalentItem(ctx.item, 'talent.grv.lashing-shot')) return null;
    const shot = pendingShot(ctx.actor);
    return shot ? { resource: 'inv', delta: 0, set: shot.cost, label: t('SARGAS_CA.Talents.LashingShot.CostLabel', { feet: shot.feet, rate: rateOf(ctx.actor) }) } : null;
  },
  hooks: {
    preUseItem(ctx) {
      if (!isTalentItem(ctx.item, 'talent.grv.lashing-shot') || ctx.item?.actor?.uuid !== ctx.actor.uuid) return;
      shots.delete(ctx.actor.uuid);
      void askShot(ctx.actor, ctx.item);
    },
    async useItem(ctx) {
      if (!isTalentItem(ctx.item, 'talent.grv.lashing-shot') || ctx.item?.actor?.uuid !== ctx.actor.uuid) return;
      const shot = pendingShot(ctx.actor);
      shots.delete(ctx.actor.uuid);
      if (!shot || hasInvestitureEntry(ctx.item)) return;
      // The Handbook item lists no Investiture to take in its dialog, so the module takes the price itself.
      if (currentInvestiture(ctx.actor) < shot.cost) {
        ui.notifications.warn(t('SARGAS_CA.Talents.LashingShot.NoInvestiture', { name: ctx.actor.name, cost: shot.cost }));
        return;
      }
      const paid = await chargeUnlessConsumed(ctx.actor, ctx.item, useRecord(ctx.item, ctx.options), shot.cost);
      if (!paid.ok) ui.notifications.warn(t('SARGAS_CA.Talents.LashingShot.NoInvestiture', { name: ctx.actor.name, cost: shot.cost }));
    },
  },
};

/** Exposed for tests. */
export const _testing = { shots };
