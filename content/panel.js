// The floating Vendor Locations panel, its warnings and the location filter.

'use strict';

let panel;

// Many "degraded" states are actually transient during normal page hydration:
// the listing-item DOM lands before the market-price element, the cart fetch
// races with another listings batch, etc. The tracker defers each mark so a
// quick clear cancels it silently — only states that persist past the
// debounce window surface in the console + panel.
const degradationTracker = createDegradationTracker({
  onChange: () => renderPanel(),
});
const degradations = degradationTracker.entries;
const markDegraded = degradationTracker.mark;
const clearDegraded = degradationTracker.clear;

function computeStats() {
  const counts = { home: 0, nearby: 0, other: 0 };
  document.querySelectorAll('.listing-item[data-tcgplus-tier]').forEach((el) => {
    const t = /** @type {HTMLElement} */ (el).dataset.tcgplusTier;
    if (t && t in counts) counts[/** @type {keyof typeof counts} */ (t)]++;
  });
  return counts;
}

function applyFilter() {
  const root = document.documentElement;
  root.classList.remove('tcgplus-filter-home', 'tcgplus-filter-nearby', 'tcgplus-filter-other');
  if (activeFilter) root.classList.add(`tcgplus-filter-${activeFilter}`);
  if (panel) {
    panel.querySelectorAll('.tcgplus-panel-row').forEach((r) => {
      const pressed = r.dataset.tier === activeFilter;
      r.classList.toggle('tcgplus-panel-row-active', pressed);
      r.setAttribute('aria-pressed', String(pressed));
    });
  }
}

function renderPanel() {
  // Drop a stale panel reference if the SPA replaced the body subtree
  // out from under us. A new panel will be created below if appropriate.
  if (panel && !document.body.contains(panel)) {
    panel = null;
  }

  // The panel only makes sense on pages that have per-seller listings to
  // summarise. On the TCGplayer homepage, search-grid view, /cart, /content
  // articles, etc. there are no `.listing-item` elements so the panel
  // would just show a row of zeroes (and any cart-fetch warning would lack
  // context). Tear it down if it's already up.
  if (!document.querySelector('.listing-item')) {
    if (panel) {
      panel.remove();
      panel = null;
    }
    return;
  }

  if (!panel) {
    panel = document.createElement('aside');
    panel.className = 'tcgplus-panel';
    panel.addEventListener('click', (e) => {
      const target = /** @type {Element | null} */ (e.target);
      if (!target) return;
      if (target.closest('.tcgplus-settings-toggle, .tcgplus-panel-setup')) {
        chrome.runtime.sendMessage({ type: 'tcgplus.openOptionsPage' });
        return;
      }
      const row = /** @type {HTMLElement | null} */ (target.closest('.tcgplus-panel-row'));
      if (!row || row.classList.contains('tcgplus-panel-row-disabled')) return;
      const tier = row.dataset.tier;
      setActiveFilter(activeFilter === tier ? null : tier);
      applyFilter();
    });
    document.body.appendChild(panel);
  }
  const counts = computeStats();
  /** @type {Tier[]} */
  const tiers = ['home', 'nearby', 'other'];
  const rowsHtml = tiers
    .map((tier) => {
      const count = counts[tier];
      const isActive = activeFilter === tier;
      const isDisabled = count === 0 && !isActive;
      const disabled = isDisabled ? ' tcgplus-panel-row-disabled' : '';
      const active = isActive ? ' tcgplus-panel-row-active' : '';
      const label = tierLabel(tier, homeState, STATE_NAMES);
      // Real <button>s so the filter is reachable by Tab and toggles on
      // Enter/Space. Attributes are written exactly as innerHTML
      // serialises them (boolean `disabled` → `disabled=""`) so the
      // compare-before-set below stays stable across scans.
      const disabledAttr = isDisabled ? ' disabled=""' : '';
      return `<button type="button" class="tcgplus-panel-row tcgplus-row-${tier}${disabled}${active}" data-tier="${tier}" aria-pressed="${isActive}"${disabledAttr}>${label}: <b>${count}</b></button>`;
    })
    .join('');
  const gear = `<button type="button" class="tcgplus-settings-toggle" aria-label="Open TCGPlus settings" title="Open TCGPlus settings">⚙</button>`;
  const warningsHtml =
    degradations.size > 0
      ? `<div class="tcgplus-panel-warnings">${[...degradations.values()].map((m) => `<div class="tcgplus-panel-warning">${m}</div>`).join('')}</div>`
      : '';
  const setupHtml = homeStateChosen
    ? ''
    : '<button type="button" class="tcgplus-panel-setup">Choose your home state</button>';
  const wantHtml = `<div class="tcgplus-panel-title">Vendor Locations${gear}</div>${warningsHtml}${rowsHtml}${setupHtml}`;
  // Compare before set (same pattern as renderOosBanner): renderPanel
  // runs on every debounced scan, and an unconditional innerHTML write
  // rebuilds the panel DOM each time — churn, plus it kills in-panel
  // text selection while the user reads a warning. See #101.
  if (panel.innerHTML !== wantHtml) {
    panel.innerHTML = wantHtml;
  }
}
