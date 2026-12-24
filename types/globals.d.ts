// The types that JSDoc in the shipped scripts refers to, and the names that
// lib.js and storage.js share with the other scripts through the page's global
// scope. tsc treats those two as modules because tests require() them, so
// their names need declaring here. Types come from the JSDoc in each file.
// tests/repo.test.js fails if an export is missing.

type Tier = 'home' | 'nearby' | 'other' | 'intl';
type ChipColor = { bg: string; fg: string };
type SellerInfo = {
  addressCity?: string;
  addressTerritory?: string;
  addressCountryCode?: string;
  location?: string;
};

// lib.js
declare const STATES: typeof import('../lib.js').STATES;
declare const STATE_NAMES: typeof import('../lib.js').STATE_NAMES;
declare const STATE_CODES: typeof import('../lib.js').STATE_CODES;
declare const DEFAULT_NEARBY: typeof import('../lib.js').DEFAULT_NEARBY;
declare const defaultNearbyFor: typeof import('../lib.js').defaultNearbyFor;
declare const VALID_TIERS: typeof import('../lib.js').VALID_TIERS;
declare const FREE_SHIP_THRESHOLD: typeof import('../lib.js').FREE_SHIP_THRESHOLD;
declare const parsePrice: typeof import('../lib.js').parsePrice;
declare const parseShippingCost: typeof import('../lib.js').parseShippingCost;
declare const parseUsdAmount: typeof import('../lib.js').parseUsdAmount;
declare const parseQuantityValue: typeof import('../lib.js').parseQuantityValue;
declare const computeCartVerdict: typeof import('../lib.js').computeCartVerdict;
declare const TCG_CONDITIONS: typeof import('../lib.js').TCG_CONDITIONS;
declare const skuLookupKey: typeof import('../lib.js').skuLookupKey;
declare const capConditionMarkets: typeof import('../lib.js').capConditionMarkets;
declare const parseConditionAndVariant: typeof import('../lib.js').parseConditionAndVariant;
declare const getUrlConditions: typeof import('../lib.js').getUrlConditions;
declare const nearMintUrl: typeof import('../lib.js').nearMintUrl;
declare const listingMatchesHeadlineCondition: typeof import('../lib.js').listingMatchesHeadlineCondition;
declare const extractSellerKey: typeof import('../lib.js').extractSellerKey;
declare const classifyState: typeof import('../lib.js').classifyState;
declare const stateCodeFromInfo: typeof import('../lib.js').stateCodeFromInfo;
declare const formatLocation: typeof import('../lib.js').formatLocation;
declare const chipColorForPct: typeof import('../lib.js').chipColorForPct;
declare const chipForShipping: typeof import('../lib.js').chipForShipping;
declare const formatAbsDiff: typeof import('../lib.js').formatAbsDiff;
declare const formatPctDiff: typeof import('../lib.js').formatPctDiff;
declare const tierLabel: typeof import('../lib.js').tierLabel;
declare const isOurNode: typeof import('../lib.js').isOurNode;
declare const createDegradationTracker: typeof import('../lib.js').createDegradationTracker;
declare const createCoalescedRunner: typeof import('../lib.js').createCoalescedRunner;
declare const cacheUntilNull: typeof import('../lib.js').cacheUntilNull;
declare const describeOosBanner: typeof import('../lib.js').describeOosBanner;
declare const effectiveDealShipping: typeof import('../lib.js').effectiveDealShipping;
declare const sanitizeNearbyStates: typeof import('../lib.js').sanitizeNearbyStates;
declare const normalizeActiveFilter: typeof import('../lib.js').normalizeActiveFilter;

// storage.js
declare const STORAGE_KEYS: typeof import('../storage.js').STORAGE_KEYS;
declare const ALL_STORAGE_KEYS: typeof import('../storage.js').ALL_STORAGE_KEYS;
declare const HIDE_TOGGLES: typeof import('../storage.js').HIDE_TOGGLES;
declare const loadAllSettings: typeof import('../storage.js').loadAllSettings;
declare const saveSetting: typeof import('../storage.js').saveSetting;
declare const removeSetting: typeof import('../storage.js').removeSetting;
declare const migrateFromLocalStorageIfNeeded: typeof import('../storage.js').migrateFromLocalStorageIfNeeded;
