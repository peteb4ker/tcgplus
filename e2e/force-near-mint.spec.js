// @ts-check
// "Always Near Mint" rewrites /product/ and /search/ URLs to carry
// Condition=Near Mint. TCGplayer is a Vue SPA, so the rewrite has to
// re-run on client-side route changes too, not only on a full page load.

const { test, expect } = require('@playwright/test');
const { launchWithExtension, mockTCGplayer } = require('./helpers/load-extension.js');

/**
 * @param {import('@playwright/test').BrowserContext} ctx
 * @param {Record<string, unknown>} items
 */
async function setStorage(ctx, items) {
  let [sw] = ctx.serviceWorkers();
  if (!sw) sw = await ctx.waitForEvent('serviceworker');
  await sw.evaluate((i) => chrome.storage.local.set(i), items);
}

/** @param {import('@playwright/test').Page} page */
async function waitReady(page) {
  await page.waitForFunction(() => document.documentElement.dataset.tcgplusReady === '1', { timeout: 5000 });
}

test.describe('Always Near Mint', () => {
  /** @type {import('@playwright/test').BrowserContext} */
  let ctx;

  test.afterEach(async () => {
    if (ctx) await ctx.close();
  });

  test('rewrites the URL on initial load', async () => {
    ({ ctx } = await launchWithExtension());
    await setStorage(ctx, { 'tcgplus.forceNearMint': true });
    const page = await ctx.newPage();
    await mockTCGplayer(page);
    await page.goto('https://www.tcgplayer.com/product/1');
    await page.waitForURL(/\/product\/1\?Condition=Near\+Mint$/, { timeout: 5000 });
  });

  test('leaves a URL that already has Condition=Near Mint alone', async () => {
    ({ ctx } = await launchWithExtension());
    await setStorage(ctx, { 'tcgplus.forceNearMint': true });
    const page = await ctx.newPage();
    await mockTCGplayer(page);
    let loads = 0;
    page.on('load', () => loads++);
    await page.goto('https://www.tcgplayer.com/product/1?Condition=Near+Mint');
    await waitReady(page);
    await page.waitForTimeout(500);
    expect(page.url()).toBe('https://www.tcgplayer.com/product/1?Condition=Near+Mint');
    expect(loads).toBe(1);
  });

  test('rewrites the URL after an SPA route change', async () => {
    ({ ctx } = await launchWithExtension());
    await setStorage(ctx, { 'tcgplus.forceNearMint': true });
    const page = await ctx.newPage();
    await mockTCGplayer(page);
    await page.goto('https://www.tcgplayer.com/product/1?Condition=Near+Mint');
    await waitReady(page);

    // Client-side route change to a product URL without the param, with
    // the DOM swap that accompanies it (that's what wakes the scan).
    await page.evaluate(() => {
      history.pushState({}, '', '/product/2');
      const main = document.createElement('main');
      main.textContent = 'product 2';
      document.body.appendChild(main);
    });
    await page.waitForURL(/\/product\/2\?Condition=Near\+Mint$/, { timeout: 5000 });
  });

  test('lets the site drop Condition on the same page without reloading (#196)', async () => {
    ({ ctx } = await launchWithExtension());
    await setStorage(ctx, { 'tcgplus.forceNearMint': true });
    const page = await ctx.newPage();
    await mockTCGplayer(page);
    await page.route('https://www.tcgplayer.com/search/**', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'text/html; charset=utf-8',
        body: '<!doctype html><html><body><main class="search-results"></main></body></html>',
      })
    );
    let loads = 0;
    page.on('load', () => loads++);
    await page.goto('https://www.tcgplayer.com/search/all/product?q=asdfasdfas&seller=aaaaaaaa&Condition=Near+Mint');
    await waitReady(page);

    // When nothing matches, TCGplayer's own script strips the Condition
    // (and seller) facets from the URL with replaceState and re-renders
    // the empty results. Rewriting it back reloads into the same state,
    // forever.
    await page.evaluate(() => {
      history.replaceState(history.state, '', '/search/all/product?q=asdfasdfas');
      const p = document.createElement('p');
      p.textContent = 'No results';
      document.body.appendChild(p);
    });
    await page.waitForTimeout(800);
    expect(page.url()).toBe('https://www.tcgplayer.com/search/all/product?q=asdfasdfas');
    expect(loads).toBe(1);
  });

  test('leaves a link to another condition alone (#223)', async () => {
    ({ ctx } = await launchWithExtension());
    await setStorage(ctx, { 'tcgplus.forceNearMint': true });
    const page = await ctx.newPage();
    await mockTCGplayer(page);
    await page.goto('https://www.tcgplayer.com/product/1?Condition=Lightly+Played');
    await waitReady(page);
    await page.waitForTimeout(500);
    expect(page.url()).toBe('https://www.tcgplayer.com/product/1?Condition=Lightly+Played');
  });

  test('redirects once when the site drops Condition through a page load (#223)', async () => {
    ({ ctx } = await launchWithExtension());
    await setStorage(ctx, { 'tcgplus.forceNearMint': true });
    const page = await ctx.newPage();
    await mockTCGplayer(page);
    let filteredLoads = 0;
    await page.route('https://www.tcgplayer.com/product/9**', (route) => {
      const filtered = new URL(route.request().url()).searchParams.has('Condition');
      if (filtered) filteredLoads++;
      return route.fulfill({
        status: 200,
        contentType: 'text/html; charset=utf-8',
        body: `<!doctype html><html><body><main>x</main>${
          filtered ? "<script>location.replace('/product/9')</script>" : ''
        }</body></html>`,
      });
    });
    await page.goto('https://www.tcgplayer.com/product/9');
    await expect.poll(() => filteredLoads, { timeout: 5000 }).toBe(1);
    await page.waitForURL('https://www.tcgplayer.com/product/9', { timeout: 5000 });
    await waitReady(page);
    await page.waitForTimeout(1000);
    expect(filteredLoads).toBe(1);
    expect(page.url()).toBe('https://www.tcgplayer.com/product/9');
  });

  test('leaves sealed product unfiltered and takes off a carried-over filter (#224)', async () => {
    ({ ctx } = await launchWithExtension());
    await setStorage(ctx, { 'tcgplus.forceNearMint': true });
    const page = await ctx.newPage();
    await mockTCGplayer(page, {
      productSkus: {
        1: [{ sku: 11, condition: 'Unopened', variant: 'Normal', language: 'English' }],
        2: [{ sku: 21, condition: 'Near Mint', variant: 'Normal', language: 'English' }],
      },
    });
    await page.goto('https://www.tcgplayer.com/product/1');
    await waitReady(page);
    await page.waitForTimeout(700);
    expect(page.url()).toBe('https://www.tcgplayer.com/product/1');

    await page.goto('https://www.tcgplayer.com/product/1?Condition=Near+Mint');
    await page.waitForURL('https://www.tcgplayer.com/product/1', { timeout: 5000 });

    await page.goto('https://www.tcgplayer.com/product/2');
    await page.waitForURL('https://www.tcgplayer.com/product/2?Condition=Near+Mint', { timeout: 5000 });
  });

  test('switching a search to sealed product takes the filter off (#224)', async () => {
    ({ ctx } = await launchWithExtension());
    await setStorage(ctx, { 'tcgplus.forceNearMint': true });
    const page = await ctx.newPage();
    await mockTCGplayer(page);
    await page.route('https://www.tcgplayer.com/search/**', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'text/html; charset=utf-8',
        body: '<!doctype html><html><body><main class="search-results"></main></body></html>',
      })
    );
    await page.goto('https://www.tcgplayer.com/search/pokemon/product?Condition=Near+Mint');
    await waitReady(page);
    await page.evaluate(() => {
      history.pushState({}, '', '/search/pokemon/product?Condition=Near+Mint&ProductTypeName=Sealed+Products');
      document.body.appendChild(document.createElement('main'));
    });
    await page.waitForURL('https://www.tcgplayer.com/search/pokemon/product?ProductTypeName=Sealed+Products', {
      timeout: 5000,
    });
  });

  test('adds the filter when the site changes the query during the product lookup (#256)', async () => {
    ({ ctx } = await launchWithExtension());
    await setStorage(ctx, { 'tcgplus.forceNearMint': true });
    const page = await ctx.newPage();
    await mockTCGplayer(page);
    // Hold the lookup until the page has added Language, as live TCGplayer does.
    await page.route('https://mp-search-api.tcgplayer.com/v2/product/*/details*', async (route) => {
      await page.evaluate(() => {
        if (new URLSearchParams(location.search).has('Language')) return;
        const url = new URL(location.href);
        url.searchParams.set('Language', 'English');
        history.replaceState(history.state, '', url);
        document.body.appendChild(document.createElement('main'));
      });
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ skus: [{ sku: 21, condition: 'Near Mint', variant: 'Normal', language: 'English' }] }),
      });
    });
    await page.goto('https://www.tcgplayer.com/product/2');
    await page.waitForURL('https://www.tcgplayer.com/product/2?Language=English&Condition=Near+Mint', {
      timeout: 5000,
    });
  });

  test('takes the filter off once when the site keeps putting it back (#256)', async () => {
    ({ ctx } = await launchWithExtension());
    await setStorage(ctx, { 'tcgplus.forceNearMint': true });
    const page = await ctx.newPage();
    await mockTCGplayer(page, {
      productSkus: { 1: [{ sku: 11, condition: 'Unopened', variant: 'Normal', language: 'English' }] },
    });
    let unfilteredLoads = 0;
    await page.route('https://www.tcgplayer.com/product/1**', (route) => {
      const filtered = new URL(route.request().url()).searchParams.has('Condition');
      if (!filtered) unfilteredLoads++;
      return route.fulfill({
        status: 200,
        contentType: 'text/html; charset=utf-8',
        body: `<!doctype html><html><body><main>x</main>${
          filtered ? '' : "<script>location.replace('/product/1?Condition=Near+Mint')</script>"
        }</body></html>`,
      });
    });
    await page.goto('https://www.tcgplayer.com/product/1?Condition=Near+Mint');
    await expect.poll(() => unfilteredLoads, { timeout: 5000 }).toBe(1);
    await page.waitForURL('https://www.tcgplayer.com/product/1?Condition=Near+Mint', { timeout: 5000 });
    await waitReady(page);
    await page.waitForTimeout(1000);
    expect(unfilteredLoads).toBe(1);
  });

  test('filters a second search opened right after the first (#256)', async () => {
    ({ ctx } = await launchWithExtension());
    await setStorage(ctx, { 'tcgplus.forceNearMint': true });
    const page = await ctx.newPage();
    await mockTCGplayer(page);
    await page.route('https://www.tcgplayer.com/search/**', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'text/html; charset=utf-8',
        body: '<!doctype html><html><body><main class="search-results"></main></body></html>',
      })
    );
    for (const q of ['a', 'b']) {
      await page.goto(`https://www.tcgplayer.com/search/all/product?q=${q}`);
      await page.waitForURL(`https://www.tcgplayer.com/search/all/product?q=${q}&Condition=Near+Mint`, {
        timeout: 5000,
      });
    }
  });

  test('does nothing on SPA route changes when the setting is off', async () => {
    ({ ctx } = await launchWithExtension());
    const page = await ctx.newPage();
    await mockTCGplayer(page);
    await page.goto('https://www.tcgplayer.com/product/1');
    await waitReady(page);
    await page.evaluate(() => {
      history.pushState({}, '', '/product/2');
      document.body.appendChild(document.createElement('main'));
    });
    await page.waitForTimeout(800);
    expect(page.url()).toBe('https://www.tcgplayer.com/product/2');
  });
});
