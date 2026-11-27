const CART_KEY = 'nightdrop_cart_v1';
const CUSTOM_CART_KEY = 'nightdrop_custom_cart_v1';
const CUSTOMER_KEY = 'nightdrop_customer_v1';
const ORDERS_KEY = 'nightdrop_orders_v1';

const DEFAULT_CUSTOMER = {
  name: '',
  phone: '',
  location: '',
  address: '',
  notes: '',
};

function readJson(key, fallback) {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function writeJson(key, value) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadCart() {
  const parsed = readJson(CART_KEY, {});
  return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
    ? parsed
    : {};
}

export function saveCart(cart) {
  writeJson(CART_KEY, cart);
}

export function loadCustomCart() {
  const parsed = readJson(CUSTOM_CART_KEY, []);
  return Array.isArray(parsed) ? parsed : [];
}

export function saveCustomCart(items) {
  writeJson(CUSTOM_CART_KEY, Array.isArray(items) ? items : []);
}

export function loadCustomerProfile() {
  const parsed = readJson(CUSTOMER_KEY, DEFAULT_CUSTOMER);
  return { ...DEFAULT_CUSTOMER, ...(parsed || {}) };
}

export function saveCustomerProfile(profile) {
  writeJson(CUSTOMER_KEY, profile);
}

export function loadOrderHistory() {
  const parsed = readJson(ORDERS_KEY, []);
  return Array.isArray(parsed) ? parsed : [];
}

export function appendOrderHistory(orderRecord) {
  const current = loadOrderHistory();
  const next = [orderRecord, ...current].slice(0, 25);
  writeJson(ORDERS_KEY, next);
  return next;
}

export function clearOrderHistory() {
  writeJson(ORDERS_KEY, []);
  return [];
}
