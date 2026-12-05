// @ts-check
/**
 * The Handbook ID check as a pure function: the module's id map against an index of the Handbook compendia.
 * No Foundry globals, so it is tested with a fake index.
 *
 * @typedef {{ name?: string, type?: string, pack?: string, uuid?: string, system?: { id?: string, power?: string | null, modality?: string | null }, effects?: Array<{ changes?: unknown[] }> | null }} IndexEntry
 * @typedef {{ name?: string, type: string, id: string, power?: string, modality?: string, verified?: boolean, pattern?: boolean }} MapEntry
 *
 * @typedef {Object} Report
 * @property {number} checked Entries of the map that were looked up.
 * @property {number} found Entries that matched exactly one item.
 * @property {Array<{ feature: string, expected: { type: string, id: string, power?: string, modality?: string }, suggestion: { id: string, power: string | null, name: string, distance: number } | null }>} missing
 * @property {Array<{ feature: string, count: number, powers: Array<string | null> }>} ambiguous Ids that match several items where `power` would tell them apart.
 * @property {Array<{ feature: string, item: string, pack: string, effects: number }>} withEffects Matched items that already carry effects with changes.
 * @property {string[]} unverified Feature keys whose id has no real source yet.
 * @property {string[]} unverifiedAndMissing The unverified keys that were not found: the ones to fix first.
 */

/**
 * Edit distance between two short strings.
 * @param {string} a
 * @param {string} b
 */
export function editDistance(a, b) {
  const row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let previous = row[0];
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const temp = row[j];
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, previous + (a[i - 1] === b[j - 1] ? 0 : 1));
      previous = temp;
    }
  }
  return row[b.length];
}

/** @param {IndexEntry} item @param {MapEntry} entry */
function matches(item, entry) {
  if (item.type !== entry.type || item.system?.id !== entry.id) return false;
  if (entry.power !== undefined && item.system?.power !== entry.power) return false;
  if (entry.modality !== undefined && item.system?.modality !== entry.modality) return false;
  return true;
}

/** @param {IndexEntry} item */
function hasChanges(item) {
  return (item.effects ?? []).reduce((sum, effect) => sum + ((effect.changes?.length ?? 0) > 0 ? 1 : 0), 0);
}

/**
 * @param {Record<string, MapEntry>} map Feature key -> entry (see data/handbook-ids.js).
 * @param {Iterable<IndexEntry>} index Items of the Handbook packs.
 * @returns {Report}
 */
export function buildReport(map, index) {
  const items = Array.from(index);
  /** @type {Report} */
  const report = { checked: 0, found: 0, missing: [], ambiguous: [], withEffects: [], unverified: [], unverifiedAndMissing: [] };

  for (const [feature, entry] of Object.entries(map)) {
    if (entry.pattern) continue; // ids that carry a suffix (the order): matched by pattern in code, not by this check
    report.checked++;
    if (!entry.verified) report.unverified.push(feature);
    const hits = items.filter((item) => matches(item, entry));

    if (hits.length === 0) {
      const sameType = items.filter((item) => item.type === entry.type && typeof item.system?.id === 'string');
      let best = null;
      for (const item of sameType) {
        const distance = editDistance(entry.id, /** @type {string} */ (item.system?.id));
        if (!best || distance < best.distance) {
          best = { id: /** @type {string} */ (item.system?.id), power: item.system?.power ?? null, name: item.name ?? '', distance };
        }
      }
      const limit = Math.max(3, Math.floor(entry.id.length / 3));
      const { type, id, power, modality } = entry;
      report.missing.push({ feature, expected: { type, id, ...(power ? { power } : {}), ...(modality ? { modality } : {}) }, suggestion: best && best.distance <= limit ? best : null });
      if (!entry.verified) report.unverifiedAndMissing.push(feature);
      continue;
    }

    report.found++;
    if (hits.length > 1) {
      const powers = [...new Set(hits.map((item) => item.system?.power ?? null))];
      if (entry.power === undefined && powers.length > 1) report.ambiguous.push({ feature, count: hits.length, powers });
    }
    for (const item of hits) {
      const effects = hasChanges(item);
      if (effects) report.withEffects.push({ feature, item: item.name ?? entry.id, pack: item.pack ?? '', effects });
    }
  }
  return report;
}
