// Ties the other content/ files together: rescans the page when it changes,
// applies settings changes live, and starts everything up. Loads last.

'use strict';

function scan() {
  document.querySelectorAll('.listing-item:not([data-tcgplus])').forEach((el) => {
    annotate(el);
  });
  // Grid tiles appear on the search grid and on seller storefront pages
  // (/sellers/<name>/<key>), and both want a delta chip (#161). The 2026
  // redesign renders the product page's recommendations carousel with
  // .product-card__product markup too — chipping those tiles against
  // their own tile market is unrequested intel on a page whose focus
  // is the current product's listings (#117) — so exclude that
  // container rather than allowlisting page paths.
  document.querySelectorAll('.product-card__product:not([data-tcgplus])').forEach((el) => {
    if (el.closest(PRODUCT_RECOMMENDATIONS_SELECTOR)) return;
    annotateProductCard(el);
  });
  // Always process every .package-item, not just un-annotated ones.
  // TCGplayer's responsive cart layout strips our chip at narrow
  // breakpoints without removing the .package-item itself, so a row
  // can be marked `data-tcgplus="done"` but have no chip; the function
  // is idempotent and will re-render only when the chip is actually
  // missing.
  document.querySelectorAll('.package-item').forEach((el) => {
    annotateCartItem(/** @type {HTMLElement} */ (el));
  });
  enhanceShopBySellerBanner();
  backfillPriceChips();
  clearSellerWarningIfResolved();
  clearMarketWarningIfResolved();
  if (!document.querySelector('.listing-item[data-tcgplus-price-missing]')) clearDegraded('listing-price');
  // SPA route changes don't reload the content script, so re-apply the
  // Always Near Mint rewrite when the path has moved since the last scan
  // (search → product, product → product). A query-only change is
  // TCGplayer or the user editing filters on the same page: TCGplayer
  // strips Condition itself when nothing matches, and rewriting it back
  // reloads into the same state forever (#196).
  if (location.pathname !== lastScanPath) {
    lastScanPath = location.pathname;
    lastScanSearch = location.search;
    enforceNearMint();
  } else if (location.search !== lastScanSearch) {
    // Switching a search to sealed product keeps the Near Mint filter we
    // added, which would hide every result (#224).
    lastScanSearch = location.search;
    enforceNearMint({ removeOnly: true });
  }
  watchCartCount();
  renderCartBadge();
  // Re-render so the panel disappears on SPA navigation away from a
  // listings page (annotate() only triggers a re-render when adding new
  // listings; nothing else notices when listings are removed).
  renderPanel();
  renderOosBanner();
  renderCheckoutVerdict();
}

let lastScanPath = location.pathname;
let lastScanSearch = location.search;
let scanTimer = null;
const observer = new MutationObserver((mutations) => {
  if (scanTimer) return;
  const externalChange = mutations.some((m) => {
    const target = /** @type {Element | null} */ (m.target);
    if (target && target.closest && target.closest('.tcgplus-panel')) return false;
    const added = m.addedNodes;
    const removed = m.removedNodes;
    if (!added.length && !removed.length) return false;
    for (const n of added) if (!isOurNode(n)) return true;
    for (const n of removed) if (!isOurNode(n)) return true;
    return false;
  });
  if (!externalChange) return;
  scanTimer = setTimeout(() => {
    scanTimer = null;
    scan();
  }, 200);
});

// -- Storage change reaction --------------------------------------------
// Apply settings updates from the options page (or other contexts) live.
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local') return;
  let needsReclassify = false;
  let needsHide = false;
  let needsHideOOS = false;
  let needsNearMint = false;
  if (changes[STORAGE_KEYS.homeState]) {
    const v = changes[STORAGE_KEYS.homeState].newValue;
    if (typeof v === 'string' && STATE_CODES.has(v)) {
      homeState = v;
      homeStateChosen = true;
      if (nearbyStates.has(v)) nearbyStates.delete(v);
      needsReclassify = true;
    }
  }
  if (changes[STORAGE_KEYS.nearbyStates]) {
    const next = sanitizeNearbyStates(changes[STORAGE_KEYS.nearbyStates].newValue, homeState);
    if (next) {
      nearbyStates = next;
      needsReclassify = true;
    }
  }
  if (changes[STORAGE_KEYS.activeFilter]) {
    activeFilter = normalizeActiveFilter(changes[STORAGE_KEYS.activeFilter].newValue);
    applyFilter();
    renderPanel();
  }
  for (const t of HIDE_TOGGLES) {
    if (changes[t.storageKey]) {
      hideState[t.id] = changes[t.storageKey].newValue === true;
      needsHide = true;
    }
  }
  if (changes[STORAGE_KEYS.forceNearMint]) {
    forceNearMint = changes[STORAGE_KEYS.forceNearMint].newValue === true;
    needsNearMint = true;
  }
  if (changes[STORAGE_KEYS.hideOOS]) {
    hideOOS = changes[STORAGE_KEYS.hideOOS].newValue === true;
    needsHideOOS = true;
  }
  if (needsHide) applyHideToggles();
  if (needsHideOOS) applyHideOOS();
  if (needsReclassify) reclassifyAll();
  if (needsNearMint) enforceNearMint();
});

// -- Bootstrap ----------------------------------------------------------
(async () => {
  await migrateFromLocalStorageIfNeeded();
  applySettings(await loadAllSettings());
  applyHideToggles();
  applyHideOOS();
  applyFilter();
  enforceNearMint({ pageLoad: true });
  observer.observe(document.body, { childList: true, subtree: true });
  scan();
  refreshCart();

  // Readiness marker for the e2e suite (and anyone else who needs to know
  // the content script finished bootstrapping) — replaces the old
  // console.log so a healthy page load produces no console output.
  document.documentElement.dataset.tcgplusReady = '1';
})();
