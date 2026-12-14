'use strict';

// Guard the migration contract before production code is split into modules.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const exists = file => fs.existsSync(path.join(root, file));

const html = read('index.html');
const app = read('app.js');
const loader = read('tests/load.js');
const unit = read('tests/unit.test.js');
const fsrs = read('src/domain/fsrs.js');
const quiz = read('src/domain/quiz.js');
const statistics = read('src/domain/statistics.js');
const state = read('src/core/state.js');
const pkg = JSON.parse(read('package.json'));
const workflow = read('.github/workflows/test.yml');

assert.match(html, /<script\s+type=["']module["']\s+src=["'](?:\.\/)?app\.js["']\s*>/i,
  'index.html must load app.js as a native ES module');

const imports = [...app.matchAll(/^import\s+(?:\{([^}]+)\}|[^'"]+)\s+from\s+['"]([^'"]+)['"];?\s*$/gm)];
assert.ok(imports.length > 0, 'app.js should declare its module dependencies explicitly');

for (const [, bindings, specifier] of imports) {
  assert.ok(specifier.startsWith('./') || specifier.startsWith('../'),
    'runtime imports must remain local and auditable: ' + specifier);
  const target = path.posix.normalize(path.posix.join(path.posix.dirname('app.js'), specifier));
  assert.ok(!target.startsWith('../') && exists(target),
    'runtime import target must exist inside the repository: ' + specifier);
  if (bindings) {
    const source = read(target);
    for (const binding of bindings.split(',').map(x => x.trim().split(/\s+as\s+/)[0]).filter(Boolean)) {
      assert.match(source, new RegExp('\\bexport\\s+(?:const|let|var|function|class)\\s+' + binding.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b'),
        target + ' must export imported binding ' + binding);
    }
  }
}

assert.match(app, /from ['"]\.\/src\/domain\/fsrs\.js['"]/);
assert.match(fsrs, /export function fsrs\(/);
assert.ok(app.includes("from './src/domain/quiz.js'") || app.includes('from "./src/domain/quiz.js"'));
assert.ok(quiz.includes('export function isQuizAnswerCorrect('));
assert.ok(app.includes("from './src/domain/statistics.js'"));
assert.ok(statistics.includes('export function calculateStreak('));
assert.ok(app.includes("from './src/core/state.js'"));
assert.ok(state.includes('export function createUiState('));
assert.ok(loader.includes('src/core/state.js'));
assert.ok(statistics.includes('export function buildDailyStats('));
assert.ok(loader.includes('src/domain/statistics.js'));
assert.ok(loader.includes('src/domain/quiz.js'));
assert.match(loader, /i18n\.js/);
assert.match(loader, /data\.js/);
assert.match(loader, /src\/domain\/fsrs\.js/);
assert.match(loader, /app\.js/);
assert.ok(unit.includes("require('./load.js')"),
  'characterization tests must continue to use the compatibility loader until migrated deliberately');

for (const script of ['test', 'e2e', 'test:rules', 'test:statistics', 'test:state']) {
  assert.ok(typeof pkg.scripts?.[script] === 'string' && pkg.scripts[script].length,
    'package.json must retain the ' + script + ' script');
}
assert.match(pkg.scripts.test, /unit\.test\.js/);
assert.match(pkg.scripts.test, /smoke\.test\.js/);
assert.match(workflow, /run:\s*npm run e2e/);
assert.doesNotMatch(workflow, /continue-on-error:\s*true/,
  'browser E2E failures must remain fatal to CI');

for (const file of [
  'tests/unit.test.js',
  'tests/fsrs.test.js',
  'src/domain/fsrs.js',
  'src/domain/quiz.js',
  'tests/quiz.test.js',
  'tests/statistics.test.js',
  'src/domain/statistics.js',
  'src/core/state.js',
  'tests/state.test.js',
  'tests/smoke.test.js',
  'tests/e2e/app.spec.js',
  'tests/firestore.rules.test.js',
  'tests/load.js',
  'docs/ARCHITECTURE.md'
]) {
  assert.ok(exists(file), 'required test or architecture file is missing: ' + file);
}

console.log('Architecture contract passed');
