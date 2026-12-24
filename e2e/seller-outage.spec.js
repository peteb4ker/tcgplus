// @ts-check
// The seller lookup only feeds the location badge, counts and filter. When
// it's down, prices must still be chipped and no listing may disappear (#225).

const { test, expect } = require('@playwright/test');
const { launchWithExtension, mockTCGplayer } = require('./helpers/load-extension.js');

test.describe('Seller lookup outage', () => {
  /** @type {import('@playwright/test').BrowserContext} */
  let ctx;

  test.afterEach(async () => {
    if (ctx) await ctx.close();
  });

  test('keeps chips, ignores the location filter, warns, and recovers', async () => {
    ({ ctx } = await launchWithExtension());
    let [sw] = ctx.serviceWorkers();
    if (!sw) sw = await ctx.waitForEvent('serviceworker');
    await sw.evaluate(() => chrome.storage.local.set({ 'tcgplus.activeFilter': 'home' }));

    const page = await ctx.newPage();
    await mockTCGplayer(page);
    let down = true;
    await page.route('https://infinite-api.tcgplayer.com/sm/seller/*', (route) =>
      down ? route.fulfill({ status: 500, contentType: 'application/json', body: '{}' }) : route.fallback()
    );
    await page.goto('https://www.tcgplayer.com/product/1/test');

    const listings = page.locator('.listing-item');
    await expect(page.locator('.listing-item[data-tcgplus-chips="1"]')).toHaveCount(3, { timeout: 5000 });
    await expect(page.locator('.listing-item .tcgplus-deal-chip').first()).toBeVisible();
    for (let i = 0; i < 3; i++) await expect(listings.nth(i)).toBeVisible();
    const warning = page.locator('.tcgplus-panel-warning', { hasText: "sellers' locations" });
    await expect(warning).toHaveCount(1, { timeout: 5000 });

    down = false;
    await page.evaluate(() => document.body.appendChild(document.createElement('div')));
    await expect(page.locator('.tcgplus-loc')).toHaveCount(3, { timeout: 5000 });
    await expect(warning).toHaveCount(0, { timeout: 5000 });
    await expect(listings.nth(0)).toBeVisible();
    await expect(listings.nth(1)).toBeHidden();
    await expect(page.locator('.listing-item .tcgplus-price-chips')).toHaveCount(3);
  });
});
