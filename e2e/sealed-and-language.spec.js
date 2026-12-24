// @ts-check
// Sealed listings ("Unopened") and non-English ones ("Near Mint - Japanese")
// are priced against their own SKU, never the English card's (#226).

const { test, expect } = require('@playwright/test');
const { launchWithExtension, mockTCGplayer } = require('./helpers/load-extension.js');

/** @param {string} condition @param {string} price */
const listing = (condition, price) => `
  <article class="listing-item">
    <a class="seller-info__name" href="/sellers/Test/aaaaaaaa">Seller</a>
    <div class="seller-info__content"></div>
    <div class="listing-item__condition">${condition}</div>
    <div class="listing-item__listing-data__info__price">${price}</div>
    <span class="listing-item__listing-data__info__shipping-message">Shipping: Included</span>
  </article>`;

test.describe('Sealed and non-English market prices', () => {
  /** @type {import('@playwright/test').BrowserContext} */
  let ctx;

  test.afterEach(async () => {
    if (ctx) await ctx.close();
  });

  test('each listing is compared with its own SKU', async () => {
    ({ ctx } = await launchWithExtension());
    const page = await ctx.newPage();
    await mockTCGplayer(page, {
      cart: null,
      productHtml: `<!doctype html><html><body>${listing('Unopened', '$80.00')}${listing('Near Mint', '$9.00')}${listing('Near Mint - Japanese', '$9.00')}${listing('Near Mint - Korean', '$9.00')}</body></html>`,
      productSkus: {
        1: [
          { sku: 1, condition: 'Unopened', variant: 'Normal', language: 'English' },
          { sku: 2, condition: 'Near Mint', variant: 'Normal', language: 'English' },
          { sku: 3, condition: 'Near Mint', variant: 'Normal', language: 'Japanese' },
          { sku: 4, condition: 'Near Mint', variant: 'Normal', language: 'Korean' },
        ],
      },
      skuMarketPrices: {
        1: { marketPrice: 100 },
        2: { marketPrice: 10 },
        3: { marketPrice: 6 },
        4: { marketPrice: null },
      },
    });
    await page.goto('https://www.tcgplayer.com/product/1/test');

    const items = page.locator('.listing-item');
    await expect(items.nth(0)).toContainText('-$20.00 (-20.0%)', { timeout: 5000 });
    await expect(items.nth(0).locator('.tcgplus-deal-chip')).toHaveCount(1);
    await expect(items.nth(1)).toContainText('-$1.00 (-10.0%)');
    await expect(items.nth(2)).toContainText('+$3.00 (+50.0%)');
    await expect(items.nth(2).locator('.tcgplus-deal-chip')).toHaveCount(0);
    // No Korean price: better no comparison than the English one.
    await expect(items.nth(3)).not.toContainText('%');
  });
});
