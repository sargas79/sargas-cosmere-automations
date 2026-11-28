// @ts-check
/**
 * Version checks for the compatibility warning. Pure: no Foundry globals.
 */

/**
 * @param {unknown} version For example `3.1.2` or `v3.1.2-beta`.
 * @returns {{ major: number, minor: number, patch: number } | null}
 */
export function parseVersion(version) {
  const match = /^v?(\d+)\.(\d+)(?:\.(\d+))?/.exec(String(version ?? '').trim());
  if (!match) return null;
  return { major: Number(match[1]), minor: Number(match[2]), patch: Number(match[3] ?? 0) };
}

/**
 * @param {{ major: number, minor: number, patch: number }} a
 * @param {{ major: number, minor: number, patch: number }} b
 * @returns {number} Negative when `a` is older than `b`, 0 when equal, positive when newer.
 */
export function compareVersions(a, b) {
  return a.major - b.major || a.minor - b.minor || a.patch - b.patch;
}

/**
 * How a system version relates to what the module was written for.
 * - `supported`: the supported major.minor (for example any 3.1.x), and at least the minimum.
 * - `older`: below the supported line.
 * - `newer`: a later major.minor; it may work, but hooks and data paths were not checked.
 * - `unknown`: the version could not be read.
 * @param {unknown} version
 * @param {{ minimum: string, supported: string }} range `supported` is `major.minor`.
 * @returns {'supported' | 'older' | 'newer' | 'unknown'}
 */
export function classifySystemVersion(version, range) {
  const actual = parseVersion(version);
  const minimum = parseVersion(range.minimum);
  const line = parseVersion(range.supported);
  if (!actual || !minimum || !line) return 'unknown';
  if (compareVersions(actual, minimum) < 0) return 'older';
  if (actual.major === line.major && actual.minor === line.minor) return 'supported';
  return actual.major > line.major || (actual.major === line.major && actual.minor > line.minor) ? 'newer' : 'older';
}
