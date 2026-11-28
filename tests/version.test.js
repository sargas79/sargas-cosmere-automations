import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classifySystemVersion, compareVersions, parseVersion } from '../scripts/rules/version.js';

const range = { minimum: '3.1.0', supported: '3.1' };

test('parseVersion reads major.minor.patch and tolerates a v prefix and suffixes', () => {
  assert.deepEqual(parseVersion('3.1.2'), { major: 3, minor: 1, patch: 2 });
  assert.deepEqual(parseVersion('v3.1'), { major: 3, minor: 1, patch: 0 });
  assert.deepEqual(parseVersion('3.1.2-beta.1'), { major: 3, minor: 1, patch: 2 });
  assert.equal(parseVersion('nope'), null);
  assert.equal(parseVersion(undefined), null);
});

test('compareVersions orders by major, minor, patch', () => {
  const v = (s) => parseVersion(s);
  assert.ok(compareVersions(v('3.1.2'), v('3.1.10')) < 0);
  assert.ok(compareVersions(v('3.2.0'), v('3.1.9')) > 0);
  assert.equal(compareVersions(v('3.1.0'), v('3.1.0')), 0);
  assert.ok(compareVersions(v('4.0.0'), v('3.9.9')) > 0);
});

test('every 3.1.x from 3.1.0 is supported', () => {
  assert.equal(classifySystemVersion('3.1.0', range), 'supported');
  assert.equal(classifySystemVersion('3.1.2', range), 'supported');
  assert.equal(classifySystemVersion('3.1.99', range), 'supported');
});

test('older and newer lines are flagged', () => {
  assert.equal(classifySystemVersion('3.0.5', range), 'older');
  assert.equal(classifySystemVersion('2.9.0', range), 'older');
  assert.equal(classifySystemVersion('3.2.0', range), 'newer');
  assert.equal(classifySystemVersion('4.0.0', range), 'newer');
});

test('an unreadable version is unknown', () => {
  assert.equal(classifySystemVersion(undefined, range), 'unknown');
  assert.equal(classifySystemVersion('dev', range), 'unknown');
});
