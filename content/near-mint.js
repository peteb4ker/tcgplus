// The Always Near Mint setting: keeps Condition=Near Mint in the page URL.

'use strict';

// Our redirect is a full page load, so if TCGplayer answers it with an
// address that has no Condition, redirecting again would loop forever
// (#223). Remember the page we last redirected, per tab, and leave it
// alone if it comes straight back without the filter.
const NEAR_MINT_REDIRECT_KEY = 'tcgplus.nearMintRedirect';
const NEAR_MINT_REDIRECT_WINDOW_MS = 15000;

function redirectedJustNow() {
  try {
    const last = JSON.parse(sessionStorage.getItem(NEAR_MINT_REDIRECT_KEY) || 'null');
    return !!last && last.path === location.pathname && Date.now() - last.at < NEAR_MINT_REDIRECT_WINDOW_MS;
  } catch (_) {
    return false;
  }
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
  const href = location.href;
  const noNearMint = await productHasNoNearMint();
  // The user may have moved on, or switched the setting off, meanwhile.
  if (!forceNearMint || location.href !== href) return;
  const target = nearMintUrl(href, { noNearMint });
  if (!target) return;
  if (!new URL(target).searchParams.has('Condition')) {
    location.replace(target);
    return;
  }
  if (opts && opts.removeOnly) return;
  if (opts && opts.pageLoad && redirectedJustNow()) return;
  try {
    sessionStorage.setItem(NEAR_MINT_REDIRECT_KEY, JSON.stringify({ path: location.pathname, at: Date.now() }));
  } catch (_) {
    // Without the marker a loop couldn't be detected, so don't risk one.
    return;
  }
  location.replace(target);
}
