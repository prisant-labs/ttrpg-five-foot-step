// Progress lines for the Bird's-eye scripts, so a stall shows in the CI log instead of as one long silence (the first CI run of the job
// went 17 minutes without a line before its 30-minute limit cut it off, 2026-12-20).
//
//   heartbeat(name)          call once at the top of a script. If the script prints nothing for 30 seconds, it prints
//                            "<name>: still running, 3m10s in, 45s since the last line". So no script is silent for more than about 40 seconds
//                            (a loop that blocks Node itself, such as the ray casts in birdseye-effects.cjs, cannot be interrupted; those take under 30 s).
//   counter(label, total)    for a loop over a known number of items. Call the returned function once per finished item: it prints
//                            "<label>: 40 of 186" at most every 15 seconds, and always for the last item.
//
// A heartbeat says the script is alive; it does not say that it is getting anywhere. The counter's numbers do.
const SILENT_MS = 30000, TICK_MS = 15000;

function heartbeat(name) {
  const started = Date.now();
  let last = started;
  for (const m of ['log', 'error']) {
    const orig = console[m].bind(console);
    console[m] = (...a) => { last = Date.now(); orig(...a); };
  }
  const fmt = (ms) => { const s = Math.round(ms / 1000); return s >= 60 ? Math.floor(s / 60) + 'm' + String(s % 60).padStart(2, '0') + 's' : s + 's'; };
  const timer = setInterval(() => {
    const now = Date.now();
    if (now - last >= SILENT_MS) console.log(name + ': still running, ' + fmt(now - started) + ' in, ' + fmt(now - last) + ' since the last line');
  }, 10000);
  timer.unref();
  return () => clearInterval(timer);
}

function counter(label, total) {
  let done = 0, shown = Date.now();
  return () => {
    done++;
    const now = Date.now();
    if (done === total || now - shown >= TICK_MS) { shown = now; console.log(label + ': ' + done + ' of ' + total); }
  };
}

module.exports = { heartbeat, counter };
