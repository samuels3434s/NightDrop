import React, { useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  Check,
  Clock,
  Cloud,
  CloudOff,
  Edit3,
  ExternalLink,
  IndianRupee,
  KeyRound,
  Lock,
  LogOut,
  MapPin,
  MessageSquare,
  Moon,
  Plus,
  Power,
  Receipt,
  Save,
  Settings,
  Star,
  Store,
  Trash2,
  UtensilsCrossed,
} from 'lucide-react';
import { VegBadge } from './components/VegBadge';
import { isFirebaseConfigured } from './lib/firebase';
import {
  approveReview,
  createMenuItem,
  createOrder,
  createShop,
  DEFAULT_CONFIG,
  deleteMenuItem,
  deleteOrder,
  deleteReview,
  deleteShop,
  deleteSuggestion,
  ensureAdminPasswordPersisted,
  getDefaultAdminPassword,
  hashPassword,
  saveAdminPasswordHash,
  subscribeOrders,
  subscribeReviews,
  subscribeStore,
  subscribeSuggestions,
  updateConfig,
  updateMenuItem,
  updateOrder,
  updateShop,
  updateSuggestion,
  verifyAdminPassword,
} from './lib/firestoreStore';
import {
  computeMonthlySummary,
  computeOrderTotals,
  formatMonthLabel,
  getOrderMonthKey,
} from './lib/orderUtils';
import {
  formatItemPrice,
  getItemVariants,
  parsePriceInput,
} from './lib/priceUtils';
import {
  formatTime12h,
  getEffectiveDeliveryStatus,
  getEffectiveShopStatus,
} from './lib/timeUtils';
import { generateOrderCode, normalizeWhatsAppNumber } from './lib/whatsapp';

const SESSION_AUTH_KEY = 'nightdrop_admin_unlocked_v1';
const LAST_SECTION_KEY = 'nightdrop_admin_last_section_v1';
const LAST_VEG_KEY = 'nightdrop_admin_last_veg_v1';

const EMPTY_SHOP_FORM = {
  name: '',
  location: '',
  category: 'Food & Snacks',
  description: '',
  isActive: true,
  autoCloseEnabled: false,
  openTime: '20:30',
  closeTime: '23:30',
};

const EMPTY_ITEM_FORM = {
  name: '',
  price: '',
  variantLabels: '',
  category: 'Snacks',
  vegType: 'veg',
  description: '',
  isAvailable: true,
};

function getRememberedItemDefaults() {
  try {
    const category = window.localStorage.getItem(LAST_SECTION_KEY) || 'Snacks';
    const veg = window.localStorage.getItem(LAST_VEG_KEY) || 'veg';
    return {
      ...EMPTY_ITEM_FORM,
      category,
      vegType: ['veg', 'egg', 'non-veg'].includes(veg) ? veg : 'veg',
    };
  } catch {
    return EMPTY_ITEM_FORM;
  }
}

function rememberItemGenre(category, vegType) {
  try {
    if (category && category.trim()) {
      window.localStorage.setItem(LAST_SECTION_KEY, category.trim());
    }
    if (['veg', 'egg', 'non-veg'].includes(vegType)) {
      window.localStorage.setItem(LAST_VEG_KEY, vegType);
    }
  } catch {
    // Ignore storage errors
  }
}

const DEFAULT_SECTIONS = [
  'Starters',
  'Snacks',
  'Sizzlers',
  'Maggi & Noodles',
  'Rolls & Momos',
  'Main Course',
  'Beverages',
  'Desserts',
];

export default function AdminApp() {
  const [store, setStore] = useState({
    config: DEFAULT_CONFIG,
    shops: [],
    menuItems: [],
  });
  const [loading, setLoading] = useState(true);
  const [syncError, setSyncError] = useState('');
  const [now, setNow] = useState(() => new Date());

  // Auth state
  const [unlocked, setUnlocked] = useState(
    () => window.sessionStorage.getItem(SESSION_AUTH_KEY) === '1'
  );
  const [passwordInput, setPasswordInput] = useState('');
  const [authError, setAuthError] = useState('');

  // Navigation & selection
  const [activeTab, setActiveTab] = useState('shops'); // 'shops' | 'orders' | 'reviews' | 'suggestions' | 'settings'
  const [selectedShopId, setSelectedShopId] = useState(null);
  const [suggestions, setSuggestions] = useState([]);
  const [reviews, setReviews] = useState([]);
  const [orders, setOrders] = useState([]);
  const [selectedMonth, setSelectedMonth] = useState(() => getOrderMonthKey());
  const [editingOrderId, setEditingOrderId] = useState(null);
  const [orderPriceDraft, setOrderPriceDraft] = useState({
    deliveryFee: '0',
    groups: [],
  });
  const [showManualOrderForm, setShowManualOrderForm] = useState(false);
  const [manualOrderForm, setManualOrderForm] = useState({
    customerName: '',
    customerPhone: '',
    customerLocation: 'Gokalpur',
    shopName: '',
    itemName: '',
    quantity: '1',
    unitPrice: '',
    deliveryFee: '20',
    status: 'delivered',
  });
  const [passwordFeedback, setPasswordFeedback] = useState({
    type: '',
    text: '',
  });

  // Shop form state
  const [showShopForm, setShowShopForm] = useState(false);
  const [editingShopId, setEditingShopId] = useState(null);
  const [shopForm, setShopForm] = useState(EMPTY_SHOP_FORM);

  // Item form state
  const [showItemForm, setShowItemForm] = useState(false);
  const [editingItemId, setEditingItemId] = useState(null);
  const [itemForm, setItemForm] = useState(() => getRememberedItemDefaults());

  // Fee display label & Settings state
  const [feeLabelInput, setFeeLabelInput] = useState('As low as ₹20');
  const [settingsForm, setSettingsForm] = useState({
    brandName: 'NightDrop',
    tagline: '',
    whatsappNumber: '919131653090',
    operatingHoursLabel: 'After 8:30 PM',
    scheduleStart: '20:30',
    scheduleEnd: '02:00',
    closedMessage: '',
    allowCustomShopOrders: true,
    newPassword: '',
  });
  const [toast, setToast] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const unsub = subscribeStore(
      (data) => {
        setStore(data);
        setLoading(false);
        setSyncError('');
        setFeeLabelInput(data.config.deliveryFeeLabel || 'As low as ₹20');
        setSettingsForm((prev) => ({
          ...prev,
          brandName: data.config.brandName || 'NightDrop',
          tagline: data.config.tagline || '',
          whatsappNumber: data.config.whatsappNumber || '919131653090',
          operatingHoursLabel: data.config.operatingHoursLabel || 'After 8:30 PM',
          scheduleStart: data.config.scheduleStart || '20:30',
          scheduleEnd: data.config.scheduleEnd || '02:00',
          closedMessage: data.config.closedMessage || '',
          allowCustomShopOrders: data.config.allowCustomShopOrders !== false,
        }));
      },
      (err) => {
        setLoading(false);
        setSyncError(err?.message || 'Firestore connection error.');
      }
    );
    return unsub;
  }, []);

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 30000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!unlocked) return;
    const unsubSuggestions = subscribeSuggestions(
      (list) => setSuggestions(list),
      (err) => setSyncError(err?.message || 'Failed to load suggestions.')
    );
    const unsubOrders = subscribeOrders(
      (list) => setOrders(list),
      (err) => setSyncError(err?.message || 'Failed to load order history.')
    );
    const unsubReviews = subscribeReviews(
      (list) => setReviews(list),
      (err) => setSyncError(err?.message || 'Failed to load reviews.'),
      null,
      { onlyApproved: false }
    );
    return () => {
      unsubSuggestions();
      unsubOrders();
      unsubReviews();
    };
  }, [unlocked]);

  useEffect(() => {
    if (store.shops.length === 0) {
      setSelectedShopId(null);
      return;
    }
    if (!selectedShopId || !store.shops.some((s) => s.id === selectedShopId)) {
      setSelectedShopId(store.shops[0].id);
    }
  }, [store.shops, selectedShopId]);

  const showToast = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(''), 2600);
  };

  const unreadSuggestionsCount = useMemo(
    () => suggestions.filter((s) => !s.isRead).length,
    [suggestions]
  );

  const handleToggleSuggestionRead = async (sug) => {
    try {
      await updateSuggestion(sug.id, { isRead: !sug.isRead });
      showToast(sug.isRead ? 'Marked as unread' : 'Marked as read');
    } catch (err) {
      setSyncError(err?.message || 'Failed to update suggestion.');
    }
  };

  const handleDeleteSuggestion = async (sug) => {
    if (!window.confirm('Delete this suggestion?')) return;
    try {
      await deleteSuggestion(sug.id);
      showToast('Suggestion deleted');
    } catch (err) {
      setSyncError(err?.message || 'Failed to delete suggestion.');
    }
  };

  const deliveryStatus = useMemo(
    () => getEffectiveDeliveryStatus(store.config, now),
    [store.config, now]
  );

  const selectedShop = useMemo(
    () => store.shops.find((s) => s.id === selectedShopId) || null,
    [store.shops, selectedShopId]
  );

  const selectedShopItems = useMemo(
    () => store.menuItems.filter((m) => m.shopId === selectedShopId),
    [store.menuItems, selectedShopId]
  );

  const pendingReviews = useMemo(
    () => reviews.filter((r) => r.status !== 'approved'),
    [reviews]
  );

  const approvedReviews = useMemo(
    () => reviews.filter((r) => r.status === 'approved'),
    [reviews]
  );

  const handleApproveReview = async (rev) => {
    try {
      await approveReview(rev.id);
      showToast('Review approved and published to site');
    } catch (err) {
      setSyncError(err?.message || 'Failed to approve review.');
    }
  };

  const handleDeleteReview = async (rev) => {
    if (!window.confirm('Delete this review?')) return;
    try {
      await deleteReview(rev.id);
      showToast('Review deleted');
    } catch (err) {
      setSyncError(err?.message || 'Failed to delete review.');
    }
  };

  const availableOrderMonths = useMemo(() => {
    const set = new Set([getOrderMonthKey()]);
    for (const o of orders) {
      set.add(o.monthKey || getOrderMonthKey(o.createdAt));
    }
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [orders]);

  const filteredOrders = useMemo(() => {
    if (selectedMonth === 'all') return orders;
    return orders.filter(
      (o) => (o.monthKey || getOrderMonthKey(o.createdAt)) === selectedMonth
    );
  }, [orders, selectedMonth]);

  const monthlySummary = useMemo(
    () => computeMonthlySummary(orders, selectedMonth),
    [orders, selectedMonth]
  );

  const handleStartEditOrderPrices = (order) => {
    const groups = (order.groupedShops || []).map((g) => ({
      ...g,
      items: (g.items || []).map((item) => {
        const qty = Math.max(1, Number(item.quantity) || 1);
        const derivedUnit =
          Number(item.price) > 0
            ? String(Math.round(Number(item.price)))
            : Number(item.lineTotal) > 0
            ? String(Math.round(Number(item.lineTotal) / qty))
            : '0';
        return {
          ...item,
          unitPriceInput: derivedUnit,
        };
      }),
    }));
    setEditingOrderId(order.id);
    setOrderPriceDraft({
      deliveryFee: String(Math.max(0, Math.round(Number(order.deliveryFee) || 0))),
      groups,
    });
  };

  const handleSaveOrderPrices = async (order) => {
    setSaving(true);
    setSyncError('');
    try {
      let nextSubtotal = 0;
      const nextGroups = orderPriceDraft.groups.map((g) => ({
        ...g,
        items: g.items.map((item) => {
          const qty = Math.max(1, Number(item.quantity) || 1);
          const unitPrice = Math.max(
            0,
            Math.round(Number(item.unitPriceInput) || 0)
          );
          const lineTotal = unitPrice * qty;
          nextSubtotal += lineTotal;
          const { unitPriceInput: _omit, ...rest } = item;
          return {
            ...rest,
            price: unitPrice,
            lineTotal,
          };
        }),
      }));
      const nextDeliveryFee = Math.max(
        0,
        Math.round(Number(orderPriceDraft.deliveryFee) || 0)
      );
      await updateOrder(order.id, {
        groupedShops: nextGroups,
        subtotal: nextSubtotal,
        deliveryFee: nextDeliveryFee,
      });
      setEditingOrderId(null);
      showToast('Order prices updated');
    } catch (err) {
      setSyncError(err?.message || 'Failed to update order prices.');
    } finally {
      setSaving(false);
    }
  };

  const handleOrderStatusChange = async (order, nextStatus) => {
    try {
      await updateOrder(order.id, { status: nextStatus });
      showToast(`Order #${order.orderCode || ''} marked ${nextStatus}`);
    } catch (err) {
      setSyncError(err?.message || 'Failed to update order status.');
    }
  };

  const handleDeleteOrder = async (order) => {
    if (
      !window.confirm(
        `Delete order #${order.orderCode || order.id} from history?`
      )
    ) {
      return;
    }
    try {
      await deleteOrder(order.id);
      showToast('Order removed');
    } catch (err) {
      setSyncError(err?.message || 'Failed to delete order.');
    }
  };

  const handleAddManualOrder = async (e) => {
    e.preventDefault();
    const cleanItem = manualOrderForm.itemName.trim();
    const cleanShop = manualOrderForm.shopName.trim() || 'Manual / Direct Order';
    if (!cleanItem) return;
    const qty = Math.max(1, Math.round(Number(manualOrderForm.quantity) || 1));
    const unitPrice = Math.max(
      0,
      Math.round(Number(manualOrderForm.unitPrice) || 0)
    );
    const lineTotal = unitPrice * qty;
    const deliveryFee = Math.max(
      0,
      Math.round(Number(manualOrderForm.deliveryFee) || 0)
    );
    setSaving(true);
    setSyncError('');
    try {
      const createdAt = new Date().toISOString();
      await createOrder({
        orderCode: generateOrderCode(),
        createdAt,
        monthKey: getOrderMonthKey(createdAt),
        customer: {
          name: manualOrderForm.customerName.trim() || 'Walk-in / WhatsApp',
          phone: manualOrderForm.customerPhone.trim(),
          location: manualOrderForm.customerLocation.trim() || 'Gokalpur',
          address: '',
          notes: 'Manual entry',
        },
        groupedShops: [
          {
            shopId: 'manual',
            shopName: cleanShop,
            shopLocation: manualOrderForm.customerLocation.trim() || 'Campus',
            items: [
              {
                cartKey: `manual_${Date.now()}`,
                name: cleanItem,
                price: unitPrice,
                quantity: qty,
                lineTotal,
                vegType: 'veg',
              },
            ],
          },
        ],
        subtotal: lineTotal,
        deliveryFee,
        status: manualOrderForm.status,
        isManual: true,
      });
      setManualOrderForm({
        customerName: '',
        customerPhone: '',
        customerLocation: 'Gokalpur',
        shopName: '',
        itemName: '',
        quantity: '1',
        unitPrice: '',
        deliveryFee: '20',
        status: 'delivered',
      });
      setShowManualOrderForm(false);
      showToast('Order recorded in history');
    } catch (err) {
      setSyncError(err?.message || 'Failed to record order.');
    } finally {
      setSaving(false);
    }
  };

  const handleLogin = async (e) => {
    e.preventDefault();
    setAuthError('');
    const ok = await verifyAdminPassword(passwordInput, store.config);
    if (!ok) {
      setAuthError('Incorrect password.');
      return;
    }
    ensureAdminPasswordPersisted(store.config).catch(() => {
      // Non-blocking: persists initial hash if database field was still empty
    });
    window.sessionStorage.setItem(SESSION_AUTH_KEY, '1');
    setUnlocked(true);
    setPasswordInput('');
  };

  const handleLock = () => {
    window.sessionStorage.removeItem(SESSION_AUTH_KEY);
    setUnlocked(false);
  };

  const handleDeliveryModeChange = async (mode) => {
    setSaving(true);
    try {
      await updateConfig({ deliveryMode: mode });
      showToast(
        mode === 'manual_on'
          ? 'Deliveries turned ON'
          : mode === 'manual_off'
          ? 'Deliveries turned OFF'
          : 'Auto 8:30 PM IST schedule enabled'
      );
    } catch (err) {
      setSyncError(err?.message || 'Failed to update status.');
    } finally {
      setSaving(false);
    }
  };

  const handleSetFeeLabel = async (labelValue) => {
    const clean = String(labelValue || '').trim() || 'As low as ₹20';
    setFeeLabelInput(clean);
    setSaving(true);
    try {
      await updateConfig({ deliveryFeeLabel: clean });
      showToast(`Delivery text updated: "${clean}"`);
    } catch (err) {
      setSyncError(err?.message || 'Failed to update delivery fee note.');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveShop = async (e) => {
    e.preventDefault();
    if (!shopForm.name.trim() || !shopForm.location.trim()) return;
    setSaving(true);
    try {
      if (editingShopId) {
        await updateShop(editingShopId, {
          name: shopForm.name.trim(),
          location: shopForm.location.trim(),
          category: shopForm.category.trim() || 'Food & Snacks',
          description: shopForm.description.trim(),
          isActive: shopForm.isActive,
          autoCloseEnabled: Boolean(shopForm.autoCloseEnabled),
          openTime: shopForm.openTime || '20:30',
          closeTime: shopForm.closeTime || '23:30',
        });
        showToast('Shop updated');
      } else {
        const created = await createShop({
          ...shopForm,
          autoCloseEnabled: Boolean(shopForm.autoCloseEnabled),
          openTime: shopForm.openTime || '20:30',
          closeTime: shopForm.closeTime || '23:30',
        });
        setSelectedShopId(created.id);
        showToast('Shop added');
      }
      setShowShopForm(false);
      setEditingShopId(null);
      setShopForm(EMPTY_SHOP_FORM);
    } catch (err) {
      setSyncError(err?.message || 'Failed to save shop.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleShop = async (shop) => {
    try {
      await updateShop(shop.id, { isActive: !shop.isActive });
      showToast(
        `${shop.name}: ${!shop.isActive ? 'Deliveries ON' : 'Deliveries OFF'}`
      );
    } catch (err) {
      setSyncError(err?.message || 'Failed to toggle shop.');
    }
  };

  const handleDeleteShop = async (shop) => {
    if (
      !window.confirm(
        `Delete "${shop.name}" and all its menu items? This cannot be undone.`
      )
    ) {
      return;
    }
    try {
      await deleteShop(shop.id);
      showToast('Shop deleted');
    } catch (err) {
      setSyncError(err?.message || 'Failed to delete shop.');
    }
  };

  const handleSaveItem = async (e) => {
    e.preventDefault();
    if (!selectedShopId || !itemForm.name.trim() || !itemForm.price) return;

    const parsedPrice = parsePriceInput(
      itemForm.price,
      itemForm.variantLabels
    );
    if (!parsedPrice.valid) {
      setSyncError(parsedPrice.error);
      return;
    }

    setSyncError('');
    setSaving(true);
    try {
      if (editingItemId) {
        await updateMenuItem(editingItemId, {
          name: itemForm.name.trim(),
          price: parsedPrice.price,
          priceDisplay: parsedPrice.priceDisplay,
          variants: parsedPrice.variants,
          category: itemForm.category.trim() || 'Snacks',
          vegType: itemForm.vegType,
          description: itemForm.description.trim(),
          isAvailable: itemForm.isAvailable,
        });
        showToast('Menu item updated');
      } else {
        await createMenuItem({
          ...itemForm,
          price: parsedPrice.price,
          priceDisplay: parsedPrice.priceDisplay,
          variants: parsedPrice.variants,
          shopId: selectedShopId,
        });
        showToast('Menu item added');
      }
      rememberItemGenre(itemForm.category, itemForm.vegType);
      setShowItemForm(false);
      setEditingItemId(null);
      setItemForm(getRememberedItemDefaults());
    } catch (err) {
      setSyncError(err?.message || 'Failed to save menu item.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleItem = async (item) => {
    try {
      await updateMenuItem(item.id, { isAvailable: !item.isAvailable });
      showToast(
        `${item.name}: ${!item.isAvailable ? 'In Stock' : 'Out of Stock'}`
      );
    } catch (err) {
      setSyncError(err?.message || 'Failed to toggle item.');
    }
  };

  const handleDeleteItem = async (item) => {
    if (!window.confirm(`Delete "${item.name}"?`)) return;
    try {
      await deleteMenuItem(item.id);
      showToast('Item deleted');
    } catch (err) {
      setSyncError(err?.message || 'Failed to delete item.');
    }
  };

  const handleSaveAdminPassword = async () => {
    const clean = settingsForm.newPassword.trim();
    setPasswordFeedback({ type: '', text: '' });
    setSyncError('');
    if (clean.length < 4) {
      setPasswordFeedback({
        type: 'error',
        text: 'New password must be at least 4 characters.',
      });
      return;
    }
    setSaving(true);
    try {
      const nextHash = await hashPassword(clean);
      await saveAdminPasswordHash(nextHash);
      setSettingsForm((prev) => ({ ...prev, newPassword: '' }));
      setPasswordFeedback({
        type: 'success',
        text: 'New admin password saved in database.',
      });
      showToast('Admin password saved in database');
    } catch (err) {
      setPasswordFeedback({
        type: 'error',
        text: err?.message || 'Could not save password to database.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleSaveSettings = async (e) => {
    e.preventDefault();
    setSaving(true);
    setPasswordFeedback({ type: '', text: '' });
    setSyncError('');
    try {
      const normalizedWa = normalizeWhatsAppNumber(settingsForm.whatsappNumber);
      const patch = {
        brandName: settingsForm.brandName.trim() || 'NightDrop',
        tagline: settingsForm.tagline.trim(),
        whatsappNumber: normalizedWa || '919131653090',
        operatingHoursLabel:
          settingsForm.operatingHoursLabel.trim() || 'After 8:30 PM',
        scheduleStart: settingsForm.scheduleStart || '20:30',
        scheduleEnd: settingsForm.scheduleEnd || '02:00',
        closedMessage:
          settingsForm.closedMessage.trim() ||
          'Deliveries are currently paused.',
        allowCustomShopOrders: settingsForm.allowCustomShopOrders !== false,
      };

      const pendingPwd = settingsForm.newPassword.trim();
      if (pendingPwd) {
        if (pendingPwd.length < 4) {
          setPasswordFeedback({
            type: 'error',
            text: 'New password must be at least 4 characters.',
          });
          setSyncError('New password must be at least 4 characters.');
          setSaving(false);
          return;
        }
        const nextHash = await hashPassword(pendingPwd);
        await saveAdminPasswordHash(nextHash);
        patch.adminPasswordHash = nextHash;
      }

      await updateConfig(patch);
      setSettingsForm((prev) => ({ ...prev, newPassword: '' }));
      if (pendingPwd) {
        setPasswordFeedback({
          type: 'success',
          text: 'New admin password saved in database.',
        });
      }
      showToast('Settings saved');
    } catch (err) {
      setSyncError(err?.message || 'Failed to save settings.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-nd-surface text-nd-text-muted flex items-center justify-center text-sm">
        Loading NightDrop Admin...
      </div>
    );
  }

  // Password Lock Screen
  if (!unlocked) {
    return (
      <div className="min-h-screen bg-nd-surface text-nd-text flex items-center justify-center p-4">
        <form
          onSubmit={handleLogin}
          className="w-full max-w-sm rounded-2xl bg-nd-muted border border-nd-border p-6 space-y-5 shadow-xl"
        >
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-nd-primary text-nd-primary-fg flex items-center justify-center shadow-md shadow-nd-primary/20">
              <Lock className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-lg font-extrabold text-nd-text">
                NightDrop Admin
              </h1>
              <p className="text-xs text-nd-text-muted">
                Private control panel · Enter password
              </p>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-nd-text-muted mb-1.5">
              Admin Password
            </label>
            <input
              type="password"
              value={passwordInput}
              onChange={(e) => setPasswordInput(e.target.value)}
              placeholder="Enter admin password"
              autoFocus
              className="w-full rounded-xl bg-white border border-nd-border px-3.5 py-2.5 text-sm text-nd-text focus:outline-none focus:border-nd-primary"
              required
            />
          </div>

          {!store.config.adminPasswordHash && (
            <p className="text-[11px] text-nd-text-muted bg-nd-surface border border-nd-border rounded-lg px-3 py-2">
              Initial default password:{' '}
              <code className="text-nd-primary font-bold">
                {getDefaultAdminPassword()}
              </code>{' '}
              (change it anytime in Settings).
            </p>
          )}

          {authError && (
            <p className="text-xs font-medium text-rose-800 bg-rose-100 border border-rose-300 rounded-lg px-3 py-2">
              {authError}
            </p>
          )}

          <button
            type="submit"
            className="w-full rounded-xl bg-nd-primary hover:bg-nd-primary-hover text-nd-primary-fg font-bold py-2.5 text-sm transition cursor-pointer"
          >
            Unlock Admin Panel
          </button>
        </form>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-nd-surface text-nd-text flex flex-col">
      {/* Admin Header */}
      <header className="sticky top-0 z-30 border-b border-nd-border bg-nd-surface/95 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-nd-primary text-nd-primary-fg flex items-center justify-center shadow-sm">
              <Moon className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="font-extrabold text-base sm:text-lg text-nd-text">
                  {store.config.brandName || 'NightDrop'} Admin
                </h1>
                <span
                  className={`inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-0.5 rounded-full border ${
                    isFirebaseConfigured
                      ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                      : 'bg-nd-accent/35 text-nd-text border-nd-accent'
                  }`}
                >
                  {isFirebaseConfigured ? (
                    <>
                      <Cloud className="w-3 h-3" />
                      Firestore Live
                    </>
                  ) : (
                    <>
                      <CloudOff className="w-3 h-3" />
                      Local Preview
                    </>
                  )}
                </span>
              </div>
              <p className="text-xs text-nd-text-muted">
                Manage shops, menus, delivery note & ON/OFF toggles
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <a
              href={import.meta.env.VITE_STOREFRONT_URL?.trim() || '/'}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-xl bg-nd-muted hover:bg-nd-border/60 border border-nd-border px-3 py-2 text-xs font-bold text-nd-text transition"
            >
              <span>View Storefront</span>
              <ExternalLink className="w-3.5 h-3.5 text-nd-primary" />
            </a>
            <button
              type="button"
              onClick={handleLock}
              className="inline-flex items-center gap-1.5 rounded-xl bg-nd-muted hover:bg-nd-border/60 border border-nd-border px-3 py-2 text-xs font-bold text-nd-text-muted hover:text-nd-text transition cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Lock</span>
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 py-5 space-y-5">
        {!isFirebaseConfigured && (
          <div className="rounded-2xl bg-nd-accent/25 border border-nd-accent p-4 text-xs text-nd-text space-y-1">
            <p className="font-bold">
              Firebase is not connected yet — running in Local Preview Mode
            </p>
            <p className="text-nd-text-muted">
              Changes currently save to this browser&apos;s localStorage. Add your Firebase keys to{' '}
              <code className="bg-nd-surface px-1.5 py-0.5 rounded border border-nd-border font-semibold">
                .env
              </code>{' '}
              to sync live with all students via Firestore.
            </p>
          </div>
        )}

        {syncError && (
          <div className="rounded-xl bg-rose-100 border border-rose-300 px-4 py-3 text-xs font-medium text-rose-900">
            {syncError}
          </div>
        )}

        {/* Master Delivery Controls + Delivery Fee Display Banner */}
        <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Global Delivery Status */}
          <div className="rounded-2xl bg-nd-muted border border-nd-border p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Power className="w-4 h-4 text-nd-primary" />
                <h2 className="text-sm font-bold text-nd-text">
                  Global Delivery Switch
                </h2>
              </div>
              <span
                className={`text-xs font-bold px-2.5 py-1 rounded-full border ${
                  deliveryStatus.isOpen
                    ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                    : 'bg-rose-100 text-rose-800 border-rose-300'
                }`}
              >
                {deliveryStatus.isOpen ? 'OPEN NOW' : 'CLOSED / PAUSED'}
              </span>
            </div>

            <div className="grid grid-cols-3 gap-2">
              {[
                { id: 'manual_on', label: 'Always ON' },
                { id: 'auto_830pm', label: 'Auto 8:30 PM' },
                { id: 'manual_off', label: 'Turn OFF' },
              ].map((opt) => {
                const active = store.config.deliveryMode === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={saving}
                    onClick={() => handleDeliveryModeChange(opt.id)}
                    className={`rounded-xl py-2.5 px-2 text-xs font-bold border transition cursor-pointer ${
                      active
                        ? opt.id === 'manual_off'
                          ? 'bg-nd-primary text-nd-primary-fg border-nd-primary'
                          : opt.id === 'auto_830pm'
                          ? 'bg-nd-accent text-nd-accent-fg border-nd-accent'
                          : 'bg-emerald-600 text-white border-emerald-600'
                        : 'bg-nd-surface text-nd-text-muted border-nd-border hover:text-nd-text'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
            <p className="text-[11px] text-nd-text-muted">
              {deliveryStatus.reason}
            </p>
          </div>

          {/* Delivery Fee Display Note (Decided per order on WhatsApp) */}
          <div className="rounded-2xl bg-nd-muted border border-nd-border p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Clock className="w-4 h-4 text-nd-primary" />
                <h2 className="text-sm font-bold text-nd-text">
                  Delivery Fee Display Text
                </h2>
              </div>
              <span className="text-xs font-extrabold text-nd-primary bg-nd-accent/35 border border-nd-accent px-2.5 py-0.5 rounded-full">
                {store.config.deliveryFeeLabel || 'As low as ₹20'}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {[
                'As low as ₹20',
                '₹20 – ₹50 (per order)',
                'Starts at ₹20',
              ].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  disabled={saving}
                  onClick={() => handleSetFeeLabel(preset)}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-bold border transition cursor-pointer ${
                    (store.config.deliveryFeeLabel || 'As low as ₹20') === preset
                      ? 'bg-nd-primary text-nd-primary-fg border-nd-primary'
                      : 'bg-nd-surface text-nd-text-muted border-nd-border hover:text-nd-text'
                  }`}
                >
                  {preset}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2">
              <input
                type="text"
                value={feeLabelInput}
                onChange={(e) => setFeeLabelInput(e.target.value)}
                placeholder="e.g. As low as ₹20"
                className="flex-1 rounded-xl bg-white border border-nd-border px-3 py-2 text-xs text-nd-text focus:outline-none focus:border-nd-primary"
              />
              <button
                type="button"
                disabled={saving}
                onClick={() => handleSetFeeLabel(feeLabelInput)}
                className="px-3.5 py-2 rounded-xl bg-nd-primary hover:bg-nd-primary-hover text-nd-primary-fg text-xs font-bold cursor-pointer"
              >
                Update
              </button>
            </div>
            <p className="text-[11px] text-nd-text-muted">
              No delivery fee is added on the website — students see this note and you confirm the exact fee per order on WhatsApp.
            </p>
          </div>
        </section>

        {/* Tab Navigation */}
        <div className="flex flex-wrap items-center gap-2 border-b border-nd-border pb-3">
          <button
            type="button"
            onClick={() => setActiveTab('shops')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold border transition cursor-pointer ${
              activeTab === 'shops'
                ? 'bg-nd-primary text-nd-primary-fg border-nd-primary'
                : 'bg-nd-muted text-nd-text-muted border-nd-border hover:text-nd-text'
            }`}
          >
            <Store className="w-4 h-4" />
            <span>Shops & Menus ({store.shops.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('orders')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold border transition cursor-pointer ${
              activeTab === 'orders'
                ? 'bg-nd-primary text-nd-primary-fg border-nd-primary'
                : 'bg-nd-muted text-nd-text-muted border-nd-border hover:text-nd-text'
            }`}
          >
            <Receipt className="w-4 h-4" />
            <span>Order History ({orders.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('reviews')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold border transition cursor-pointer ${
              activeTab === 'reviews'
                ? 'bg-nd-primary text-nd-primary-fg border-nd-primary'
                : 'bg-nd-muted text-nd-text-muted border-nd-border hover:text-nd-text'
            }`}
          >
            <Star className="w-4 h-4" />
            <span>Reviews ({reviews.length})</span>
            {pendingReviews.length > 0 && (
              <span className="px-1.5 py-0.5 rounded-full text-[10px] font-extrabold bg-nd-accent text-nd-accent-fg">
                {pendingReviews.length} pending
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('suggestions')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold border transition cursor-pointer ${
              activeTab === 'suggestions'
                ? 'bg-nd-primary text-nd-primary-fg border-nd-primary'
                : 'bg-nd-muted text-nd-text-muted border-nd-border hover:text-nd-text'
            }`}
          >
            <MessageSquare className="w-4 h-4" />
            <span>Suggestions ({suggestions.length})</span>
            {unreadSuggestionsCount > 0 && (
              <span className="px-1.5 py-0.5 rounded-full text-[10px] font-extrabold bg-nd-accent text-nd-accent-fg">
                {unreadSuggestionsCount} new
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('settings')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold border transition cursor-pointer ${
              activeTab === 'settings'
                ? 'bg-nd-primary text-nd-primary-fg border-nd-primary'
                : 'bg-nd-muted text-nd-text-muted border-nd-border hover:text-nd-text'
            }`}
          >
            <Settings className="w-4 h-4" />
            <span>WhatsApp & App Settings</span>
          </button>
        </div>

        {/* Tab 1: Shops & Menus */}
        {activeTab === 'shops' && (
          <div className="grid grid-cols-1 lg:grid-cols-[380px_1fr] gap-5 items-start">
            {/* Shops Column */}
            <div className="rounded-2xl bg-nd-muted/70 border border-nd-border p-4 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="font-bold text-sm flex items-center gap-2 text-nd-text">
                  <Store className="w-4 h-4 text-nd-primary" />
                  Shops ({store.shops.length})
                </h2>
                <button
                  type="button"
                  onClick={() => {
                    setEditingShopId(null);
                    setShopForm(EMPTY_SHOP_FORM);
                    setShowShopForm((v) => !v);
                  }}
                  className="inline-flex items-center gap-1 rounded-xl bg-nd-primary hover:bg-nd-primary-hover text-nd-primary-fg font-bold px-3 py-1.5 text-xs transition cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add Shop
                </button>
              </div>

              {/* Add/Edit Shop Form */}
              {showShopForm && (
                <form
                  onSubmit={handleSaveShop}
                  className="rounded-xl bg-nd-surface border border-nd-border p-3.5 space-y-2.5"
                >
                  <p className="text-xs font-extrabold text-nd-primary">
                    {editingShopId ? 'Edit Shop' : 'New Shop'}
                  </p>
                  <input
                    type="text"
                    value={shopForm.name}
                    onChange={(e) =>
                      setShopForm({ ...shopForm, name: e.target.value })
                    }
                    placeholder="Shop Name (e.g. Gokalpur Maggi Point)"
                    className="w-full rounded-lg bg-white border border-nd-border px-3 py-2 text-xs text-nd-text focus:outline-none focus:border-nd-primary"
                    required
                  />
                  <input
                    type="text"
                    value={shopForm.location}
                    onChange={(e) =>
                      setShopForm({ ...shopForm, location: e.target.value })
                    }
                    placeholder="Location (e.g. Gokalpur / Mastana Chowk)"
                    className="w-full rounded-lg bg-white border border-nd-border px-3 py-2 text-xs text-nd-text focus:outline-none focus:border-nd-primary"
                    required
                  />
                  <input
                    type="text"
                    value={shopForm.category}
                    onChange={(e) =>
                      setShopForm({ ...shopForm, category: e.target.value })
                    }
                    placeholder="Category (e.g. Maggi, Chai, Momos)"
                    className="w-full rounded-lg bg-white border border-nd-border px-3 py-2 text-xs text-nd-text focus:outline-none focus:border-nd-primary"
                  />
                  <input
                    type="text"
                    value={shopForm.description}
                    onChange={(e) =>
                      setShopForm({ ...shopForm, description: e.target.value })
                    }
                    placeholder="Short description (optional)"
                    className="w-full rounded-lg bg-white border border-nd-border px-3 py-2 text-xs text-nd-text focus:outline-none focus:border-nd-primary"
                  />
                  <label className="flex items-center gap-2 text-xs text-nd-text-muted cursor-pointer font-medium">
                    <input
                      type="checkbox"
                      checked={shopForm.isActive}
                      onChange={(e) =>
                        setShopForm({ ...shopForm, isActive: e.target.checked })
                      }
                      className="accent-nd-primary"
                    />
                    Deliveries ON for this shop
                  </label>

                  <div className="rounded-lg bg-nd-muted/60 border border-nd-border p-2.5 space-y-2">
                    <label className="flex items-center gap-2 text-xs text-nd-text cursor-pointer font-semibold">
                      <input
                        type="checkbox"
                        checked={Boolean(shopForm.autoCloseEnabled)}
                        onChange={(e) =>
                          setShopForm({
                            ...shopForm,
                            autoCloseEnabled: e.target.checked,
                          })
                        }
                        className="accent-nd-primary"
                      />
                      Auto turnoff outside shop hours (IST)
                    </label>
                    {shopForm.autoCloseEnabled && (
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <span className="block text-[10px] font-semibold text-nd-text-muted mb-0.5">
                            Opens (IST)
                          </span>
                          <input
                            type="time"
                            value={shopForm.openTime || '20:30'}
                            onChange={(e) =>
                              setShopForm({
                                ...shopForm,
                                openTime: e.target.value,
                              })
                            }
                            className="w-full rounded border border-nd-border bg-white px-2 py-1 text-xs text-nd-text"
                          />
                        </div>
                        <div>
                          <span className="block text-[10px] font-semibold text-nd-text-muted mb-0.5">
                            Auto-Off (IST)
                          </span>
                          <input
                            type="time"
                            value={shopForm.closeTime || '23:30'}
                            onChange={(e) =>
                              setShopForm({
                                ...shopForm,
                                closeTime: e.target.value,
                              })
                            }
                            className="w-full rounded border border-nd-border bg-white px-2 py-1 text-xs text-nd-text"
                          />
                        </div>
                      </div>
                    )}
                  </div>
                  <div className="flex gap-2 pt-1">
                    <button
                      type="submit"
                      disabled={saving}
                      className="flex-1 rounded-lg bg-nd-primary text-nd-primary-fg font-bold py-2 text-xs cursor-pointer"
                    >
                      {editingShopId ? 'Update Shop' : 'Create Shop'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShowShopForm(false);
                        setEditingShopId(null);
                      }}
                      className="px-3 rounded-lg bg-nd-muted border border-nd-border text-xs text-nd-text-muted cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                </form>
              )}

              {/* Shop List */}
              {store.shops.length === 0 ? (
                <p className="text-xs text-nd-text-muted text-center py-6">
                  No shops added yet. Click <strong>+ Add Shop</strong> to add your first restaurant.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {store.shops.map((shop) => {
                    const isSelected = shop.id === selectedShopId;
                    const count = store.menuItems.filter(
                      (m) => m.shopId === shop.id
                    ).length;

                    return (
                      <div
                        key={shop.id}
                        onClick={() => setSelectedShopId(shop.id)}
                        className={`rounded-xl border p-3 transition cursor-pointer space-y-2.5 ${
                          isSelected
                            ? 'bg-nd-surface border-nd-primary shadow-sm'
                            : 'bg-nd-surface/65 border-nd-border hover:border-nd-primary/50'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="font-bold text-sm text-nd-text truncate">
                              {shop.name}
                            </p>
                            <p className="text-[11px] text-nd-text-muted flex items-center gap-1 truncate">
                              <MapPin className="w-3 h-3 text-nd-primary shrink-0" />
                              {shop.location} · {count} items
                            </p>
                            {shop.autoCloseEnabled && (
                              <p className="text-[10px] font-bold text-nd-primary flex items-center gap-1 mt-0.5">
                                <Clock className="w-3 h-3 shrink-0" />
                                Auto-off {formatTime12h(shop.closeTime || '23:30')} ({formatTime12h(shop.openTime || '20:30')} – {formatTime12h(shop.closeTime || '23:30')})
                              </p>
                            )}
                          </div>

                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleToggleShop(shop);
                            }}
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border shrink-0 transition cursor-pointer ${
                              shop.isActive
                                ? 'bg-emerald-100 text-emerald-800 border-emerald-300 hover:bg-emerald-200'
                                : 'bg-rose-100 text-rose-800 border-rose-300 hover:bg-rose-200'
                            }`}
                          >
                            {shop.isActive ? 'ON' : 'OFF'}
                          </button>
                        </div>

                        <div className="flex items-center justify-end gap-2 pt-1 border-t border-nd-border/60">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setEditingShopId(shop.id);
                              setShopForm({
                                name: shop.name,
                                location: shop.location,
                                category: shop.category || '',
                                description: shop.description || '',
                                isActive: shop.isActive,
                                autoCloseEnabled: Boolean(shop.autoCloseEnabled),
                                openTime: shop.openTime || '20:30',
                                closeTime: shop.closeTime || '23:30',
                              });
                              setShowShopForm(true);
                            }}
                            className="text-[11px] text-nd-text-muted hover:text-nd-text flex items-center gap-1 px-2 py-1 rounded hover:bg-nd-muted cursor-pointer font-medium"
                          >
                            <Edit3 className="w-3 h-3" />
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleDeleteShop(shop);
                            }}
                            className="text-[11px] text-nd-text-muted hover:text-nd-primary flex items-center gap-1 px-2 py-1 rounded hover:bg-nd-muted cursor-pointer font-medium"
                          >
                            <Trash2 className="w-3 h-3" />
                            Delete
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Menu Items Column */}
            <div className="rounded-2xl bg-nd-muted/45 border border-nd-border p-4 sm:p-5 space-y-4">
              {!selectedShop ? (
                <div className="py-12 text-center space-y-2">
                  <UtensilsCrossed className="w-7 h-7 text-nd-text-muted mx-auto" />
                  <p className="text-sm font-bold text-nd-text">
                    Select or create a shop
                  </p>
                  <p className="text-xs text-nd-text-muted">
                    Add a shop first, then build its menu items here.
                  </p>
                </div>
              ) : (
                <>
                  <div className="space-y-3 border-b border-nd-border pb-3">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <h2 className="font-extrabold text-base text-nd-text">
                          {selectedShop.name} — Menu
                        </h2>
                        <p className="text-xs text-nd-text-muted">
                          {selectedShop.location} ·{' '}
                          {(() => {
                            const s = getEffectiveShopStatus(
                              selectedShop,
                              deliveryStatus,
                              now
                            );
                            return s.adminScheduleText || s.reason;
                          })()}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingItemId(null);
                          setItemForm(getRememberedItemDefaults());
                          setShowItemForm((v) => !v);
                        }}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-nd-primary hover:bg-nd-primary-hover text-nd-primary-fg font-bold px-3.5 py-2 text-xs transition cursor-pointer"
                      >
                        <Plus className="w-4 h-4" />
                        Add Menu Item
                      </button>
                    </div>

                    {/* Quick Per-Shop Auto Turnoff Schedule Controls */}
                    <div className="rounded-xl bg-nd-surface border border-nd-border px-3 py-2.5 flex flex-wrap items-center justify-between gap-2.5">
                      <label className="inline-flex items-center gap-2 text-xs font-bold text-nd-text cursor-pointer">
                        <input
                          type="checkbox"
                          checked={Boolean(selectedShop.autoCloseEnabled)}
                          onChange={async (e) => {
                            try {
                              const next = e.target.checked;
                              await updateShop(selectedShop.id, {
                                autoCloseEnabled: next,
                                openTime: selectedShop.openTime || '20:30',
                                closeTime: selectedShop.closeTime || '23:30',
                              });
                              showToast(
                                next
                                  ? `Auto turnoff ON (${formatTime12h(selectedShop.closeTime || '23:30')} IST)`
                                  : 'Auto turnoff disabled'
                              );
                            } catch (err) {
                              setSyncError(err?.message || 'Failed to update schedule.');
                            }
                          }}
                          className="accent-nd-primary"
                        />
                        <Clock className="w-3.5 h-3.5 text-nd-primary" />
                        <span>Auto Turnoff (IST)</span>
                      </label>

                      <div className="flex flex-wrap items-center gap-2">
                        <div className="flex items-center gap-1 text-[11px] text-nd-text-muted">
                          <span>Open:</span>
                          <input
                            type="time"
                            value={selectedShop.openTime || '20:30'}
                            onChange={async (e) => {
                              try {
                                await updateShop(selectedShop.id, {
                                  autoCloseEnabled: true,
                                  openTime: e.target.value,
                                  closeTime: selectedShop.closeTime || '23:30',
                                });
                                showToast('Opening time saved');
                              } catch (err) {
                                setSyncError(err?.message || 'Failed to save open time.');
                              }
                            }}
                            className="rounded border border-nd-border bg-white px-2 py-1 text-[11px] font-semibold text-nd-text"
                          />
                        </div>
                        <div className="flex items-center gap-1 text-[11px] text-nd-text-muted">
                          <span>Auto-Off:</span>
                          <input
                            type="time"
                            value={selectedShop.closeTime || '23:30'}
                            onChange={async (e) => {
                              try {
                                await updateShop(selectedShop.id, {
                                  autoCloseEnabled: true,
                                  openTime: selectedShop.openTime || '20:30',
                                  closeTime: e.target.value,
                                });
                                showToast(`Auto-off set to ${formatTime12h(e.target.value)}`);
                              } catch (err) {
                                setSyncError(err?.message || 'Failed to save close time.');
                              }
                            }}
                            className="rounded border border-nd-border bg-white px-2 py-1 text-[11px] font-semibold text-nd-text"
                          />
                        </div>
                        {[
                          { label: '11 PM', val: '23:00' },
                          { label: '11:30 PM', val: '23:30' },
                          { label: '12 AM', val: '00:00' },
                          { label: '1 AM', val: '01:00' },
                        ].map((preset) => (
                          <button
                            key={preset.val}
                            type="button"
                            onClick={async () => {
                              try {
                                await updateShop(selectedShop.id, {
                                  autoCloseEnabled: true,
                                  openTime: selectedShop.openTime || '20:30',
                                  closeTime: preset.val,
                                });
                                showToast(`${selectedShop.name} auto-off: ${preset.label}`);
                              } catch (err) {
                                setSyncError(err?.message || 'Failed to set preset.');
                              }
                            }}
                            className={`px-2 py-1 rounded-md text-[10px] font-bold border transition cursor-pointer ${
                              selectedShop.autoCloseEnabled &&
                              (selectedShop.closeTime || '23:30') === preset.val
                                ? 'bg-nd-primary text-nd-primary-fg border-nd-primary'
                                : 'bg-nd-muted text-nd-text-muted border-nd-border hover:text-nd-text'
                            }`}
                          >
                            {preset.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Add/Edit Item Form */}
                  {showItemForm && (
                    <form
                      onSubmit={handleSaveItem}
                      className="rounded-xl bg-nd-surface border border-nd-border p-4 space-y-3"
                    >
                      <p className="text-xs font-extrabold text-nd-primary">
                        {editingItemId
                          ? 'Edit Menu Item'
                          : `Add Item to ${selectedShop.name}`}
                      </p>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <input
                          type="text"
                          value={itemForm.name}
                          onChange={(e) =>
                            setItemForm({ ...itemForm, name: e.target.value })
                          }
                          placeholder="Item Name (e.g. Paneer Sizzler)"
                          className="rounded-lg bg-white border border-nd-border px-3 py-2 text-xs text-nd-text focus:outline-none focus:border-nd-primary"
                          required
                        />
                        <input
                          type="text"
                          value={itemForm.price}
                          onChange={(e) =>
                            setItemForm({ ...itemForm, price: e.target.value })
                          }
                          placeholder="Price in ₹ (e.g. 60 or 60/100)"
                          className="rounded-lg bg-white border border-nd-border px-3 py-2 text-xs text-nd-text focus:outline-none focus:border-nd-primary"
                          required
                        />
                        <input
                          type="text"
                          value={itemForm.category}
                          onChange={(e) => {
                            const val = e.target.value;
                            if (!editingItemId) {
                              rememberItemGenre(val, itemForm.vegType);
                            }
                            setItemForm({
                              ...itemForm,
                              category: val,
                            });
                          }}
                          placeholder="Section (e.g. Snacks, Sizzlers, Starters)"
                          className="rounded-lg bg-white border border-nd-border px-3 py-2 text-xs text-nd-text focus:outline-none focus:border-nd-primary"
                          required
                        />
                        <select
                          value={itemForm.vegType}
                          onChange={(e) => {
                            const val = e.target.value;
                            if (!editingItemId) {
                              rememberItemGenre(itemForm.category, val);
                            }
                            setItemForm({
                              ...itemForm,
                              vegType: val,
                            });
                          }}
                          className="rounded-lg bg-white border border-nd-border px-3 py-2 text-xs text-nd-text focus:outline-none focus:border-nd-primary"
                        >
                          <option value="veg">Veg</option>
                          <option value="egg">Egg</option>
                          <option value="non-veg">Non-Veg</option>
                        </select>
                      </div>

                      {/* Quick Section Picker Chips */}
                      <div className="space-y-1.5">
                        <p className="text-[11px] font-semibold text-nd-text-muted">
                          Quick Section Picker (or type your own above):
                        </p>
                        <div className="flex flex-wrap gap-1.5">
                          {Array.from(
                            new Set([
                              ...selectedShopItems
                                .map((m) => m.category)
                                .filter(Boolean),
                              ...DEFAULT_SECTIONS,
                            ])
                          ).map((sec) => (
                            <button
                              key={sec}
                              type="button"
                              onClick={() => {
                                if (!editingItemId) {
                                  rememberItemGenre(sec, itemForm.vegType);
                                }
                                setItemForm({ ...itemForm, category: sec });
                              }}
                              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition cursor-pointer ${
                                itemForm.category === sec
                                  ? 'bg-nd-primary text-nd-primary-fg border-nd-primary'
                                  : 'bg-nd-muted/70 text-nd-text-muted border-nd-border hover:text-nd-text'
                              }`}
                            >
                              {sec}
                            </button>
                          ))}
                        </div>
                      </div>

                      {itemForm.price.includes('/') && (
                        <div className="rounded-lg bg-nd-muted/60 border border-nd-border p-2.5 space-y-1.5">
                          <label className="block text-[11px] font-semibold text-nd-text-muted">
                            Option Labels (optional — defaults to Half / Full or Small / Medium / Large):
                          </label>
                          <input
                            type="text"
                            value={itemForm.variantLabels}
                            onChange={(e) =>
                              setItemForm({
                                ...itemForm,
                                variantLabels: e.target.value,
                              })
                            }
                            placeholder="e.g. Half / Full or 6 pcs / 12 pcs"
                            className="w-full rounded-lg bg-white border border-nd-border px-3 py-1.5 text-xs text-nd-text focus:outline-none focus:border-nd-primary"
                          />
                          {(() => {
                            const preview = parsePriceInput(
                              itemForm.price,
                              itemForm.variantLabels
                            );
                            return preview.valid && preview.variants.length > 1 ? (
                              <p className="text-[11px] text-nd-primary font-bold">
                                Preview:{' '}
                                {preview.variants
                                  .map((v) => `${v.label}: ₹${v.price}`)
                                  .join(' · ')}
                              </p>
                            ) : !preview.valid ? (
                              <p className="text-[11px] text-rose-700 font-medium">
                                {preview.error}
                              </p>
                            ) : null;
                          })()}
                        </div>
                      )}

                      <input
                        type="text"
                        value={itemForm.description}
                        onChange={(e) =>
                          setItemForm({
                            ...itemForm,
                            description: e.target.value,
                          })
                        }
                        placeholder="Short description (optional)"
                        className="w-full rounded-lg bg-white border border-nd-border px-3 py-2 text-xs text-nd-text focus:outline-none focus:border-nd-primary"
                      />

                      <label className="flex items-center gap-2 text-xs text-nd-text-muted cursor-pointer font-medium">
                        <input
                          type="checkbox"
                          checked={itemForm.isAvailable}
                          onChange={(e) =>
                            setItemForm({
                              ...itemForm,
                              isAvailable: e.target.checked,
                            })
                          }
                          className="accent-nd-primary"
                        />
                        Item available / in stock
                      </label>

                      <div className="flex gap-2">
                        <button
                          type="submit"
                          disabled={saving}
                          className="rounded-lg bg-nd-primary text-nd-primary-fg font-bold px-4 py-2 text-xs cursor-pointer"
                        >
                          {editingItemId ? 'Update Item' : 'Save Item'}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setShowItemForm(false);
                            setEditingItemId(null);
                          }}
                          className="rounded-lg bg-nd-muted border border-nd-border px-4 py-2 text-xs text-nd-text-muted cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    </form>
                  )}

                  {/* Menu Item List Grouped by Section */}
                  {selectedShopItems.length === 0 ? (
                    <p className="text-xs text-nd-text-muted text-center py-8">
                      No menu items in {selectedShop.name} yet. Click{' '}
                      <strong>+ Add Menu Item</strong> above.
                    </p>
                  ) : (
                    <div className="space-y-4">
                      {Array.from(
                        selectedShopItems.reduce((acc, item) => {
                          const sec = item.category || 'Menu';
                          if (!acc.has(sec)) acc.set(sec, []);
                          acc.get(sec).push(item);
                          return acc;
                        }, new Map())
                      ).map(([sectionName, sectionItems]) => (
                        <div key={sectionName} className="space-y-2.5">
                          <div className="flex items-center justify-between border-b border-nd-border/70 pb-1.5">
                            <h3 className="text-xs font-extrabold uppercase tracking-wider text-nd-primary">
                              {sectionName} ({sectionItems.length})
                            </h3>
                          </div>
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                            {sectionItems.map((item) => (
                              <div
                                key={item.id}
                                className={`rounded-xl border p-3.5 space-y-2.5 ${
                                  item.isAvailable
                                    ? 'bg-nd-surface border-nd-border'
                                    : 'bg-nd-muted/60 border-nd-border/60 opacity-70'
                                }`}
                              >
                                <div className="flex items-start justify-between gap-2">
                                  <div className="min-w-0">
                                    <div className="flex items-center gap-2">
                                      <VegBadge type={item.vegType} />
                                      <p className="font-bold text-sm text-nd-text truncate">
                                        {item.name}
                                      </p>
                                    </div>
                                    <p className="text-xs text-nd-text-muted mt-0.5">
                                      {item.category} ·{' '}
                                      <span className="font-extrabold text-nd-primary">
                                        {formatItemPrice(item)}
                                      </span>
                                    </p>
                                    {item.description && (
                                      <p className="text-[11px] text-nd-text-muted mt-1 line-clamp-2">
                                        {item.description}
                                      </p>
                                    )}
                                  </div>

                                  <button
                                    type="button"
                                    onClick={() => handleToggleItem(item)}
                                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border shrink-0 cursor-pointer ${
                                      item.isAvailable
                                        ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                                        : 'bg-nd-muted text-nd-text-muted border-nd-border'
                                    }`}
                                  >
                                    {item.isAvailable ? 'In Stock' : 'Out'}
                                  </button>
                                </div>

                                <div className="flex items-center justify-end gap-2 pt-1.5 border-t border-nd-border/60">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingItemId(item.id);
                                      setItemForm({
                                        name: item.name,
                                        price:
                                          item.priceDisplay ||
                                          String(item.price),
                                        variantLabels: getItemVariants(item)
                                          .map((v) => v.label)
                                          .join(' / '),
                                        category: item.category || 'Snacks',
                                        vegType: item.vegType || 'veg',
                                        description: item.description || '',
                                        isAvailable: item.isAvailable,
                                      });
                                      setShowItemForm(true);
                                    }}
                                    className="text-[11px] text-nd-text-muted hover:text-nd-text flex items-center gap-1 px-2 py-1 rounded hover:bg-nd-muted cursor-pointer font-medium"
                                  >
                                    <Edit3 className="w-3 h-3" />
                                    Edit
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteItem(item)}
                                    className="text-[11px] text-nd-text-muted hover:text-nd-primary flex items-center gap-1 px-2 py-1 rounded hover:bg-nd-muted cursor-pointer font-medium"
                                  >
                                    <Trash2 className="w-3 h-3" />
                                    Delete
                                  </button>
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        )}

        {/* Tab 2: Order History & Monthly Totals */}
        {activeTab === 'orders' && (
          <div className="space-y-4">
            {/* Monthly Summary + Month Filter Header */}
            <div className="rounded-2xl bg-nd-muted/75 border border-nd-border p-4 sm:p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-extrabold flex items-center gap-2 text-nd-text">
                    <Receipt className="w-4 h-4 text-nd-primary" />
                    Order History &amp; Monthly Totals
                  </h2>
                  <p className="text-xs text-nd-text-muted mt-0.5">
                    Every website order is logged here with item prices. Edit custom/grocery prices or delivery fee once confirmed on WhatsApp.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="inline-flex items-center gap-1.5 rounded-xl bg-white border border-nd-border px-2.5 py-1.5">
                    <Calendar className="w-3.5 h-3.5 text-nd-primary" />
                    <select
                      value={selectedMonth}
                      onChange={(e) => setSelectedMonth(e.target.value)}
                      className="text-xs font-bold text-nd-text bg-transparent focus:outline-none cursor-pointer"
                    >
                      <option value="all">All Months</option>
                      {availableOrderMonths.map((mk) => (
                        <option key={mk} value={mk}>
                          {formatMonthLabel(mk)}
                        </option>
                      ))}
                    </select>
                  </div>

                  <button
                    type="button"
                    onClick={() => setShowManualOrderForm((v) => !v)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-nd-primary hover:bg-nd-primary-hover text-nd-primary-fg font-bold px-3 py-1.5 text-xs transition cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Manual Order</span>
                  </button>
                </div>
              </div>

              {/* Monthly KPIs */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="rounded-xl bg-white border border-nd-border p-3.5">
                  <p className="text-[11px] font-semibold text-nd-text-muted uppercase tracking-wider">
                    {selectedMonth === 'all'
                      ? 'All-Time Order Price'
                      : `${formatMonthLabel(selectedMonth)} Order Price`}
                  </p>
                  <p className="text-xl font-extrabold text-nd-primary mt-1 flex items-center tabular-nums">
                    <IndianRupee className="w-4 h-4 mr-0.5 shrink-0" />
                    {monthlySummary.totalAmount}
                  </p>
                </div>

                <div className="rounded-xl bg-white border border-nd-border p-3.5">
                  <p className="text-[11px] font-semibold text-nd-text-muted uppercase tracking-wider">
                    Items Price
                  </p>
                  <p className="text-xl font-extrabold text-nd-text mt-1 tabular-nums">
                    ₹{monthlySummary.itemsTotal}
                  </p>
                </div>

                <div className="rounded-xl bg-white border border-nd-border p-3.5">
                  <p className="text-[11px] font-semibold text-nd-text-muted uppercase tracking-wider">
                    Delivery Fees
                  </p>
                  <p className="text-xl font-extrabold text-nd-text mt-1 tabular-nums">
                    ₹{monthlySummary.deliveryFeeTotal}
                  </p>
                </div>

                <div className="rounded-xl bg-white border border-nd-border p-3.5">
                  <p className="text-[11px] font-semibold text-nd-text-muted uppercase tracking-wider">
                    Active Orders
                  </p>
                  <p className="text-xl font-extrabold text-nd-text mt-1 tabular-nums">
                    {monthlySummary.orderCount}
                  </p>
                </div>
              </div>

              {/* Manual Order Entry Form */}
              {showManualOrderForm && (
                <form
                  onSubmit={handleAddManualOrder}
                  className="rounded-xl bg-white border border-nd-border p-4 space-y-3"
                >
                  <p className="text-xs font-extrabold text-nd-primary">
                    Record Manual / WhatsApp Order
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <input
                      type="text"
                      value={manualOrderForm.customerName}
                      onChange={(e) =>
                        setManualOrderForm({
                          ...manualOrderForm,
                          customerName: e.target.value,
                        })
                      }
                      placeholder="Customer Name"
                      className="rounded-lg bg-nd-surface border border-nd-border px-3 py-2 text-xs text-nd-text focus:outline-none focus:border-nd-primary"
                    />
                    <input
                      type="text"
                      value={manualOrderForm.customerPhone}
                      onChange={(e) =>
                        setManualOrderForm({
                          ...manualOrderForm,
                          customerPhone: e.target.value,
                        })
                      }
                      placeholder="Phone (optional)"
                      className="rounded-lg bg-nd-surface border border-nd-border px-3 py-2 text-xs text-nd-text focus:outline-none focus:border-nd-primary"
                    />
                    <input
                      type="text"
                      value={manualOrderForm.customerLocation}
                      onChange={(e) =>
                        setManualOrderForm({
                          ...manualOrderForm,
                          customerLocation: e.target.value,
                        })
                      }
                      placeholder="Location (e.g. Gokalpur)"
                      className="rounded-lg bg-nd-surface border border-nd-border px-3 py-2 text-xs text-nd-text focus:outline-none focus:border-nd-primary"
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-5 gap-2.5">
                    <input
                      type="text"
                      value={manualOrderForm.shopName}
                      onChange={(e) =>
                        setManualOrderForm({
                          ...manualOrderForm,
                          shopName: e.target.value,
                        })
                      }
                      placeholder="Shop / Grocery"
                      className="rounded-lg bg-nd-surface border border-nd-border px-3 py-2 text-xs text-nd-text focus:outline-none focus:border-nd-primary"
                    />
                    <input
                      type="text"
                      value={manualOrderForm.itemName}
                      onChange={(e) =>
                        setManualOrderForm({
                          ...manualOrderForm,
                          itemName: e.target.value,
                        })
                      }
                      placeholder="Item Name *"
                      required
                      className="sm:col-span-2 rounded-lg bg-nd-surface border border-nd-border px-3 py-2 text-xs text-nd-text focus:outline-none focus:border-nd-primary"
                    />
                    <input
                      type="number"
                      min="1"
                      value={manualOrderForm.quantity}
                      onChange={(e) =>
                        setManualOrderForm({
                          ...manualOrderForm,
                          quantity: e.target.value,
                        })
                      }
                      placeholder="Qty"
                      className="rounded-lg bg-nd-surface border border-nd-border px-3 py-2 text-xs text-nd-text focus:outline-none focus:border-nd-primary"
                    />
                    <input
                      type="number"
                      min="0"
                      value={manualOrderForm.unitPrice}
                      onChange={(e) =>
                        setManualOrderForm({
                          ...manualOrderForm,
                          unitPrice: e.target.value,
                        })
                      }
                      placeholder="Unit Price (₹)"
                      required
                      className="rounded-lg bg-nd-surface border border-nd-border px-3 py-2 text-xs text-nd-text focus:outline-none focus:border-nd-primary"
                    />
                  </div>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs font-semibold text-nd-text-muted">
                        Delivery ₹:
                      </span>
                      <input
                        type="number"
                        min="0"
                        value={manualOrderForm.deliveryFee}
                        onChange={(e) =>
                          setManualOrderForm({
                            ...manualOrderForm,
                            deliveryFee: e.target.value,
                          })
                        }
                        className="w-20 rounded-lg bg-nd-surface border border-nd-border px-2.5 py-1.5 text-xs text-nd-text focus:outline-none focus:border-nd-primary"
                      />
                    </div>
                    <select
                      value={manualOrderForm.status}
                      onChange={(e) =>
                        setManualOrderForm({
                          ...manualOrderForm,
                          status: e.target.value,
                        })
                      }
                      className="rounded-lg bg-nd-surface border border-nd-border px-2.5 py-1.5 text-xs font-bold text-nd-text focus:outline-none"
                    >
                      <option value="delivered">Delivered</option>
                      <option value="pending">Pending</option>
                    </select>
                    <button
                      type="submit"
                      disabled={saving}
                      className="rounded-lg bg-nd-primary hover:bg-nd-primary-hover text-nd-primary-fg font-bold px-4 py-1.5 text-xs cursor-pointer"
                    >
                      Save Order
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowManualOrderForm(false)}
                      className="rounded-lg bg-nd-muted border border-nd-border text-nd-text-muted px-3 py-1.5 text-xs cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                </form>
              )}
            </div>

            {/* Order Cards List */}
            {filteredOrders.length === 0 ? (
              <div className="rounded-2xl bg-nd-muted/60 border border-nd-border p-10 text-center space-y-1">
                <p className="text-sm font-bold text-nd-text">
                  No orders in {selectedMonth === 'all' ? 'history' : formatMonthLabel(selectedMonth)}
                </p>
                <p className="text-xs text-nd-text-muted">
                  Orders placed by customers on NightDrop will appear here automatically.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {filteredOrders.map((order) => {
                  const totals = computeOrderTotals(order);
                  const isEditingPrices = editingOrderId === order.id;

                  return (
                    <div
                      key={order.id}
                      className={`rounded-2xl border p-4 space-y-3 ${
                        order.status === 'cancelled'
                          ? 'bg-nd-muted/40 border-nd-border opacity-70'
                          : 'bg-white border-nd-border shadow-xs'
                      }`}
                    >
                      {/* Top Order Bar */}
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-nd-border/70 pb-2.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs font-extrabold text-nd-primary">
                            #{order.orderCode || order.id.slice(0, 6)}
                          </span>
                          <span className="text-xs font-bold text-nd-text">
                            {order.customer?.name || 'Customer'}
                          </span>
                          {order.customer?.phone && (
                            <span className="text-[11px] text-nd-text-muted">
                              · {order.customer.phone}
                            </span>
                          )}
                          <span className="text-[11px] text-nd-text-muted">
                            ·{' '}
                            {order.createdAt
                              ? new Date(order.createdAt).toLocaleString()
                              : ''}
                          </span>
                        </div>

                        <div className="flex items-center gap-2">
                          <select
                            value={order.status || 'pending'}
                            onChange={(e) =>
                              handleOrderStatusChange(order, e.target.value)
                            }
                            className={`rounded-lg border px-2 py-1 text-[11px] font-bold cursor-pointer focus:outline-none ${
                              order.status === 'delivered'
                                ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                                : order.status === 'cancelled'
                                ? 'bg-rose-100 text-rose-800 border-rose-300'
                                : 'bg-nd-accent/35 text-nd-text border-nd-accent'
                            }`}
                          >
                            <option value="pending">Pending</option>
                            <option value="delivered">Delivered</option>
                            <option value="cancelled">Cancelled</option>
                          </select>

                          <button
                            type="button"
                            onClick={() =>
                              isEditingPrices
                                ? setEditingOrderId(null)
                                : handleStartEditOrderPrices(order)
                            }
                            className="inline-flex items-center gap-1 rounded-lg border border-nd-border bg-nd-muted hover:bg-nd-border/60 px-2.5 py-1 text-[11px] font-bold text-nd-text cursor-pointer"
                          >
                            <Edit3 className="w-3 h-3 text-nd-primary" />
                            <span>
                              {isEditingPrices ? 'Cancel' : 'Edit Prices'}
                            </span>
                          </button>

                          <button
                            type="button"
                            onClick={() => handleDeleteOrder(order)}
                            className="p-1.5 rounded-lg text-nd-text-muted hover:text-rose-700 hover:bg-rose-50 cursor-pointer"
                            aria-label="Delete order"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      {/* Address */}
                      {(order.customer?.location || order.customer?.address) && (
                        <p className="text-[11px] text-nd-text-muted">
                          <MapPin className="w-3 h-3 text-nd-primary inline mr-1" />
                          {order.customer?.location}
                          {order.customer?.address
                            ? ` · ${order.customer.address}`
                            : ''}
                          {order.customer?.notes
                            ? ` · Note: ${order.customer.notes}`
                            : ''}
                        </p>
                      )}

                      {/* Items + Prices */}
                      {isEditingPrices ? (
                        <div className="rounded-xl bg-nd-muted/65 border border-nd-border p-3 space-y-3">
                          {orderPriceDraft.groups.map((grp, gIdx) => (
                            <div key={grp.shopId || gIdx} className="space-y-1.5">
                              <p className="text-[11px] font-extrabold text-nd-primary uppercase">
                                {grp.shopName}
                              </p>
                              {grp.items.map((item, iIdx) => (
                                <div
                                  key={item.cartKey || iIdx}
                                  className="flex flex-wrap items-center justify-between gap-2 text-xs bg-white rounded-lg border border-nd-border px-2.5 py-1.5"
                                >
                                  <span className="font-semibold text-nd-text">
                                    {item.name} × {item.quantity}
                                  </span>
                                  <div className="flex items-center gap-1.5">
                                    <span className="text-[11px] text-nd-text-muted">
                                      Unit ₹
                                    </span>
                                    <input
                                      type="number"
                                      min="0"
                                      value={item.unitPriceInput}
                                      onChange={(e) => {
                                        const val = e.target.value;
                                        setOrderPriceDraft((prev) => ({
                                          ...prev,
                                          groups: prev.groups.map((g, gi) =>
                                            gi !== gIdx
                                              ? g
                                              : {
                                                  ...g,
                                                  items: g.items.map((it, ii) =>
                                                    ii !== iIdx
                                                      ? it
                                                      : {
                                                          ...it,
                                                          unitPriceInput: val,
                                                        }
                                                  ),
                                                }
                                          ),
                                        }));
                                      }}
                                      className="w-20 rounded border border-nd-border px-2 py-1 text-xs font-bold text-nd-text focus:outline-none focus:border-nd-primary"
                                    />
                                  </div>
                                </div>
                              ))}
                            </div>
                          ))}

                          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-nd-border">
                            <div className="flex items-center gap-2">
                              <span className="text-xs font-semibold text-nd-text-muted">
                                Delivery Fee ₹:
                              </span>
                              <input
                                type="number"
                                min="0"
                                value={orderPriceDraft.deliveryFee}
                                onChange={(e) =>
                                  setOrderPriceDraft((prev) => ({
                                    ...prev,
                                    deliveryFee: e.target.value,
                                  }))
                                }
                                className="w-24 rounded-lg bg-white border border-nd-border px-2.5 py-1 text-xs font-bold text-nd-text focus:outline-none focus:border-nd-primary"
                              />
                            </div>
                            <button
                              type="button"
                              disabled={saving}
                              onClick={() => handleSaveOrderPrices(order)}
                              className="inline-flex items-center gap-1.5 rounded-lg bg-nd-primary hover:bg-nd-primary-hover text-nd-primary-fg font-bold px-3.5 py-1.5 text-xs cursor-pointer"
                            >
                              <Save className="w-3.5 h-3.5" />
                              <span>Save Prices</span>
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="space-y-2">
                          {(order.groupedShops || []).map((grp, gIdx) => (
                            <div
                              key={grp.shopId || gIdx}
                              className="rounded-xl bg-nd-muted/45 border border-nd-border/80 px-3 py-2 space-y-1"
                            >
                              <p className="text-[11px] font-extrabold text-nd-primary uppercase">
                                {grp.shopName}
                              </p>
                              {(grp.items || []).map((item, iIdx) => {
                                const qty = Math.max(1, Number(item.quantity) || 1);
                                const unit = Number(item.price) || 0;
                                const line =
                                  unit > 0
                                    ? unit * qty
                                    : Number(item.lineTotal) || 0;
                                return (
                                  <div
                                    key={item.cartKey || iIdx}
                                    className="flex items-center justify-between gap-2 text-xs"
                                  >
                                    <span className="text-nd-text font-medium">
                                      {item.name} × {qty}
                                      {item.note ? ` (${item.note})` : ''}
                                    </span>
                                    <span className="font-bold tabular-nums text-nd-text shrink-0">
                                      {line > 0 ? (
                                        `₹${line}`
                                      ) : (
                                        <span className="text-[11px] font-bold text-amber-700 bg-nd-accent/35 px-1.5 py-0.5 rounded">
                                          Price TBD
                                        </span>
                                      )}
                                    </span>
                                  </div>
                                );
                              })}
                            </div>
                          ))}
                        </div>
                      )}

                      {/* Order Footer Totals */}
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-nd-border/70 text-xs">
                        <span className="text-nd-text-muted">
                          Items: <strong className="text-nd-text">₹{totals.itemsTotal}</strong>
                          {' · '}Delivery:{' '}
                          <strong className="text-nd-text">₹{totals.deliveryFee}</strong>
                          {totals.hasUnpricedItems && (
                            <span className="ml-2 text-amber-700 font-semibold">
                              (click Edit Prices to fill custom/grocery price)
                            </span>
                          )}
                        </span>
                        <span className="text-sm font-extrabold text-nd-primary tabular-nums">
                          Total: ₹{totals.grandTotal}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Tab 3: Private Suggestions Inbox */}
        {activeTab === 'suggestions' && (
          <div className="max-w-3xl rounded-2xl bg-nd-muted/60 border border-nd-border p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-nd-border pb-3">
              <div>
                <h2 className="text-base font-extrabold text-nd-text flex items-center gap-2">
                  <MessageSquare className="w-4 h-4 text-nd-primary" />
                  Customer Suggestions ({suggestions.length})
                </h2>
                <p className="text-xs text-nd-text-muted">
                  Private requests and feedback submitted from the storefront bottom form.
                </p>
              </div>
            </div>

            {suggestions.length === 0 ? (
              <p className="text-xs text-nd-text-muted text-center py-10">
                No suggestions yet. When students submit feedback or shop requests on the storefront, they will appear here privately.
              </p>
            ) : (
              <div className="space-y-3">
                {suggestions.map((sug) => (
                  <div
                    key={sug.id}
                    className={`rounded-xl border p-4 space-y-2.5 transition ${
                      sug.isRead
                        ? 'bg-nd-surface/70 border-nd-border opacity-80'
                        : 'bg-nd-surface border-nd-primary/50 shadow-sm'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-extrabold text-nd-text">
                          {sug.senderName || 'Anonymous'}
                        </span>
                        {!sug.isRead && (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-nd-accent text-nd-accent-fg">
                            NEW
                          </span>
                        )}
                      </div>
                      <span className="text-[11px] text-nd-text-muted">
                        {sug.createdAt
                          ? new Date(sug.createdAt).toLocaleString()
                          : ''}
                      </span>
                    </div>

                    <p className="text-sm text-nd-text whitespace-pre-wrap leading-relaxed">
                      {sug.message}
                    </p>

                    <div className="flex items-center justify-end gap-2 pt-2 border-t border-nd-border/60">
                      <button
                        type="button"
                        onClick={() => handleToggleSuggestionRead(sug)}
                        className="text-[11px] font-bold px-2.5 py-1 rounded-lg border border-nd-border bg-nd-muted hover:bg-nd-border/60 text-nd-text cursor-pointer"
                      >
                        {sug.isRead ? 'Mark Unread' : 'Mark Read'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteSuggestion(sug)}
                        className="text-[11px] font-bold px-2.5 py-1 rounded-lg text-nd-text-muted hover:text-nd-primary hover:bg-nd-muted flex items-center gap-1 cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                        Delete
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Tab 4: Customer Reviews Approval */}
        {activeTab === 'reviews' && (
          <div className="max-w-3xl space-y-5">
            {/* Pending Approval Section */}
            <div className="rounded-2xl bg-nd-muted/70 border border-nd-border p-4 sm:p-5 space-y-4">
              <div className="border-b border-nd-border pb-3">
                <h2 className="text-base font-extrabold text-nd-text flex items-center gap-2">
                  <Star className="w-4 h-4 text-nd-primary" />
                  Pending Review Approvals ({pendingReviews.length})
                </h2>
                <p className="text-xs text-nd-text-muted mt-0.5">
                  New reviews stay hidden from the public site until you approve them here. Only the latest 10 approved reviews show on the storefront.
                </p>
              </div>

              {pendingReviews.length === 0 ? (
                <p className="text-xs text-nd-text-muted text-center py-6">
                  No pending reviews waiting for approval right now.
                </p>
              ) : (
                <div className="space-y-3">
                  {pendingReviews.map((rev) => (
                    <div
                      key={rev.id}
                      className="rounded-xl bg-white border border-nd-accent p-4 space-y-2.5 shadow-sm"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-xs font-extrabold text-nd-text">
                            {rev.name || 'Verified Customer'}
                          </span>
                          <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-nd-accent/40 text-nd-text">
                            {rev.rating || 5}/5 ★
                          </span>
                          {rev.itemOrShop && (
                            <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-nd-muted text-nd-text-muted border border-nd-border/70">
                              {rev.itemOrShop}
                            </span>
                          )}
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-300">
                            Pending
                          </span>
                        </div>
                        <span className="text-[11px] text-nd-text-muted">
                          {rev.createdAt
                            ? new Date(rev.createdAt).toLocaleString()
                            : ''}
                        </span>
                      </div>

                      <p className="text-sm text-nd-text whitespace-pre-wrap leading-relaxed">
                        {rev.comment}
                      </p>

                      <div className="flex items-center justify-end gap-2 pt-2 border-t border-nd-border/60">
                        <button
                          type="button"
                          onClick={() => handleApproveReview(rev)}
                          className="inline-flex items-center gap-1.5 text-xs font-bold px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer transition"
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>Approve &amp; Publish</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteReview(rev)}
                          className="inline-flex items-center gap-1 text-xs font-bold px-3 py-1.5 rounded-lg text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 cursor-pointer transition"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Reject / Delete</span>
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Approved Reviews Section */}
            <div className="rounded-2xl bg-nd-muted/50 border border-nd-border p-4 sm:p-5 space-y-4">
              <div className="border-b border-nd-border pb-3">
                <h2 className="text-sm font-extrabold text-nd-text">
                  Approved Reviews ({approvedReviews.length})
                </h2>
                <p className="text-xs text-nd-text-muted mt-0.5">
                  The 10 most recently approved reviews are displayed on the website.
                </p>
              </div>

              {approvedReviews.length === 0 ? (
                <p className="text-xs text-nd-text-muted text-center py-6">
                  No approved reviews published yet.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {approvedReviews.map((rev, idx) => (
                    <div
                      key={rev.id}
                      className="rounded-xl bg-white border border-nd-border p-3.5 space-y-2"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-xs font-extrabold text-nd-text">
                            {rev.name || 'Verified Customer'}
                          </span>
                          <span className="text-[11px] font-bold text-nd-primary">
                            {rev.rating || 5}/5 ★
                          </span>
                          {rev.itemOrShop && (
                            <span className="text-[11px] text-nd-text-muted">
                              · {rev.itemOrShop}
                            </span>
                          )}
                          {idx < 10 && (
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-300">
                              Live on site
                            </span>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => handleDeleteReview(rev)}
                          className="text-[11px] font-bold px-2.5 py-1 rounded-lg text-nd-text-muted hover:text-rose-700 hover:bg-rose-50 inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                          <span>Remove</span>
                        </button>
                      </div>
                      <p className="text-xs sm:text-sm text-nd-text whitespace-pre-wrap">
                        {rev.comment}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Tab 5: Settings */}
        {activeTab === 'settings' && (
          <form
            onSubmit={handleSaveSettings}
            className="max-w-2xl rounded-2xl bg-nd-muted/70 border border-nd-border p-5 space-y-4"
          >
            <h2 className="text-base font-extrabold flex items-center gap-2 text-nd-text">
              <Settings className="w-4 h-4 text-nd-primary" />
              WhatsApp, Schedule & Security Settings
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-medium text-nd-text-muted mb-1">
                  Brand Name
                </label>
                <input
                  type="text"
                  value={settingsForm.brandName}
                  onChange={(e) =>
                    setSettingsForm({
                      ...settingsForm,
                      brandName: e.target.value,
                    })
                  }
                  className="w-full rounded-xl bg-white border border-nd-border px-3 py-2 text-sm text-nd-text focus:outline-none focus:border-nd-primary"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-nd-text-muted mb-1">
                  Order Receiver WhatsApp Number
                </label>
                <input
                  type="text"
                  value={settingsForm.whatsappNumber}
                  onChange={(e) =>
                    setSettingsForm({
                      ...settingsForm,
                      whatsappNumber: e.target.value,
                    })
                  }
                  placeholder="919131653090"
                  className="w-full rounded-xl bg-white border border-nd-border px-3 py-2 text-sm text-nd-text focus:outline-none focus:border-nd-primary"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-nd-text-muted mb-1">
                  Operating Hours Label
                </label>
                <input
                  type="text"
                  value={settingsForm.operatingHoursLabel}
                  onChange={(e) =>
                    setSettingsForm({
                      ...settingsForm,
                      operatingHoursLabel: e.target.value,
                    })
                  }
                  placeholder="After 8:30 PM"
                  className="w-full rounded-xl bg-white border border-nd-border px-3 py-2 text-sm text-nd-text focus:outline-none focus:border-nd-primary"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs font-medium text-nd-text-muted mb-1">
                    Auto Open (IST)
                  </label>
                  <input
                    type="time"
                    value={settingsForm.scheduleStart}
                    onChange={(e) =>
                      setSettingsForm({
                        ...settingsForm,
                        scheduleStart: e.target.value,
                      })
                    }
                    className="w-full rounded-xl bg-white border border-nd-border px-2.5 py-2 text-sm text-nd-text focus:outline-none focus:border-nd-primary"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-nd-text-muted mb-1">
                    Auto Close (IST)
                  </label>
                  <input
                    type="time"
                    value={settingsForm.scheduleEnd}
                    onChange={(e) =>
                      setSettingsForm({
                        ...settingsForm,
                        scheduleEnd: e.target.value,
                      })
                    }
                    className="w-full rounded-xl bg-white border border-nd-border px-2.5 py-2 text-sm text-nd-text focus:outline-none focus:border-nd-primary"
                  />
                </div>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-nd-text-muted mb-1">
                Closed / Paused Message
              </label>
              <textarea
                rows={2}
                value={settingsForm.closedMessage}
                onChange={(e) =>
                  setSettingsForm({
                    ...settingsForm,
                    closedMessage: e.target.value,
                  })
                }
                className="w-full rounded-xl bg-white border border-nd-border px-3 py-2 text-sm text-nd-text focus:outline-none focus:border-nd-primary resize-none"
              />
            </div>

            <label className="flex items-center gap-2.5 text-xs font-semibold text-nd-text cursor-pointer">
              <input
                type="checkbox"
                checked={settingsForm.allowCustomShopOrders !== false}
                onChange={(e) =>
                  setSettingsForm({
                    ...settingsForm,
                    allowCustomShopOrders: e.target.checked,
                  })
                }
                className="accent-nd-primary w-4 h-4"
              />
              <span>
                Allow Custom Orders from any unlisted shop on the Home Page
              </span>
            </label>

            <div className="pt-3 border-t border-nd-border space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="flex items-center gap-1.5 text-xs font-medium text-nd-text-muted">
                  <KeyRound className="w-3.5 h-3.5 text-nd-primary" />
                  Admin Password (saved in database)
                </label>
                <span
                  className={`text-[11px] font-bold px-2 py-0.5 rounded-full border ${
                    store.config.adminPasswordHash
                      ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                      : 'bg-nd-accent/35 text-nd-text border-nd-accent'
                  }`}
                >
                  {store.config.adminPasswordHash
                    ? 'Saved in database'
                    : 'Using preset default'}
                </span>
              </div>

              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="password"
                  value={settingsForm.newPassword}
                  onChange={(e) =>
                    setSettingsForm({
                      ...settingsForm,
                      newPassword: e.target.value,
                    })
                  }
                  placeholder="Enter new admin password (min 4 chars)"
                  className="flex-1 rounded-xl bg-white border border-nd-border px-3 py-2 text-sm text-nd-text focus:outline-none focus:border-nd-primary"
                />
                <button
                  type="button"
                  disabled={saving || !settingsForm.newPassword.trim()}
                  onClick={handleSaveAdminPassword}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-nd-accent hover:bg-nd-accent-hover disabled:opacity-50 text-nd-accent-fg font-bold px-4 py-2 text-xs whitespace-nowrap transition cursor-pointer"
                >
                  <KeyRound className="w-3.5 h-3.5" />
                  <span>Save New Password</span>
                </button>
              </div>

              {passwordFeedback.text && (
                <p
                  className={`text-xs font-medium rounded-lg px-3 py-2 border ${
                    passwordFeedback.type === 'error'
                      ? 'text-rose-800 bg-rose-100 border-rose-300'
                      : 'text-emerald-900 bg-emerald-100 border-emerald-300'
                  }`}
                >
                  {passwordFeedback.text}
                </p>
              )}
            </div>

            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 rounded-xl bg-nd-primary hover:bg-nd-primary-hover text-nd-primary-fg font-bold px-5 py-2.5 text-sm transition cursor-pointer"
            >
              <Save className="w-4 h-4" />
              <span>Save Settings</span>
            </button>
          </form>
        )}
      </main>

      {/* Toast Feedback */}
      {toast && (
        <div className="fixed bottom-4 right-4 z-50 flex items-center gap-2 rounded-xl bg-emerald-600 text-white font-bold px-4 py-2.5 text-xs shadow-xl">
          <Check className="w-4 h-4" />
          <span>{toast}</span>
        </div>
      )}
    </div>
  );
}
