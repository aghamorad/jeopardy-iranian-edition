/* ── True 1-click in-app self-updater for Genius! Iranian Edition (75-Year-Old Rule) ──
   Quietly checks GitHub Releases on boot. Clicking Update installs completely
   inside the app:
     - macOS native shell: downloads universal zip, verifies SHA-256, swaps .app
       with rollback, and reopens automatically (`webkit.messageHandlers.updater`).
     - Android native shell: downloads APK, verifies SHA-256, and launches native
       Android PackageInstaller (`window.GeniusAndroidUpdater`).
     - iOS native shell: triggers 1-tap SideStore source update (`sidestore.json`).
     - Web / PWA: refreshes Service Worker / caches and reloads cleanly in place.
   ─────────────────────────────────────────────────────────────────────────── */
(function () {
  'use strict';

  var VERSION = '2.1.1';

  var REPO = 'aghamorad/jeopardy-iranian-edition';
  var PAGES_VERSION = 'https://aghamorad.github.io/jeopardy-iranian-edition/version.json';
  var API = 'https://api.github.com/repos/' + REPO + '/releases/latest';
  var FALLBACK = 'https://github.com/' + REPO + '/releases/latest';
  var TIMEOUT = 9000;

  var state = 'idle';
  var latest = null;
  var link = null;
  var statusMessage = '';
  var releaseAssets = {
    macUrl: '',
    macName: '',
    apkUrl: '',
    apkName: '',
    checksumsUrl: ''
  };
  var handlers = {};
  var inFlight = null;

  function on(name, fn) { handlers[name] = fn; return U; }

  function fire() {
    var fn = handlers.state;
    if (!fn) return;
    try { fn(state, latest, statusMessage); }
    catch (err) { console.error('[update] handler threw', err); }
  }

  function set(next, tag, url, msg) {
    state = next;
    if (tag) latest = tag;
    if (url) link = url;
    if (typeof msg === 'string') statusMessage = msg;
    fire();
  }

  function parts(v) {
    return String(v).replace(/^v/i, '').split('.').map(function (n) {
      return parseInt(n, 10) || 0;
    });
  }

  function newer(a, b) {
    var x = parts(a), y = parts(b), i, len = Math.max(x.length, y.length);
    for (i = 0; i < len; i++) {
      var xi = x[i] || 0, yi = y[i] || 0;
      if (xi !== yi) return xi > yi;
    }
    return false;
  }

  function parseAssets(assets) {
    var out = { macUrl: '', macName: '', apkUrl: '', apkName: '', checksumsUrl: '' };
    if (!Array.isArray(assets)) return out;
    for (var i = 0; i < assets.length; i++) {
      var a = assets[i] || {};
      var name = String(a.name || '');
      var dl = String(a.browser_download_url || '');
      if (!name || !dl) continue;
      var low = name.toLowerCase();
      if (low === 'sha256sums.txt' || low === 'checksums.txt') {
        out.checksumsUrl = dl;
      } else if (low.indexOf('.zip') === low.length - 4 && low.indexOf('macos') !== -1) {
        out.macUrl = dl;
        out.macName = name;
      } else if (low.indexOf('.apk') === low.length - 4) {
        out.apkUrl = dl;
        out.apkName = name;
      }
    }
    return out;
  }

  function check() {
    if (inFlight) return inFlight;
    if (!window.fetch) { set('unknown'); return Promise.resolve(state); }

    set('checking', null, null, '');

    var give_up = null;
    var options = {
      headers: { Accept: 'application/vnd.github+json' },
      cache: 'no-store'
    };
    if (window.AbortController) {
      var ctl = new AbortController();
      options.signal = ctl.signal;
      give_up = setTimeout(function () { ctl.abort(); }, TIMEOUT);
    }

    function tryPagesVersion() {
      return window.fetch(PAGES_VERSION, { cache: 'no-store' })
        .then(function (res) {
          if (!res.ok) throw new Error('HTTP ' + res.status);
          return res.json();
        })
        .then(function (d) {
          var v = String((d && (d.version || d.tag)) || '').replace(/^v/i, '').trim();
          if (!v) throw new Error('empty version');
          return { version: v, url: (d && d.releaseUrl) || FALLBACK, assets: Array.isArray(d && d.assets) ? d.assets : [] };
        });
    }

    inFlight = tryPagesVersion()
      .then(function (info) {
        releaseAssets = parseAssets(info.assets);
        set(newer(info.version, VERSION) ? 'stale' : 'current', info.version, info.url, '');
        return state;
      })
      .catch(function () {
        return window.fetch(API, options)
          .then(function (res) {
            if (!res.ok) throw new Error('HTTP ' + res.status);
            return res.json();
          })
          .then(function (data) {
            var tag = data && data.tag_name;
            if (!tag) throw new Error('no tag_name in the release');
            var released = String(tag).replace(/^v/i, '');
            releaseAssets = parseAssets(data && data.assets);
            set(newer(released, VERSION) ? 'stale' : 'current', released,
              (data && data.html_url) || FALLBACK, '');
            return state;
          });
      })
      .catch(function (err) {
        if (give_up) clearTimeout(give_up);
        console.warn('[update] check failed:', err && err.message);
        set('unknown');
        return state;
      })
      .then(function (result) {
        if (give_up) clearTimeout(give_up);
        inFlight = null;
        return result;
      });

    return inFlight;
  }

  /* Native shells report live download/verify/restart progress back here. */
  window.__geniusUpdateStatus = function (payload) {
    if (!payload) return;
    var st = payload.status || 'updating';
    var msg = payload.message || '';
    if (st === 'error') {
      set('stale', null, null, msg);
    } else {
      set('updating', null, null, msg);
    }
  };

  function install() {
    var handlers_ = window.webkit && window.webkit.messageHandlers;
    if (handlers_ && handlers_.updater) {
      set('updating', null, null, 'Starting in-app update…');
      try {
        handlers_.updater.postMessage({
          version: latest || '',
          downloadUrl: releaseAssets.macUrl,
          assetName: releaseAssets.macName,
          checksumsUrl: releaseAssets.checksumsUrl
        });
        return;
      } catch (err) {
        console.warn('[update] native Apple updater threw', err);
      }
    }

    if (window.GeniusAndroidUpdater && typeof window.GeniusAndroidUpdater.installUpdate === 'function') {
      set('updating', null, null, 'Downloading Android update…');
      try {
        window.GeniusAndroidUpdater.installUpdate(
          releaseAssets.apkUrl || '',
          releaseAssets.checksumsUrl || '',
          releaseAssets.apkName || 'Genius-Iranian-Edition-Android.apk'
        );
        return;
      } catch (err) {
        console.warn('[update] native Android updater threw', err);
      }
    }

    // Web / PWA: update Service Worker & reload cleanly in-app.
    set('updating', null, null, 'Refreshing to the newest version…');
    var tasks = [];
    if (navigator.serviceWorker && navigator.serviceWorker.getRegistrations) {
      tasks.push(
        navigator.serviceWorker.getRegistrations().then(function (regs) {
          return Promise.all(regs.map(function (r) { return r.update().catch(function () {}); }));
        }).catch(function () {})
      );
    }
    if (window.caches && window.caches.keys) {
      tasks.push(
        window.caches.keys().then(function (keys) {
          return Promise.all(keys.map(function (k) { return window.caches.delete(k).catch(function () {}); }));
        }).catch(function () {})
      );
    }
    Promise.all(tasks).then(function () {
      window.location.reload();
    });
  }

  function fill(root) {
    var scope = root || document;
    var n = scope.querySelectorAll('[data-version]');
    for (var i = 0; i < n.length; i++) n[i].textContent = 'v' + VERSION;
  }

  function open(url) {
    var handlers_ = window.webkit && window.webkit.messageHandlers;
    var native = handlers_ && handlers_.links;
    if (native) {
      try { native.postMessage(url); return; }
      catch (err) { console.warn('[update] shell refused the link', err); }
    }
    window.open(url, '_blank', 'noopener');
  }

  var U = {
    version: VERSION,
    check: check,
    install: install,
    state: function () { return state; },
    latest: function () { return latest; },
    message: function () { return statusMessage; },
    notesURL: function () { return link || FALLBACK; },
    on: on,
    fill: fill,
    open: open
  };

  window.Update = U;
})();
