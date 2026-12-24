// The user's settings as the page sees them, loaded from storage.js.

'use strict';

// Defaults; overridden in `loadSettings()` from chrome.storage.local.
let homeState = 'CA';
// False until the user has picked a state: the panel then asks them to,
// rather than passing California off as their choice (#231).
let homeStateChosen = false;
let nearbyStates = new Set(DEFAULT_NEARBY);
let activeFilter = null;
let forceNearMint = false;
let hideOOS = false;

// HIDE_TOGGLES (id, storageKey, bodyClass) comes from storage.js.
/** @type {Record<string, boolean>} */
const hideState = { breakdown: false, recommendations: false, footer: false };

function applyHideToggles() {
  const cl = document.documentElement.classList;
  for (const t of HIDE_TOGGLES) cl.toggle(t.bodyClass, !!hideState[t.id]);
}

function applyHideOOS() {
  document.documentElement.classList.toggle('tcgplus-hide-oos', hideOOS);
  renderOosBanner();
}

/**
 * Apply a settings snapshot (from chrome.storage.local) to local state.
 * Migrates pre-rename activeFilter values ('ca' -> 'home', 'west' -> 'nearby').
 *
 * @param {Record<string, unknown>} stored
 */
function applySettings(stored) {
  const h = /** @type {string | undefined} */ (stored[STORAGE_KEYS.homeState]);
  if (h && STATE_CODES.has(h)) {
    homeState = h;
    homeStateChosen = true;
  }
  const n = sanitizeNearbyStates(stored[STORAGE_KEYS.nearbyStates], homeState);
  if (n) nearbyStates = n;
  activeFilter = normalizeActiveFilter(stored[STORAGE_KEYS.activeFilter]);
  forceNearMint = stored[STORAGE_KEYS.forceNearMint] === true;
  hideOOS = stored[STORAGE_KEYS.hideOOS] === true;
  for (const t of HIDE_TOGGLES) hideState[t.id] = stored[t.storageKey] === true;
}

function setActiveFilter(value) {
  activeFilter = value;
  if (value) saveSetting(STORAGE_KEYS.activeFilter, value);
  else removeSetting(STORAGE_KEYS.activeFilter);
}
