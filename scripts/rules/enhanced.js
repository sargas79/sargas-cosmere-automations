// @ts-check
/**
 * Enhanced (Handbook p. 294): an attribute bonus per instance, cumulative, one or more attributes at a time. Pure.
 * Only instances this module created carry data; an Enhanced effect from elsewhere (the Handbook's Enhance action)
 * brings its own changes and is left alone, so nothing is counted twice.
 */
import { PATHS } from './paths.js';
import { add } from './effect-changes.js';
import { managedMeta } from './effect-changes.js';

/**
 * Total bonus per attribute from the instance effects that carry `{ attribute, bonus }`.
 * @param {Iterable<any>} effects
 * @returns {Record<string, number>}
 */
export function enhancedBonuses(effects) {
  /** @type {Record<string, number>} */
  const totals = {};
  for (const effect of effects) {
    const data = managedMeta(effect.flags)?.data;
    if (typeof data?.attribute !== 'string' || !Number.isFinite(data.bonus)) continue;
    totals[data.attribute] = (totals[data.attribute] ?? 0) + data.bonus;
  }
  for (const key of Object.keys(totals)) if (totals[key] === 0) delete totals[key];
  return totals;
}

/**
 * One effect spec per Enhanced attribute: an ADD on that attribute's bonus. The attribute bonus reaches tests, initiative and
 * movement (Speed) but not defenses or maximum health, focus and Investiture (docs/spike-findings.md, R2).
 * @param {Record<string, number>} totals
 * @param {(attribute: string, bonus: number) => string} nameFor
 */
export function enhancedSpecs(totals, nameFor) {
  return Object.entries(totals).map(([attribute, bonus]) => ({
    key: `attr-${attribute}`,
    name: nameFor(attribute, bonus),
    changes: [add(PATHS.attributeBonus(attribute), bonus)],
    data: { attribute, bonus },
  }));
}
