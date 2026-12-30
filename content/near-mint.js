// The Always Near Mint setting: keeps Condition=Near Mint in the page URL.

'use strict';

// Our redirects are full page loads, so if TCGplayer answers one by undoing
// it, redirecting again would loop forever (#223). Remember, per tab, the
// page we last added the filter to and the one we last took it off, and
// don't repeat either straight away. The search text counts as part of the
// page, because searches share a path. Other parameters don't: TCGplayer
// adds and drops those itself.
const NEAR_MINT_REDIRECT_KEY = 'tcgplus.nearMintRedirect';
const NEAR_MINT_REDIRECT_WINDOW_MS = 15000;

/** @param {'add' | 'remove'} action */
function redirectedJustNow(action) {
  try {
    const last = JSON.parse(sessionStorage.getItem(`${NEAR_MINT_REDIRECT_KEY}.${action}`) || 'null');
    return !!last && last.page === redirectPage() && Date.now() - last.at < NEAR_MINT_REDIRECT_WINDOW_MS;
  } catch (_) {
    return false;
  }
}

function redirectPage() {
  return `${location.pathname}?q=${new URLSearchParams(location.search).get('q') || ''}`;
}

/**
 * @param {'add' | 'remove'} action
 * @param {string} target
 */
function redirectNearMint(action, target) {
  try {
    sessionStorage.setItem(
      `${NEAR_MINT_REDIRECT_KEY}.${action}`,
      JSON.stringify({ page: redirectPage(), at: Date.now() })
    );
  } catch (_) {
    // Without the marker a loop couldn't be detected, so don't risk one.
    return;
  }
  location.replace(target);
}

/**
 * True when TCGplayer lists this page's product but not in Near Mint, as
 * with sealed product. Unknown (no SKUs, failed lookup) counts as false.
 */
async function productHasNoNearMint() {
  const m = location.pathname.match(/\/product\/(\d+)/);
  const skus = m && (await fetchProductSkus(Number(m[1])));
  return !!skus && skus.length > 0 && !skus.some((s) => s && s.condition === 'Near Mint');
}

/**
 * @param {{ pageLoad?: boolean, removeOnly?: boolean }} [opts]
 *   pageLoad: called while bootstrapping a fresh document.
 *   removeOnly: only take the filter off a page that can't match it; used
 *   for filter changes on the same page, where adding it back could loop
 *   (#196).
 */
async function enforceNearMint(opts) {
  if (!forceNearMint) return;
  const { pathname } = location;
  const hadCondition = new URLSearchParams(location.search).has('Condition');
  const noNearMint = await productHasNoNearMint();
  // The user may have moved on, or switched the setting off, meanwhile. A
  // changed query is no reason to stop: TCGplayer adds Language to product
  // addresses while the lookup runs (#256).
  if (!forceNearMint || location.pathname !== pathname) return;
  const target = nearMintUrl(location.href, { noNearMint });
  if (!target) return;
  if (!new URL(target).searchParams.has('Condition')) {
    if (!redirectedJustNow('remove')) redirectNearMint('remove', target);
    return;
  }
  // A condition that went away during the lookup was dropped on purpose (#196).
  if (hadCondition || (opts && opts.removeOnly)) return;
  if (opts && opts.pageLoad && redirectedJustNow('add')) return;
  redirectNearMint('add', target);
}
