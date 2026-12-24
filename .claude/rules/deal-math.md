---
paths:
  - 'lib.js'
  - 'content/listing-chips.js'
  - 'content/api.js'
  - 'README.md'
---

# Deal math must stay in sync between code and README

When you change `effectiveDealShipping` in `lib.js`, or `renderDealChipHtml` or `recomputeDealChips` in `content/listing-chips.js`, update the `Price, shipping, and Deal chips` section of `README.md` in the same commit. The README is the user-facing source of truth, and the Deal chip's logic is hard to verify by reading the code alone.

The chip depends on:

- The listing price, and the shipping cost the listing states.
- The shipping rule: seller already in cart → free-shipping promo → listed shipping. It lives in `effectiveDealShipping`.
  - A seller with anything in the cart adds **no** shipping. TCGplayer charges one flat fee per seller order (help article 201996807) and relabels those listings "Shipping: Included" (#186). The per-seller subtotal comes from `mpgateway.tcgplayer.com/v1/cart/<key>/summary`.
  - The free-shipping threshold is $5, `FREE_SHIP_THRESHOLD` in `lib.js`. TCGplayer fixes it; sellers don't. A live probe of ~480 listings found that every `.free-shipping-over-min` promo read "$5". The "$50" variant is TCGplayer Direct's separate `a.free-shipping-direct` offer, not a seller promo.
- The market price for the listing's own SKU, which is the primary source:
  - `mp-search-api.tcgplayer.com/v2/product/<id>/details` returns the product's SKUs, `[{sku, condition, variant, language}, …]`.
  - `mpgateway.tcgplayer.com/v1/pricepoints/marketprice/skus/search` (POST `{skuIds: […]}`) returns `[{skuId, marketPrice, …}]`.
  - The listing's condition cell picks the SKU: `"Near Mint Reverse Holofoil - Japanese"` → condition `"Near Mint"`, variant `"Reverse Holofoil"`, language `"Japanese"`. No suffix means English, and sealed product is `"Unopened"`.
  - `capConditionMarkets` then caps each condition at the best condition above it within the same variant and language. TCGplayer's thin condition tiers recalculate late and can otherwise price LP above NM (#111).
  - Results are cached per productId for the page lifetime in `productSkuPricingCache`.
- The page's headline market price, used only when the SKU lookup fails, and only if the listing's condition matches the URL's `Condition=` (default `Near Mint`). A listing that doesn't match gets the shipping chip only, not a misleading delta.
