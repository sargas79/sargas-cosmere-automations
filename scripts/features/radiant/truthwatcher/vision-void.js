// @ts-check
/**
 * Vision Void (Truthwatcher, Handbook p. 188). The character, and each ally inside the Truthwatcher's spren bond range, refuse an enemy's
 * rerolls and replacements of their dice: the d20 pool's *Replace d20* button (core/d20-pool.js) is not shown for their cards and the
 * replacement is refused if it is tried anyway. The part about enemies never seeing visions of an event is played at the table.
 */
import { sceneActors, isAlly } from '../../../core/allies.js';
import { registerRerollImmunity } from '../../../core/d20-pool.js';
import { withinSprenBond } from '../../../core/surges.js';
import { matchFor } from '../../../data/handbook-ids.js';
import { hasActiveTalent } from '../../talents/shared.js';

const KEY = 'talent.vision-void';

/**
 * Is this roller covered by a Vision Void: their own, or an ally's whose spren bond range reaches them?
 * @param {any} roller
 */
export function coveredByVisionVoid(roller) {
  if (hasActiveTalent(roller, KEY)) return true;
  return sceneActors().some((holder) => holder.uuid !== roller.uuid && hasActiveTalent(holder, KEY) && isAlly(holder, roller) && withinSprenBond(holder, roller));
}

registerRerollImmunity(({ roller }) => coveredByVisionVoid(roller));

/** @type {import('../../../rules/feature-descriptor.js').FeatureDescriptor} */
export const visionVoid = {
  id: KEY,
  group: 'radiant.truthwatcher',
  match: matchFor(KEY),
  defaultMode: 'auto',
};
