// Requests to TCGplayer's own APIs, and their page-lifetime caches.

'use strict';

// `mpfev` is TCGplayer's frontend-version cache-buster; every endpoint
// accepts any recent value, so keep one shared copy.
const MPFEV = '5199';
const SELLER_API = 'https://infinite-api.tcgplayer.com/sm/seller/';
const PRODUCT_DETAILS_API = (id) => `https://mp-search-api.tcgplayer.com/v2/product/${id}/details?mpfev=${MPFEV}`;
const SKU_MARKET_PRICE_API = `https://mpgateway.tcgplayer.com/v1/pricepoints/marketprice/skus/search?mpfev=${MPFEV}`;

const CART_SUMMARY_URL = (key) => `https://mpgateway.tcgplayer.com/v1/cart/${key}/summary?mpfev=${MPFEV}`;

// Null results (network blip, non-OK status) are evicted so the next
// scan retries, instead of pinning the failure for the page lifetime
// and leaving every listing from that seller unannotated (#98).
/** @type {Map<string, Promise<SellerInfo | null>>} */
const sellerCache = new Map();
function fetchSeller(sellerKey) {
  return cacheUntilNull(sellerCache, sellerKey, () =>
    fetch(SELLER_API + encodeURIComponent(sellerKey), { credentials: 'omit' }).then((r) => (r.ok ? r.json() : null))
  );
}

// -- Per-product per-SKU market-price cache -----------------------------
// The headline market price on a search-list tile or product page is for
// one (condition, variant, language) SKU — Normal × Near Mint × English
// by default. A tile can show listings spanning other variants
// (Holofoil, Reverse Holofoil) and other conditions whose true market
// prices differ significantly. We resolve each listing to its own SKU
// via TCGplayer's own two endpoints (the same ones the official site
// uses): product/details for the SKU list, then a POST to
// pricepoints/marketprice/skus/search for the per-SKU market price.
//
// Cache by productId for the life of the page — pricing updates on a
// multi-minute cadence, and a single search-list view rarely has more
// than ~20 products visible.

// The SKU list is cached on its own: Always Near Mint reads it too, to
// tell sealed product from cards. Null (retried) means the fetch failed.
/** @type {Map<number, Promise<any[] | null>>} */
const productSkusCache = new Map();
function fetchProductSkus(productId) {
  return cacheUntilNull(productSkusCache, productId, async () => {
    const r = await fetch(PRODUCT_DETAILS_API(productId), {
      credentials: 'omit',
      headers: { accept: 'application/json' },
    });
    if (!r.ok) return null;
    const details = await r.json();
    return Array.isArray(details && details.skus) ? details.skus : [];
  });
}

/** @type {Map<number, Promise<Map<string, number> | null>>} */
const productSkuPricingCache = new Map();

// Null (evicted, retried next scan) is reserved for fetch failures.
// A product that legitimately has no usable SKUs resolves to an empty
// Map, which stays cached — re-fetching "nothing there" every scan
// would hammer the API (#98).
function fetchProductSkuPricing(productId) {
  if (!Number.isFinite(productId)) return Promise.resolve(null);
  return cacheUntilNull(productSkuPricingCache, productId, async () => {
    const skus = await fetchProductSkus(productId);
    if (!skus) return null;
    const skuIds = skus.map((s) => s && s.sku).filter((x) => Number.isFinite(x));
    if (!skuIds.length) return new Map();
    const pResp = await fetch(SKU_MARKET_PRICE_API, {
      method: 'POST',
      credentials: 'omit',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({ skuIds }),
    });
    if (!pResp.ok) return null;
    const prices = await pResp.json();
    const skuMeta = new Map();
    for (const s of skus) skuMeta.set(s.sku, s);
    const out = new Map();
    const rows = Array.isArray(prices) ? prices : [];
    for (const row of rows) {
      if (!row || typeof row.marketPrice !== 'number') continue;
      const meta = skuMeta.get(row.skuId);
      if (!meta) continue;
      out.set(skuLookupKey(meta.condition, meta.variant, meta.language), row.marketPrice);
    }
    // TCGplayer's thin-data condition tiers can price a worse condition
    // above a better one (stale recalculation on a moving card), which
    // makes cheap LP listings look like deals against a market that no
    // longer exists. Cap each tier at the best condition above it (#111).
    return capConditionMarkets(out);
  });
}
