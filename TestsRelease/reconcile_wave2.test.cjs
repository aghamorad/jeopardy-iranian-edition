const { test } = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');

const read = (rel) => fs.readFileSync(path.join(__dirname, '..', rel), 'utf8');

function makeMemCaches(initial = {}) {
  const stores = new Map();
  const deleted = [];
  for (const [name, entries] of Object.entries(initial)) {
    const m = new Map();
    for (const [k, v] of Object.entries(entries)) m.set(k, v);
    stores.set(name, m);
  }
  const wrap = (name) => {
    if (!stores.has(name)) stores.set(name, new Map());
    const m = stores.get(name);
    const keyOf = (req) => (typeof req === 'string' ? req : (req && req.url ? req.url : String(req)));
    return {
      async put(req, resp) { m.set(keyOf(req), resp); },
      async match(req) { return m.get(keyOf(req)); },
      async keys() { return [...m.keys()].map((u) => ({ url: u })); },
    };
  };
  return {
    stores,
    deleted,
    api: {
      async open(name) { return wrap(name); },
      async keys() { return [...stores.keys()]; },
      async delete(name) { deleted.push(name); return stores.delete(name); },
    },
  };
}

function makeSwEnv(scope, version, mem, fetchImpl) {
  const events = {};
  const self = {
    location: new URL(scope + 'sw.js?v=' + version),
    registration: { scope },
    clients: { claim: async () => {}, matchAll: async () => [] },
    skipWaiting: async () => {},
    addEventListener: (k, fn) => { events[k] = fn; },
  };
  const ctx = {
    URL,
    self,
    fetch: fetchImpl,
    caches: mem.api,
    Response: class FakeResponse {
      constructor(body, opts = {}) { this.body = body; this.status = opts.status || 200; this.type = 'basic'; this.ok = this.status === 200; }
      clone() { return new FakeResponse(this.body, { status: this.status }); }
      async text() { return String(this.body); }
    },
  };
  vm.runInNewContext(read('Web/sw.js'), ctx);
  return { events, self, ctx };
}

test('editions.js emits editionleave before editionchange so switching courses does not clobber active edition', () => {
  const events = [];
  const listeners = new Map();
  const doc = {
    readyState: 'complete',
    documentElement: { attrs: {}, setAttribute(k, v) { this.attrs[k] = v; } },
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(fn);
    },
    dispatchEvent(ev) {
      events.push({ type: ev.type, detail: ev.detail });
      for (const fn of (listeners.get(ev.type) || [])) fn(ev);
      return true;
    },
    getElementById() { return null; },
    querySelectorAll() { return []; },
  };
  function CustomEvent(type, opts) { this.type = type; this.detail = opts && opts.detail; }
  const ctx = {
    window: null,
    document: doc,
    location: { search: '' },
    localStorage: { getItem() { return ''; }, setItem() {} },
    CustomEvent,
    CLUES: [], CLUES_FA: [], READINGS_GENERAL: [],
  };
  ctx.window = ctx;
  vm.runInNewContext(read('Web/editions.js'), ctx);
  ctx.registerEdition({ id: 'courseA', name: { en: 'A' }, tile: 'a.png', logo: 'a-l.png', banks: { en: [{ c: 'A' }], fa: [{ c: 'الف' }] } });
  ctx.registerEdition({ id: 'courseB', name: { en: 'B' }, tile: 'b.png', logo: 'b-l.png', banks: { en: [{ c: 'B' }], fa: [{ c: 'ب' }] } });
  events.length = 0;
  ctx.setEdition('courseA', false);
  ctx.setEdition('courseB', false);
  const seq = events.filter(e => e.type === 'editionleave' || e.type === 'editionchange').map(e => `${e.type}:${e.detail.id}`);
  assert.deepEqual(seq, ['editionchange:courseA', 'editionleave:courseA', 'editionchange:courseB']);
});

test('sw.js precaches shell, course scripts/styles, RTL fonts and UI masks while skipping heavy stage backdrops, and serves freshly offline', async () => {
  const scope = 'https://example.test/g/';
  const mem = makeMemCaches();
  const fetched = [];
  const html = [
    '<!doctype html>',
    '<link rel="stylesheet" href="styles.css?v=1">',
    '<link rel="stylesheet" href="courses/qajars/course.css?v=1">',
    '<script src="app.js?v=1"></script>',
    '<script src="courses/qajars/course.js?v=1"></script>',
  ].join('');
  const stylesCss = [
    '@font-face { src: url("assets/fonts/IRANSansWeb-Regular.ttf"); }',
    '.stage-bg { background-image: url("assets/stage-backdrop.png?v=1"); }',
    '.front-bg { background-image: url("assets/front-portal.jpg?v=1"); }',
    '.sig { mask: url("assets/benign-monster-octopus.png"); }',
  ].join('\n');
  const courseCss = '.stage-bg { background-image: url("assets/stage-backdrop-course.png?v=1"); }';

  let online = true;
  const { events } = makeSwEnv(scope, '2.1.2', mem, async (u) => {
    const url = typeof u === 'string' ? u : u.url;
    if (!online) throw new Error('offline');
    fetched.push(url);
    const body = url.endsWith('index.html') || url === scope ? html
      : url.includes('styles.css') ? stylesCss
      : url.includes('course.css') ? courseCss
      : 'ok';
    return { ok: true, status: 200, type: 'basic', body, clone() { return { ...this }; }, async text() { return body; } };
  });

  let p;
  events.install({ waitUntil: (x) => { p = x; } });
  await p;
  assert.equal(fetched.some(u => u.includes('stage-backdrop.png')), false, 'heavy main backdrop must not be crawled during SW install');
  assert.equal(fetched.some(u => u.includes('stage-backdrop-course.png')), false, 'heavy course backdrop must not be crawled during SW install');
  assert.ok(fetched.some(u => u.includes('IRANSansWeb-Regular.ttf')), 'RTL Persian font must be precached for freshly offline UI');
  assert.ok(fetched.some(u => u.includes('benign-monster-octopus.png')), 'UI mask must be precached');
  assert.ok(fetched.some(u => u.includes('courses/qajars/course.js')), 'course script must be precached');

  // Go completely offline and verify fetch handler serves shell, course JS, and RTL font
  online = false;
  for (const target of [
    scope + 'index.html',
    scope + 'app.js?v=1',
    scope + 'courses/qajars/course.js?v=1',
    scope + 'assets/fonts/IRANSansWeb-Regular.ttf',
  ]) {
    let respPromise;
    events.fetch({
      request: { url: target, method: 'GET', mode: target.endsWith('index.html') ? 'navigate' : 'cors' },
      respondWith(pr) { respPromise = pr; },
    });
    const resp = await respPromise;
    assert.ok(resp && resp.status === 200, `expected offline cached 200 for ${target}`);
  }
});

test('sw.js carries forward reusable cached media across updates and refuses to prune prior cache if replacement shell is missing', async () => {
  const scope = 'https://example.test/g/';
  const prefix = 'genius-offline:' + encodeURIComponent(scope) + ':';
  const oldCacheName = prefix + '2.1.1:old';
  const foreignCache = 'foreign-app-cache';
  const courseTileUrl = scope + 'courses/qajars/assets/tile-course.png?v=1';
  const oldJsUrl = scope + 'app.js?v=old';
  const mkResp = (body) => ({ status: 200, ok: true, type: 'basic', body, clone() { return mkResp(body); } });

  // Case A: incomplete replacement (no index.html in new CACHE) -> must NOT delete oldCacheName
  const memIncomplete = makeMemCaches({
    [oldCacheName]: { [courseTileUrl]: mkResp('tile-bytes') },
    [foreignCache]: { 'https://example.test/other': mkResp('foreign') },
  });
  const envA = makeSwEnv(scope, '2.1.2', memIncomplete, async () => { throw new Error('offline'); });
  let pA;
  envA.events.activate({ waitUntil: (x) => { pA = x; } });
  await pA;
  assert.equal(memIncomplete.deleted.length, 0, 'must not delete prior cache when replacement shell is absent');
  assert.ok(memIncomplete.stores.has(oldCacheName));
  assert.ok(memIncomplete.stores.has(foreignCache));

  // Case B: verified replacement shell exists -> carries forward reusable media, skips old JS, deletes only stale own cache
  const memUpgrade = makeMemCaches({
    [oldCacheName]: {
      [courseTileUrl]: mkResp('tile-bytes'),
      [oldJsUrl]: mkResp('stale-js'),
    },
    [foreignCache]: { 'https://example.test/other': mkResp('foreign') },
  });
  const html = '<!doctype html><link rel="stylesheet" href="styles.css?v=2"><script src="app.js?v=2"></script>';
  const envB = makeSwEnv(scope, '2.1.2', memUpgrade, async (u) => {
    const url = typeof u === 'string' ? u : u.url;
    const body = url.endsWith('index.html') || url === scope ? html : 'new-v2';
    return { status: 200, ok: true, type: 'basic', body, clone() { return mkResp(body); }, async text() { return body; } };
  });
  let pInstall, pActivate;
  envB.events.install({ waitUntil: (x) => { pInstall = x; } });
  await pInstall;
  envB.events.activate({ waitUntil: (x) => { pActivate = x; } });
  await pActivate;

  assert.deepEqual(memUpgrade.deleted, [oldCacheName], 'only stale own-scope cache should be deleted');
  assert.ok(memUpgrade.stores.has(foreignCache), 'foreign cache must survive untouched');
  const newCacheName = [...memUpgrade.stores.keys()].find((k) => k.startsWith(prefix));
  const newStore = memUpgrade.stores.get(newCacheName);
  assert.ok(newStore.has(courseTileUrl), 'reusable media must be carried forward into new cache');
  assert.equal(newStore.has(oldJsUrl), false, 'stale JS must NOT be carried forward');
});

test('sw.js preserves old cache on rejected put/quota error, bounds carry-forward concurrency, and deletes only after successful retry', async () => {
  const scope = 'https://example.test/g/';
  const prefix = 'genius-offline:' + encodeURIComponent(scope) + ':';
  const oldCacheName = prefix + '2.1.1:old';
  const foreignCache = 'foreign-app-cache';
  const mkResp = (body) => ({ status: 200, ok: true, type: 'basic', body, clone() { return mkResp(body); } });

  const oldEntries = {};
  for (let i = 0; i < 10; i++) {
    oldEntries[`${scope}assets/synthetic-tile-${i}.png`] = mkResp(`bytes-${i}`);
  }
  const mem = makeMemCaches({
    [oldCacheName]: oldEntries,
    [foreignCache]: { 'https://example.test/other': mkResp('foreign') },
  });

  // Wrap caches.open to observe concurrency and inject a QuotaExceededError on 3rd put
  let failOnQuota = true;
  let putCount = 0;
  let inFlightPuts = 0;
  let maxInFlightPuts = 0;
  const rawOpen = mem.api.open.bind(mem.api);
  mem.api.open = async (name) => {
    const store = await rawOpen(name);
    const rawPut = store.put.bind(store);
    return {
      match: store.match.bind(store),
      keys: store.keys.bind(store),
      async put(req, resp) {
        const u = typeof req === 'string' ? req : req.url;
        if (u.includes('synthetic-tile-')) {
          inFlightPuts++;
          if (inFlightPuts > maxInFlightPuts) maxInFlightPuts = inFlightPuts;
          await new Promise((r) => setImmediate(r));
          putCount++;
          try {
            if (failOnQuota && putCount === 3) {
              const err = new Error('QuotaExceededError');
              err.name = 'QuotaExceededError';
              throw err;
            }
            return await rawPut(req, resp);
          } finally {
            inFlightPuts--;
          }
        }
        return rawPut(req, resp);
      },
    };
  };

  const html = '<!doctype html><link rel="stylesheet" href="styles.css?v=2"><script src="app.js?v=2"></script>';
  const env = makeSwEnv(scope, '2.1.2', mem, async (u) => {
    const url = typeof u === 'string' ? u : u.url;
    const body = url.endsWith('index.html') || url === scope ? html : 'v2-shell';
    return { status: 200, ok: true, type: 'basic', body, clone() { return mkResp(body); }, async text() { return body; } };
  });

  let pInstall, pActivate1, pActivate2;
  env.events.install({ waitUntil: (x) => { pInstall = x; } });
  await pInstall;

  // Attempt 1: quota error during carry-forward -> ZERO deletion of old cache
  env.events.activate({ waitUntil: (x) => { pActivate1 = x; } });
  await pActivate1;
  assert.deepEqual(mem.deleted, [], 'quota/put failure must NOT delete prior cache');
  assert.ok(mem.stores.has(oldCacheName), 'prior cache must remain intact for retry');
  assert.ok(mem.stores.has(foreignCache), 'foreign cache must remain intact');

  // Attempt 2: quota clears -> retry retains all 10 entries with bounded concurrency <= 4 and then deletes old cache
  failOnQuota = false;
  maxInFlightPuts = 0;
  env.events.activate({ waitUntil: (x) => { pActivate2 = x; } });
  await pActivate2;
  assert.ok(maxInFlightPuts >= 1 && maxInFlightPuts <= 4, `carry-forward concurrency must be bounded (1..4), saw ${maxInFlightPuts}`);
  assert.deepEqual(mem.deleted, [oldCacheName], 'prior cache should be deleted only after every eligible entry is retained and verified');
  assert.ok(mem.stores.has(foreignCache), 'foreign cache must remain untouched');
  const newCacheName = [...mem.stores.keys()].find((k) => k.startsWith(prefix));
  const newStore = mem.stores.get(newCacheName);
  for (let i = 0; i < 10; i++) {
    assert.ok(newStore.has(`${scope}assets/synthetic-tile-${i}.png`), `entry ${i} must be retained in new cache after retry`);
  }
});

test('sw.js preserves old cache when keys() enumeration fails and deletes only after retry succeeds', async () => {
  const scope = 'https://example.test/g/';
  const prefix = 'genius-offline:' + encodeURIComponent(scope) + ':';
  const oldCacheName = prefix + '2.1.1:old';
  const tileUrl = scope + 'assets/synthetic-keep.png';
  const mkResp = (body) => ({ status: 200, ok: true, type: 'basic', body, clone() { return mkResp(body); } });

  const mem = makeMemCaches({
    [oldCacheName]: { [tileUrl]: mkResp('keep-bytes') },
  });

  let failKeys = true;
  const rawOpen = mem.api.open.bind(mem.api);
  mem.api.open = async (name) => {
    const store = await rawOpen(name);
    return {
      put: store.put.bind(store),
      match: store.match.bind(store),
      async keys() {
        if (name === oldCacheName && failKeys) throw new Error('storage read failure');
        return store.keys();
      },
    };
  };

  const html = '<!doctype html><link rel="stylesheet" href="styles.css?v=2"><script src="app.js?v=2"></script>';
  const env = makeSwEnv(scope, '2.1.2', mem, async (u) => {
    const url = typeof u === 'string' ? u : u.url;
    const body = url.endsWith('index.html') || url === scope ? html : 'v2-shell';
    return { status: 200, ok: true, type: 'basic', body, clone() { return mkResp(body); }, async text() { return body; } };
  });

  let pInstall, pAct1, pAct2;
  env.events.install({ waitUntil: (x) => { pInstall = x; } });
  await pInstall;

  // Attempt 1: keys() rejects -> zero deletion
  env.events.activate({ waitUntil: (x) => { pAct1 = x; } });
  await pAct1;
  assert.deepEqual(mem.deleted, [], 'keys() enumeration error must NOT delete prior cache');
  assert.ok(mem.stores.has(oldCacheName), 'prior cache must survive enumeration failure');

  // Attempt 2: keys() recovers -> retains entry and deletes old cache
  failKeys = false;
  env.events.activate({ waitUntil: (x) => { pAct2 = x; } });
  await pAct2;
  assert.deepEqual(mem.deleted, [oldCacheName], 'prior cache should be deleted after successful retry');
  const newCacheName = [...mem.stores.keys()].find((k) => k.startsWith(prefix));
  assert.ok(mem.stores.get(newCacheName).has(tileUrl), 'media entry must be retained after retry');
});

test('Sound FAST_SFX lifecycle: bounded cache, volume sync, mute/suspend abort+stop, edition clear, pagehide close, and lockout object keys', async () => {
  const docListeners = new Map();
  const winListeners = new Map();
  const audioCreated = [];
  const contexts = [];
  const fetchLog = [];
  let decodeDeferred = null;
  let scheduledTimers = [];

  class FakeAudioContext {
    constructor() {
      this.state = 'running';
      this.destination = { id: 'dest' };
      this.sources = [];
      this.gains = [];
      this.suspendCount = 0;
      this.resumeCount = 0;
      this.closeCount = 0;
      contexts.push(this);
    }
    suspend() { this.state = 'suspended'; this.suspendCount++; return Promise.resolve(); }
    resume() { if (this.state !== 'closed') this.state = 'running'; this.resumeCount++; return Promise.resolve(); }
    close() { this.state = 'closed'; this.closeCount++; return Promise.resolve(); }
    createGain() {
      const g = { gain: { value: 1 }, connected: false, disconnected: false, connect() { this.connected = true; }, disconnect() { this.disconnected = true; } };
      this.gains.push(g);
      return g;
    }
    createBufferSource() {
      const s = {
        buffer: null, started: false, stopped: false, disconnected: false, onended: null,
        connect() {},
        disconnect() { this.disconnected = true; },
        start() { this.started = true; },
        stop() { this.stopped = true; },
      };
      this.sources.push(s);
      return s;
    }
    decodeAudioData(ab, ok) {
      if (decodeDeferred) {
        const d = decodeDeferred;
        decodeDeferred = null;
        d.resolve = (buf) => ok(buf);
        return;
      }
      ok({ fakeBuffer: true, tag: ab.tag });
    }
  }

  const fakeNode = () => ({
    attrs: {}, style: {}, dataset: {}, className: '', textContent: '', innerHTML: '', hidden: false, disabled: false,
    classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
    setAttribute(k, v) { this.attrs[k] = v; },
    getAttribute(k) { return this.attrs[k] || null; },
    removeAttribute(k) { delete this.attrs[k]; },
    addEventListener() {}, removeEventListener() {},
    querySelector() { return null; }, querySelectorAll() { return []; },
    appendChild() {}, remove() {}, focus() {}, blur() {},
  });

  let fetchSeq = 0;
  let holdFetch = false;
  let pendingFetchResolve = null;

  const doc = {
    readyState: 'loading',
    visibilityState: 'visible',
    documentElement: fakeNode(),
    body: fakeNode(),
    images: [],
    activeElement: null,
    addEventListener(type, fn) {
      if (!docListeners.has(type)) docListeners.set(type, []);
      docListeners.get(type).push(fn);
    },
    dispatchEvent(ev) {
      for (const fn of (docListeners.get(ev.type) || [])) fn(ev);
      return true;
    },
    getElementById() { return fakeNode(); },
    querySelector() { return null; },
    querySelectorAll() { return []; },
    createElement(tag) {
      if (tag === 'audio') {
        const a = {
          volume: 1, paused: true, currentTime: 0,
          play() { this.paused = false; return Promise.resolve(); },
          pause() { this.paused = true; },
          load() {}, removeAttribute() {}, addEventListener() {},
        };
        audioCreated.push(a);
        return a;
      }
      return fakeNode();
    },
  };

  function CustomEvent(type, opts) { this.type = type; this.detail = opts && opts.detail; }
  const ctx = {
    window: null,
    document: doc,
    navigator: { language: 'en' },
    location: { protocol: 'https:', href: 'https://example.test/g/', search: '', pathname: '/g/' },
    localStorage: { getItem() { return null; }, setItem() {} },
    sessionStorage: { getItem() { return null; }, setItem() {} },
    AudioContext: FakeAudioContext,
    AbortController,
    CustomEvent,
    URL,
    Image: class FakeImage { set src(v) { this._src = v; } },
    setTimeout(fn, ms) { scheduledTimers.push({ fn, ms }); return scheduledTimers.length; },
    clearTimeout() {},
    setInterval() { return 1; },
    clearInterval() {},
    requestAnimationFrame() { return 1; },
    cancelAnimationFrame() {},
    console: { log() {}, warn() {}, error() {} },
    addEventListener(type, fn) {
      if (!winListeners.has(type)) winListeners.set(type, []);
      winListeners.get(type).push(fn);
    },
    fetch(url, opts) {
      const entry = { url, signal: opts && opts.signal, seq: ++fetchSeq };
      fetchLog.push(entry);
      if (holdFetch) {
        holdFetch = false;
        return new Promise((res) => { pendingFetchResolve = res; });
      }
      return Promise.resolve({ ok: true, async arrayBuffer() { return { tag: entry.seq }; } });
    },
    CLUES: [{ c: 'S', q: [] }], CLUES_FA: [{ c: 'س', q: [] }], READINGS_GENERAL: [],
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(read('Web/i18n.js'), ctx, { filename: 'i18n.js' });
  vm.runInContext(read('Web/editions.js'), ctx, { filename: 'editions.js' });
  vm.runInContext(read('Web/app.js'), ctx, { filename: 'app.js' });

  const Sound = ctx.Sound;
  assert.ok(Sound, 'Sound must be exposed on window');

  // 1. Warm buffer + hit cached Web Audio path (no new <audio> on second call)
  const audioBefore = audioCreated.length;
  Sound.sfx('select', 0.8);
  assert.equal(audioCreated.length, audioBefore + 1, 'first cold call falls back to <audio> while warming');
  await new Promise((r) => setImmediate(r));
  await new Promise((r) => setImmediate(r));
  assert.equal(contexts.length, 1);

  const audioAfterWarm = audioCreated.length;
  Sound.sfx('select', 0.8);
  assert.equal(audioCreated.length, audioAfterWarm, 'warmed FAST_SFX uses AudioContext buffer, not <audio>');
  assert.equal(contexts[0].sources.length, 1);
  assert.equal(contexts[0].sources[0].started, true);
  assert.equal(contexts[0].gains[0].gain.value, 0.8);

  // 2. Live volume update propagates to currently active BufferSource GainNode
  Sound.setVolume(0.25);
  assert.ok(Math.abs(contexts[0].gains[0].gain.value - 0.2) < 1e-9, 'setVolume must update active SFX gain');

  // 3. Mute stops active BufferSource, aborts in-flight fetch, suspends AudioContext, discards stale decode
  decodeDeferred = {};
  Sound.sfx('buzz', 0.5);
  holdFetch = true;
  Sound.sfx('armed', 0.5);
  await new Promise((r) => setImmediate(r));
  const armedFetch = fetchLog[fetchLog.length - 1];
  assert.ok(armedFetch.signal && armedFetch.signal.aborted === false);

  Sound.setEnabled(false);
  assert.equal(contexts[0].sources[0].stopped, true, 'mute must stop active BufferSource');
  assert.equal(armedFetch.signal.aborted, true, 'mute must abort in-flight SFX fetch');
  assert.equal(contexts[0].state, 'suspended', 'mute must suspend AudioContext');
  // Late decode resolves AFTER mute -> must be discarded (not cached)
  if (decodeDeferred && decodeDeferred.resolve) decodeDeferred.resolve({ stale: true });
  if (pendingFetchResolve) pendingFetchResolve({ ok: true, async arrayBuffer() { return { tag: 'stale' }; } });
  await new Promise((r) => setImmediate(r));

  Sound.setEnabled(true);
  assert.equal(contexts[0].state, 'running', 'unmuting resumes AudioContext');
  const fetchesBeforeBuzz = fetchLog.length;
  Sound.sfx('buzz', 0.5); // stale decode was discarded, so buzz must warm fresh rather than playing stale buffer
  assert.equal(fetchLog.length, fetchesBeforeBuzz + 1, 'stale decode resolved after mute must not populate cache');
  await new Promise((r) => setImmediate(r));
  await new Promise((r) => setImmediate(r));

  // 4. Suspend/resume lifecycle
  Sound.sfx('select', 0.8);
  const latestSrc = contexts[0].sources[contexts[0].sources.length - 1];
  Sound.suspend();
  assert.equal(latestSrc.stopped, true, 'suspend must stop active BufferSource');
  assert.equal(contexts[0].state, 'suspended', 'suspend must suspend AudioContext');
  Sound.resume();
  assert.equal(contexts[0].state, 'running', 'resume must resume AudioContext');

  // 5. Edition transition clears cached buffers so old edition stings do not leak
  doc.dispatchEvent(new CustomEvent('editionleave', { detail: { id: 'general', next: 'qajars' } }));
  const fetchesBeforeEditionSfx = fetchLog.length;
  Sound.sfx('select', 0.8);
  assert.equal(fetchLog.length, fetchesBeforeEditionSfx + 1, 'editionleave must clear cached SFX buffers');
  await new Promise((r) => setImmediate(r));
  await new Promise((r) => setImmediate(r));

  // 6. pagehide with persisted=false closes AudioContext cleanly
  Sound.suspend(true);
  assert.equal(contexts[0].state, 'closed', 'closing pagehide must close AudioContext');
  assert.equal(contexts[0].closeCount, 1);

  // 7. Behavioral check for scheduleEarlyLockoutRefresh() on object-keyed S.prematureUntil
  const appSrc = read('Web/app.js');
  const fnStart = appSrc.indexOf('function scheduleEarlyLockoutRefresh()');
  const fnEnd = appSrc.indexOf('\nfunction ', fnStart + 1);
  assert.ok(fnStart > 0 && fnEnd > fnStart, 'scheduleEarlyLockoutRefresh must exist in Web/app.js');
  const lockoutTimers = [];
  const lctx = {
    S: { prematureUntil: { 0: Date.now() + 250 }, lockoutTimer: null, phase: 'reading' },
    Date, Math, isFinite,
    setTimeout(fn, ms) { lockoutTimers.push({ fn, ms }); return lockoutTimers.length; },
    clearTimeout() {},
    renderClueActions() {}, renderPodiums() {}, onlineSync() {},
  };
  vm.runInNewContext(appSrc.slice(fnStart, fnEnd) + '\nscheduleEarlyLockoutRefresh();', lctx);
  assert.ok(lockoutTimers.length === 1 && lockoutTimers[0].ms >= 20, 'scheduleEarlyLockoutRefresh must schedule timer for object-keyed prematureUntil');
});

test('Sound FAST_SFX cleans up and disconnects tracked nodes when BufferSource.start or connect throws before HTMLAudio fallback', async () => {
  const docListeners = new Map();
  const audioCreated = [];
  const contexts = [];
  let throwOnConnect = false;
  let throwOnStart = false;

  class ThrowingAudioContext {
    constructor() {
      this.state = 'running';
      this.destination = { id: 'dest' };
      this.sources = [];
      this.gains = [];
      contexts.push(this);
    }
    suspend() { this.state = 'suspended'; return Promise.resolve(); }
    resume() { this.state = 'running'; return Promise.resolve(); }
    close() { this.state = 'closed'; return Promise.resolve(); }
    createGain() {
      const g = {
        gain: { value: 1 },
        disconnected: false,
        connect() {},
        disconnect() { this.disconnected = true; },
      };
      this.gains.push(g);
      return g;
    }
    createBufferSource() {
      const s = {
        buffer: null,
        started: false,
        stopped: false,
        disconnected: false,
        onended: null,
        connect() {
          if (throwOnConnect) throw new Error('connect failed');
        },
        disconnect() { this.disconnected = true; },
        start() {
          if (throwOnStart) throw new Error('start failed');
          this.started = true;
        },
        stop() { this.stopped = true; },
      };
      this.sources.push(s);
      return s;
    }
    decodeAudioData(ab, ok) { ok({ fakeBuffer: true }); }
  }

  const fakeNode = () => ({
    attrs: {}, style: {}, dataset: {}, className: '', textContent: '', innerHTML: '', hidden: false, disabled: false,
    classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
    setAttribute(k, v) { this.attrs[k] = v; },
    getAttribute(k) { return this.attrs[k] || null; },
    removeAttribute(k) { delete this.attrs[k]; },
    addEventListener() {}, removeEventListener() {},
    querySelector() { return null; }, querySelectorAll() { return []; },
    appendChild() {}, remove() {}, focus() {}, blur() {},
  });

  const doc = {
    readyState: 'loading',
    visibilityState: 'visible',
    documentElement: fakeNode(),
    body: fakeNode(),
    images: [],
    activeElement: null,
    addEventListener(type, fn) {
      if (!docListeners.has(type)) docListeners.set(type, []);
      docListeners.get(type).push(fn);
    },
    dispatchEvent(ev) {
      for (const fn of (docListeners.get(ev.type) || [])) fn(ev);
      return true;
    },
    getElementById() { return fakeNode(); },
    querySelector() { return null; },
    querySelectorAll() { return []; },
    createElement(tag) {
      if (tag === 'audio') {
        const a = {
          volume: 1, paused: true, currentTime: 0,
          play() { this.paused = false; return Promise.resolve(); },
          pause() { this.paused = true; },
          load() {}, removeAttribute() {}, addEventListener() {},
        };
        audioCreated.push(a);
        return a;
      }
      return fakeNode();
    },
  };

  function CustomEvent(type, opts) { this.type = type; this.detail = opts && opts.detail; }
  const ctx = {
    window: null,
    document: doc,
    navigator: { language: 'en' },
    location: { protocol: 'https:', href: 'https://example.test/g/', search: '', pathname: '/g/' },
    localStorage: { getItem() { return null; }, setItem() {} },
    sessionStorage: { getItem() { return null; }, setItem() {} },
    AudioContext: ThrowingAudioContext,
    AbortController,
    CustomEvent,
    URL,
    Image: class FakeImage { set src(v) { this._src = v; } },
    setTimeout() { return 1; }, clearTimeout() {},
    setInterval() { return 1; }, clearInterval() {},
    requestAnimationFrame() { return 1; }, cancelAnimationFrame() {},
    console: { log() {}, warn() {}, error() {} },
    addEventListener() {},
    fetch() { return Promise.resolve({ ok: true, async arrayBuffer() { return {}; } }); },
    CLUES: [{ c: 'S', q: [] }], CLUES_FA: [{ c: 'س', q: [] }], READINGS_GENERAL: [],
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(read('Web/i18n.js'), ctx, { filename: 'i18n.js' });
  vm.runInContext(read('Web/editions.js'), ctx, { filename: 'editions.js' });
  vm.runInContext(read('Web/app.js'), ctx, { filename: 'app.js' });

  const Sound = ctx.Sound;
  // Warm buffer for 'select'
  Sound.sfx('select', 0.8);
  await new Promise((r) => setImmediate(r));
  await new Promise((r) => setImmediate(r));
  assert.equal(contexts.length, 1);

  // Case 1: BufferSource.start() throws -> node removed from sfxActive, onended cleared, src+gain disconnected, falls back to <audio>
  throwOnStart = true;
  const audioBeforeStartThrow = audioCreated.length;
  Sound.sfx('select', 0.8);
  assert.equal(audioCreated.length, audioBeforeStartThrow + 1, 'thrown start() must fall back to HTMLAudioElement');
  const failedStartSrc = contexts[0].sources[0];
  const failedStartGain = contexts[0].gains[0];
  assert.equal(failedStartSrc.onended, null, 'thrown start() must clear onended');
  assert.equal(failedStartSrc.disconnected, true, 'thrown start() must disconnect BufferSource');
  assert.equal(failedStartGain.disconnected, true, 'thrown start() must disconnect GainNode');
  // Verify failed node is NOT tracked in sfxActive: setVolume and suspend must not touch it
  failedStartGain.gain.value = 0.99;
  Sound.setVolume(0.1);
  assert.equal(failedStartGain.gain.value, 0.99, 'failed start() gain must not remain tracked in sfxActive');
  Sound.suspend();
  assert.equal(failedStartSrc.stopped, false, 'failed start() source must not remain tracked in sfxActive');
  Sound.resume();
  throwOnStart = false;

  // Case 2: BufferSource.connect() throws -> src+gain disconnected, not tracked, falls back to <audio>
  throwOnConnect = true;
  const audioBeforeConnectThrow = audioCreated.length;
  Sound.sfx('select', 0.8);
  assert.equal(audioCreated.length, audioBeforeConnectThrow + 1, 'thrown connect() must fall back to HTMLAudioElement');
  const failedConnSrc = contexts[0].sources[1];
  const failedConnGain = contexts[0].gains[1];
  assert.equal(failedConnSrc.disconnected, true, 'thrown connect() must disconnect BufferSource');
  assert.equal(failedConnGain.disconnected, true, 'thrown connect() must disconnect GainNode');
  Sound.suspend();
  assert.equal(failedConnSrc.stopped, false, 'failed connect() source must not remain tracked in sfxActive');
});
