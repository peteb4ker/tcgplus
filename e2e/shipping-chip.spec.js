// @ts-check
// The shipping chip doesn't need a market price (#229) and keeps the
// seller's free-shipping offer (#228). The market-price warning goes away
// once late prices have been applied (#227).

const { test, expect } = require('@playwright/test');
const { launchWithExtension, mockTCGplayer } = require('./helpers/load-extension.js');

const HTML = `<!doctype html><html><body>
  <article class="listing-item">
    <a class="seller-info__name" href="/sellers/Test/aaaaaaaa">Seller</a>
    <div class="seller-info__content"></div>
    <div class="listing-item__condition">Near Mint</div>
    <div class="listing-item__listing-data__info__price">$8.00</div>
    <span class="listing-item__listing-data__info__shipping-message">+ $2.50 Shipping <a>Free Shipping on Orders Over $5</a></span>
  </article></body></html>`;

test.describe('Shipping chip', () => {
  /** @type {import('@playwright/test').BrowserContext} */
  let ctx;

  test.afterEach(async () => {
    if (ctx) await ctx.close();
  });

  test('renders without a market price, then gains price chips when one arrives', async () => {
    ({ ctx } = await launchWithExtension());
    const page = await ctx.newPage();
    await mockTCGplayer(page, { productHtml: HTML, cart: null });
    await page.goto('https://www.tcgplayer.com/product/1/test');

    const chips = page.locator('.listing-item .tcgplus-price-chip');
    await expect(chips).toHaveText(['$2.50 high shipping'], { timeout: 5000 });
    await expect(page.locator('.listing-item .tcgplus-promo-note')).toHaveText('Free shipping over $5');
    const warning = page.locator('.tcgplus-panel-warning', { hasText: 'market price' });
    await expect(warning).toHaveCount(1, { timeout: 5000 });

    await page.evaluate(() => {
      document.body.insertAdjacentHTML('afterbegin', '<span class="price-points__upper__price">$10.00</span>');
    });
    // $8.00 clears the $5 offer, so the all-in total is below market.
    await expect(chips).toHaveText(['Deal', '-$2.00 (-20.0%)', '$2.50 high shipping'], { timeout: 5000 });
    await expect(warning).toHaveCount(0, { timeout: 5000 });
    await expect(page.locator('.listing-item .tcgplus-promo-note')).toHaveCount(1);
  });
});
