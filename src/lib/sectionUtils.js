export const STORE_SECTIONS = {
  food: {
    id: 'food',
    label: 'Food',
    defaultCategory: 'Food & Snacks',
  },
  grocery: {
    id: 'grocery',
    label: 'Grocery',
    defaultCategory: 'Daily Essentials & Grocery',
  },
};

/**
 * Normalizes a section value to `'food'` or `'grocery'`, defaulting to `'food'`.
 */
export function normalizeStoreSection(value) {
  return String(value || '').trim().toLowerCase() === 'grocery'
    ? 'grocery'
    : 'food';
}

/**
 * Resolves the store section (`'food'` | `'grocery'`) for a shop record,
 * keeping legacy shops without `shopType` under `'food'`.
 */
export function getShopSection(shop) {
  return normalizeStoreSection(shop?.shopType);
}
