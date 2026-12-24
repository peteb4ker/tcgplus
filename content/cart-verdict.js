// The all-in vs market verdict on the cart and checkout pages.

'use strict';

// At a card show you'd pay the sum of the cards' market prices — no
// shipping, no tax. The verdict compares that baseline to what the cart
// actually costs (#113). Two anchor kinds (#136):
//   - Checkout's Order Summary, found via its "Est. Tax" row →
//     tax-inclusive all-in verdict.
//   - Every .cart-summary box on /cart ("Taxes calculated at checkout",
//     no tax row) → before-tax variant. TCGplayer keeps TWO of these
//     boxes in the DOM (desktop sidebar + mobile layout), so the
//     verdict upserts per-container rather than tracking one element.

/**
 * Find an Order Summary ROW by its label and extract its amount.
 * Matched by label text rather than class names — the checkout DOM's
 * class names are unverified, and label text survives reorganisation
 * better.
 *
 * TCGplayer's real rows put the label in a bare TEXT NODE next to the
 * value span — `<div>Est. Tax <span>$3.20</span></div>` — so there is
 * no element whose text is only the label (#122). Match instead on
 * elements whose normalized text STARTS with the label; the length
 * and child caps are what keep this precise — a container holding
 * several rows ("Items 5 Items Total $29.81 Shipping…") blows past
 * both and can't shadow the row it contains.
 *
 * Amount: from the row's own text ("FREE" counts as $0), falling back
 * to the next sibling for flat layouts where a label-only element
 * matched (`<span>Est. Tax</span><span>$3.20</span>`).
 *
 * @param {RegExp} labelRe
 * @param {ParentNode} [scope]  container to search within; defaults to
 *   the whole document. Callers pass the Est. Tax row's parent so the
 *   left-column package box (which has its own "Item Total" and
 *   "Shipping FREE" rows) can't shadow the Order Summary's values.
 * @returns {{ row: Element, amount: number } | null}
 */
function findOrderSummaryRow(labelRe, scope) {
  const candidates = (scope || document).querySelectorAll('div, span, p, dt, td, li, tr, h3, h4');
  for (const el of candidates) {
    if (el.childElementCount > 3) continue;
    const own = summaryRowText(el);
    if (own.length > 40 || !labelRe.test(own)) continue;
    let amount = parseUsdAmount(own);
    if (amount == null && /\bfree\b/i.test(own)) amount = 0;
    if (amount == null) {
      const sib = el.nextElementSibling;
      const sibText = sib ? (sib.textContent || '').trim() : '';
      amount = parseUsdAmount(sibText);
      if (amount == null && /\bfree\b/i.test(sibText)) amount = 0;
    }
    if (amount != null) return { row: el, amount };
  }
  return null;
}

/**
 * An element's visible row text, normalised, with tooltip contents
 * removed. The live checkout's Est. Tax label shares a wrapper with a
 * hidden "Tax will be finalized at order submission." tooltip, which
 * otherwise pushes the row past findOrderSummaryRow's 40-char row cap,
 * so the row never matched and the checkout verdict never mounted
 * (#122). Tooltips are found by ARIA role, not TCGplayer's class names.
 *
 * @param {Element} el
 * @returns {string}
 */
function summaryRowText(el) {
  let text = el.textContent || '';
  for (const tip of el.querySelectorAll('[role="tooltip"]')) {
    text = text.replace(tip.textContent || '', ' ');
  }
  return text.trim().replace(/\s+/g, ' ');
}

/**
 * @param {ReturnType<typeof computeCartVerdict>} verdict
 * @param {boolean} preTax
 */
function buildVerdictHtml(verdict, preTax) {
  if (!verdict) return '';
  if (!verdict.coverageOk) {
    // Our own price×qty sum for the rows we could read disagrees with
    // the cart's own reported items total — some rows were missed or
    // their quantity mis-parsed (#149). Showing the breakdown anyway
    // would present an all-in number computed from an incomplete
    // cart, which reads as a real (and often wildly wrong) verdict.
    // Say so instead of guessing.
    return (
      `<div class="tcgplus-checkout-verdict__title">TCGPlus · vs market</div>` +
      `<div class="tcgplus-checkout-verdict__note">Couldn't total this cart reliably — some items' price or quantity didn't match the cart's own total. No verdict shown; try refreshing the page.</div>`
    );
  }
  const colors = chipColorForPct(verdict.pct);
  const itemsDelta = verdict.itemsTotal - verdict.marketValue;
  const taxRowHtml = preTax
    ? ''
    : `<div class="tcgplus-checkout-verdict__row"><span>+ Est. tax</span><span>$${verdict.tax.toFixed(2)}</span></div>`;
  const totalLabel = preTax ? 'All-in vs market (before tax)' : 'All-in vs market';
  const noteHtml =
    verdict.unresolvedCount > 0
      ? `<div class="tcgplus-checkout-verdict__note">${verdict.unresolvedCount} item${verdict.unresolvedCount === 1 ? '' : 's'} counted at listed price (no market data)</div>`
      : '';
  return (
    `<div class="tcgplus-checkout-verdict__title">TCGPlus · vs market</div>` +
    `<div class="tcgplus-checkout-verdict__row"><span>Market value (${verdict.unitCount} item${verdict.unitCount === 1 ? '' : 's'})</span><span>$${verdict.marketValue.toFixed(2)}</span></div>` +
    `<div class="tcgplus-checkout-verdict__row"><span>Items total</span><span>$${verdict.itemsTotal.toFixed(2)} (${formatAbsDiff(itemsDelta)})</span></div>` +
    `<div class="tcgplus-checkout-verdict__row"><span>+ Shipping</span><span>$${verdict.shipping.toFixed(2)}</span></div>` +
    taxRowHtml +
    `<div class="tcgplus-checkout-verdict__total"><span>${totalLabel}</span><span class="tcgplus-price-chip" style="background:${colors.bg};color:${colors.fg};" title="$${verdict.allIn.toFixed(2)} all-in vs $${verdict.marketValue.toFixed(2)} market">${formatAbsDiff(verdict.delta)} (${formatPctDiff(verdict.pct)})</span></div>` +
    noteHtml
  );
}

function renderCheckoutVerdict() {
  const rows = document.querySelectorAll('.package-item');
  // No cart rows → computeCartVerdict would return null for every
  // anchor anyway. Skip the document-wide Order Summary text scan that
  // would otherwise run on every scan of every non-cart page.
  if (!rows.length) {
    document.querySelectorAll('.tcgplus-checkout-verdict').forEach((el) => el.remove());
    return;
  }
  /** @type {Array<{ price: number, qty: number, market: number | null }>} */
  const items = [];
  rows.forEach((rawEl) => {
    const el = /** @type {HTMLElement} */ (rawEl);
    const price = parseFloat(el.dataset.tcgplusUnitPrice || '');
    if (!Number.isFinite(price)) return;
    const qty = parseInt(el.dataset.tcgplusQty || '1', 10) || 1;
    const market = parseFloat(el.dataset.tcgplusCartMarket || '');
    items.push({ price, qty, market: Number.isFinite(market) ? market : null });
  });

  // Collect anchors. Each entry renders one verdict block inside
  // `container`, with amount lookups scoped to `scope`.
  /** @type {Array<{ container: Element, scope: Element, tax: number | null, preTax: boolean, after?: Element }>} */
  const anchors = [];

  // Checkout: the Order Summary, found via its Est. Tax row. Amount
  // lookups scope to that row's container so the left-column package
  // box (its own "Item Total" / "Shipping FREE" rows) can't shadow the
  // Order Summary's values (#122).
  const taxHit = findOrderSummaryRow(/^est\.?\s*tax\b/i);
  if (taxHit && taxHit.row.parentElement) {
    anchors.push({
      container: taxHit.row.parentElement,
      scope: taxHit.row.parentElement,
      tax: taxHit.amount,
      preTax: false,
      // Mount right under the Est. Tax row. The live Order Summary card
      // continues with Place Order, PayPal and the newsletter opt-in, so
      // appending to the card would bury the verdict at its bottom.
      after: taxHit.row,
    });
  }

  // Cart: every Cart Summary box. TCGplayer renders one for the desktop
  // sidebar and one for the mobile layout, both present in the DOM —
  // inject into each so the verdict shows at every breakpoint (#136).
  document.querySelectorAll('.cart-summary').forEach((box) => {
    const container = box.querySelector('.items-breakdown') || box;
    anchors.push({ container, scope: box, tax: null, preTax: true });
  });

  /** @type {Set<Element>} */
  const wanted = new Set();
  for (const anchor of anchors) {
    const itemsTotalHit = findOrderSummaryRow(/^items?\s*total\b/i, anchor.scope);
    const shippingHit = findOrderSummaryRow(/^(estimated\s+)?shipping\b/i, anchor.scope);
    // A cart box with no readable Item Total row isn't a summary we
    // can honestly extend — skip rather than render half-empty math.
    if (anchor.preTax && !itemsTotalHit) continue;
    const verdict = computeCartVerdict({
      items,
      itemsTotal: itemsTotalHit ? itemsTotalHit.amount : null,
      shipping: shippingHit ? shippingHit.amount : null,
      tax: anchor.tax,
    });
    if (!verdict) continue;
    let el = anchor.container.querySelector(':scope > .tcgplus-checkout-verdict');
    if (!el) {
      el = document.createElement('div');
      el.className = 'tcgplus-checkout-verdict';
      anchor.container.appendChild(el);
    }
    if (anchor.after && el.previousElementSibling !== anchor.after) {
      anchor.after.insertAdjacentElement('afterend', el);
    }
    wanted.add(el);
    const wantHtml = buildVerdictHtml(verdict, anchor.preTax);
    if (el.innerHTML !== wantHtml) {
      el.innerHTML = wantHtml;
    }
  }

  // Tear down verdicts whose anchor no longer qualifies (SPA nav away,
  // cart emptied, summary re-rendered elsewhere).
  document.querySelectorAll('.tcgplus-checkout-verdict').forEach((el) => {
    if (!wanted.has(el)) el.remove();
  });
}
