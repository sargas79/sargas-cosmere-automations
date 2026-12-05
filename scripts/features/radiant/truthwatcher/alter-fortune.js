// @ts-check
/**
 * Alter Fortune (Truthwatcher, Handbook p. 188). Uses the d20 pool block (core/d20-pool.js): after a long rest the Truthwatcher rolls 1 + tier
 * d20s that stay on the sheet, and any d20 test card of an ally or an enemy shows a *Replace d20* button that swaps one of them in. A number
 * is gone once used or at the next long rest. Whether the roller is sensed, and the reaction itself, are the table's call.
 */
import { poolHooks, registerD20Pool } from '../../../core/d20-pool.js';
import { matchFor } from '../../../data/handbook-ids.js';
import { FORTUNE_POOL, fortuneSize } from '../../../rules/truthwatcher.js';

registerD20Pool({
  id: FORTUNE_POOL,
  featureId: 'talent.alter-fortune',
  label: 'SARGAS_CA.Talents.AlterFortune.Label',
  size: (actor) => fortuneSize(Number(actor?.system?.tier)),
  refill: 'long-rest',
  who: ['ally', 'enemy'],
});

/** @type {import('../../../rules/feature-descriptor.js').FeatureDescriptor} */
export const alterFortune = {
  id: 'talent.alter-fortune',
  group: 'radiant.truthwatcher',
  match: matchFor('talent.alter-fortune'),
  defaultMode: 'prompt',
  hooks: { ...poolHooks(FORTUNE_POOL) },
};
