// Price chips on the cart page's rows.

'use strict';

// The cart page renders each line item as a `.package-item` inside a
// `.package` grouped by seller. The condition cell carries the full
// "Near Mint Holofoil"-style string that parseConditionAndVariant
// handles, and the productId is in the row's product link. Per-SKU
// pricing already gives us the right market for any variant/condition
// combo — wire it in so users can see whether items they've added to
// the cart are still a good deal before they check out (#72).

function findCartProductId(item) {
  const link = item.querySelector('a[href*="/product/"]');
  const href = link && link.getAttribute('href');
  if (!href) return null;
  const m = href.match(/\/product\/(\d+)/);
  return m ? Number(m[1]) : null;
}

function findCartConditionText(item) {
  const el = item.querySelector('[data-testid="txtItemCondition"], .item-sales-info .condition');
  return el ? (el.textContent || '').trim() : null;
}

function findCartPriceEl(item) {
  return item.querySelector('[data-testid="txtItemPrice"], .item-sales-info .price');
}

/**
 * Stash a cart row's unit price and quantity in its dataset (compare
 * before set). The checkout verdict aggregates from these.
 *
 * @param {HTMLElement} item
 */
function refreshCartRowPriceQty(item) {
  const priceEl = findCartPriceEl(item);
  const price = priceEl ? parsePrice(priceEl.textContent) : null;
  if (!price) return;
  const qtySelect = /** @type {HTMLSelectElement | null} */ (
    item.querySelector('select[data-testid="mp-select__UpdateProductQuantity"]')
  );
  const unit = String(price);
  const qty = String(parseQuantityValue(qtySelect ? qtySelect.value : null));
  if (item.dataset.tcgplusUnitPrice !== unit) item.dataset.tcgplusUnitPrice = unit;
  if (item.dataset.tcgplusQty !== qty) item.dataset.tcgplusQty = qty;
}

async function annotateCartItem(item) {
  // pending = a fetch is already in flight for this row; don't double-up.
  if (item.dataset.tcgplus === 'pending') return;
  // Settled rows — chip intact, or a row that legitimately has no chip
  // (no market data, unknown condition, unreadable price) — only get
  // their cheap price/qty datasets refreshed so the verdict tracks a
  // quantity change. Re-running the whole annotation for chipless rows
  // on every scan was wasted work.
  if (
    item.dataset.tcgplus === 'done' &&
    (item.dataset.tcgplusChips !== '1' || item.querySelector('.tcgplus-price-chips--cart'))
  ) {
    refreshCartRowPriceQty(item);
    return;
  }

  // From here on we're either annotating a fresh row, or RE-annotating
  // a row whose chip TCGplayer destroyed. TCGplayer's responsive cart
  // layout wipes .item-sales-info's children at narrow breakpoints and
  // rebuilds them on the way back to wide, taking our chip with it but
  // leaving the outer .package-item element (and our stale data-*
  // attributes) intact. Without this re-entry path the chip never
  // returns after a narrow detour. Reset state so a fresh fetch +
  // injection runs cleanly.
  delete item.dataset.tcgplus;
  delete item.dataset.tcgplusChips;
  item.dataset.tcgplus = 'pending';

  const productId = findCartProductId(item);
  const conditionText = findCartConditionText(item);
  const priceEl = findCartPriceEl(item);
  const price = priceEl ? parsePrice(priceEl.textContent) : null;
  if (!priceEl || !price) {
    // Not hydrated yet (or selector drift): stay unsettled so a later
    // scan picks the row up. Cheap — no fetch happens before this.
    delete item.dataset.tcgplus;
    return;
  }
  // Stash unit price + quantity as soon as they're known, market or
  // not — the checkout verdict aggregates from these datasets, and a
  // row with no market data still contributes at its listed price.
  //
  // Quantity lives in a separate <select> control, never embedded in
  // the price text (confirmed live: every row's price cell reads just
  // "$0.27" with no multiplier, while the row's own quantity select
  // holds the real count). A row with no select is single-quantity;
  // parseQuantityValue(null) already defaults to 1. Getting this
  // wrong silently priced every multi-qty row as qty 1, which the
  // #149 coverage check then (correctly) caught as a mismatch against
  // the cart's own total — but a wrong default was the actual bug,
  // not a coverage gap.
  refreshCartRowPriceQty(item);
  if (!productId || !conditionText) {
    delete item.dataset.tcgplus;
    renderCheckoutVerdict();
    return;
  }
  const { condition, variant, language } = parseConditionAndVariant(conditionText);
  if (!condition) {
    // Unknown condition tier — can't resolve to a SKU. No fallback on
    // cart rows: there's no headline market price to gate against, so a
    // chip would be a guess. Better to skip.
    item.dataset.tcgplus = 'done';
    renderCheckoutVerdict();
    return;
  }
  const pricing = await fetchProductSkuPricing(productId);
  if (!pricing) {
    // Fetch failure (cache already evicted it): leave the row unsettled
    // so the next scan retries, same contract as annotate().
    delete item.dataset.tcgplus;
    renderCheckoutVerdict();
    return;
  }
  item.dataset.tcgplus = 'done';
  const market = pricing ? pricing.get(skuLookupKey(condition, variant, language)) : undefined;
  if (!Number.isFinite(market)) {
    renderCheckoutVerdict();
    return;
  }
  item.dataset.tcgplusCartMarket = String(market);
  // Datasets changed without any childList mutation (attribute writes
  // don't wake the observer), so refresh the verdict directly. It's
  // idempotent; the chip injection below re-triggers it via scan too.
  renderCheckoutVerdict();

  // Inject the chip as a sibling AFTER the price element rather than
  // a child. The cart-row layout right-aligns the price `<p>`; widening
  // it with an inline chip throws off that alignment so $0.12 ends up
  // looking centred instead of flush right. A sibling block lets the
  // price keep its original width and gets its own right-aligned
  // .item-sales-info row.
  const parent = priceEl.parentElement;
  if (!parent) return;
  // Belt-and-suspenders: an async fetch could race with another scan
  // pass; bail if a sibling chip slipped in while we were awaiting.
  if (parent.querySelector(':scope > .tcgplus-price-chips--cart')) {
    item.dataset.tcgplusChips = '1';
    return;
  }
  const wrap = document.createElement('div');
  wrap.className = 'tcgplus-price-chips tcgplus-price-chips--cart';
  wrap.innerHTML = buildDeltaChipHtml(price, market);
  priceEl.insertAdjacentElement('afterend', wrap);
  item.dataset.tcgplusChips = '1';
}
