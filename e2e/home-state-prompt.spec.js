// @ts-check
// New installs are asked for their home state instead of silently getting
// California (#231).

const { test, expect } = require('@playwright/test');
const { launchWithExtension, mockTCGplayer } = require('./helpers/load-extension.js');

test.describe('Home state prompt', () => {
  /** @type {import('@playwright/test').BrowserContext} */
  let ctx;

  test.afterEach(async () => {
    if (ctx) await ctx.close();
  });

  for (const [state, name, nearby] of [
    ['CA', 'California', 12],
    ['TX', 'Texas', 0],
  ]) {
    test(`the panel button opens settings, and choosing ${name} dismisses it`, async () => {
      ({ ctx } = await launchWithExtension());
      const page = await ctx.newPage();
      await mockTCGplayer(page);
      await page.goto('https://www.tcgplayer.com/product/1/test');
      const prompt = page.locator('.tcgplus-panel-setup');
      await expect(prompt).toHaveText('Choose your home state', { timeout: 5000 });

      const [options] = await Promise.all([ctx.waitForEvent('page'), prompt.click()]);
      await expect(options.locator('#home-state')).toHaveValue('');
      await options.locator('#home-state').selectOption(String(state));
      await expect(options.locator('input[data-nearby]:checked')).toHaveCount(Number(nearby));

      await expect(prompt).toHaveCount(0);
      await expect(page.locator('.tcgplus-panel')).toContainText(`${name}: 1`);

      await page.reload();
      await expect(page.locator('.tcgplus-panel')).toContainText(`${name}: 1`, { timeout: 5000 });
      await expect(prompt).toHaveCount(0);
    });
  }
});
