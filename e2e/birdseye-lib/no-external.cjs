// Shared by the spike's browser tests. The viewer must load everything, including three.js, from its own local server.
// guard(page) aborts and records any request to another host. assertNone() throws if any was recorded.
const external = [];
async function guard(page) {
  await page.route('**/*', (route) => {
    const u = new URL(route.request().url());
    if (u.hostname === 'localhost' || u.hostname === '127.0.0.1') return route.continue();
    external.push(route.request().method() + ' ' + route.request().url());
    return route.abort();
  });
}
function assertNone() {
  console.log('external requests: ' + external.length);
  if (external.length) throw new Error('page requested another host: ' + external.slice(0, 5).join(', '));
}
module.exports = { guard, assertNone, external };
