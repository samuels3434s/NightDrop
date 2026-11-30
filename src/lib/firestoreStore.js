import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { firestore, isFirebaseConfigured } from './firebase';
import { getOrderMonthKey } from './orderUtils';
import { selectReviews } from './reviewUtils';
import { normalizeStoreSection, STORE_SECTIONS } from './sectionUtils';

const LOCAL_STORE_KEY = 'nightdrop_local_db_v1';
const CHANNEL_NAME = 'nightdrop_store_sync';

export const DEFAULT_CONFIG = {
  brandName: 'NightDrop',
  tagline: 'Late-night delivery · Gokalpur to Mastana Chowk',
  whatsappNumber: '919131653090',
  deliveryMode: 'manual_on', // 'manual_on' | 'manual_off' | 'auto_830pm'
  scheduleStart: '20:30',
  scheduleEnd: '02:00',
  closedMessage:
    'Deliveries are currently paused. Late-night orders run after 8:30 PM!',
  deliveryFeeLabel: 'As low as ₹20',
  operatingHoursLabel: 'After 8:30 PM',
  allowCustomShopOrders: true,
  adminPasswordHash: '',
};

const INITIAL_LOCAL_STATE = {
  config: DEFAULT_CONFIG,
  shops: [],
  menuItems: [],
  suggestions: [],
  reviews: [],
  orders: [],
};

// Lightweight deterministic hash fallback when crypto.subtle is unavailable (e.g. non-HTTPS LAN testing)
function fallbackHash(str) {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 =
    Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^
    Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 =
    Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^
    Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return `fb_${(h2 >>> 0).toString(16).padStart(8, '0')}${(h1 >>> 0).toString(16).padStart(8, '0')}`;
}

export async function hashPassword(password) {
  const input = `nightdrop-admin:${String(password).trim()}`;
  if (typeof window !== 'undefined' && window.crypto?.subtle) {
    try {
      const encoded = new TextEncoder().encode(input);
      const buf = await window.crypto.subtle.digest('SHA-256', encoded);
      return Array.from(new Uint8Array(buf))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
    } catch {
      return fallbackHash(input);
    }
  }
  return fallbackHash(input);
}

export function getDefaultAdminPassword() {
  return import.meta.env.VITE_ADMIN_DEFAULT_PASSWORD?.trim() || 'nightdrop830';
}

function readLocalStore() {
  try {
    const raw = window.localStorage.getItem(LOCAL_STORE_KEY);
    if (!raw) return structuredClone(INITIAL_LOCAL_STATE);
    const parsed = JSON.parse(raw);
    return {
      config: { ...DEFAULT_CONFIG, ...(parsed.config || {}) },
      shops: Array.isArray(parsed.shops) ? parsed.shops : [],
      menuItems: Array.isArray(parsed.menuItems) ? parsed.menuItems : [],
      suggestions: Array.isArray(parsed.suggestions) ? parsed.suggestions : [],
      reviews: Array.isArray(parsed.reviews) ? parsed.reviews : [],
      orders: Array.isArray(parsed.orders) ? parsed.orders : [],
    };
  } catch {
    return structuredClone(INITIAL_LOCAL_STATE);
  }
}

function writeLocalStore(nextState) {
  window.localStorage.setItem(LOCAL_STORE_KEY, JSON.stringify(nextState));
  if (typeof BroadcastChannel !== 'undefined') {
    const ch = new BroadcastChannel(CHANNEL_NAME);
    ch.postMessage({ type: 'sync', ts: Date.now() });
    ch.close();
  }
}

function makeLocalId(prefix) {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function subscribeStore(onChange, onError) {
  if (!isFirebaseConfigured || !firestore) {
    const emit = () => onChange(readLocalStore());
    emit();

    const handleStorage = (e) => {
      if (e.key === LOCAL_STORE_KEY) emit();
    };
    window.addEventListener('storage', handleStorage);

    let channel = null;
    if (typeof BroadcastChannel !== 'undefined') {
      channel = new BroadcastChannel(CHANNEL_NAME);
      channel.onmessage = () => emit();
    }

    return () => {
      window.removeEventListener('storage', handleStorage);
      if (channel) channel.close();
    };
  }

  let latest = {
    config: { ...DEFAULT_CONFIG },
    authHash: '',
    shops: [],
    menuItems: [],
  };
  let readyFlags = { config: false, shops: false, items: false };

  const emitIfReady = () => {
    if (readyFlags.config && readyFlags.shops && readyFlags.items) {
      const mergedConfig = latest.authHash
        ? { ...latest.config, adminPasswordHash: latest.authHash }
        : latest.config;
      onChange({
        config: mergedConfig,
        shops: [...latest.shops].sort(
          (a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0)
        ),
        menuItems: [...latest.menuItems].sort((a, b) =>
          String(a.name).localeCompare(String(b.name))
        ),
      });
    }
  };

  const configRef = doc(firestore, 'config', 'store');
  const unsubConfig = onSnapshot(
    configRef,
    async (snap) => {
      if (!snap.exists()) {
        // Initialize default config document once in Firestore (without overwriting auth hash)
        const { adminPasswordHash: _ignored, ...safeDefaults } = DEFAULT_CONFIG;
        try {
          await setDoc(configRef, safeDefaults, { merge: true });
        } catch (err) {
          onError?.(err);
        }
        latest.config = { ...DEFAULT_CONFIG };
      } else {
        latest.config = { ...DEFAULT_CONFIG, ...snap.data() };
      }
      readyFlags.config = true;
      emitIfReady();
    },
    (err) => onError?.(err)
  );

  const authRef = doc(firestore, 'config', 'adminAuth');
  const unsubAuth = onSnapshot(
    authRef,
    (snap) => {
      latest.authHash = snap.exists()
        ? String(snap.data()?.passwordHash || '').trim()
        : '';
      emitIfReady();
    },
    () => {
      // Fall back to config/store.adminPasswordHash if adminAuth doc is unreadable
    }
  );

  const unsubShops = onSnapshot(
    collection(firestore, 'shops'),
    (snap) => {
      latest.shops = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      readyFlags.shops = true;
      emitIfReady();
    },
    (err) => onError?.(err)
  );

  const unsubItems = onSnapshot(
    collection(firestore, 'menuItems'),
    (snap) => {
      latest.menuItems = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      readyFlags.items = true;
      emitIfReady();
    },
    (err) => onError?.(err)
  );

  return () => {
    unsubConfig();
    unsubAuth();
    unsubShops();
    unsubItems();
  };
}

export async function verifyAdminPassword(inputPassword, config) {
  const clean = String(inputPassword || '').trim();
  if (!clean) return false;
  const inputHash = await hashPassword(clean);

  if (config?.adminPasswordHash) {
    return inputHash === config.adminPasswordHash;
  }

  const defaultHash = await hashPassword(getDefaultAdminPassword());
  return inputHash === defaultHash;
}

/**
 * Persists an admin password hash to both `config/adminAuth` and `config/store`
 * so updates survive store config merges or reloads.
 */
export async function saveAdminPasswordHash(passwordHash) {
  const cleanHash = String(passwordHash || '').trim();
  if (!cleanHash) {
    throw new Error('Password hash cannot be empty.');
  }

  if (!isFirebaseConfigured || !firestore) {
    const state = readLocalStore();
    state.config = { ...state.config, adminPasswordHash: cleanHash };
    writeLocalStore(state);
    return cleanHash;
  }

  const nowIso = new Date().toISOString();
  await Promise.all([
    setDoc(
      doc(firestore, 'config', 'adminAuth'),
      { passwordHash: cleanHash, updatedAt: nowIso },
      { merge: true }
    ),
    setDoc(
      doc(firestore, 'config', 'store'),
      { adminPasswordHash: cleanHash },
      { merge: true }
    ),
  ]);
  return cleanHash;
}

/**
 * Ensures the initial/preset admin password hash is persisted to the database once.
 */
export async function ensureAdminPasswordPersisted(config) {
  if (config?.adminPasswordHash) return config.adminPasswordHash;
  const defaultHash = await hashPassword(getDefaultAdminPassword());
  await saveAdminPasswordHash(defaultHash);
  return defaultHash;
}

export async function updateConfig(patch) {
  const safePatch = { ...patch };
  // Never let an empty string overwrite an existing persisted password hash
  if (safePatch.adminPasswordHash === '') {
    delete safePatch.adminPasswordHash;
  }

  if (!isFirebaseConfigured || !firestore) {
    const state = readLocalStore();
    state.config = { ...state.config, ...safePatch };
    writeLocalStore(state);
    return state.config;
  }
  const configRef = doc(firestore, 'config', 'store');
  const snap = await getDoc(configRef);
  if (!snap.exists()) {
    await setDoc(configRef, { ...DEFAULT_CONFIG, ...safePatch });
  } else {
    await updateDoc(configRef, safePatch);
  }
}

export async function createShop(shopData) {
  const shopType = normalizeStoreSection(shopData.shopType);
  const payload = {
    name: String(shopData.name || '').trim(),
    location: String(shopData.location || '').trim(),
    shopType,
    category: String(
      shopData.category || STORE_SECTIONS[shopType].defaultCategory
    ).trim(),
    description: String(shopData.description || '').trim(),
    isActive: shopData.isActive !== false,
    autoCloseEnabled: Boolean(shopData.autoCloseEnabled),
    openTime: String(shopData.openTime || '20:30').trim() || '20:30',
    closeTime: String(shopData.closeTime || '23:30').trim() || '23:30',
    sortOrder: Number(shopData.sortOrder ?? Date.now()),
    createdAt: new Date().toISOString(),
  };

  if (!isFirebaseConfigured || !firestore) {
    const state = readLocalStore();
    const created = { id: makeLocalId('shop'), ...payload };
    state.shops.push(created);
    writeLocalStore(state);
    return created;
  }

  const ref = await addDoc(collection(firestore, 'shops'), payload);
  return { id: ref.id, ...payload };
}

export async function updateShop(shopId, patch) {
  if (!isFirebaseConfigured || !firestore) {
    const state = readLocalStore();
    state.shops = state.shops.map((s) =>
      s.id === shopId ? { ...s, ...patch } : s
    );
    writeLocalStore(state);
    return;
  }
  await updateDoc(doc(firestore, 'shops', shopId), patch);
}

export async function deleteShop(shopId) {
  if (!isFirebaseConfigured || !firestore) {
    const state = readLocalStore();
    state.shops = state.shops.filter((s) => s.id !== shopId);
    state.menuItems = state.menuItems.filter((m) => m.shopId !== shopId);
    writeLocalStore(state);
    return;
  }

  const itemsQuery = query(
    collection(firestore, 'menuItems'),
    where('shopId', '==', shopId)
  );
  const itemsSnap = await getDocs(itemsQuery);
  const batch = writeBatch(firestore);
  itemsSnap.forEach((itemDoc) => batch.delete(itemDoc.ref));
  batch.delete(doc(firestore, 'shops', shopId));
  await batch.commit();
}

export async function createMenuItem(itemData) {
  const payload = {
    shopId: itemData.shopId,
    name: String(itemData.name || '').trim(),
    price: Math.max(1, Math.round(Number(itemData.price || 0))),
    priceDisplay: String(
      itemData.priceDisplay || Math.max(1, Math.round(Number(itemData.price || 0)))
    ).trim(),
    variants: Array.isArray(itemData.variants) ? itemData.variants : [],
    category: String(itemData.category || 'Snacks').trim(),
    vegType: ['veg', 'non-veg', 'egg'].includes(itemData.vegType)
      ? itemData.vegType
      : 'veg',
    description: String(itemData.description || '').trim(),
    isAvailable: itemData.isAvailable !== false,
    createdAt: new Date().toISOString(),
  };

  if (!isFirebaseConfigured || !firestore) {
    const state = readLocalStore();
    const created = { id: makeLocalId('item'), ...payload };
    state.menuItems.push(created);
    writeLocalStore(state);
    return created;
  }

  const ref = await addDoc(collection(firestore, 'menuItems'), payload);
  return { id: ref.id, ...payload };
}

export async function updateMenuItem(itemId, patch) {
  if (!isFirebaseConfigured || !firestore) {
    const state = readLocalStore();
    state.menuItems = state.menuItems.map((m) =>
      m.id === itemId ? { ...m, ...patch } : m
    );
    writeLocalStore(state);
    return;
  }
  await updateDoc(doc(firestore, 'menuItems', itemId), patch);
}

export async function deleteMenuItem(itemId) {
  if (!isFirebaseConfigured || !firestore) {
    const state = readLocalStore();
    state.menuItems = state.menuItems.filter((m) => m.id !== itemId);
    writeLocalStore(state);
    return;
  }
  await deleteDoc(doc(firestore, 'menuItems', itemId));
}

export async function createSuggestion({ message, senderName = '' }) {
  const cleanMessage = String(message || '').trim().slice(0, 800);
  if (!cleanMessage) {
    throw new Error('Please write a suggestion before sending.');
  }

  const payload = {
    message: cleanMessage,
    senderName: String(senderName || '').trim().slice(0, 80),
    isRead: false,
    createdAt: new Date().toISOString(),
  };

  if (!isFirebaseConfigured || !firestore) {
    const state = readLocalStore();
    const created = { id: makeLocalId('sug'), ...payload };
    state.suggestions.unshift(created);
    writeLocalStore(state);
    return created;
  }

  const ref = await addDoc(collection(firestore, 'suggestions'), payload);
  return { id: ref.id, ...payload };
}

function subscribeSortedCollection(
  collectionName,
  onChange,
  onError,
  transformList = null
) {
  const formatList = (list) => {
    if (typeof transformList === 'function') return transformList(list);
    return [...list].sort((a, b) =>
      String(b.createdAt || '').localeCompare(String(a.createdAt || ''))
    );
  };

  if (!isFirebaseConfigured || !firestore) {
    const emit = () => {
      const store = readLocalStore();
      onChange(formatList(store[collectionName] || []));
    };
    emit();

    const handleStorage = (e) => {
      if (e.key === LOCAL_STORE_KEY) emit();
    };
    window.addEventListener('storage', handleStorage);

    let channel = null;
    if (typeof BroadcastChannel !== 'undefined') {
      channel = new BroadcastChannel(CHANNEL_NAME);
      channel.onmessage = () => emit();
    }

    return () => {
      window.removeEventListener('storage', handleStorage);
      if (channel) channel.close();
    };
  }

  return onSnapshot(
    collection(firestore, collectionName),
    (snap) => {
      const items = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      onChange(formatList(items));
    },
    (err) => onError?.(err)
  );
}

export function subscribeSuggestions(onChange, onError) {
  return subscribeSortedCollection('suggestions', onChange, onError);
}

export async function updateSuggestion(id, patch) {
  if (!isFirebaseConfigured || !firestore) {
    const state = readLocalStore();
    state.suggestions = state.suggestions.map((s) =>
      s.id === id ? { ...s, ...patch } : s
    );
    writeLocalStore(state);
    return;
  }
  await updateDoc(doc(firestore, 'suggestions', id), patch);
}

export async function deleteSuggestion(id) {
  if (!isFirebaseConfigured || !firestore) {
    const state = readLocalStore();
    state.suggestions = state.suggestions.filter((s) => s.id !== id);
    writeLocalStore(state);
    return;
  }
  await deleteDoc(doc(firestore, 'suggestions', id));
}

export async function createReview({
  name = '',
  rating = 5,
  comment,
  itemOrShop = '',
}) {
  const cleanComment = String(comment || '').trim().slice(0, 600);
  if (cleanComment.length < 3) {
    throw new Error('Please write a short review before submitting.');
  }

  const parsedRating = Math.min(5, Math.max(1, Math.round(Number(rating) || 5)));
  const payload = {
    name: String(name || '').trim().slice(0, 60) || 'Verified Customer',
    rating: parsedRating,
    comment: cleanComment,
    itemOrShop: String(itemOrShop || '').trim().slice(0, 80),
    status: 'pending',
    approvedAt: '',
    createdAt: new Date().toISOString(),
  };

  if (!isFirebaseConfigured || !firestore) {
    const state = readLocalStore();
    const created = { id: makeLocalId('rev'), ...payload };
    state.reviews.unshift(created);
    writeLocalStore(state);
    return created;
  }

  const ref = await addDoc(collection(firestore, 'reviews'), payload);
  return { id: ref.id, ...payload };
}

export function subscribeReviews(
  onChange,
  onError,
  maxItems = 10,
  { onlyApproved = true } = {}
) {
  return subscribeSortedCollection('reviews', onChange, onError, (list) =>
    selectReviews(list, { onlyApproved, maxItems })
  );
}

export async function approveReview(id) {
  const patch = {
    status: 'approved',
    approvedAt: new Date().toISOString(),
  };
  if (!isFirebaseConfigured || !firestore) {
    const state = readLocalStore();
    state.reviews = state.reviews.map((r) =>
      r.id === id ? { ...r, ...patch } : r
    );
    writeLocalStore(state);
    return;
  }
  await updateDoc(doc(firestore, 'reviews', id), patch);
}

export async function deleteReview(id) {
  if (!isFirebaseConfigured || !firestore) {
    const state = readLocalStore();
    state.reviews = state.reviews.filter((r) => r.id !== id);
    writeLocalStore(state);
    return;
  }
  await deleteDoc(doc(firestore, 'reviews', id));
}

export async function createOrder(orderData) {
  const createdAt = orderData.createdAt || new Date().toISOString();
  const payload = {
    orderCode: String(orderData.orderCode || '').trim(),
    createdAt,
    monthKey: orderData.monthKey || getOrderMonthKey(createdAt),
    customer: {
      name: String(orderData.customer?.name || '').trim(),
      phone: String(orderData.customer?.phone || '').trim(),
      location: String(orderData.customer?.location || '').trim(),
      address: String(orderData.customer?.address || '').trim(),
      notes: String(orderData.customer?.notes || '').trim(),
    },
    groupedShops: Array.isArray(orderData.groupedShops)
      ? orderData.groupedShops
      : [],
    subtotal: Math.max(0, Math.round(Number(orderData.subtotal) || 0)),
    deliveryFee: Math.max(0, Math.round(Number(orderData.deliveryFee) || 0)),
    hasCustomItems: Boolean(orderData.hasCustomItems),
    deliveryFeeLabel: String(orderData.deliveryFeeLabel || '').trim(),
    status: ['pending', 'delivered', 'cancelled'].includes(orderData.status)
      ? orderData.status
      : 'pending',
    isManual: Boolean(orderData.isManual),
  };

  if (!isFirebaseConfigured || !firestore) {
    const state = readLocalStore();
    const created = { id: makeLocalId('ord'), ...payload };
    state.orders.unshift(created);
    writeLocalStore(state);
    return created;
  }

  const ref = await addDoc(collection(firestore, 'orders'), payload);
  return { id: ref.id, ...payload };
}

export function subscribeOrders(onChange, onError) {
  return subscribeSortedCollection('orders', onChange, onError);
}

export async function updateOrder(orderId, patch) {
  if (!isFirebaseConfigured || !firestore) {
    const state = readLocalStore();
    state.orders = state.orders.map((o) =>
      o.id === orderId ? { ...o, ...patch } : o
    );
    writeLocalStore(state);
    return;
  }
  await updateDoc(doc(firestore, 'orders', orderId), patch);
}

export async function deleteOrder(orderId) {
  if (!isFirebaseConfigured || !firestore) {
    const state = readLocalStore();
    state.orders = state.orders.filter((o) => o.id !== orderId);
    writeLocalStore(state);
    return;
  }
  await deleteDoc(doc(firestore, 'orders', orderId));
}
