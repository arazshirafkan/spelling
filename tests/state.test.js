'use strict';

const assert = require('node:assert/strict');

(async () => {
  const { createUiState } = await import('../src/core/state.js');
  const first = createUiState();
  assert.deepEqual(first, {
    installPrompt: null,
    lastView: null,
    menuPageSize: 100,
    sharedWords: [],
    wordSort: ''
  }, 'UI state starts with the existing application defaults');

  first.installPrompt = { prompt() {} };
  first.lastView = 'home';
  first.menuPageSize = 200;
  first.sharedWords.push('example');
  first.wordSort = 'az';
  assert.equal(first.installPrompt !== null, true);
  assert.equal(first.lastView, 'home');
  assert.equal(first.menuPageSize, 200);
  assert.deepEqual(first.sharedWords, ['example']);
  assert.equal(first.wordSort, 'az');

  const second = createUiState();
  assert.notEqual(first, second, 'each app instance receives an independent state object');
  assert.notEqual(first.sharedWords, second.sharedWords, 'mutable collections are not shared');
  assert.equal(second.menuPageSize, 100);
  assert.deepEqual(second.sharedWords, []);
  console.log('UI state module tests passed');
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
