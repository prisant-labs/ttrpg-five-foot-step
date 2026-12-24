/* Labs storage guard. tools/assemble.mjs puts it inline at the top of every Labs page, before any other script.
   Every page under projects.prisantlabs.com shares one browser storage with the live editor. This gives each Labs entry names of its own,
   so an old or unreleased editor can never read, change or delete a map that the live editor kept. */
(function () {
  if (window.__labsGuard) return;
  // Without the guard this page could change the live editor's maps, so a browser that does not allow it gets a message instead of the page.
  function halt() {
    window.stop();
    document.documentElement.innerHTML = '<body style="font:16px system-ui;margin:3em">This Labs page cannot keep its storage apart from the current editor in this browser, so it did not open.</body>';
    throw new Error('Labs storage guard: not possible in this browser');
  }
  var SPACE = '__LABS_SPACE__', ALL = 'ffs-labs/', PRE = ALL + SPACE + '/';
  // localStorage holds about 5 million characters for the whole site. All Labs entries together may use this many, so the live editor keeps the rest.
  var CAP = 1500000;
  var self = document.currentScript.textContent;
  Object.defineProperty(window, '__labsGuard', { value: SPACE });
  var starts = function (s) { return typeof s === 'string' && s.indexOf(PRE) === 0; };

  function guard(name, capped) {
    var found = Object.getOwnPropertyDescriptor(window, name);
    if (!found || !found.get || !found.configurable) halt();
    var real = function () { return found.get.call(window); }; // throws when storage is blocked, as the browser's own does
    var P = window.Storage.prototype, get = P.getItem, set = P.setItem, del = P.removeItem, at = P.key;
    var size = Object.getOwnPropertyDescriptor(P, 'length').get;
    var every = function () { var s = real(), out = []; for (var i = 0, n = size.call(s); i < n; i++) out.push(at.call(s, i)); return out; };
    var mine = function () { return every().filter(starts); };
    var api = {
      getItem: function (k) { return get.call(real(), PRE + k); },
      setItem: function (k, v) {
        var key = PRE + k, text = String(v), s = real();
        if (capped) {
          var used = key.length + text.length;
          every().forEach(function (o) { if (o.indexOf(ALL) === 0 && o !== key) used += o.length + (get.call(s, o) || '').length; });
          if (used > CAP) throw new DOMException('The Labs share of the browser storage is full.', 'QuotaExceededError');
        }
        set.call(s, key, text);
      },
      removeItem: function (k) { del.call(real(), PRE + k); },
      clear: function () { var s = real(); mine().forEach(function (k) { del.call(s, k); }); },
      key: function (i) { var k = mine()[i]; return k === undefined ? null : k.slice(PRE.length); }
    };
    var own = function (k) { return typeof k === 'string' && !(k in api) && k !== 'length'; };
    var box = new Proxy(Object.create(P), {
      get: function (t, k) { if (k === 'length') return mine().length; if (k in api) return api[k]; if (!own(k)) return undefined; var v = api.getItem(k); return v === null ? undefined : v; },
      set: function (t, k, v) { api.setItem(k, v); return true; },
      has: function (t, k) { return !own(k) || api.getItem(k) !== null; },
      deleteProperty: function (t, k) { api.removeItem(k); return true; },
      ownKeys: function () { return mine().map(function (k) { return k.slice(PRE.length); }); },
      getOwnPropertyDescriptor: function (t, k) { var v = own(k) ? api.getItem(k) : null; return v === null ? undefined : { value: v, writable: true, enumerable: true, configurable: true }; }
    });
    Object.defineProperty(window, name, { configurable: true, enumerable: true, get: function () { real(); return box; } });
    if (Object.getOwnPropertyDescriptor(window, name).get === found.get) halt();
    return box;
  }
  var local = guard('localStorage', true);
  guard('sessionStorage', false);

  // A change made in another tab: only this entry's keys come through, under the names the page knows.
  var passed = new WeakSet();
  window.addEventListener('storage', function (e) {
    if (passed.has(e) || e.key === null) return;
    e.stopImmediatePropagation();
    if (!starts(e.key)) return;
    var again = new StorageEvent('storage', { key: e.key.slice(PRE.length), oldValue: e.oldValue, newValue: e.newValue, url: e.url });
    Object.defineProperty(again, 'storageArea', { value: local });
    passed.add(again);
    window.dispatchEvent(again);
  }, true);

  if (window.IDBFactory) {
    var F = IDBFactory.prototype, open = F.open, drop = F.deleteDatabase, dbs = F.databases;
    F.open = function (n, v) { return v === undefined ? open.call(this, PRE + n) : open.call(this, PRE + n, v); };
    F.deleteDatabase = function (n) { return drop.call(this, PRE + n); };
    if (dbs) F.databases = function () {
      return dbs.call(this).then(function (l) { return l.filter(function (d) { return starts(d.name); }).map(function (d) { return { name: d.name.slice(PRE.length), version: d.version }; }); });
    };
  }
  if (window.BroadcastChannel) {
    var Channel = window.BroadcastChannel;
    window.BroadcastChannel = function (n) { return new Channel(PRE + n); };
    window.BroadcastChannel.prototype = Channel.prototype;
  }
  if (window.LockManager) {
    var L = LockManager.prototype, ask = L.request, query = L.query;
    L.request = function (n) { var a = [].slice.call(arguments); a[0] = PRE + n; return ask.apply(this, a); };
    L.query = function () {
      var tidy = function (l) { return (l || []).filter(function (x) { return starts(x.name); }).map(function (x) { return { name: x.name.slice(PRE.length), mode: x.mode, clientId: x.clientId }; }); };
      return query.call(this).then(function (r) { return { held: tidy(r.held), pending: tidy(r.pending) }; });
    };
  }

  // Pages that show a working copy of the editor write it into a frame, from a string or from a Blob. The guard goes in with it.
  var carry = '<!DOCTYPE html><script>' + self + '<' + '/script>';
  var doc = Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype, 'srcdoc');
  Object.defineProperty(HTMLIFrameElement.prototype, 'srcdoc', { configurable: true, enumerable: true, get: doc.get, set: function (h) { doc.set.call(this, carry + h); } });
  var RealBlob = window.Blob;
  window.Blob = function (parts, options) {
    var html = options && /^text\/html/i.test(options.type || '');
    return new RealBlob(html ? [carry].concat([].slice.call(parts || [])) : (parts || []), options);
  };
  window.Blob.prototype = RealBlob.prototype;
  RealBlob.prototype.constructor = window.Blob;
})();
