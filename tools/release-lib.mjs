// Pure helpers for the release workflow. Kept free of file access so tests can import them.

/** Files and folders that ship in module.zip. Everything else (tests, tools, docs, node_modules) stays out. */
export const RUNTIME_PATHS = ['module.json', 'scripts', 'templates', 'styles', 'lang', 'assets', 'README.md', 'LICENSE'];

const SEMVER = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;

/**
 * Turns a git tag such as `v1.2.3` into `1.2.3`.
 * @param {string} tag
 * @returns {string}
 */
export function versionFromTag(tag) {
  const version = String(tag ?? '').replace(/^refs\/tags\//, '').replace(/^v/, '');
  if (!SEMVER.test(version)) throw new Error(`Tag "${tag}" is not a version like v1.2.3`);
  return version;
}

/**
 * Returns a copy of a module manifest with the release version and URLs written in.
 * `manifest` always points at the latest release (what Foundry's installer uses);
 * `download` points at the zip of this exact version.
 * @param {Record<string, unknown>} manifest
 * @param {{ version: string, repo: string }} release `repo` is `owner/name`.
 */
export function applyRelease(manifest, { version, repo }) {
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) throw new Error(`Repository "${repo}" is not owner/name`);
  const base = `https://github.com/${repo}/releases`;
  return {
    ...manifest,
    version,
    url: `https://github.com/${repo}`,
    bugs: `https://github.com/${repo}/issues`,
    manifest: `${base}/latest/download/module.json`,
    download: `${base}/download/v${version}/module.zip`,
  };
}
