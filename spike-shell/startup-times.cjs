// Spike only. Start-up time of the built Windows app, measured the same way three times:
// "process start to the editor ready" is the READY line the app writes itself (page loaded, Gridwalk.Editor exists),
// and "wall" is the same span seen from outside (spawn to the READY line appearing in the log). No debugging port is open.
const { spawn, execSync } = require("child_process"); const fs = require("fs");
const exe = process.argv[2], log = process.argv[3] || "E:/tmp/spike-modernization-shell/startup.log";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  for (let i = 1; i <= 3; i++) {
    fs.rmSync(log, { force: true });
    const t0 = Date.now(), c = spawn(exe, [], { env: { ...process.env, SPIKE_LOG: log }, stdio: "ignore" });
    let line = null;
    while (Date.now() - t0 < 30000 && !line) { await sleep(25); if (fs.existsSync(log)) line = fs.readFileSync(log, "utf8").split(/\r?\n/).find((l) => l.startsWith("READY")); }
    const wall = Date.now() - t0;
    console.log("run " + i + ": " + line + " | wall=" + wall + " ms");
    await sleep(1500);
    try { execSync("taskkill /PID " + c.pid, { stdio: "ignore" }); } catch (e) { /* gone */ }
    await sleep(2500);
    try { execSync("taskkill /PID " + c.pid + " /T /F", { stdio: "ignore" }); } catch (e) { /* gone */ }
  }
})();
