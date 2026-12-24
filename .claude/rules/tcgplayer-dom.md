---
paths:
  - 'content/**'
  - 'content.css'
  - 'tools/audit-selectors.js'
  - 'e2e/fixtures/**'
---

# Working with TCGplayer's pages

TCGplayer is a Vue single-page app, and its DOM changes without warning.

## Selectors

- Never use `data-v-XXXXXXXX` attributes. They are Vue scope hashes that change on every TCGplayer build.
- Prefer specific class names like `.listing-item__listing-data__info__price` over generic ones like `.price`.
- Get the right selector first. A fallback is fine for a known ambiguity (grid vs. list view, before and after a redesign). Don't carry five "just in case"; that hides drift.
- When a selector changes, update `CHECKS` in `tools/audit-selectors.js` in the same PR. A test fails if the class names differ.
- Style only our own `tcgplus-` classes. Keep the look close to TCGplayer's palette so the extension feels native.

## Mutations

**Never re-render in response to your own DOM mutations.** Functions that write to the DOM must be idempotent: compare before setting, and skip if equal. Keep our own nodes out of the global `MutationObserver` by filtering on `closest('.tcgplus-panel')` and on `tcgplus-` classes in added and removed nodes.

The same content script lives through in-app navigation, so don't hold a page's values (such as its market price) in a variable that outlives the page.

Changing the URL can loop: TCGplayer strips or rewrites filter parameters itself, and each redirect is a full page load (#196, #223). Any code that rewrites the URL needs a test proving it stops when TCGplayer undoes the change.

## When something can't be found

If a critical selector or fetch fails, **show a warning in the panel** with `markDegraded`, and clear it with `clearDegraded` on recovery. A `console.warn` is not enough: users can't act on it. They need to know when to discount what TCGPlus shows.

- Market price not found → no price or Deal chips.
- Listing price not found → no chips for that listing.
- Cart summary fetch fails → Deal math ignores the cart.
- Seller lookup fails → counts and the location filter are incomplete. Chips still render, and the filter doesn't hide listings it couldn't place.

One failed lookup shouldn't take down features that don't need it.
