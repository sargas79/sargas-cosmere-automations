// @ts-check
/**
 * Enhanced (Handbook p. 294): each instance (made with `api.conditions.apply(actor, 'enhanced', { data: { attribute, bonus } })`
 * or the Shift-click dialog) adds its bonus to one attribute. The sums per attribute become managed effects, which
 * reach that attribute's tests and, for Speed, the movement rate, but never defenses or maximum resources.
 * Talent features read the bonus with `api.conditions.enhancedBonus(actor, attribute)`.
 */
import { enhancedBonuses, enhancedSpecs } from '../../rules/enhanced.js';

/** @param {string} attribute */
const attributeLabel = (attribute) => game.i18n.localize(CONFIG.COSMERE?.attributes?.[attribute]?.label ?? attribute);

/**
 * The Enhanced bonus an actor has on an attribute from this module's instances.
 * @param {any} actor
 * @param {string} attribute
 */
export function enhancedBonus(actor, attribute) {
  const effects = Array.from(actor?.effects ?? []).filter((/** @type {any} */ e) => e.statuses?.has('enhanced') && !e.disabled);
  return enhancedBonuses(effects)[attribute] ?? 0;
}

/** @type {import('../../rules/feature-descriptor.js').FeatureDescriptor} */
export const enhanced = {
  id: 'condition.enhanced',
  group: 'conditions',
  match: { status: 'enhanced' },
  defaultMode: 'auto',
  effects: (ctx) =>
    enhancedSpecs(enhancedBonuses(ctx.matched), (attribute, bonus) =>
      game.i18n.format('SARGAS_CA.Conditions.Enhanced.EffectName', { bonus: bonus > 0 ? `+${bonus}` : String(bonus), attribute: attributeLabel(attribute) }),
    ),
};
