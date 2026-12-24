// Price chips on search-grid and seller-storefront tiles.

'use strict';

// The search page in grid mode and seller storefront pages render
// `.product-card__product` tiles without a `.listing-item`. Each tile
// shows one product with its cheapest listing price and a per-tile
// market price; there's no per-tile shipping info, so only a delta chip
// applies (no shipping, no Deal).

// The product page's recommendations carousel (2026 redesign) reuses the
// same tile markup; tiles inside it are never chipped (#117). Outer and
// inner container classes as probed live; content.css's
// hide-recommendations rule targets the outer one.
const PRODUCT_RECOMMENDATIONS_SELECTOR = '.product-details__recommendations, .product-recommendations';

function extractSellerKeyFromCard(card) {
  const anchor = card.closest('a') || card.querySelector('a');
  const href = anchor && anchor.getAttribute('href');
  if (!href) return '';
  const u = new URL(href, location.origin);
  return u.searchParams.get('seller') || '';
}

function findCardMarketPrice(card) {
  const el = card.querySelector('.product-card__market-price--value');
  return el ? parsePrice(el.textContent) : null;
}

function findCardPriceEl(card) {
  return card.querySelector('.inventory__price-with-shipping');
}

async function annotateProductCard(card) {
  if (card.dataset.tcgplus) return;

  // Tiles flagged out-of-stock by TCGplayer have no buyable price —
  // the seller fetch and price-element hunt are wasted work, and a
  // missing market element on these tiles would mark a spurious
  // market-price degradation (the tile just has no listings matching
  // the filters, not selector drift). See #100.
  if (card.querySelector('.mp-oos-badge')) {
    card.dataset.tcgplus = 'done';
    return;
  }
  card.dataset.tcgplus = 'pending';

  const sellerKey = extractSellerKeyFromCard(card);
  if (sellerKey) {
    // Best-effort tier classification for consistency with the panel; we
    // don't render a per-tile location badge in single-seller mode and
    // the grid tile has no good place to put one anyway.
    const info = await fetchSeller(sellerKey);
    if (info) {
      const stateCode = stateCodeFromInfo(info);
      const tier = classifyState(stateCode, homeState, nearbyStates);
      card.dataset.tcgplusSellerKey = sellerKey;
      card.dataset.tcgplusState = stateCode;
      card.dataset.tcgplusTier = tier;
    }
  }
  card.dataset.tcgplus = 'done';

  const market = findCardMarketPrice(card);
  const priceEl = findCardPriceEl(card);
  if (!market || !priceEl) {
    if (!market) flagMarketMissing(card);
    return;
  }
  clearMarketWarningIfResolved();
  const price = parsePrice(priceEl.textContent);
  if (!price) return;

  const wrap = document.createElement('span');
  wrap.className = 'tcgplus-price-chips tcgplus-price-chips--card';
  // Grid tiles only show TCGplayer's shipping-inclusive cheapest-listing
  // price, so this delta compares an all-in price against market and
  // reads slightly worse than the list-view delta for the same listing.
  // Say so in the tooltip. Keep the README's grid-view paragraph in
  // sync with this note (#99).
  wrap.innerHTML = buildDeltaChipHtml(price, market, { titleNote: '(tile price includes shipping)' });
  priceEl.appendChild(wrap);
  card.dataset.tcgplusChips = '1';
}
