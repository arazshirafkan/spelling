// Transient UI state shared by app views and event handlers.
// Keep this module free of browser globals and application side effects.
export function createUiState() {
  return {
    installPrompt: null,
    lastView: null,
    menuPageSize: 100,
    sharedWords: [],
    wordSort: ''
  };
}
