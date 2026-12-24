// Location badges on listings and on the single-seller banner.

'use strict';

// When the search page is filtered to a single seller, TCGplayer renders a
// banner with the store name. Surface the seller's location once in that
// banner so the per-tile suppression doesn't lose information.

// Matches both generations: .shop-by-seller-message (pre-2026) and the
// .shop-by-seller-banner family from the redesign (#117).
const SELLER_BANNER_SELECTOR = '.shop-by-seller-message, .shop-by-seller-banner';

async function enhanceShopBySellerBanner() {
  const banner = /** @type {HTMLElement | null} */ (document.querySelector(SELLER_BANNER_SELECTOR));
  if (!banner || banner.dataset.tcgplus) return;
  banner.dataset.tcgplus = 'pending';

  const url = new URL(location.href);
  const sellerKey = url.searchParams.get('seller') || '';
  if (!sellerKey) {
    banner.dataset.tcgplus = 'no-key';
    return;
  }
  const info = await fetchSeller(sellerKey);
  if (!info) {
    // Same retry contract as annotate(): clear so the next scan retries.
    delete banner.dataset.tcgplus;
    return;
  }
  const stateCode = stateCodeFromInfo(info);
  const tier = classifyState(stateCode, homeState, nearbyStates);
  const text = formatLocation(info);
  if (!banner.querySelector('.tcgplus-loc')) {
    const badge = document.createElement('span');
    badge.className = `tcgplus-loc tcgplus-${tier}`;
    badge.dataset.tcgplusState = stateCode;
    badge.style.marginLeft = '8px';
    badge.textContent = text;
    // Anchor after the store-name element of whichever generation is
    // present; fall back to appending to the message text / banner.
    const store = banner.querySelector('.shop-by-seller-banner__store, strong');
    if (store) {
      store.insertAdjacentElement('afterend', badge);
    } else {
      const span = banner.querySelector('.shop-by-seller-banner__message-text, span') || banner;
      span.appendChild(badge);
    }
  }
  banner.dataset.tcgplus = 'done';
}

function reclassifyAll() {
  document.querySelectorAll('.listing-item[data-tcgplus="done"]').forEach((rawEl) => {
    const el = /** @type {HTMLElement} */ (rawEl);
    const stateCode = el.dataset.tcgplusState || '';
    const tier = classifyState(stateCode, homeState, nearbyStates);
    const oldTier = el.dataset.tcgplusTier;
    if (tier === oldTier) return;
    el.dataset.tcgplusTier = tier;
    el.classList.remove('tcgplus-row-home', 'tcgplus-row-nearby', 'tcgplus-row-other', 'tcgplus-row-intl');
    el.classList.add(`tcgplus-row-${tier}`);
    const badge = el.querySelector('.tcgplus-loc');
    if (badge) {
      badge.classList.remove('tcgplus-home', 'tcgplus-nearby', 'tcgplus-other', 'tcgplus-intl');
      badge.classList.add(`tcgplus-${tier}`);
    }
  });
  // The single-seller banner badge carries its own state code; recolour
  // it too so it agrees with the listings after a settings change.
  document.querySelectorAll(`:is(${SELLER_BANNER_SELECTOR}) .tcgplus-loc[data-tcgplus-state]`).forEach((rawEl) => {
    const badge = /** @type {HTMLElement} */ (rawEl);
    const tier = classifyState(badge.dataset.tcgplusState || '', homeState, nearbyStates);
    if (badge.classList.contains(`tcgplus-${tier}`)) return;
    badge.classList.remove('tcgplus-home', 'tcgplus-nearby', 'tcgplus-other', 'tcgplus-intl');
    badge.classList.add(`tcgplus-${tier}`);
  });
  renderPanel();
}

function isSingleSellerMode() {
  return !!document.querySelector(SELLER_BANNER_SELECTOR);
}

async function annotate(item) {
  if (item.dataset.tcgplus) return;
  item.dataset.tcgplus = 'pending';

  const link = item.querySelector('a.seller-info__name');
  const key = link && extractSellerKey(link.getAttribute('href'));
  if (key) item.dataset.tcgplusSellerKey = key;

  // Prices and shipping don't need the seller's location, so don't make
  // the chips wait for it: a seller lookup outage used to take every chip
  // down with it (#225).
  if (item.dataset.tcgplusChips !== '1') addPriceChipsWithMarket(item).catch(() => {});

  const info = key ? await fetchSeller(key) : null;
  if (!info) {
    // No seller link yet, or a failed fetch (the cache entry was evicted
    // too). Clear the marker so the next mutation-driven scan retries —
    // scans are the retry cadence, so a hard-down endpoint costs at
    // most one fetch per seller per scan pass. The flag keeps the
    // location filter from hiding a listing we couldn't place.
    delete item.dataset.tcgplus;
    item.dataset.tcgplusLocationFailed = '1';
    markDegraded('seller', "Couldn't load some sellers' locations. The counts and location filter may be incomplete.");
    return;
  }

  delete item.dataset.tcgplusLocationFailed;
  clearSellerWarningIfResolved();
  const stateCode = stateCodeFromInfo(info);
  const tier = classifyState(stateCode, homeState, nearbyStates);

  // In single-seller mode the "You are shopping from: <store>" banner already
  // surfaces the seller's location; per-tile badges are redundant noise.
  if (!isSingleSellerMode()) {
    const text = formatLocation(info);
    const row = document.createElement('div');
    row.className = 'tcgplus-loc-row';
    const badge = document.createElement('span');
    badge.className = `tcgplus-loc tcgplus-${tier}`;
    badge.textContent = text;
    row.appendChild(badge);
    const content = item.querySelector('.seller-info__content');
    (content || link.parentElement).appendChild(row);
  }
  item.classList.add(`tcgplus-row-${tier}`);
  item.dataset.tcgplusState = stateCode;
  item.dataset.tcgplusTier = tier;
  item.dataset.tcgplus = 'done';

  renderPanel();
}

function clearSellerWarningIfResolved() {
  if (!document.querySelector('.listing-item[data-tcgplus-location-failed]')) clearDegraded('seller');
}
