// Browser smoke test of the phase 2 app: paint, undo, samples, 3D overview, walk, open a door. Run `npm run build` first. No npm script or CI step runs this file now: `npm run e2e:app` was removed.
const { chromium } = require('playwright');
(async () => {
  require('fs').mkdirSync('e2e/out', { recursive: true });
  const server = await (await import('vite')).preview({ preview: { port: 4173, strictPort: true } }); // serves dist/
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, channel: process.env.CHROME_PATH ? undefined : 'chromium', args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl'] });
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 300)); });
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  await page.goto('http://localhost:4173/'); await page.waitForTimeout(1500);
  const log = (k, v) => console.log(k + ': ' + JSON.stringify(v));
  log('canvas2d', await page.locator('[data-testid=view-2d] canvas').count());
  await page.screenshot({ path: 'e2e/out/app-a-2d.png' });
  // paint water over a few cells in the middle, then undo
  await page.click('button:has-text("Water")').catch(() => log('nowater', true));
  const box = await page.locator('[data-testid=view-2d]').boundingBox();
  await page.mouse.move(box.x + box.width / 2 - 60, box.y + box.height / 2); await page.mouse.down(); await page.mouse.move(box.x + box.width / 2 + 60, box.y + box.height / 2, { steps: 8 }); await page.mouse.up();
  log('undo-enabled-after-paint', await page.locator('button:has-text("Undo")').isEnabled());
  await page.click('button:has-text("Wall")'); await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2 + 2);
  await page.waitForTimeout(200); await page.screenshot({ path: 'e2e/out/app-b-2d-edit.png' });
  await page.keyboard.press('Control+z'); await page.keyboard.press('Control+z');
  log('undo-enabled-after-2-undos', await page.locator('button:has-text("Undo")').isEnabled());
  await page.selectOption('select[aria-label="Open a sample map"]', 'village'); await page.waitForTimeout(400); await page.screenshot({ path: 'e2e/out/app-c-2d-village.png' });
  await page.selectOption('select[aria-label="Open a sample map"]', 'forest'); await page.waitForTimeout(400); await page.screenshot({ path: 'e2e/out/app-c2-2d-forest.png' }); await page.selectOption('select[aria-label="Open a sample map"]', 'dungeon');
  await page.click('button:has-text("3D")'); await page.waitForTimeout(2500);
  log('canvas3d', await page.locator('[data-testid=view-3d] canvas').count());
  await page.screenshot({ path: 'e2e/out/app-d-3d-overview.png' });
  await page.click('button:has-text("Walk")'); await page.waitForTimeout(1500);
  await page.screenshot({ path: 'e2e/out/app-e-3d-walk.png' });
  const p0 = await page.evaluate(() => window.__gridwalk3d.walk.current.pose());
  await page.keyboard.down('KeyW'); await page.waitForTimeout(1200); await page.keyboard.up('KeyW');
  const p1 = await page.evaluate(() => window.__gridwalk3d.walk.current.pose());
  log('moved', [p0, p1]);
  await page.screenshot({ path: 'e2e/out/app-f-3d-walk2.png' });
  await page.keyboard.press('KeyE'); await page.waitForTimeout(400);
  log('prompt-after-E', await page.locator('.prompt').textContent().catch(() => null));
  await page.screenshot({ path: 'e2e/out/app-g-3d-door-open.png' });
  await page.keyboard.down('KeyW'); await page.waitForTimeout(900); await page.keyboard.up('KeyW');
  log('through-door', await page.evaluate(() => window.__gridwalk3d.walk.current.pose()));
  await page.click('button:has-text("2D edit")'); await page.waitForTimeout(600);
  log('undo-enabled-after-door', await page.locator('button:has-text("Undo")').isEnabled());
  log('errors', errors);
  await browser.close();
  await new Promise((r) => server.httpServer.close(r));
  if (errors.length) process.exitCode = 1;
})().catch((e) => { console.error('FAILED', e); process.exit(1); });
