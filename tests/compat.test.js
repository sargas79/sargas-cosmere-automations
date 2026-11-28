import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { checkCompat, compatProblems, compatReport } from '../scripts/core/compat.js';

const MOD = 'sargas-cosmere-automations';

let warnings;
let saved;
let stored;

function install({ version = '3.1.2', modules = ['cosmere-rpg-stormlight-handbook'], active = modules, isGM = true } = {}) {
  warnings = [];
  saved = [];
  stored = '';
  const has = new Set(modules);
  const on = new Set(active);
  globalThis.game = {
    version: '13.351',
    system: { id: 'cosmere-rpg', version },
    modules: { has: (id) => has.has(id), get: (id) => (has.has(id) ? { active: on.has(id) } : undefined) },
    user: { isGM },
    i18n: { format: (key, data) => `${key} ${JSON.stringify(data)}` },
    settings: {
      get: (scope, key) => (scope === MOD && key === 'compatAck' ? stored : undefined),
      set: async (scope, key, value) => { saved.push(value); stored = value; },
    },
  };
  globalThis.ui = { notifications: { warn: (message) => warnings.push(message) } };
}

beforeEach(() => install());
afterEach(() => {
  for (const key of ['game', 'ui']) delete globalThis[key];
});

test('the report says what is installed and active', () => {
  install({ modules: ['cosmere-rpg-stormlight-handbook', 'sargas-cosmere-infusion'], active: ['sargas-cosmere-infusion'] });
  const report = compatReport();
  assert.equal(report.system.status, 'supported');
  assert.deepEqual(report.handbook, { installed: true, active: false });
  assert.deepEqual(report.infusion, { installed: true, active: true });
});

test('a 3.1.x system with the Handbook active needs no warning', () => {
  assert.deepEqual(compatProblems(compatReport()), []);
  checkCompat();
  assert.deepEqual(warnings, []);
});

test('an older or newer system line warns', () => {
  install({ version: '3.0.4' });
  assert.equal(compatProblems(compatReport())[0][0], 'SARGAS_CA.Compat.SystemOlder');
  install({ version: '3.2.0' });
  assert.equal(compatProblems(compatReport())[0][0], 'SARGAS_CA.Compat.SystemNewer');
});

test('a missing or disabled Handbook warns', () => {
  install({ modules: [] });
  assert.deepEqual(compatProblems(compatReport()).map(([key]) => key), ['SARGAS_CA.Compat.NoHandbook']);
  install({ modules: ['cosmere-rpg-stormlight-handbook'], active: [] });
  assert.deepEqual(compatProblems(compatReport()).map(([key]) => key), ['SARGAS_CA.Compat.NoHandbook']);
});

test('the GM is warned once for a situation, not on every reload', () => {
  install({ modules: [] });
  checkCompat();
  assert.equal(warnings.length, 1);
  assert.equal(saved.length, 1);
  checkCompat();
  assert.equal(warnings.length, 1);
});

test('a changed situation warns again', () => {
  install({ modules: [] });
  checkCompat();
  const acknowledged = stored;
  install({ modules: [], version: '3.2.0' });
  stored = acknowledged;
  checkCompat();
  assert.equal(warnings.length, 2);
});

test('players are never warned', () => {
  install({ modules: [], isGM: false });
  checkCompat();
  assert.deepEqual(warnings, []);
  assert.deepEqual(saved, []);
});
