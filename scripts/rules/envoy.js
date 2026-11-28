// @ts-check
/**
 * Rules of the Envoy path (Handbook pp. 83-89) as pure functions. No Foundry globals.
 */

/**
 * How many of the targeted characters a Rousing Presence or Steadfast Challenge reaches, and what the extra ones cost.
 * One target is free; each further one costs 1 focus, up to the number Practiced Oratory allows.
 * @param {{ requested: number, extraAllowed: number }} input
 * @returns {{ count: number, extra: number, ignored: number }} `count` targets used, `extra` of them paid for, `ignored` dropped.
 */
export function planTargets({ requested, extraAllowed }) {
  const asked = Math.max(0, Math.trunc(requested) || 0);
  if (asked === 0) return { count: 0, extra: 0, ignored: 0 };
  const extra = Math.min(asked - 1, Math.max(0, Math.trunc(extraAllowed) || 0));
  return { count: 1 + extra, extra, ignored: asked - 1 - extra };
}
