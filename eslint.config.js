// Flat ESLint config (ESLint 9+).
// We keep the rule set tight: no implicit globals (catches accidental leakage
// between scripts), no unused vars, no `var`, no console.error
// in production paths (console.warn is fine for the degradation reporting).

const globals = require('globals');

module.exports = [
  {
    ignores: ['node_modules/**', 'dist/**', '.dev/**', 'docs/**', '*.zip', 'test-results/**', 'playwright-report/**'],
  },
  {
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'script',
      globals: {
        ...globals.browser,
        chrome: 'readonly',
      },
    },
    rules: {
      'no-implicit-globals': 'error',
      'no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrorsIgnorePattern: '^_' },
      ],
      'no-var': 'error',
      'prefer-const': 'error',
      eqeqeq: ['error', 'smart'],
      'no-undef': 'error',
    },
  },
  {
    files: ['background.js'],
    languageOptions: {
      sourceType: 'script',
      globals: {
        chrome: 'readonly',
      },
    },
  },
  {
    files: ['lib.js', 'storage.js'],
    languageOptions: {
      globals: {
        module: 'writable',
        chrome: 'readonly',
      },
    },
    rules: {
      // lib.js and storage.js are loaded as content scripts ahead of content/
      // and are expected to expose their top-level functions to the same
      // isolated world. Globals here are intentional.
      'no-implicit-globals': 'off',
    },
  },
  {
    // These share one global scope with lib.js and storage.js, so ESLint can't
    // see where a name comes from. tsc can, and reports undefined names.
    files: ['content/**/*.js', 'options/**/*.js'],
    rules: { 'no-undef': 'off' },
  },
  {
    // Top-level names here are used from other content/ files.
    // tests/repo.test.js catches the ones nothing uses.
    files: ['content/**/*.js'],
    rules: {
      'no-implicit-globals': 'off',
      'no-unused-vars': [
        'error',
        { vars: 'local', argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrorsIgnorePattern: '^_' },
      ],
    },
  },
  {
    files: ['tests/**/*.js'],
    languageOptions: {
      sourceType: 'commonjs',
      globals: {
        ...globals.node,
      },
    },
  },
  {
    files: ['e2e/**/*.js', 'playwright.config.js', 'tools/**/*.js'],
    languageOptions: {
      sourceType: 'commonjs',
      globals: {
        ...globals.node,
      },
    },
  },
  {
    files: ['eslint.config.js'],
    languageOptions: {
      sourceType: 'commonjs',
      globals: {
        ...globals.node,
      },
    },
  },
];
