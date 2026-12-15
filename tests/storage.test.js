'use strict';

// Characterize the existing persistence contract and extracted module behavior.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const plain = value => JSON.parse(JSON.stringify(value));
const app = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8');
const localStorageModule = fs.readFileSync(path.join(__dirname, '..', 'src/data/local-storage.js'), 'utf8')
  .replace(/^export /gm, '');
const indexedDbModule = fs.readFileSync(path.join(__dirname, '..', 'src/data/indexed-db.js'), 'utf8')
  .replace(/^export /gm, '');
const between = (start, end) => {
  const a = app.indexOf(start);
  const b = app.indexOf(end, a);
  assert.notEqual(a, -1, 'production source marker missing: ' + start);
  assert.notEqual(b, -1, 'production source end marker missing: ' + end);
  return app.slice(a, b);
};

function makeLocalStorage(seed) {
  const values = new Map(Object.entries(seed || {}));
  return {
    getItem(key) { return values.has(key) ? values.get(key) : null; },
    setItem(key, value) { values.set(String(key), String(value)); },
    removeItem(key) { values.delete(key); },
    clear() { values.clear(); },
    dump() { return Object.fromEntries(values); }
  };
}

function makeIndexedDB() {
  const databases = new Map();
  const request = producer => {
    const req = {};
    queueMicrotask(() => {
      try {
        req.result = producer();
        if (req.onsuccess) req.onsuccess({ target: req });
      } catch (error) {
        req.error = error;
        if (req.onerror) req.onerror({ target: req });
      }
    });
    return req;
  };
  return {
    open(name) {
      const req = {};
      queueMicrotask(() => {
        let db = databases.get(name);
        if (!db) {
          const stores = new Map();
          db = {
            createObjectStore(storeName) {
              if (!stores.has(storeName)) stores.set(storeName, new Map());
            },
            transaction(storeName) {
              const store = stores.get(storeName);
              assert.ok(store, 'object store must exist: ' + storeName);
              const tx = {
                objectStore() {
                  return {
                    get(key) { return request(() => store.get(key)); },
                    put(value, key) {
                      store.set(key, value);
                      queueMicrotask(() => { if (tx.oncomplete) tx.oncomplete(); });
                    },
                    delete(key) { store.delete(key); queueMicrotask(() => { if (tx.oncomplete) tx.oncomplete(); }); },
                    getAll() { return request(() => [...store.values()]); },
                    getAllKeys() { return request(() => [...store.keys()]); }
                  };
                }
              };
              return tx;
            }
          };
          databases.set(name, db);
          req.result = db;
          if (req.onupgradeneeded) req.onupgradeneeded({ target: req });
        } else {
          req.result = db;
        }
        if (req.onsuccess) req.onsuccess({ target: req });
      });
      return req;
    }
  };
}

function makeContext(extra) {
  let timerId = 0;
  const timers = new Map();
  const context = {
    localStorage: makeLocalStorage(),
    indexedDB: makeIndexedDB(),
    addEventListener() {},
    setTimeout(fn, delay) {
      const id = ++timerId;
      timers.set(id, { fn, delay });
      return id;
    },
    clearTimeout(id) { timers.delete(id); },
    URL: { createObjectURL() { return 'blob:test-' + (++timerId); } },
    fetch: async () => ({ ok: true, text: async () => 'apple\nBanana\napple\nbad word\n' }),
    PACKS: { demo: ['Demo', ['pear']] },
    UKUS: {},
    WL: null,
    console,
    ...extra
  };
  context.__timers = timers;
  return vm.createContext(context);
}

async function testLocalStorageAndProfiles() {
  const localStorage = makeLocalStorage({
    sp_pf: 'learner',
    sp2_guest: JSON.stringify({ 'L_guest': { v: { id: 'guest' }, u: 1 } })
  });
  const context = makeContext({ localStorage });
  const source = between("let ns='guest',D={}", '// ===== Dictionary');
  const api = vm.runInContext(
    localStorageModule + "\nconst day=t=>new Date(t).toLocaleDateString('en-CA');\n" + source +
    "\n({ loadNS, persist, put, flush, migrate, K, bk, get, profiles, sessions," +
    " getState:()=>({ns,D,pf}), setCloud:(c,u)=>{cloud=c;user=u}, namespaceStorageKey, readSelectedProfile, writeSelectedProfile, removeNamespace })",
    context
  );

  api.loadNS('guest');
  assert.equal(api.getState().ns, 'guest');
  assert.equal(api.namespaceStorageKey('guest'), 'sp2_guest');
  assert.equal(api.readSelectedProfile(localStorage), 'learner');
  api.writeSelectedProfile(localStorage, 'learner');
  assert.deepEqual(JSON.parse(localStorage.getItem('sp2_guest')), {
    L_guest: { v: { id: 'guest' }, u: 1 }
  });

  api.loadNS('account-123');
  assert.equal(api.getState().ns, 'account-123');
  assert.deepEqual(plain(api.getState().D), {}, 'each namespace loads its own record map');

  api.put('L_words', { id: 'words', name: 'Words', words: [] });
  assert.deepEqual(plain(api.get('L_words')), { id: 'words', name: 'Words', words: [] });
  assert.ok(api.getState().D['learner.L_words'], 'profile keys use the selected profile prefix');

  api.put('PF', [{ id: 'learner', name: 'Learner' }], true);
  assert.deepEqual(plain(api.get('PF', 1)), [{ id: 'learner', name: 'Learner' }]);
  assert.deepEqual(plain(api.profiles()), [
    { id: '', name: 'پروفایل اصلی' },
    { id: 'learner', name: 'Learner' }
  ]);

  api.put('S_2026-12-15', [{ d: 1 }]);
  assert.deepEqual(plain(api.sessions('learner')), [{ d: 1 }]);
  assert.ok(api.getState().D['learner.S_2026-12-15']);

  api.put('L_removed', null);
  assert.equal(api.getState().D['learner.L_removed'].v, null,
    'tombstones remain as records rather than being deleted');
  assert.ok(typeof api.getState().D['learner.L_removed'].u === 'number');

  const previous = api.getState().D['learner.L_words'].u;
  api.getState().D['learner.L_words'].u = previous + 100000;
  api.put('L_words', { id: 'words', name: 'Newer', words: [] });
  assert.equal(api.getState().D['learner.L_words'].u, previous + 100001,
    'record update timestamps remain monotonic against the prior record');

  const pushed = [];
  api.setCloud({ push: (key, value) => pushed.push({ key, value }) }, { uid: 'user-1' });
  api.put('C', { goal: 20 });
  const pending = [...context.__timers.values()];
  assert.ok(pending.some(timer => timer.delay === 300),
    'ordinary cloud records retain the existing 300ms debounce');
  api.flush();
  assert.ok(pushed.some(item => item.key === 'learner.C'),
    'flush sends pending records to the current cloud adapter');

  localStorage.setItem('sp2_broken', '{not-json');
  api.loadNS('broken');
  assert.deepEqual(plain(api.getState().D), {}, 'malformed namespace JSON falls back to an empty map');
  api.removeNamespace(localStorage, 'broken');
  assert.equal(localStorage.getItem('sp2_broken'), null);
}

async function testLegacyMigration() {
  const legacy = {
    lists: [{
      id: 'old-list',
      name: 'Old list',
      words: [{ t: 'apple', miss: 2, pend: true }]
    }],
    sessions: [{ d: 1765756800000, words: ['apple'] }],
    progress: { listId: 'old-list', i: 2 }
  };
  const localStorage = makeLocalStorage({ sp_v1: JSON.stringify(legacy) });
  const context = makeContext({ localStorage });
  const source = between("let ns='guest',D={}", '// ===== Dictionary');
  const api = vm.runInContext(
    localStorageModule + "\nconst day=t=>new Date(t).toLocaleDateString('en-CA');\n" + source +
    "\n({ loadNS, migrate, getState:()=>({D,ns}) })",
    context
  );

  api.loadNS('guest');
  api.migrate();
  const migrated = api.getState().D;
  assert.equal(migrated['L_old-list'].v.words[0].t, 'apple');
  assert.equal(migrated['L_old-list'].v.words[0].tr, '');
  assert.equal(migrated['L_old-list'].v.words[0].miss, 2);
  assert.equal(migrated['L_old-list'].v.words[0].pend, true);
  assert.equal(migrated.P.v.i, 2);
  assert.equal(Object.keys(migrated).filter(key => key.startsWith('S_')).length, 1);
  assert.ok(localStorage.getItem('sp2_guest'), 'migration persists the v2 guest namespace');
  assert.ok(localStorage.getItem('sp_v1'), 'legacy source is retained after migration');

  const snapshot = JSON.stringify(migrated);
  api.migrate();
  assert.equal(JSON.stringify(api.getState().D), snapshot,
    'the existing guest namespace guard makes migration idempotent');

  const blockedStorage = makeLocalStorage({
    sp2_guest: '{}',
    sp_v1: JSON.stringify(legacy)
  });
  const blockedContext = makeContext({ localStorage: blockedStorage });
  const blocked = vm.runInContext(
    localStorageModule + "\nconst day=t=>new Date(t).toLocaleDateString('en-CA');\n" + source +
    "\n({ loadNS, migrate, getState:()=>D })",
    blockedContext
  );
  blocked.loadNS('guest');
  blocked.migrate();
  assert.deepEqual(plain(blocked.getState()), {},
    'an existing guest namespace prevents legacy migration, even if it is empty');

  const malformedStorage = makeLocalStorage({ sp_v1: 'not-json' });
  const malformedContext = makeContext({ localStorage: malformedStorage });
  const malformed = vm.runInContext(
    localStorageModule + "\nconst day=t=>new Date(t).toLocaleDateString('en-CA');\n" + source +
    "\n({ loadNS, migrate, getState:()=>D })",
    malformedContext
  );
  malformed.loadNS('guest');
  malformed.migrate();
  assert.deepEqual(plain(malformed.getState()), {},
    'malformed legacy JSON is caught without creating partial migrated records');
}

async function testDictionaryIndexedDB() {
  const context = makeContext();
  const source = between('const LOCAL=()=>', 'async function onlineSearch');
  const api = vm.runInContext(
    indexedDbModule + '\nconst openIndexedDatabase=openDatabase,indexedDbGet=getValue,indexedDbPut=putValue,indexedDbGetAll=getAllValues,indexedDbGetAllKeys=getAllKeys,indexedDbDelete=deleteValue;\nlet WL=null;\n' + source +
    "\n({ dbGet, dbSet, loadWL, mergeWords:mergeWL, getWords:()=>WL, getAdded:()=>XW, display:disp })",
    context
  );

  await api.dbSet('xwords', ['Pear', 'zebra', 'bad word', 'x'.repeat(41)]);
  assert.deepEqual(Array.from(await api.dbGet('xwords')),
    ['Pear', 'zebra', 'bad word', 'x'.repeat(41)],
    'the xwords IndexedDB value is stored as the current raw array');

  const words = Array.from(await api.loadWL());
  assert.ok(words.includes('pear'), 'custom dictionary entries are merged into the offline word set');
  assert.ok(words.includes('zebra'));
  assert.ok(!words.includes('bad word'), 'invalid custom entries are filtered from the searchable word set');
  assert.ok(!words.includes('x'.repeat(41)), 'custom entries longer than 40 characters are filtered');
  assert.equal(api.display('pear'), 'Pear', 'the original display casing is retained when available');
  assert.deepEqual(Array.from(api.getAdded()), ['Pear', 'zebra', 'bad word', 'x'.repeat(41)]);
  assert.deepEqual(words, [...words].sort(),
    'the searchable offline dictionary remains sorted for binary-search lookup');
  assert.equal(words.filter(word => word === 'pear').length, 1,
    'base and custom dictionary sources are deduplicated case-insensitively');

  api.mergeWords(['  Xylophonic  ', 'pear', 'PEAR', 'two words', 'x'.repeat(41), 'bad!']);
  const merged = Array.from(api.getWords());
  assert.equal(merged.filter(word => word === 'xylophonic').length, 1,
    'custom merges normalize keys and do not create duplicate words');
  assert.equal(api.display('xylophonic'), 'Xylophonic',
    'the first accepted mixed-case spelling is retained for display');
  assert.equal(api.display('pear'), 'pear',
    'a later lowercase duplicate clears a previously stored display override');
  assert.deepEqual(merged, [...merged].sort(),
    'every merge preserves sorted dictionary order');
  assert.equal(api.loadWL(), api.loadWL(),
    'concurrent and subsequent loads reuse the same cached load promise');

  const fallbackContext = makeContext({
    fetch: async () => { throw new Error('offline'); },
    PACKS: { demo: ['Demo', ['Pear', 'banana=موز', 'invalid phrase']] },
    UKUS: { color: 'colour' }
  });
  const fallbackSource = vm.runInContext(
    indexedDbModule + '\nconst openIndexedDatabase=openDatabase,indexedDbGet=getValue,indexedDbPut=putValue,indexedDbGetAll=getAllValues,indexedDbGetAllKeys=getAllKeys,indexedDbDelete=deleteValue;\nlet WL=null;\n' + source +
    "\n({ loadWL, getWords:()=>WL })",
    fallbackContext
  );
  const fallbackWords = Array.from(await fallbackSource.loadWL());
  assert.ok(fallbackWords.includes('pear') && fallbackWords.includes('banana'),
    'failed base dictionary fetch falls back to the built-in local packs');
  assert.ok(fallbackWords.includes('color') && fallbackWords.includes('colour'),
    'fallback dictionary includes both UK/US spelling variants');
  assert.ok(!fallbackWords.includes('invalid phrase'),
    'fallback source words still pass through the same validation rules');
}

async function testRecordingIndexedDB() {
  const context = makeContext();
  const recordingModule = fs.readFileSync(
    path.join(__dirname, '..', 'src/data/recording-store.js'), 'utf8'
  ).replace(/^export /gm, '');
  const api = vm.runInContext(
    indexedDbModule + '\n' + recordingModule +
    '\nconst store=createRecordingStore({getAllValues,getAllKeys,putValue,deleteValue,createObjectURL:blob=>URL.createObjectURL(blob)});' +
    '\n({ recs:store.recs, recLoad:store.load, recSave:store.save, recDel:store.remove })',
    context
  );

  const audioBlob = { kind: 'test-audio-blob' };
  await api.recSave('hello', audioBlob);
  assert.equal(api.recs.hello, 'blob:test-1',
    'recording save immediately creates a local object URL');
  await api.recLoad();
  assert.equal(api.recs.hello, 'blob:test-2',
    'recording load rebuilds object URLs from the IndexedDB blob store');
  await api.recDel('hello');
  assert.equal(api.recs.hello, undefined, 'recording deletion removes its in-memory URL');

  const db = await new Promise((resolve, reject) => {
    const request = context.indexedDB.open('sp_rec', 1);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  const remaining = await new Promise((resolve, reject) => {
    const request = db.transaction('r').objectStore('r').getAllKeys();
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  assert.deepEqual(Array.from(remaining), [],
    'recording deletion removes the persisted IndexedDB entry');

  const unavailable = vm.runInContext(
    'createRecordingStore({getAllValues:async()=>{throw new Error("offline")},getAllKeys:async()=>[],putValue:async()=>{},deleteValue:async()=>{},createObjectURL:()=> "blob:unused"})',
    context
  );
  await assert.doesNotReject(unavailable.load(),
    'recording startup remains best-effort when IndexedDB cannot be read');
}

async function testBackupAndCloudSourceContracts() {
  assert.match(app, /localStorage\.setItem\('sp_bk',Date\.now\(\)\)/,
    'backup export records the current backup timestamp');
  assert.match(app, /JSON\.stringify\(D\)/,
    'the existing JSON backup exports the current D record map');
  assert.match(app, /typeof o\[k\]\.u==='number'/,
    'backup import accepts only records with numeric update timestamps');
  assert.match(app, /!D\[k\]\|\|o\[k\]\.u>D\[k\]\.u/,
    'backup import only replaces a missing or older local record');
  assert.match(app, /users',user\.uid,'items',k/,
    'cloud records remain under the existing per-user items collection');
  assert.match(app, /if\(!D\[d\.id\]\|\|r\.u>D\[d\.id\]\.u\)/,
    'cloud snapshots only replace missing or older local records');
  assert.match(app, /for\(const k in D\)if\(seen\[k\]===undefined\|\|D\[k\]\.u>seen\[k\]\)push\(k\)/,
    'local records missing or newer remotely are pushed during snapshot reconciliation');
  assert.match(app, /namespaceStorageKey/,
    'app uses the extracted namespace storage key primitive');
  assert.match(localStorageModule, /'sp2_'\s*\+\s*namespace/,
    'namespace naming remains sp2_<namespace> in the storage module');
}

(async () => {
  await testLocalStorageAndProfiles();
  await testLegacyMigration();
  await testDictionaryIndexedDB();
  await testRecordingIndexedDB();
  await testBackupAndCloudSourceContracts();
  console.log('Storage characterization tests passed');
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
