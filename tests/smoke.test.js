import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { MODULE_ID, MODES, MODE_LIST } from '../scripts/constants.js';

const readJson = async (path) => JSON.parse(await readFile(new URL(path, import.meta.url), 'utf8'));

test('module.json id matches the constants', async () => {
  const manifest = await readJson('../module.json');
  assert.equal(manifest.id, MODULE_ID);
  assert.deepEqual(manifest.esmodules, ['scripts/main.js']);
});

test('module.json lists the language file and the system requirement', async () => {
  const manifest = await readJson('../module.json');
  assert.equal(manifest.languages[0].path, 'lang/en.json');
  assert.equal(manifest.relationships.systems[0].id, 'cosmere-rpg');
  assert.equal(manifest.relationships.systems[0].compatibility.minimum, '3.1.0');
});

test('lang file keeps everything under one namespace', async () => {
  const lang = await readJson('../lang/en.json');
  assert.deepEqual(Object.keys(lang), ['SARGAS_CA']);
});

test('mode list is auto, prompt, off', () => {
  assert.deepEqual([...MODE_LIST], [MODES.AUTO, MODES.PROMPT, MODES.OFF]);
});
