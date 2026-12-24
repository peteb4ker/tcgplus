// The cart's contents, and the subtotal shown next to the header's cart icon.

'use strict';

/** @type {Map<string, number>} */
const cartSellerSubtotal = new Map();
let cartSubtotal = 0;

function getCartKey() {
  const m = document.cookie.match(/StoreCart_PRODUCTION=CK=([a-f0-9]+)/);
  return m ? m[1] : null;
}

// True once a cart summary has loaded successfully. Until then the
// header badge stays hidden rather than showing a placeholder "$0.00".
// A later failed fetch leaves it as-is (last known subtotal stands, same
// as cartSellerSubtotal); losing the cart cookie resets it.
let cartLoaded = false;

// Coalesced: a refresh requested while a fetch is in flight queues
// exactly one follow-up fetch after the current one settles, so the
// subtotal always reflects a response requested *after* the last cart
// change. Without this, two quick cart changes left the badge showing
// the first change's total until some future mutation (#97).
const refreshCart = createCoalescedRunner(async () => {
  const key = getCartKey();
  if (!key) {
    cartSubtotal = 0;
    cartLoaded = false;
    cartSellerSubtotal.clear();
    renderCartBadge();
    return;
  }
  try {
    const r = await fetch(CART_SUMMARY_URL(key), {
      credentials: 'include',
      headers: { Accept: 'application/json' },
    });
    if (r.ok) {
      const json = await r.json();
      const cart = json && json.results && json.results[0];
      cartSellerSubtotal.clear();
      if (cart) {
        for (const s of cart.sellers || []) {
          if (s.sellerKey) cartSellerSubtotal.set(s.sellerKey, Number(s.productTotalCost) || 0);
        }
        cartSubtotal = Number(cart.itemSubtotal) || 0;
      } else {
        cartSubtotal = 0;
      }
      cartLoaded = true;
      clearDegraded('cart');
    } else {
      markDegraded('cart', "Couldn't load your cart. The Deal chip will fall back to ignoring cart context.");
    }
  } catch (_) {
    markDegraded('cart', "Couldn't load your cart. The Deal chip will fall back to ignoring cart context.");
  }
  renderCartBadge();
  recomputeDealChips();
});

function renderCartBadge() {
  const countEl = document.querySelector('.mp-header__content__cart-count');
  if (!countEl) return;
  let label = countEl.querySelector('.tcgplus-cart-subtotal');
  // Only show a subtotal we actually fetched, and only for a non-empty
  // cart: before the first summary resolves, with no cart cookie, or with
  // an empty cart, a "$0.00" badge is noise.
  if (!cartLoaded || !(cartSubtotal > 0)) {
    if (label) label.remove();
    return;
  }
  if (!label) {
    label = document.createElement('span');
    label.className = 'tcgplus-cart-subtotal';
    countEl.appendChild(label);
  }
  const text = `$${cartSubtotal.toFixed(2)}`;
  if (label.textContent !== text) label.textContent = text;
}

let cartCountObserver = null;
/** @type {Element | null} */
let cartCountObservedEl = null;
function watchCartCount() {
  const countEl = document.querySelector('.mp-header__content__cart-count__chip');
  if (!countEl) return;
  // Already observing this exact element? Nothing to do.
  if (cartCountObservedEl === countEl) return;
  // Either no observer yet, or the SPA replaced the header subtree out from
  // under us (route change). Detach the stale observer and attach to the
  // new element. Without this re-attach, adding items to the cart after an
  // SPA nav wouldn't update the header subtotal until a hard reload (#45).
  const isReattach = cartCountObservedEl !== null;
  if (cartCountObserver) cartCountObserver.disconnect();
  cartCountObserver = new MutationObserver(() => refreshCart());
  cartCountObserver.observe(countEl, { childList: true, characterData: true, subtree: true });
  cartCountObservedEl = countEl;
  // Re-attach (not first attach) means we lost observation for some
  // window during the SPA route swap. Refresh once so the badge reflects
  // anything that changed while we weren't watching.
  if (isReattach) refreshCart();
}
