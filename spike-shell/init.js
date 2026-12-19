// Spike only. Runs in every page of the shell before the page's own scripts.
(function () {
  if (window.__spike) return;
  var S = (window.__spike = { errors: [], deeplinks: [], openInfo: null, saveInfo: null, readyMs: null });
  var T = function () { return window.__TAURI__; };
  var invoke = function (cmd, args) { try { return T().core.invoke(cmd, args || {}); } catch (e) { return Promise.resolve(null); } };

  // Console errors and uncaught errors, kept for the checks.
  var ce = console.error.bind(console);
  console.error = function () { S.errors.push("console.error: " + Array.prototype.map.call(arguments, String).join(" ")); ce.apply(null, arguments); };
  window.addEventListener("error", function (ev) { S.errors.push("error: " + ev.message + " @ " + ev.filename + ":" + ev.lineno); });
  window.addEventListener("unhandledrejection", function (ev) { S.errors.push("unhandledrejection: " + String(ev.reason)); });

  // Save: the editor already has a hosted route, window.claude.use("downloads").save({filename, data}).
  // The shell answers it with the native Save window and the file plugin. A cancelled window rejects with code "declined".
  window.claude = {
    use: function (ns) {
      if (ns !== "downloads") return Promise.resolve(null);
      return Promise.resolve({
        save: async function (o) {
          // window.__TAURI__.dialog and .fs are not filled in by the 2.x plugins, so the plugin commands are called by name.
          var path = await invoke("plugin:dialog|save", { options: { defaultPath: o.filename, filters: [{ name: "Map or image", extensions: ["json", "png"] }] } });
          if (!path) { var e = new Error("declined"); e.code = "declined"; throw e; }
          var bytes = o.data instanceof Blob ? new Uint8Array(await o.data.arrayBuffer()) : new TextEncoder().encode(String(o.data));
          await T().core.invoke("plugin:fs|write_file", bytes, { headers: { path: encodeURIComponent(path), options: JSON.stringify({}) } });
          S.saveInfo = { path: path, bytes: bytes.length };
        }
      });
    }
  };

  // Open: the editor clicks a hidden file input. Catch that click and use the native Open window and the file plugin.
  window.addEventListener("click", async function (ev) {
    var t = ev.target;
    if (!(t && t.id === "fileInput" && t.type === "file")) return;
    ev.preventDefault(); ev.stopImmediatePropagation();
    try {
      var path = await invoke("plugin:dialog|open", { options: { multiple: false, directory: false, filters: [{ name: "Map", extensions: ["json"] }] } });
      if (!path) return;
      var bytes = new Uint8Array(await invoke("plugin:fs|read_file", { path: path, options: {} }));
      var sha = null;
      try { var d = await crypto.subtle.digest("SHA-256", bytes); sha = Array.prototype.map.call(new Uint8Array(d), function (b) { return ("0" + b.toString(16)).slice(-2); }).join(""); } catch (e) { /* no digest */ }
      var text = new TextDecoder().decode(bytes);
      S.openInfo = { path: path, bytes: bytes.length, sha256: sha, text: text };
      window.Gridwalk.IO.loadFile(new File([bytes], String(path).split(/[\\/]/).pop()));
    } catch (e) { S.errors.push("open: " + e); }
  }, true);

  // Deep links: the plugin hands them to the page too, so a check can read them with CDP.
  function wireDeepLink() {
    if (!T() || !T().event) return setTimeout(wireDeepLink, 100);
    T().event.listen("deep-link://new-url", function (ev) { S.deeplinks.push(ev.payload); invoke("spike_log", { line: "DEEPLINK page " + JSON.stringify(ev.payload) }); });
  }
  if (location.pathname === "/" || location.pathname.endsWith("index.html")) wireDeepLink();

  // Ready: the editor exists and has drawn. Time from process start comes from the Rust side.
  function ready() {
    if (!window.Gridwalk || !window.Gridwalk.Editor || document.readyState !== "complete") return setTimeout(ready, 20);
    invoke("spike_ready", { origin: location.origin, href: location.href }).then(function (ms) { S.readyMs = ms; runTest(); });
  }
  if (location.pathname === "/" || location.pathname.endsWith("index.html")) ready();

  // Test mode (SPIKE_TEST set): run the self-check, print it with the console errors and the stored preference, then exit.
  async function runTest() {
    var mode = await invoke("spike_mode");
    if (!mode) return;
    if (mode === "deeplink") return; // Rust waits for the link and prints it
    await new Promise(function (r) { setTimeout(r, 1500); });
    var sc = window.Gridwalk.IO.selfCheck();
    var key = "spike.persist", before = localStorage.getItem(key);
    if (before === null) localStorage.setItem(key, "set-by-first-run");
    var rep = { origin: location.origin, selfCheckCount: sc.length, selfCheckAllOk: sc.every(function (e) { return e.ok; }),
      failed: sc.filter(function (e) { return !e.ok; }), errors: S.errors, persistBefore: before, ua: navigator.userAgent, readyMs: S.readyMs };
    await invoke("spike_report", { json: JSON.stringify(rep) });
  }
})();
