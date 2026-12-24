const { test } = require('node:test');
const assert = require('node:assert/strict');
const lib = require('../lib.js');

test('parsePrice extracts dollar amounts', () => {
  assert.equal(lib.parsePrice('$5.99'), 5.99);
  assert.equal(lib.parsePrice('  $ 12.34  '), 12.34);
  assert.equal(lib.parsePrice('+$0.10 (-17.9%)'), 0.1);
  assert.equal(lib.parsePrice('$1,234.56'), 1234.56);
});

test('parsePrice rejects invalid input', () => {
  assert.equal(lib.parsePrice(''), null);
  assert.equal(lib.parsePrice(null), null);
  assert.equal(lib.parsePrice('Free'), null);
  assert.equal(lib.parsePrice('$0'), null); // zero rejected; treated as missing
});

test('parseShippingCost: explicit "$X.XX Shipping"', () => {
  assert.equal(lib.parseShippingCost('+ $1.31 Shipping'), 1.31);
  assert.equal(lib.parseShippingCost('+$1.31 shipping'), 1.31);
  assert.equal(lib.parseShippingCost('$1.31 shipping'), 1.31);
  assert.equal(lib.parseShippingCost('+ $1.31 Shipping  Free Shipping on Orders Over $5'), 1.31);
});

test('parseShippingCost: rejects price-then-shipping conflation', () => {
  // A parent element containing both a listing price and a shipping phrase
  // could trick a permissive regex into reading the listing price as
  // shipping cost (or treating the listing as free-shipped when it isn't).
  // Every parseShippingCost branch must anchor to the start of the trimmed
  // text. See #65: the unanchored "Shipping: Included" branch was returning
  // 0 for outer-container text, and addPriceChips then wiped the seller /
  // condition / price children when rendering the chip row.
  assert.equal(lib.parseShippingCost('Home Seller Near Mint $8.00 Shipping: Included'), null);
  assert.equal(lib.parseShippingCost('Home Seller Near Mint $8.00 Free Shipping'), null);
  assert.equal(lib.parseShippingCost('Near Mint $8.00 + $1.31 Shipping'), null);
});

test('parseShippingCost: free / included', () => {
  assert.equal(lib.parseShippingCost('Shipping: Included'), 0);
  assert.equal(lib.parseShippingCost(' shipping:  included '), 0);
  assert.equal(lib.parseShippingCost('Free Shipping'), 0);
});

test('parseShippingCost: rejects bare "free shipping on orders over $X"', () => {
  assert.equal(lib.parseShippingCost('Free Shipping on Orders Over $5'), null);
  assert.equal(lib.parseShippingCost('FREE SHIPPING ON ORDERS OVER $25'), null);
});

test('parseShippingCost: nothing matches', () => {
  assert.equal(lib.parseShippingCost(''), null);
  assert.equal(lib.parseShippingCost(null), null);
  assert.equal(lib.parseShippingCost('Add to Cart'), null);
});

test('parseConditionAndVariant: base/normal cards (no variant suffix)', () => {
  // The listing-condition cell renders just the condition for base SKUs;
  // the API's SKU `variant` field for these is 'Normal'.
  assert.deepEqual(lib.parseConditionAndVariant('Near Mint'), {
    condition: 'Near Mint',
    variant: 'Normal',
    language: 'English',
  });
  assert.deepEqual(lib.parseConditionAndVariant('Lightly Played'), {
    condition: 'Lightly Played',
    variant: 'Normal',
    language: 'English',
  });
  assert.deepEqual(lib.parseConditionAndVariant('Damaged'), {
    condition: 'Damaged',
    variant: 'Normal',
    language: 'English',
  });
});

test('parseConditionAndVariant: variant suffix (Holofoil / Reverse Holofoil)', () => {
  assert.deepEqual(lib.parseConditionAndVariant('Near Mint Holofoil'), {
    condition: 'Near Mint',
    variant: 'Holofoil',
    language: 'English',
  });
  assert.deepEqual(lib.parseConditionAndVariant('Near Mint Reverse Holofoil'), {
    condition: 'Near Mint',
    variant: 'Reverse Holofoil',
    language: 'English',
  });
  assert.deepEqual(lib.parseConditionAndVariant('Lightly Played Holofoil'), {
    condition: 'Lightly Played',
    variant: 'Holofoil',
    language: 'English',
  });
  assert.deepEqual(lib.parseConditionAndVariant('Moderately Played Reverse Holofoil'), {
    condition: 'Moderately Played',
    variant: 'Reverse Holofoil',
    language: 'English',
  });
});

test('parseConditionAndVariant: whitespace, casing, unknown', () => {
  // Whitespace tolerance.
  assert.deepEqual(lib.parseConditionAndVariant('  Near Mint  '), {
    condition: 'Near Mint',
    variant: 'Normal',
    language: 'English',
  });
  assert.deepEqual(lib.parseConditionAndVariant('Near Mint   Holofoil  '), {
    condition: 'Near Mint',
    variant: 'Holofoil',
    language: 'English',
  });
  // Case-insensitive prefix match, but the canonical condition is returned.
  assert.deepEqual(lib.parseConditionAndVariant('near mint holofoil'), {
    condition: 'Near Mint',
    variant: 'holofoil',
    language: 'English',
  });
  // Unknown / missing → both null so caller falls back to headline.
  assert.deepEqual(lib.parseConditionAndVariant('Mint Holofoil'), { condition: null, variant: null, language: null });
  assert.deepEqual(lib.parseConditionAndVariant(''), { condition: null, variant: null, language: null });
  assert.deepEqual(lib.parseConditionAndVariant(null), { condition: null, variant: null, language: null });
});

test('getUrlConditions: defaults to Near Mint when no Condition param', () => {
  assert.deepEqual(lib.getUrlConditions('https://www.tcgplayer.com/search/pokemon/foo'), ['Near Mint']);
  assert.deepEqual(lib.getUrlConditions('https://www.tcgplayer.com/product/676096/x?Language=English'), ['Near Mint']);
  assert.deepEqual(lib.getUrlConditions(''), ['Near Mint']);
  assert.deepEqual(lib.getUrlConditions(null), ['Near Mint']);
  assert.deepEqual(lib.getUrlConditions('not a url'), ['Near Mint']);
});

test('getUrlConditions: returns the URL-selected condition(s)', () => {
  assert.deepEqual(lib.getUrlConditions('https://x.test/?Condition=Near+Mint'), ['Near Mint']);
  assert.deepEqual(lib.getUrlConditions('https://x.test/?Condition=Lightly%20Played'), ['Lightly Played']);
  // Multi-select condition filters: TCGplayer comma-joins them in the URL.
  assert.deepEqual(lib.getUrlConditions('https://x.test/?Condition=Near+Mint,Lightly+Played'), [
    'Near Mint',
    'Lightly Played',
  ]);
  // Empty/whitespace-only entries are dropped.
  assert.deepEqual(lib.getUrlConditions('https://x.test/?Condition=Near+Mint,'), ['Near Mint']);
  // Accepts a URL object too.
  assert.deepEqual(lib.getUrlConditions(new URL('https://x.test/?Condition=Played')), ['Played']);
});

test('listingMatchesHeadlineCondition: exact / case-insensitive match', () => {
  assert.equal(lib.listingMatchesHeadlineCondition('Near Mint', ['Near Mint']), true);
  assert.equal(lib.listingMatchesHeadlineCondition('near mint', ['Near Mint']), true);
  assert.equal(lib.listingMatchesHeadlineCondition('Lightly Played', ['Near Mint']), false);
  assert.equal(lib.listingMatchesHeadlineCondition('Lightly Played', ['Near Mint', 'Lightly Played']), true);
});

test('listingMatchesHeadlineCondition: strips trailing parenthetical', () => {
  // Defensive: future TCGplayer DOM might emit "Near Mint (Foil)" or
  // similar. Don't suppress chips just because of an annotation.
  assert.equal(lib.listingMatchesHeadlineCondition('Near Mint (Foil)', ['Near Mint']), true);
  assert.equal(lib.listingMatchesHeadlineCondition('Lightly Played (1st Edition)', ['Near Mint']), false);
});

test('listingMatchesHeadlineCondition: unknown listing condition is treated as a match', () => {
  // If the condition class is renamed by TCGplayer, the lookup returns
  // null. Preserve existing behaviour rather than suppressing every chip.
  assert.equal(lib.listingMatchesHeadlineCondition(null, ['Near Mint']), true);
  assert.equal(lib.listingMatchesHeadlineCondition('', ['Near Mint']), true);
  assert.equal(lib.listingMatchesHeadlineCondition('   ', ['Near Mint']), true);
});

test('listingMatchesHeadlineCondition: empty headline list is treated as a match', () => {
  // Defensive: caller shouldn't pass an empty array, but if they do, the
  // safe default is to keep chips visible (with the existing market).
  assert.equal(lib.listingMatchesHeadlineCondition('Near Mint', []), true);
  assert.equal(lib.listingMatchesHeadlineCondition('Near Mint', null), true);
});

test('extractSellerKey from /sellers/<name>/<key>', () => {
  assert.equal(lib.extractSellerKey('/sellers/The-Poke-Farmer/b5a38050'), 'b5a38050');
  assert.equal(lib.extractSellerKey('https://www.tcgplayer.com/sellers/abc/123def456'), '123def456');
  assert.equal(lib.extractSellerKey(null), null);
  assert.equal(lib.extractSellerKey(''), null);
  assert.equal(lib.extractSellerKey('/products/foo'), null);
});

test('classifyState with home/nearby/other/intl', () => {
  const homeState = 'CA';
  const nearby = new Set(['OR', 'WA']);
  assert.equal(lib.classifyState('CA', homeState, nearby), 'home');
  assert.equal(lib.classifyState('OR', homeState, nearby), 'nearby');
  assert.equal(lib.classifyState('TX', homeState, nearby), 'other');
  assert.equal(lib.classifyState('', homeState, nearby), 'intl');
});

test('stateCodeFromInfo', () => {
  assert.equal(lib.stateCodeFromInfo({ addressCountryCode: 'US', addressTerritory: 'CA' }), 'CA');
  assert.equal(lib.stateCodeFromInfo({ addressCountryCode: 'US' }), '');
  assert.equal(lib.stateCodeFromInfo({ addressCountryCode: 'CA', addressTerritory: 'ON' }), '');
  assert.equal(lib.stateCodeFromInfo(null), '');
});

test('formatLocation prefers city, state for US', () => {
  assert.equal(
    lib.formatLocation({ addressCountryCode: 'US', addressTerritory: 'CA', addressCity: 'Atascadero' }),
    'Atascadero, CA'
  );
  assert.equal(lib.formatLocation({ addressCountryCode: 'US', addressTerritory: 'CA' }), 'CA');
  assert.equal(lib.formatLocation({ addressCountryCode: 'CA' }), 'CA');
  assert.equal(lib.formatLocation({ addressCountryCode: '', location: 'Tokyo' }), 'Tokyo');
  assert.equal(lib.formatLocation(null), 'Unknown');
});

test('chipColorForPct: green below market', () => {
  const c = lib.chipColorForPct(-5);
  assert.equal(c.bg, '#1e7e1e');
  assert.equal(c.fg, '#fff');
});

test('chipColorForPct: solid red at >= 10% over', () => {
  const c10 = lib.chipColorForPct(10);
  const c25 = lib.chipColorForPct(25);
  assert.equal(c10.bg, '#c62828');
  assert.equal(c25.bg, '#c62828');
});

test('chipColorForPct: gradient between 0 and 10', () => {
  const a = lib.chipColorForPct(2);
  const b = lib.chipColorForPct(7);
  // hue interpolated: at pct=2 → 60 - 12 = 48; at pct=7 → 60 - 42 = 18
  assert.match(a.bg, /hsl\(48/);
  assert.match(b.bg, /hsl\(18/);
});

test('chipColorForPct: neutral at parity', () => {
  const c = lib.chipColorForPct(0);
  assert.equal(c.bg, '#6b6b6b');
});

test('chipForShipping: free / yellow / red', () => {
  assert.equal(lib.chipForShipping(0).text, 'Shipping: Included');
  assert.equal(lib.chipForShipping(0).bg, '#1e7e1e');
  assert.equal(lib.chipForShipping(1.31).text, '$1.31 shipping');
  assert.equal(lib.chipForShipping(1.31).bg, '#cc8c19');
  assert.equal(lib.chipForShipping(3.99).text, '$3.99 high shipping');
  assert.equal(lib.chipForShipping(3.99).bg, '#c62828');
  assert.equal(lib.chipForShipping(2).bg, '#c62828');
});

test('formatAbsDiff', () => {
  assert.equal(lib.formatAbsDiff(1.234), '+$1.23');
  assert.equal(lib.formatAbsDiff(-0.5), '-$0.50');
  assert.equal(lib.formatAbsDiff(0), '$0.00');
});

test('formatPctDiff', () => {
  assert.equal(lib.formatPctDiff(5), '+5.0%');
  assert.equal(lib.formatPctDiff(-3.456), '-3.5%');
  assert.equal(lib.formatPctDiff(0), '0.0%');
});

test('tierLabel uses home state name', () => {
  const names = { CA: 'California', OR: 'Oregon' };
  assert.equal(lib.tierLabel('home', 'CA', names), 'California');
  assert.equal(lib.tierLabel('home', 'XX', names), 'XX'); // fallback to code
  assert.equal(lib.tierLabel('nearby', 'CA', names), 'Nearby');
  assert.equal(lib.tierLabel('other', 'CA', names), 'Other US');
});

test('isOurNode catches tcgplus-* className', () => {
  const our = { nodeType: 1, className: 'tcgplus-loc tcgplus-home' };
  const theirs = { nodeType: 1, className: 'listing-item' };
  const text = { nodeType: 3 };
  const svg = { nodeType: 1, className: { baseVal: 'tcgplus-icon' } };
  assert.equal(lib.isOurNode(our), true);
  assert.equal(lib.isOurNode(theirs), false);
  assert.equal(lib.isOurNode(text), false);
  assert.equal(lib.isOurNode(svg), true);
  assert.equal(lib.isOurNode(null), false);
});

test('STATES is a list of [code, name] pairs covering 50 + DC', () => {
  assert.equal(lib.STATES.length, 51);
  assert.deepEqual(lib.STATE_NAMES.CA, 'California');
  assert.equal(lib.STATE_CODES.has('CA'), true);
  assert.equal(lib.STATE_CODES.has('XX'), false);
  assert.equal(lib.FREE_SHIP_THRESHOLD, 5.0);
});

// -- createDegradationTracker ------------------------------------------------
// The tracker uses a fake clock so we can advance time precisely without
// flaky sleeps. The fake setTimeout returns the timer record; advance() runs
// every timer whose deadline is <= the current virtual time.

function makeFakeClock() {
  let now = 0;
  /** @type {Array<{id: number, deadline: number, fn: () => void, cancelled: boolean}>} */
  const timers = [];
  let nextId = 1;
  return {
    setTimeoutFn: (fn, ms) => {
      const t = { id: nextId++, deadline: now + ms, fn, cancelled: false };
      timers.push(t);
      return t;
    },
    clearTimeoutFn: (t) => {
      if (t) t.cancelled = true;
    },
    advance(ms) {
      now += ms;
      // Fire matured, non-cancelled timers in insertion order. A timer's
      // callback may schedule more timers; those are processed on the next
      // advance() call.
      const due = timers.filter((t) => !t.cancelled && t.deadline <= now);
      for (const t of due) {
        t.cancelled = true;
        t.fn();
      }
    },
  };
}

test('createDegradationTracker defers mark by debounceMs and logs once', () => {
  const clock = makeFakeClock();
  const logged = [];
  const tracker = lib.createDegradationTracker({
    debounceMs: 1500,
    log: (msg) => logged.push(msg),
    setTimeoutFn: clock.setTimeoutFn,
    clearTimeoutFn: clock.clearTimeoutFn,
  });
  tracker.mark('market-price', "Can't find market price");
  // Before debounce expires: nothing logged, no entry surfaced.
  clock.advance(1499);
  assert.deepEqual(logged, []);
  assert.equal(tracker.entries.size, 0);
  // At debounce: the mark fires.
  clock.advance(1);
  assert.deepEqual(logged, ["[TCG+] degraded: Can't find market price"]);
  assert.equal(tracker.entries.size, 1);
  assert.equal(tracker.entries.get('market-price'), "Can't find market price");
});

test('createDegradationTracker swallows transient marks cleared inside the debounce window', () => {
  const clock = makeFakeClock();
  const logged = [];
  const tracker = lib.createDegradationTracker({
    debounceMs: 1500,
    log: (msg) => logged.push(msg),
    setTimeoutFn: clock.setTimeoutFn,
    clearTimeoutFn: clock.clearTimeoutFn,
  });
  tracker.mark('market-price', 'Transient');
  clock.advance(500);
  tracker.clear('market-price');
  clock.advance(2000); // long past the original debounce
  assert.deepEqual(logged, []);
  assert.equal(tracker.entries.size, 0);
});

test('createDegradationTracker dedupes when the same message is already surfaced', () => {
  const clock = makeFakeClock();
  const logged = [];
  const tracker = lib.createDegradationTracker({
    debounceMs: 1500,
    log: (msg) => logged.push(msg),
    setTimeoutFn: clock.setTimeoutFn,
    clearTimeoutFn: clock.clearTimeoutFn,
  });
  tracker.mark('cart', 'API down');
  clock.advance(1500);
  assert.equal(logged.length, 1);
  // Re-marking with the same message after it's surfaced is a no-op.
  tracker.mark('cart', 'API down');
  clock.advance(5000);
  assert.equal(logged.length, 1);
});

test('createDegradationTracker fires onChange on real mark and on clear', () => {
  const clock = makeFakeClock();
  let changes = 0;
  const tracker = lib.createDegradationTracker({
    debounceMs: 1500,
    onChange: () => changes++,
    log: () => {},
    setTimeoutFn: clock.setTimeoutFn,
    clearTimeoutFn: clock.clearTimeoutFn,
  });
  tracker.mark('a', 'x');
  // No onChange while pending.
  assert.equal(changes, 0);
  clock.advance(1500);
  assert.equal(changes, 1);
  tracker.clear('a');
  assert.equal(changes, 2);
});

test('createCoalescedRunner: single trigger runs fn once', async () => {
  let runs = 0;
  const trigger = lib.createCoalescedRunner(async () => {
    runs++;
  });
  await trigger();
  assert.equal(runs, 1);
});

test('parseUsdAmount accepts zero, rejects non-amounts', () => {
  assert.equal(lib.parseUsdAmount('$0.00'), 0);
  assert.equal(lib.parseUsdAmount('$3.20'), 3.2);
  assert.equal(lib.parseUsdAmount('Est. Tax $1,234.56'), 1234.56);
  assert.equal(lib.parseUsdAmount('FREE'), null);
  assert.equal(lib.parseUsdAmount(''), null);
  assert.equal(lib.parseUsdAmount(null), null);
});

test('parseQuantityValue validates a <select>-style quantity value (regression for #149)', () => {
  // The real cart's quantity control is a <select> whose .value is a
  // plain numeric string, e.g. "4" — not a price-text multiplier.
  assert.equal(lib.parseQuantityValue('4'), 4);
  assert.equal(lib.parseQuantityValue('1'), 1);
  assert.equal(lib.parseQuantityValue(30), 30);
  // Anything that isn't a positive whole number defaults to 1.
  assert.equal(lib.parseQuantityValue('0'), 1);
  assert.equal(lib.parseQuantityValue('-3'), 1);
  assert.equal(lib.parseQuantityValue('abc'), 1);
  assert.equal(lib.parseQuantityValue(''), 1);
  assert.equal(lib.parseQuantityValue(null), 1);
  assert.equal(lib.parseQuantityValue(undefined), 1);
  // Fractional values floor rather than reject outright.
  assert.equal(lib.parseQuantityValue('3.7'), 3);
});

test('computeCartVerdict replays the #113 checkout screenshot', () => {
  // 2× Grass Energy $0.25 (market $1.31), Ceruledge $11.58 ($13.60),
  // Flygon $7.71 ($9.64), Toxtricity $10.02 ($12.28).
  // Items Total $29.81 + shipping $1.99 + tax $3.20 = $35.00 all-in
  // vs $38.14 market → -$3.14 (-8.2%).
  const v = lib.computeCartVerdict({
    items: [
      { price: 0.25, qty: 2, market: 1.31 },
      { price: 11.58, qty: 1, market: 13.6 },
      { price: 7.71, qty: 1, market: 9.64 },
      { price: 10.02, qty: 1, market: 12.28 },
    ],
    itemsTotal: 29.81,
    shipping: 1.99,
    tax: 3.2,
  });
  assert.ok(v);
  assert.equal(v.marketValue.toFixed(2), '38.14');
  assert.equal(v.itemsTotal, 29.81);
  assert.equal(v.allIn.toFixed(2), '35.00');
  assert.equal(v.delta.toFixed(2), '-3.14');
  assert.equal(v.pct.toFixed(1), '-8.2');
  assert.equal(v.unitCount, 5);
  assert.equal(v.unresolvedCount, 0);
});

test('computeCartVerdict counts unresolved items at listed price', () => {
  const v = lib.computeCartVerdict({
    items: [
      { price: 10, qty: 1, market: 12 },
      { price: 5, qty: 1, market: null },
    ],
    shipping: 1,
    tax: 1,
  });
  assert.ok(v);
  // Unresolved item contributes its price to BOTH sides: no delta effect.
  assert.equal(v.marketValue, 17);
  assert.equal(v.itemsTotal, 15); // computed fallback (no DOM override)
  assert.equal(v.allIn, 17);
  assert.equal(v.delta, 0);
  assert.equal(v.unresolvedCount, 1);
});

test('computeCartVerdict falls back to computed items total and defaults qty', () => {
  const v = lib.computeCartVerdict({
    items: [{ price: 4, market: 5 }],
    tax: 0,
  });
  assert.ok(v);
  assert.equal(v.itemsTotal, 4);
  assert.equal(v.shipping, 0);
  assert.equal(v.unitCount, 1);
  assert.equal(v.delta, -1);
});

test('computeCartVerdict returns null with nothing to aggregate', () => {
  assert.equal(lib.computeCartVerdict({ items: [] }), null);
  assert.equal(lib.computeCartVerdict({ items: [{ price: NaN }] }), null);
});

test('computeCartVerdict: coverageOk true when the computed items total matches the DOM total', () => {
  const v = lib.computeCartVerdict({
    items: [
      { price: 8, qty: 1, market: 10 },
      { price: 8, qty: 1, market: 10 },
      { price: 10, qty: 1, market: 12 },
      { price: 8, qty: 1, market: 10 },
    ],
    itemsTotal: 34,
    shipping: 1.25,
  });
  assert.ok(v);
  assert.equal(v.coverageOk, true);
});

test('computeCartVerdict: coverageOk false replays the #149 stale-cart-summary bug', () => {
  // Reported live: cart showed "Items 24 / Item Total $13.08" in
  // TCGplayer's own summary, but the verdict's "Market value (8 items)"
  // — our row scrape only captured 8 units' worth of price/qty (rows
  // with an unparsed quantity default to 1, or missing rows entirely),
  // wildly undercounting relative to the true 24-unit, $13.08 cart. The
  // resulting "+210.7%" was nonsense for a bulk-common cart trading near
  // market. Replaying a matching shape: 8 rows counted at $0.50 each
  // (computed total $4.00) against a real $13.08 DOM total.
  const items = Array.from({ length: 8 }, () => ({ price: 0.5, qty: 1, market: 0.55 }));
  const v = lib.computeCartVerdict({ items, itemsTotal: 13.08, shipping: 1.49 });
  assert.ok(v);
  assert.equal(v.coverageOk, false);
  // itemsTotal still reports the honest DOM figure...
  assert.equal(v.itemsTotal, 13.08);
  // ...but the caller is responsible for not presenting delta/pct as a
  // trustworthy verdict when coverageOk is false (buildVerdictHtml).
});

test('computeCartVerdict: coverageOk tolerates rounding but not a real gap', () => {
  const base = { items: [{ price: 10, qty: 3, market: 11 }], shipping: 0 };
  // $30 computed vs $30.01 DOM: 1-cent rounding noise, well inside the
  // max(0.02, 1%) tolerance.
  assert.equal(lib.computeCartVerdict({ ...base, itemsTotal: 30.01 }).coverageOk, true);
  // $30 computed vs $32 DOM: a real ~7% gap, must trip.
  assert.equal(lib.computeCartVerdict({ ...base, itemsTotal: 32 }).coverageOk, false);
});

test('computeCartVerdict: coverageOk is true when no DOM items total is supplied', () => {
  // Nothing to reconcile against — computed total IS the items total by
  // construction, so there's no possible disagreement.
  const v = lib.computeCartVerdict({ items: [{ price: 4, qty: 1, market: 5 }] });
  assert.ok(v);
  assert.equal(v.coverageOk, true);
});

test('skuLookupKey lowercases, trims, and defaults the variant to Normal', () => {
  assert.equal(lib.skuLookupKey('Near Mint', 'Holofoil'), 'near mint|holofoil|english');
  assert.equal(lib.skuLookupKey('  Lightly Played ', ' Reverse Holofoil '), 'lightly played|reverse holofoil|english');
  assert.equal(lib.skuLookupKey('Near Mint', null), 'near mint|normal|english');
  assert.equal(lib.skuLookupKey('Near Mint', ''), 'near mint|normal|english');
});

test('capConditionMarkets caps stale worse-condition markets (Ampharos #111 replay)', () => {
  // TCGplayer's real numbers for productId 694681: LP and MP "markets"
  // above NM because their thin tiers recalculated days later on a
  // falling card. HP absent. Damaged already monotonic.
  const input = new Map([
    ['near mint|holofoil|english', 15.53],
    ['lightly played|holofoil|english', 16.82],
    ['moderately played|holofoil|english', 17.88],
    ['damaged|holofoil|english', 13.74],
  ]);
  const out = lib.capConditionMarkets(input);
  assert.equal(out.get('near mint|holofoil|english'), 15.53);
  assert.equal(out.get('lightly played|holofoil|english'), 15.53);
  assert.equal(out.get('moderately played|holofoil|english'), 15.53);
  assert.equal(out.get('damaged|holofoil|english'), 13.74);
  // Input map untouched.
  assert.equal(input.get('lightly played|holofoil|english'), 16.82);
});

test('capConditionMarkets caps each variant independently', () => {
  const out = lib.capConditionMarkets(
    new Map([
      ['near mint|normal|english', 1.0],
      ['lightly played|normal|english', 2.0],
      ['near mint|holofoil|english', 10.0],
      ['lightly played|holofoil|english', 8.0],
    ])
  );
  assert.equal(out.get('lightly played|normal|english'), 1.0);
  assert.equal(out.get('near mint|holofoil|english'), 10.0);
  assert.equal(out.get('lightly played|holofoil|english'), 8.0);
});

test('capConditionMarkets: missing better tiers do not cap, worse tiers chain', () => {
  // No NM: LP is the best available tier and stays as-is; MP caps to LP.
  const out = lib.capConditionMarkets(
    new Map([
      ['lightly played|normal|english', 5.0],
      ['moderately played|normal|english', 6.0],
    ])
  );
  assert.equal(out.get('lightly played|normal|english'), 5.0);
  assert.equal(out.get('moderately played|normal|english'), 5.0);
});

test('capConditionMarkets leaves monotonic maps unchanged and handles empty', () => {
  const monotonic = new Map([
    ['near mint|normal|english', 3.0],
    ['lightly played|normal|english', 2.5],
    ['damaged|normal|english', 0.5],
  ]);
  assert.deepEqual([...lib.capConditionMarkets(monotonic)], [...monotonic]);
  assert.equal(lib.capConditionMarkets(new Map()).size, 0);
});

test('cacheUntilNull caches non-null results', async () => {
  const cache = new Map();
  let fetches = 0;
  const fetcher = async () => {
    fetches++;
    return { ok: true };
  };
  const a = await lib.cacheUntilNull(cache, 'k', fetcher);
  const b = await lib.cacheUntilNull(cache, 'k', fetcher);
  assert.deepEqual(a, { ok: true });
  assert.equal(a, b);
  assert.equal(fetches, 1);
});

test('cacheUntilNull: concurrent callers share one in-flight fetch', async () => {
  const cache = new Map();
  let fetches = 0;
  const fetcher = () => {
    fetches++;
    return new Promise((resolve) => setTimeout(() => resolve('v'), 5));
  };
  const [a, b] = await Promise.all([lib.cacheUntilNull(cache, 'k', fetcher), lib.cacheUntilNull(cache, 'k', fetcher)]);
  assert.equal(a, 'v');
  assert.equal(b, 'v');
  assert.equal(fetches, 1);
});

test('cacheUntilNull evicts null results so the next call retries', async () => {
  const cache = new Map();
  let fetches = 0;
  const fetcher = async () => {
    fetches++;
    return fetches === 1 ? null : 'recovered';
  };
  assert.equal(await lib.cacheUntilNull(cache, 'k', fetcher), null);
  assert.equal(cache.has('k'), false);
  assert.equal(await lib.cacheUntilNull(cache, 'k', fetcher), 'recovered');
  assert.equal(fetches, 2);
  assert.equal(cache.has('k'), true);
});

test('cacheUntilNull treats fetcher rejection as null and evicts', async () => {
  const cache = new Map();
  let fetches = 0;
  const fetcher = async () => {
    fetches++;
    if (fetches === 1) throw new Error('network');
    return 'recovered';
  };
  assert.equal(await lib.cacheUntilNull(cache, 'k', fetcher), null);
  assert.equal(cache.has('k'), false);
  assert.equal(await lib.cacheUntilNull(cache, 'k', fetcher), 'recovered');
});

test('cacheUntilNull keeps non-null falsy-ish sentinels cached (empty Map)', async () => {
  const cache = new Map();
  let fetches = 0;
  const fetcher = async () => {
    fetches++;
    return new Map();
  };
  const a = await lib.cacheUntilNull(cache, 'k', fetcher);
  const b = await lib.cacheUntilNull(cache, 'k', fetcher);
  assert.ok(a instanceof Map);
  assert.equal(a.size, 0);
  assert.equal(a, b);
  assert.equal(fetches, 1);
});

/** Spin bounded microtask ticks until cond() holds (avoids guessing tick depth). */
async function untilAsync(cond) {
  for (let i = 0; i < 50 && !cond(); i++) await Promise.resolve();
  assert.ok(cond(), 'condition not reached within bounded microtask spins');
}

test('createCoalescedRunner: trigger during flight queues exactly one follow-up', async () => {
  let runs = 0;
  /** @type {(() => void)[]} */
  const releases = [];
  const trigger = lib.createCoalescedRunner(() => {
    runs++;
    return new Promise((resolve) => releases.push(() => resolve(undefined)));
  });
  const first = trigger();
  // Three triggers while run 1 is in flight — they must coalesce.
  trigger();
  trigger();
  trigger();
  await untilAsync(() => releases.length === 1);
  assert.equal(runs, 1);
  releases[0]();
  await untilAsync(() => runs === 2);
  releases[1]();
  await first;
  assert.equal(runs, 2);
});

test('createCoalescedRunner: follow-up starts after the first run settles', async () => {
  /** @type {string[]} */
  const order = [];
  /** @type {(() => void)[]} */
  const releases = [];
  const trigger = lib.createCoalescedRunner(() => {
    const n = releases.length;
    order.push(`start${n}`);
    return new Promise((resolve) => {
      releases.push(() => {
        order.push(`end${n}`);
        resolve(undefined);
      });
    });
  });
  const p = trigger();
  trigger();
  await untilAsync(() => releases.length === 1);
  releases[0]();
  await untilAsync(() => releases.length === 2);
  releases[1]();
  await p;
  assert.deepEqual(order, ['start0', 'end0', 'start1', 'end1']);
});

test('createCoalescedRunner: a rejecting run does not break later triggers', async () => {
  let runs = 0;
  const trigger = lib.createCoalescedRunner(async () => {
    runs++;
    if (runs === 1) throw new Error('boom');
  });
  await trigger();
  assert.equal(runs, 1);
  await trigger();
  assert.equal(runs, 2);
});

test('createCoalescedRunner: trigger after settle starts a fresh run', async () => {
  let runs = 0;
  const trigger = lib.createCoalescedRunner(async () => {
    runs++;
  });
  await trigger();
  await trigger();
  await trigger();
  assert.equal(runs, 3);
});

test('describeOosBanner returns null when no tiles are flagged', () => {
  assert.equal(lib.describeOosBanner(0, false), null);
  assert.equal(lib.describeOosBanner(0, true), null);
  assert.equal(lib.describeOosBanner(-3, true), null);
  assert.equal(lib.describeOosBanner(Number.NaN, false), null);
});

test('describeOosBanner: hide-OOS on shows the un-hide CTA', () => {
  const r = lib.describeOosBanner(8, true);
  assert.deepEqual(r, {
    text: '8 tiles hidden — no listings match your filters',
    button: 'Show them',
    nextHide: false,
  });
});

test('describeOosBanner: hide-OOS off shows the hide CTA', () => {
  const r = lib.describeOosBanner(8, false);
  assert.deepEqual(r, {
    text: '8 tiles with no listings matching your filters',
    button: 'Hide them',
    nextHide: true,
  });
});

test('describeOosBanner pluralises at 1 tile', () => {
  assert.equal(lib.describeOosBanner(1, false).text, '1 tile with no listings matching your filters');
  assert.equal(lib.describeOosBanner(1, true).text, '1 tile hidden — no listings match your filters');
});

test('describeOosBanner floors fractional counts', () => {
  // We never pass fractional counts from production code, but guard against
  // accidental float inputs (e.g. an `offsetWidth / N` computation slipped
  // into a future caller) by flooring to a whole tile.
  assert.equal(lib.describeOosBanner(2.7, false).text, '2 tiles with no listings matching your filters');
});

test('sanitizeNearbyStates returns null for non-array input', () => {
  assert.equal(lib.sanitizeNearbyStates(undefined, 'CA'), null);
  assert.equal(lib.sanitizeNearbyStates(null, 'CA'), null);
  assert.equal(lib.sanitizeNearbyStates('OR', 'CA'), null);
  assert.equal(lib.sanitizeNearbyStates({ 0: 'OR' }, 'CA'), null);
});

test('sanitizeNearbyStates drops non-strings, unknown codes, and the home state', () => {
  const out = lib.sanitizeNearbyStates(['OR', 42, null, 'XX', 'or', 'CA', 'WA', 'OR'], 'CA');
  assert.ok(out instanceof Set);
  assert.deepEqual([...out], ['OR', 'WA']);
  assert.deepEqual([...lib.sanitizeNearbyStates([], 'CA')], []);
});

test('normalizeActiveFilter migrates legacy values', () => {
  assert.equal(lib.normalizeActiveFilter('ca'), 'home');
  assert.equal(lib.normalizeActiveFilter('west'), 'nearby');
});

test('normalizeActiveFilter passes valid tiers and nulls everything else', () => {
  assert.equal(lib.normalizeActiveFilter('home'), 'home');
  assert.equal(lib.normalizeActiveFilter('nearby'), 'nearby');
  assert.equal(lib.normalizeActiveFilter('other'), 'other');
  assert.equal(lib.normalizeActiveFilter('intl'), null);
  assert.equal(lib.normalizeActiveFilter('HOME'), null);
  assert.equal(lib.normalizeActiveFilter(''), null);
  assert.equal(lib.normalizeActiveFilter(undefined), null);
  assert.equal(lib.normalizeActiveFilter(null), null);
  assert.equal(lib.normalizeActiveFilter(1), null);
});

test('effectiveDealShipping: seller already in cart adds no shipping', () => {
  assert.deepEqual(lib.effectiveDealShipping({ price: 1, shipping: 1.49, promoFree: false, sellerCart: 0.5 }), {
    shipping: 0,
    reason: 'seller-in-cart',
  });
  // Holds regardless of promo or a large stated shipping cost.
  assert.deepEqual(lib.effectiveDealShipping({ price: 20, shipping: 9.99, promoFree: true, sellerCart: 3 }), {
    shipping: 0,
    reason: 'seller-in-cart',
  });
});

test('effectiveDealShipping: $5 promo applies when this listing clears the threshold', () => {
  assert.deepEqual(lib.effectiveDealShipping({ price: 5, shipping: 1.49, promoFree: true, sellerCart: 0 }), {
    shipping: 0,
    reason: 'promo',
  });
  assert.deepEqual(lib.effectiveDealShipping({ price: 4.99, shipping: 1.49, promoFree: true, sellerCart: 0 }), {
    shipping: 1.49,
    reason: 'listed',
  });
});

test('effectiveDealShipping: otherwise the listed shipping applies', () => {
  assert.deepEqual(lib.effectiveDealShipping({ price: 8, shipping: 1.31, promoFree: false, sellerCart: 0 }), {
    shipping: 1.31,
    reason: 'listed',
  });
  assert.deepEqual(lib.effectiveDealShipping({ price: 8, shipping: 0, promoFree: false, sellerCart: 0 }), {
    shipping: 0,
    reason: 'listed',
  });
  // Junk cart values are treated as an empty seller cart.
  assert.deepEqual(lib.effectiveDealShipping({ price: 8, shipping: 2, promoFree: false, sellerCart: NaN }), {
    shipping: 2,
    reason: 'listed',
  });
});

test('nearMintUrl adds the filter only where no condition is set', () => {
  const base = 'https://www.tcgplayer.com';
  assert.equal(lib.nearMintUrl(`${base}/product/1/x?page=2`), `${base}/product/1/x?page=2&Condition=Near+Mint`);
  assert.equal(lib.nearMintUrl(`${base}/search/all/product?q=a`), `${base}/search/all/product?q=a&Condition=Near+Mint`);
  assert.equal(lib.nearMintUrl(`${base}/product/1?Condition=Near+Mint`), null);
  assert.equal(lib.nearMintUrl(`${base}/product/1?Condition=Lightly+Played`), null);
  assert.equal(lib.nearMintUrl(`${base}/cart`), null);
});

test('nearMintUrl takes the filter off pages with nothing in Near Mint', () => {
  const search = 'https://www.tcgplayer.com/search/pokemon/product';
  assert.equal(
    lib.nearMintUrl(`${search}?ProductTypeName=Sealed+Products&Condition=Near+Mint`),
    `${search}?ProductTypeName=Sealed+Products`
  );
  assert.equal(lib.nearMintUrl(`${search}?ProductTypeName=Sealed+Products`), null);
  assert.equal(
    lib.nearMintUrl(`${search}?ProductTypeName=Cards|Sealed+Products`),
    `${search}?ProductTypeName=Cards%7CSealed+Products&Condition=Near+Mint`
  );
  const product = 'https://www.tcgplayer.com/product/1';
  assert.equal(lib.nearMintUrl(`${product}?Condition=Near+Mint`, { noNearMint: true }), product);
  assert.equal(lib.nearMintUrl(product, { noNearMint: true }), null);
  assert.equal(lib.nearMintUrl(`${product}?Condition=Damaged`, { noNearMint: true }), null);
});

test('parseConditionAndVariant reads sealed product and the language suffix', () => {
  const parse = lib.parseConditionAndVariant;
  assert.deepEqual(parse('Unopened'), { condition: 'Unopened', variant: 'Normal', language: 'English' });
  assert.deepEqual(parse('Near Mint - Japanese'), { condition: 'Near Mint', variant: 'Normal', language: 'Japanese' });
  assert.deepEqual(parse('Lightly Played Foil - Chinese (S)'), {
    condition: 'Lightly Played',
    variant: 'Foil',
    language: 'Chinese (S)',
  });
});

test('skuLookupKey and capConditionMarkets keep languages apart', () => {
  const en = lib.skuLookupKey('Near Mint', 'Foil', 'English');
  const ja = lib.skuLookupKey('Lightly Played', 'Foil', 'Japanese');
  assert.equal(ja, 'lightly played|foil|japanese');
  // A cheap English NM price must not cap the Japanese LP price.
  const out = lib.capConditionMarkets(
    new Map([
      [en, 5],
      [ja, 30],
    ])
  );
  assert.equal(out.get(ja), 30);
});

test('listingMatchesHeadlineCondition accepts sealed product but not another language', () => {
  assert.equal(lib.listingMatchesHeadlineCondition('Unopened', ['Near Mint']), true);
  assert.equal(lib.listingMatchesHeadlineCondition('Near Mint - Japanese', ['Near Mint']), false);
});

test('every chip colour meets the WCAG AA contrast ratio (#230)', () => {
  /** @param {string} css */
  function rgb(css) {
    const hsl = css.match(/^hsl\(([\d.]+), ([\d.]+)%, ([\d.]+)%\)$/);
    if (hsl) {
      const [h, sat, l] = [Number(hsl[1]), Number(hsl[2]) / 100, Number(hsl[3]) / 100];
      const f = (n) => {
        const k = (n + h / 30) % 12;
        return l - sat * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1));
      };
      return [f(0), f(8), f(4)];
    }
    const hex = css.length === 4 ? css.replace(/[^#]/g, '$&$&') : css;
    return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  }
  /** @param {string} css */
  function luminance(css) {
    const [r, g, b] = rgb(css).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }
  /** @param {{ bg: string, fg: string }} c @param {string} label */
  function check(c, label) {
    const [hi, lo] = [luminance(c.bg), luminance(c.fg)].sort((x, y) => y - x);
    const ratio = (hi + 0.05) / (lo + 0.05);
    assert.ok(ratio >= 4.5, `${label}: ${c.fg} on ${c.bg} is ${ratio.toFixed(2)}`);
  }
  for (let i = -10; i <= 120; i++) check(lib.chipColorForPct(i / 10), `${i / 10}%`);
  for (const cost of [0, 1.49, 3.99]) check(lib.chipForShipping(cost), `$${cost} shipping`);
});

test('defaultNearbyFor gives western states their neighbours and others none', () => {
  assert.deepEqual([...lib.defaultNearbyFor('CA')], [...lib.DEFAULT_NEARBY]);
  const oregon = lib.defaultNearbyFor('OR');
  assert.ok(oregon.has('CA') && oregon.has('WA') && !oregon.has('OR'));
  assert.equal(lib.defaultNearbyFor('TX').size, 0);
});
