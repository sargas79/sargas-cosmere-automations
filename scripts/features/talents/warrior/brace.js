// @ts-check
/**
 * The Brace marker (building block of the Warrior talents): using the Brace action marks the character until the start of
 * their next turn (core/brace.js). Defensive Position and Formation Drills read the marker; nothing else changes.
 */
import { startBrace } from '../../../core/brace.js';
import { error } from '../../../core/log.js';
import { isBraceAction } from '../../../rules/warrior.js';

/** @type {import('../../../rules/feature-descriptor.js').FeatureDescriptor} */
export const brace = {
  id: 'warrior.brace',
  group: 'talents.warrior',
  defaultMode: 'auto',
  hooks: {
    useItem(ctx) {
      if (!isBraceAction(ctx.item)) return;
      startBrace(ctx.actor).catch((err) => error('Could not mark the Brace action', err));
    },
  },
};
