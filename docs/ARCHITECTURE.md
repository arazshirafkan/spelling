# Architecture and modular-refactor plan

## Runtime entry point

The browser loads `app.js` as the application ES-module entry point from `index.html`.
The entry point imports:

- `i18n.js`: the `TXT` translation catalogue.
- `data.js`: `SENT`, `DICT`, and `MEAN`.
- `src/domain/fsrs.js`: the pure FSRS-4.5 scheduling algorithm.
- `src/domain/quiz.js`: pure quiz answer normalization, answer comparison, missing-letter prompts, and scrambled-word generation.

Most application responsibilities remain coupled inside `app.js`, including application state, persistence, Firebase integration, dictionary and speech services, other learning logic, view rendering, actions, event delegation, and startup.

## Current test architecture

- `tests/unit.test.js` extracts pure learning logic from the application source and checks it in a Node VM-like function context.
- `tests/fsrs.test.js` imports the extracted FSRS module directly and checks its scheduling behavior.
- `tests/quiz.test.js` imports the extracted quiz helpers directly and checks answer matching and prompt generation.
- `tests/smoke.test.js` runs the application against a lightweight fake browser.
- `tests/load.js` is a compatibility loader: it concatenates the translation catalogue, data exports, extracted pure domain module, and application source after removing ESM syntax. It remains a legacy adapter for characterization tests.
- `tests/e2e/` exercises the browser UI with Playwright.
- `tests/firestore.rules.test.js` checks Firestore rules against the emulator.

The characterization tests remain in place while code is moved. Do not silently weaken, skip, or replace them during refactoring.

## Target module boundaries

| Area | Intended responsibility | Must not own |
|---|---|---|
| `src/core` | app bootstrap, shared state contracts, event wiring | business rules or DOM templates |
| `src/data` | local persistence, migration, profile storage | Firebase transport or view rendering |
| `src/services` | Firebase, dictionary network access, speech, OCR | learning policy or page composition |
| `src/domain` | spelling validation, quiz progression, FSRS, statistics | browser globals, DOM, network calls |
| `src/ui` | views, components, user actions, navigation | direct persistence implementation |
| `src/i18n` | translation catalogue and translation helpers | application state and business logic |

`src/domain/fsrs.js` is the first extracted domain module. It owns the FSRS-4.5 default weights, difficulty initialization, retrievability and interval calculations, and the state-mutating `fsrs` scheduling function. It has no browser or DOM dependencies. The application imports it directly, while the compatibility loader includes it for the existing smoke-test harness.

Keep `data.js` and `i18n.js` as compatibility entry points until their consumers have migrated and tests prove the replacement is equivalent.

## Migration rules

1. Move one responsibility at a time; avoid a large rewrite.
2. Preserve visible behavior, local-storage keys, Firestore document shapes, and share/challenge URLs.
3. Keep Firestore security rules and their emulator tests unchanged unless a separately reviewed security change is required.
4. Keep Playwright E2E tests mandatory in CI.
5. Add focused tests for extracted pure modules before switching production imports.
6. Do not make test-only production branches or introduce fake implementations into runtime code.
7. Keep each migration pull request small enough to review and revert independently.
8. Do not delete `tests/load.js` until unit and smoke tests no longer depend on its concatenation contract.

## FSRS extraction milestone

This change extracts the existing FSRS-4.5 implementation from `app.js` into `src/domain/fsrs.js`. It preserves the default weights, grade selection, difficulty and stability updates, retention handling, interval clamping, and card fields (`s`, `d`, `l`, `iv`, and `due`). A focused test suite covers initial scheduling, successful reviews, lapses, fast answers, and custom retention. No storage schema, Firebase behavior, UI, or Firestore rules are changed.


## Quiz domain extraction

The quiz module contains deterministic, browser-independent helpers used by the quiz flow: answer normalization and comparison (including the existing case-sensitive setting and phrase punctuation behavior), missing-letter prompt generation, and scrambled-word generation. Quiz rendering, timers, speech, persistence, list progress updates, and Firebase challenge handling remain in `app.js`; this first extraction deliberately avoids moving side-effectful orchestration.


## Statistics domain extraction

The statistics module contains pure calculations for streaks, XP and levels, daily and weekly summaries, activity-calendar counts, exercise-kind frequencies, achievement eligibility, slow and difficult words, per-list summaries, and the family leaderboard. It has no browser, storage, or DOM dependencies. The report view remains responsible for formatting these results into UI. Focused tests cover the calculations; the existing characterization, smoke, Firestore, and browser E2E suites remain required.


## Transient UI state extraction

The first state milestone moves the shared transient UI fields for the install prompt, last view, menu page size, shared-word picker, and word sorting into the browser-independent `src/core/state.js` factory. The application creates one state object and continues to own all event handling and rendering. Account/session state, persistence-backed data, quiz progression, audio resources, and service state remain in `app.js` for later separately tested migrations. The compatibility loader includes the new module so existing smoke tests continue to exercise the same runtime paths.
