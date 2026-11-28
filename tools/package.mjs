// Release packaging: node tools/package.mjs --tag v0.1.0 --repo owner/name
// Rewrites module.json (and package.json's version) for the tag and copies the runtime files into dist/.
import { cp, mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { basename } from 'node:path';
import { RUNTIME_PATHS, applyRelease, versionFromTag } from './release-lib.mjs';

const args = process.argv.slice(2);
const option = (name) => {
  const index = args.indexOf(`--${name}`);
  return index === -1 ? undefined : args[index + 1];
};

const tag = option('tag');
const repo = option('repo');
if (!tag || !repo) {
  console.error('Usage: node tools/package.mjs --tag v1.2.3 --repo owner/name');
  process.exit(1);
}

const version = versionFromTag(tag);

const manifest = JSON.parse(await readFile('module.json', 'utf8'));
await writeFile('module.json', `${JSON.stringify(applyRelease(manifest, { version, repo }), null, 2)}\n`);

const pkg = JSON.parse(await readFile('package.json', 'utf8'));
await writeFile('package.json', `${JSON.stringify({ ...pkg, version }, null, 2)}\n`);

await rm('dist', { recursive: true, force: true });
await mkdir('dist');
for (const path of RUNTIME_PATHS) {
  const exists = await stat(path).then(() => true, () => false);
  if (!exists) {
    console.warn(`skipped (missing): ${path}`);
    continue;
  }
  await cp(path, `dist/${path}`, { recursive: true, filter: (source) => basename(source) !== '.gitkeep' });
  console.log(`packed: ${path}`);
}
console.log(`Prepared ${version} for ${repo}`);
