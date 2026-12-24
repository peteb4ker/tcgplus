// Price, shipping and Deal chips on each listing.

'use strict';

/** Pull the productId from a listing's surrounding context. */
function getProductIdForItem(item) {
  if (item) {
    const tile = item.closest('.search-result');
    if (tile) {
      const link = tile.querySelector('a[href*="/product/"]');
      const href = link && link.getAttribute('href');
      if (href) {
        const m = href.match(/\/product\/(\d+)/);
        if (m) return Number(m[1]);
      }
    }
  }
  const pageMatch = location.pathname.match(/\/product\/(\d+)/);
  return pageMatch ? Number(pageMatch[1]) : null;
}

const MARKET_PRICE_SELECTOR = '.price-points__upper__price';
const LISTING_PRICE_SELECTORS = [
  '.listing-item__listing-data__info__price',
  '.listing-item__price',
  '[data-testid="listing-price"]',
];
const LISTING_SHIPPING_SELECTORS = [
  '.listing-item__listing-data__info__shipping',
  // 2026 product-page redesign appends "-message" and folds the
  // free-shipping promo text into the same span (#117).
  '.listing-item__listing-data__info__shipping-message',
  '.listing-item__shipping',
  '[data-testid="shipping"]',
];
let listingPriceWarned = false;

function hasFreeShippingPromo(item) {
  if (item.querySelector('.free-shipping-over-min')) return true;
  return /free\s+shipping\s+on\s+orders?\s+over/i.test(item.textContent || '');
}

function findListingShipping(item) {
  for (const sel of LISTING_SHIPPING_SELECTORS) {
    const el = item.querySelector(sel);
    if (!el) continue;
    const cost = parseShippingCost(el.textContent);
    if (cost != null) return { el, cost };
  }
  const candidates = item.querySelectorAll('span, div, p');
  for (const el of candidates) {
    if (el.children.length > 2) continue;
    const text = (el.textContent || '').trim();
    if (!/shipping/i.test(text)) continue;
    const cost = parseShippingCost(text);
    if (cost != null) return { el, cost };
  }
  return null;
}

// 2026 redesign: the product page's market price moved from
// .price-points__upper__price into the price-guide header table, a
// label cell + value cell pair with no stable class or testid (#117).
// Located by label text, same approach as the checkout Order Summary.
// The header follows the URL's Printing= filter, so it stays
// variant-aware on filtered pages.
function findPriceGuideMarket() {
  const cells = document.querySelectorAll('.price-guide td, .price-guide th');
  for (const cell of cells) {
    if (!/^market price$/i.test((cell.textContent || '').trim())) continue;
    const sib = cell.nextElementSibling;
    const v = sib && parsePrice(sib.textContent);
    if (v) return v;
  }
  return null;
}

function findMarketPrice(item) {
  if (item) {
    const tile = item.closest('.search-result');
    if (tile) {
      const tileEl = tile.querySelector('.product-info__market-price--value, .product-card__market-price--value');
      const v = tileEl && parsePrice(tileEl.textContent);
      if (v) return v;
    }
  }
  // Don't cache: TCGplayer is an SPA and the same content-script instance
  // sees multiple products as the user navigates. A cached value would
  // leak the previous product's market price into chips on the new one.
  const el = document.querySelector(MARKET_PRICE_SELECTOR);
  const v = el ? parsePrice(el.textContent) : null;
  if (v) return v;
  return findPriceGuideMarket();
}

function findListingPriceEl(item) {
  for (const sel of LISTING_PRICE_SELECTORS) {
    const el = item.querySelector(sel);
    if (el && parsePrice(el.textContent)) {
      delete item.dataset.tcgplusPriceMissing;
      return el;
    }
  }
  // Flag the listing itself so scan() can derive the warning from what's
  // on the page now: it clears once no flagged listing remains (SPA nav
  // to another product, or the price hydrating late on a backfill pass).
  item.dataset.tcgplusPriceMissing = '1';
  if (!listingPriceWarned) {
    console.warn('[TCG+] could not find listing price element; share this DOM:', item.outerHTML.slice(0, 1500));
    listingPriceWarned = true;
  }
  markDegraded('listing-price', "Couldn't find a listing's price. Chips for that listing won't render.");
  return null;
}

/**
 * Build the HTML string for a single price-vs-market chip.
 * Shared between the list-view tile renderer (where it's the middle of
 * three sibling chips), the grid-view tile renderer (where it's the
 * only chip), and the cart-row renderer.
 *
 * @param {number} price
 * @param {number} market
 * @param {{ titleNote?: string }} [opts]  extra tooltip text appended
 *   after the market figure, e.g. a note that the compared price
 *   includes shipping (grid tiles show only a shipping-inclusive price).
 */
function buildDeltaChipHtml(price, market, opts) {
  const diff = price - market;
  const pct = (diff / market) * 100;
  const colors = chipColorForPct(pct);
  const note = opts && opts.titleNote ? ` ${opts.titleNote}` : '';
  return `<span class="tcgplus-price-chip" style="background:${colors.bg};color:${colors.fg};" title="vs market $${market.toFixed(2)}${note}">${formatAbsDiff(diff)} (${formatPctDiff(pct)})</span>`;
}

function findListingCondition(item) {
  // Old-gen class first, then the 2026 redesign's .listing-item__condition.
  // Both carry the variant inline ("Near Mint Reverse Holofoil"), so
  // parseConditionAndVariant is unaffected by the rename (#117).
  const el = item.querySelector('.listing-item__listing-data__info__condition, .listing-item__condition');
  return el ? (el.textContent || '').trim() : null;
}

/**
 * Look up the per-SKU market price for a listing via TCGplayer's own
 * pricing endpoints. Returns null if we can't resolve the listing's
 * variant or the API call fails — caller falls back to the headline
 * market price (with a condition-match gate to avoid misleading intel).
 */
async function findPerSkuMarket(item) {
  const productId = getProductIdForItem(item);
  if (!productId) return null;
  const text = findListingCondition(item);
  if (!text) return null;
  const { condition, variant, language } = parseConditionAndVariant(text);
  if (!condition) return null;
  const pricing = await fetchProductSkuPricing(productId);
  if (!pricing) return null;
  const v = pricing.get(skuLookupKey(condition, variant, language));
  return Number.isFinite(v) ? v : null;
}

/**
 * Replace a listing's shipping text with the shipping chip, once. Needs no
 * market price, so it can run before (or without) the price chips (#229).
 *
 * @param {HTMLElement} item
 * @returns {Element | null}  the chip row, or null when no shipping was found
 */
function ensureShippingChip(item) {
  const existing = item.dataset.tcgplusShipping != null && item.querySelector('.tcgplus-price-chips');
  if (existing) return existing;
  const shipping = findListingShipping(item);
  if (!shipping) return null;
  const promoFree = hasFreeShippingPromo(item);
  item.dataset.tcgplusShipping = String(shipping.cost);
  item.dataset.tcgplusPromo = promoFree ? '1' : '0';

  const sc = chipForShipping(shipping.cost);
  // The chip takes over the whole shipping line, which on some listings
  // also carries the free-shipping offer. Keep that offer (#228).
  const promoHtml =
    promoFree && shipping.cost > 0
      ? `<span class="tcgplus-promo-note">Free shipping over $${FREE_SHIP_THRESHOLD}</span>`
      : '';
  const wrap = document.createElement('span');
  wrap.className = 'tcgplus-price-chips';
  wrap.innerHTML = `<span class="tcgplus-price-chip tcgplus-ship-chip" style="background:${sc.bg};color:${sc.fg};">${sc.text}</span>${promoHtml}`;
  shipping.el.dataset.tcgplusOriginalText = shipping.el.textContent.trim();
  shipping.el.innerHTML = '';
  shipping.el.appendChild(wrap);
  return wrap;
}

/**
 * @param {HTMLElement} item
 * @param {number} market
 * @param {{ perSku?: boolean }} [opts]
 */
function addPriceChips(item, market, opts) {
  if (item.dataset.tcgplusChips === '1') return;
  const priceEl = findListingPriceEl(item);
  if (!priceEl) return;
  const price = parsePrice(priceEl.textContent);
  if (!price) return;

  // When the market price came from the per-SKU lookup, it's already
  // condition+variant specific — no gate needed. When we fell back to
  // the page's headline market, gate on the FULL listing condition
  // text (including any variant suffix) so a "Near Mint Holofoil"
  // listing in a Near-Mint-Normal-headlined tile doesn't get a
  // misleading delta. See #69.
  let conditionMatches = true;
  if (!(opts && opts.perSku)) {
    const text = findListingCondition(item);
    const headlineConditions = getUrlConditions(location.href);
    conditionMatches = listingMatchesHeadlineCondition(text, headlineConditions);
  }

  const row = ensureShippingChip(item);
  if (conditionMatches) {
    const deltaChipHtml = buildDeltaChipHtml(price, market);
    if (row) {
      // Only set for listings we can compare: recomputeDealChips renders
      // no DEAL chip without them.
      item.dataset.tcgplusPrice = String(price);
      item.dataset.tcgplusMarket = String(market);
      row.insertAdjacentHTML('afterbegin', renderDealChipHtml(item) + deltaChipHtml);
    } else {
      const wrap = document.createElement('span');
      wrap.className = 'tcgplus-price-chips';
      wrap.innerHTML = deltaChipHtml;
      priceEl.appendChild(wrap);
    }
  }

  item.dataset.tcgplusChips = '1';
}

/**
 * Try the per-SKU market price first; fall back to the headline market
 * price if per-SKU resolution fails. Single point of entry for the
 * chip-rendering pipeline so both callers (annotate + backfill) stay
 * consistent. With no market price at all, the listing gets its shipping
 * chip now and is retried on the next scan.
 */
async function addPriceChipsWithMarket(item) {
  const perSku = await findPerSkuMarket(item);
  // Another pass may have added the chips while we waited.
  if (item.dataset.tcgplusChips === '1') return;
  const market = Number.isFinite(perSku) ? perSku : findMarketPrice(item);
  if (!Number.isFinite(market)) {
    ensureShippingChip(item);
    flagMarketMissing(item);
    return;
  }
  addPriceChips(item, market, { perSku: Number.isFinite(perSku) });
  delete item.dataset.tcgplusMarketMissing;
  clearMarketWarningIfResolved();
}

// Flag the listing or tile itself, so the warning follows what's on the
// page now: it clears once nothing flagged is left, whether the price
// arrived late or the user moved to another product (#227).
function flagMarketMissing(el) {
  el.dataset.tcgplusMarketMissing = '1';
  markDegraded('market-price', "Couldn't find this page's market price. Price-vs-market chips won't render.");
}

function clearMarketWarningIfResolved() {
  if (!document.querySelector('[data-tcgplus-market-missing]')) clearDegraded('market-price');
}

function renderDealChipHtml(item) {
  const price = parseFloat(item.dataset.tcgplusPrice || '0');
  const shipping = parseFloat(item.dataset.tcgplusShipping || '0');
  const market = parseFloat(item.dataset.tcgplusMarket || '0');
  const promoFree = item.dataset.tcgplusPromo === '1';
  const sellerKey = item.dataset.tcgplusSellerKey || '';
  if (!price || !market) return '';
  const sellerCart = sellerKey ? cartSellerSubtotal.get(sellerKey) || 0 : 0;
  const eff = effectiveDealShipping({ price, shipping, promoFree, sellerCart });
  const total = price + eff.shipping;
  if (total >= market) return '';
  let note = `Total $${total.toFixed(2)} is below market $${market.toFixed(2)}`;
  if (eff.reason === 'seller-in-cart' && shipping > 0) {
    note = `Total $${total.toFixed(2)} with no extra shipping: you already have $${sellerCart.toFixed(2)} from this seller in your cart, and TCGplayer charges one shipping fee per seller`;
  } else if (eff.reason === 'promo') {
    note = `Total $${total.toFixed(2)} (free-shipping promo applies: $${price.toFixed(2)} clears the $${FREE_SHIP_THRESHOLD.toFixed(2)} threshold)`;
  }
  return `<span class="tcgplus-price-chip tcgplus-deal-chip" title="${note}">Deal</span>`;
}

function recomputeDealChips() {
  document.querySelectorAll('.listing-item[data-tcgplus-chips="1"]').forEach((item) => {
    const wrap = item.querySelector('.tcgplus-price-chips');
    if (!wrap) return;
    const existing = wrap.querySelector('.tcgplus-deal-chip');
    const html = renderDealChipHtml(item);
    if (!html) {
      if (existing) existing.remove();
      return;
    }
    if (existing) {
      const tmp = document.createElement('span');
      tmp.innerHTML = html;
      wrap.replaceChild(tmp.firstChild, existing);
    } else {
      const tmp = document.createElement('span');
      tmp.innerHTML = html;
      wrap.insertBefore(tmp.firstChild, wrap.firstChild);
    }
  });
}

function backfillPriceChips() {
  document.querySelectorAll('.listing-item[data-tcgplus="done"]:not([data-tcgplus-chips])').forEach((el) => {
    // Fire-and-forget — backfill is best-effort; the next pass picks
    // up anything that's still un-chipped.
    addPriceChipsWithMarket(/** @type {HTMLElement} */ (el)).catch(() => {});
  });
}
