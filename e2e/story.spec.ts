import { expect, test, type Page } from '@playwright/test';

const drive = (p: Page, code: string) => p.evaluate(`(async () => { const D = await import('/e2e/driver.js'); const g = window.__glitch.game, ui = window.__glitch.ui; ${code} })()`);
let errors: string[] = [];
test.beforeEach(async ({ page }) => { errors = []; page.on('pageerror', (e) => errors.push(e.message)); await page.goto('/'); await page.getByRole('button', { name: 'New game' }).waitFor(); });
test.afterEach(() => { expect(errors).toEqual([]); });

test('starts a company, walks, and places a machine', async ({ page }) => {
  await page.getByRole('button', { name: 'New game' }).click();
  await page.locator('form.newgame button[type=submit]').click();
  await page.waitForFunction(() => (window as any).__glitch.ui.get().screen === 'game' && !(window as any).__glitch.game.busy);
  const at = () => drive(page, 'return [g.player.pos.x, g.player.pos.z]') as Promise<number[]>;
  const a = await at(); await page.keyboard.down('KeyW'); await page.waitForTimeout(700); await page.keyboard.up('KeyW'); const b = await at();
  expect(Math.hypot(a[0] - b[0], a[1] - b[1])).toBeGreaterThan(1);
  expect(await drive(page, "return g.command({ t: 'place', type: 'data_terminal', gx: 2, gz: 2, rot: 0 }).ok")).toBe(true);
});

test('finishes all five regions and every ending', async ({ page }) => {
  await drive(page, 'await D.start();');
  for (const r of ['replica', 'ocean', 'depths', 'recursion', 'singularity']) await drive(page, `await D.regions.${r}();`);
  await drive(page, 'window.snap = JSON.stringify(g.state);');
  for (const c of ['Shut NEXUS down', 'Share the world', 'Stay here', 'Let NEXUS take', 'Ask who is watching']) await drive(page, `await g.enter(JSON.parse(window.snap)); await D.wait(1200); await D.ending('${c}');`);
  expect(await drive(page, 'return g.profile.endings.length')).toBe(5);
});
