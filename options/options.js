// Options page controller. Reads/writes chrome.storage.local via the shared
// helpers in storage.js. Pure helpers and constants come from lib.js (loaded
// ahead of this script in options/index.html).

(async () => {
  'use strict';

  const homeSelect = /** @type {HTMLSelectElement} */ (document.getElementById('home-state'));
  const nearbyGrid = /** @type {HTMLDivElement} */ (document.getElementById('nearby-grid'));
  const forceNearMintEl = /** @type {HTMLInputElement} */ (document.getElementById('force-near-mint'));
  const hideOOSEl = /** @type {HTMLInputElement} */ (document.getElementById('hide-oos'));
  const statusEl = /** @type {HTMLElement} */ (document.getElementById('status'));

  // -- State --------------------------------------------------------------
  // Empty until the user picks one. TCGplayer pages use California meanwhile.
  let homeState = '';
  let nearbyStates = new Set(DEFAULT_NEARBY);
  let nearbyChosen = false;

  // -- Render -------------------------------------------------------------
  function renderHomeSelect() {
    const placeholder = homeState
      ? ''
      : '<option value="" selected disabled>Choose your state (California until you do)</option>';
    homeSelect.innerHTML =
      placeholder +
      STATES.map(
        ([code, name]) => `<option value="${code}"${code === homeState ? ' selected' : ''}>${name}</option>`
      ).join('');
  }

  function renderNearbyGrid() {
    nearbyGrid.innerHTML = STATES.map(([code, name]) => {
      const isHome = code === homeState;
      const checked = !isHome && nearbyStates.has(code);
      return (
        `<label class="state-cell${isHome ? ' state-cell--disabled' : ''}" title="${name}">` +
        `<input type="checkbox" data-nearby="${code}"${checked ? ' checked' : ''}${isHome ? ' disabled' : ''}>` +
        `<span>${code}</span>` +
        `</label>`
      );
    }).join('');
  }

  let statusTimer = 0;
  function flashStatus(text) {
    statusEl.textContent = text;
    statusEl.classList.add('status--visible');
    if (statusTimer) clearTimeout(statusTimer);
    statusTimer = window.setTimeout(() => {
      statusEl.classList.remove('status--visible');
    }, 1200);
  }

  // -- Version label ------------------------------------------------------
  const versionEl = document.getElementById('tcgplus-version');
  if (versionEl) {
    try {
      versionEl.textContent = chrome.runtime.getManifest().version;
    } catch (_) {
      versionEl.textContent = '?';
    }
  }

  // -- Load + bind --------------------------------------------------------
  // No migrateFromLocalStorageIfNeeded() here: this page's localStorage is
  // the extension origin's, which never held the legacy tcgplus.* keys.
  // Running it here would find nothing yet set the "migrated" flag, blocking
  // the content script (the only context that can see the old keys).
  const stored = await loadAllSettings();

  const storedHome = stored[STORAGE_KEYS.homeState];
  if (typeof storedHome === 'string' && STATE_CODES.has(storedHome)) {
    homeState = storedHome;
  }
  const storedNearby = sanitizeNearbyStates(stored[STORAGE_KEYS.nearbyStates], homeState);
  if (storedNearby) {
    nearbyStates = storedNearby;
    nearbyChosen = true;
  }

  /** @type {Array<{ id: string; el: HTMLInputElement; key: string }>} */
  const hideToggleEls = Array.from(document.querySelectorAll('[data-toggle-id]')).map((el) => {
    const input = /** @type {HTMLInputElement} */ (el);
    const id = input.dataset.toggleId || '';
    const key = HIDE_TOGGLES.find((t) => t.id === id)?.storageKey || '';
    input.checked = stored[key] === true;
    return { id, el: input, key };
  });

  forceNearMintEl.checked = stored[STORAGE_KEYS.forceNearMint] === true;
  hideOOSEl.checked = stored[STORAGE_KEYS.hideOOS] === true;

  renderHomeSelect();
  renderNearbyGrid();

  // -- Event handlers -----------------------------------------------------
  homeSelect.addEventListener('change', async () => {
    const next = homeSelect.value;
    if (!STATE_CODES.has(next) || next === homeState) return;
    homeState = next;
    if (!nearbyChosen) nearbyStates = defaultNearbyFor(next);
    nearbyStates.delete(next);
    nearbyChosen = true;
    await saveSetting(STORAGE_KEYS.homeState, homeState);
    await saveSetting(STORAGE_KEYS.nearbyStates, [...nearbyStates]);
    renderNearbyGrid();
    flashStatus('Saved');
  });

  nearbyGrid.addEventListener('change', async (e) => {
    const target = /** @type {HTMLInputElement} */ (e.target);
    const code = target.dataset.nearby;
    if (!code || !STATE_CODES.has(code)) return;
    nearbyChosen = true;
    if (target.checked) nearbyStates.add(code);
    else nearbyStates.delete(code);
    await saveSetting(STORAGE_KEYS.nearbyStates, [...nearbyStates]);
    flashStatus('Saved');
  });

  for (const { el, key } of hideToggleEls) {
    el.addEventListener('change', async () => {
      await saveSetting(key, el.checked);
      flashStatus('Saved');
    });
  }

  forceNearMintEl.addEventListener('change', async () => {
    await saveSetting(STORAGE_KEYS.forceNearMint, forceNearMintEl.checked);
    flashStatus('Saved');
  });

  hideOOSEl.addEventListener('change', async () => {
    await saveSetting(STORAGE_KEYS.hideOOS, hideOOSEl.checked);
    flashStatus('Saved');
  });

  // -- Live sync ----------------------------------------------------------
  // Settings can change while this page is open: the search-page banner
  // toggles hide-OOS, or a second options tab edits states. Without this
  // listener the controls go stale and the next click writes the inverse
  // of what the user sees. Guards against self-echo: values that already
  // match local state are skipped, so our own saves don't re-render the
  // grid out from under a rapid series of clicks.
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    if (changes[STORAGE_KEYS.hideOOS]) {
      hideOOSEl.checked = changes[STORAGE_KEYS.hideOOS].newValue === true;
    }
    if (changes[STORAGE_KEYS.forceNearMint]) {
      forceNearMintEl.checked = changes[STORAGE_KEYS.forceNearMint].newValue === true;
    }
    for (const { el, key } of hideToggleEls) {
      if (changes[key]) el.checked = changes[key].newValue === true;
    }
    let needsGridRender = false;
    if (changes[STORAGE_KEYS.homeState]) {
      const v = changes[STORAGE_KEYS.homeState].newValue;
      if (typeof v === 'string' && STATE_CODES.has(v) && v !== homeState) {
        homeState = v;
        if (nearbyStates.has(v)) nearbyStates.delete(v);
        homeSelect.value = v;
        needsGridRender = true;
      }
    }
    if (changes[STORAGE_KEYS.nearbyStates]) {
      const next = sanitizeNearbyStates(changes[STORAGE_KEYS.nearbyStates].newValue, homeState);
      if (next) {
        nearbyChosen = true;
        const same = next.size === nearbyStates.size && [...next].every((c) => nearbyStates.has(c));
        if (!same) {
          nearbyStates = next;
          needsGridRender = true;
        }
      }
    }
    if (needsGridRender) renderNearbyGrid();
  });
})();
