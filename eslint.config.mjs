import js from '@eslint/js';
import globals from 'globals';

/** Globals that Foundry and the cosmere-rpg system provide at runtime. */
const foundryGlobals = Object.fromEntries(
  [
    'game', 'ui', 'canvas', 'CONFIG', 'CONST', 'Hooks', 'foundry', 'ChatMessage', 'Roll', 'Actor', 'Item',
    'ActiveEffect', 'User', 'Combat', 'Combatant', 'Handlebars', 'FormDataExtended', 'fromUuid', 'fromUuidSync',
    'cosmereRPG',
  ].map((name) => [name, 'readonly']),
);

/** Globals that pure rule modules must never touch. */
const forbiddenInRules = [
  'game', 'ui', 'canvas', 'CONFIG', 'CONST', 'Hooks', 'foundry', 'ChatMessage', 'Roll', 'fromUuid', 'fromUuidSync',
  'window', 'document', 'localStorage', 'navigator',
];

export default [
  { ignores: ['node_modules/**', 'dist/**'] },
  js.configs.recommended,
  {
    files: ['scripts/**/*.js'],
    languageOptions: {
      ecmaVersion: 2023,
      sourceType: 'module',
      globals: { ...globals.browser, ...foundryGlobals },
    },
    rules: {
      'no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
      eqeqeq: ['error', 'always', { null: 'ignore' }],
      'prefer-const': 'error',
    },
  },
  {
    files: ['scripts/rules/**/*.js'],
    rules: {
      'no-restricted-globals': [
        'error',
        ...forbiddenInRules.map((name) => ({ name, message: 'scripts/rules must stay free of Foundry and browser globals.' })),
      ],
    },
  },
  {
    files: ['tests/**/*.js', 'tools/**/*.mjs', 'eslint.config.mjs'],
    languageOptions: {
      ecmaVersion: 2023,
      sourceType: 'module',
      globals: { ...globals.node },
    },
    rules: {
      'no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
      eqeqeq: ['error', 'always', { null: 'ignore' }],
      'prefer-const': 'error',
    },
  },
];
