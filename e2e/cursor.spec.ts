import { expect, test, type Page } from '@playwright/test';

const state = (p: Page) => p.evaluate(() => { const G = (window as any).__glitch; return { locked: !!document.pointerLockElement, overlay: G.ui.get().overlay, build: G.game.build.on }; });
const locked = (p: Page, on: boolean, what: string) => expect.poll(async () => (await state(p)).locked, { message: what, timeout: 4000 }).toBe(on);

test('the cursor is free in every menu', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'New game' }).click();
  await page.locator('form.newgame button[type=submit]').click();
  await page.waitForFunction(() => (window as any).__glitch.ui.get().screen === 'game' && !(window as any).__glitch.game.busy);
  const play = async () => { if (!(await state(page)).locked) { await page.waitForTimeout(1400); await page.mouse.click(640, 300); } await locked(page, true, 'playing'); };
  for (const [key, name] of [['Tab', 'manage'], ['KeyM', 'map']]) {
    await play(); await page.keyboard.press(key); await page.waitForTimeout(400);
    expect((await state(page)).overlay).toBe(name); await locked(page, false, name);
    await page.keyboard.press(key);
  }
  await play(); await page.keyboard.press('KeyB'); await page.waitForTimeout(400); await locked(page, false, 'build'); await page.keyboard.press('KeyB');
  // A menu that opens in the same moment the mouse is being captured.
  for (const o of ['pause', 'nexus', 'wardrobe', 'choice']) {
    await page.waitForTimeout(1500);
    await page.evaluate(() => document.exitPointerLock()); await page.waitForTimeout(1500);
    await page.evaluate((x) => { const g = (window as any).__glitch.game; g.close(); if (x === 'choice') g.ask('Test', 'Test', []); else g.open(x); }, o);
    await page.waitForTimeout(700);
    expect(await state(page), o).toMatchObject({ locked: false, overlay: o });
  }
});
