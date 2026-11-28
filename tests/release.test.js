import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RUNTIME_PATHS, applyRelease, versionFromTag } from '../tools/release-lib.mjs';

test('versionFromTag strips the v and refs prefix', () => {
  assert.equal(versionFromTag('v1.2.3'), '1.2.3');
  assert.equal(versionFromTag('refs/tags/v0.1.0'), '0.1.0');
  assert.equal(versionFromTag('v2.0.0-beta.1'), '2.0.0-beta.1');
});

test('versionFromTag rejects tags that are not versions', () => {
  assert.throws(() => versionFromTag('release-1'));
  assert.throws(() => versionFromTag('v1.2'));
  assert.throws(() => versionFromTag(''));
});

test('applyRelease writes version and URLs without touching other fields', () => {
  const out = applyRelease({ id: 'x', version: '0.0.0', esmodules: ['a.js'] }, { version: '1.2.3', repo: 'sargas79/sargas-cosmere-automations' });
  assert.equal(out.id, 'x');
  assert.deepEqual(out.esmodules, ['a.js']);
  assert.equal(out.version, '1.2.3');
  assert.equal(out.manifest, 'https://github.com/sargas79/sargas-cosmere-automations/releases/latest/download/module.json');
  assert.equal(out.download, 'https://github.com/sargas79/sargas-cosmere-automations/releases/download/v1.2.3/module.zip');
});

test('applyRelease refuses a malformed repository', () => {
  assert.throws(() => applyRelease({}, { version: '1.0.0', repo: 'nope' }));
});

test('runtime paths exclude dev folders', () => {
  for (const dev of ['tests', 'tools', 'docs', 'node_modules', 'package.json']) {
    assert.ok(!RUNTIME_PATHS.includes(dev), `${dev} must not ship`);
  }
  assert.ok(RUNTIME_PATHS.includes('module.json'));
  assert.ok(RUNTIME_PATHS.includes('scripts'));
});
