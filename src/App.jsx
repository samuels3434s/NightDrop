import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronDown,
  Clock,
  Copy,
  ExternalLink,
  FileText,
  History,
  Lightbulb,
  MapPin,
  MessageCircle,
  Minus,
  Moon,
  Plus,
  Search,
  Send,
  ShoppingBag,
  ShoppingBasket,
  Sparkles,
  Star,
  Store,
  Trash2,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import { CartPanel } from './components/CartPanel';
import { VegBadge } from './components/VegBadge';
import {
  createOrder,
  createReview,
  createSuggestion,
  DEFAULT_CONFIG,
  subscribeReviews,
  subscribeStore,
} from './lib/firestoreStore';
import { getOrderMonthKey } from './lib/orderUtils';
import {
  appendOrderHistory,
  clearOrderHistory,
  loadCart,
  loadCustomerProfile,
  loadCustomCart,
  loadOrderHistory,
  saveCart,
  saveCustomerProfile,
  saveCustomCart,
} from './lib/localUserStore';
import {
  formatItemPrice,
  getItemCartCount,
  getItemVariants,
  makeCartKey,
  parseCartKey,
} from './lib/priceUtils';
import { getShopSection, normalizeStoreSection } from './lib/sectionUtils';
import {
  getEffectiveDeliveryStatus,
  getEffectiveShopStatus,
} from './lib/timeUtils';
import {
  buildWhatsAppUrl,
  formatWhatsAppOrderMessage,
  generateOrderCode,
} from './lib/whatsapp';

function readShopIdFromUrl() {
  try {
    const params = new URLSearchParams(window.location.search);
    return params.get('shop') || null;
  } catch {
    return null;
  }
}

function readPageFromUrl() {
  try {
    const params = new URLSearchParams(window.location.search);
    const page = params.get('page');
    return page === 'terms' || page === 'reviews' ? page : null;
  } catch {
    return null;
  }
}

function readSectionFromUrl() {
  try {
    const params = new URLSearchParams(window.location.search);
    return normalizeStoreSection(params.get('section'));
  } catch {
    return 'food';
  }
}

export default function App() {
  const [store, setStore] = useState({
    config: DEFAULT_CONFIG,
    shops: [],
    menuItems: [],
  });
  const [loading, setLoading] = useState(true);
  const [now, setNow] = useState(() => new Date());

  const [cart, setCart] = useState(() => loadCart());
  const [customItems, setCustomItems] = useState(() => loadCustomCart());
  const [customer, setCustomer] = useState(() => loadCustomerProfile());
  const [orderHistory, setOrderHistory] = useState(() => loadOrderHistory());

  // Navigation: null = Home shops directory, string = Dedicated Shop Page
  const [storeSection, setStoreSection] = useState(() => readSectionFromUrl());
  const [activeShopId, setActiveShopId] = useState(() => readShopIdFromUrl());
  const [activePage, setActivePage] = useState(() => readPageFromUrl()); // null | 'terms' | 'reviews'
  const showTerms = activePage === 'terms';
  const showReviews = activePage === 'reviews';
  const [homeSearch, setHomeSearch] = useState('');
  const [shopSearch, setShopSearch] = useState('');
  const [vegFilter, setVegFilter] = useState('all'); // 'all' | 'veg' | 'non-veg' | 'egg'
  const [activeSection, setActiveSection] = useState('all');
  const [expandedSections, setExpandedSections] = useState({});

  // Custom order form state inside dedicated shop page
  const [customName, setCustomName] = useState('');
  const [customQty, setCustomQty] = useState(1);
  const [customNote, setCustomNote] = useState('');
  const [customAddedFlash, setCustomAddedFlash] = useState(false);

  // Custom order from ANY unlisted shop (Home Page - Food)
  const [anyShopName, setAnyShopName] = useState('');
  const [anyShopLocation, setAnyShopLocation] = useState('');
  const [anyItemName, setAnyItemName] = useState('');
  const [anyQty, setAnyQty] = useState(1);
  const [anyNote, setAnyNote] = useState('');
  const [anyAddedFlash, setAnyAddedFlash] = useState(false);

  // Direct Grocery List form state (no specific shop needed)
  const [groceryItemName, setGroceryItemName] = useState('');
  const [groceryQty, setGroceryQty] = useState(1);
  const [groceryNote, setGroceryNote] = useState('');
  const [groceryAddedFlash, setGroceryAddedFlash] = useState(false);

  const [mobileCartOpen, setMobileCartOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [submittedOrder, setSubmittedOrder] = useState(null);
  const [copied, setCopied] = useState(false);

  // Private suggestion box state
  const [suggestionName, setSuggestionName] = useState('');
  const [suggestionText, setSuggestionText] = useState('');
  const [suggestionSending, setSuggestionSending] = useState(false);
  const [suggestionSent, setSuggestionSent] = useState(false);
  const [suggestionError, setSuggestionError] = useState('');

  // Public customer reviews state (latest 10 reviews)
  const [reviews, setReviews] = useState([]);
  const [reviewName, setReviewName] = useState('');
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewItemOrShop, setReviewItemOrShop] = useState('');
  const [reviewComment, setReviewComment] = useState('');
  const [reviewSending, setReviewSending] = useState(false);
  const [reviewSent, setReviewSent] = useState(false);
  const [reviewError, setReviewError] = useState('');

  useEffect(() => {
    const unsub = subscribeStore(
      (data) => {
        setStore(data);
        setLoading(false);
      },
      () => {
        setLoading(false);
      }
    );
    return unsub;
  }, []);

  useEffect(() => {
    const unsub = subscribeReviews((list) => setReviews(list), undefined, 10);
    return unsub;
  }, []);

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 30000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    if (storeSection === 'grocery') {
      root.setAttribute('data-theme', 'grocery');
    } else {
      root.removeAttribute('data-theme');
    }
    return () => root.removeAttribute('data-theme');
  }, [storeSection]);

  useEffect(() => {
    const onPopState = () => {
      setStoreSection(readSectionFromUrl());
      setActiveShopId(readShopIdFromUrl());
      setActivePage(readPageFromUrl());
      setShopSearch('');
      setVegFilter('all');
      setActiveSection('all');
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const openShop = (shopId) => {
    const targetShop = store.shops.find((s) => s.id === shopId);
    const nextSection = targetShop ? getShopSection(targetShop) : storeSection;
    setStoreSection(nextSection);
    setActivePage(null);
    setActiveShopId(shopId);
    setShopSearch('');
    setVegFilter('all');
    setActiveSection('all');
    setExpandedSections({});
    setCustomName('');
    setCustomQty(1);
    setCustomNote('');
    const url = new URL(window.location.href);
    url.searchParams.delete('page');
    url.searchParams.set('shop', shopId);
    if (nextSection === 'grocery') {
      url.searchParams.set('section', 'grocery');
    } else {
      url.searchParams.delete('section');
    }
    window.history.pushState({ shopId, section: nextSection }, '', url.toString());
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openPage = (pageName) => {
    setMobileCartOpen(false);
    setActiveShopId(null);
    setActivePage(pageName);
    const url = new URL(window.location.href);
    url.searchParams.delete('shop');
    url.searchParams.set('page', pageName);
    window.history.pushState({ page: pageName }, '', url.toString());
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openTerms = () => openPage('terms');
  const openReviews = () => openPage('reviews');

  const goHome = () => {
    setActivePage(null);
    setActiveShopId(null);
    setShopSearch('');
    setVegFilter('all');
    setActiveSection('all');
    const url = new URL(window.location.href);
    url.searchParams.delete('shop');
    url.searchParams.delete('page');
    if (storeSection === 'grocery') {
      url.searchParams.set('section', 'grocery');
    } else {
      url.searchParams.delete('section');
    }
    window.history.pushState({ section: storeSection }, '', url.toString());
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const switchSection = (nextRawSection) => {
    const nextSection = normalizeStoreSection(nextRawSection);
    const isLeavingDetail = Boolean(activeShopId) || Boolean(activePage);
    setStoreSection(nextSection);
    setActivePage(null);
    setActiveShopId(null);
    setHomeSearch('');
    setShopSearch('');
    setVegFilter('all');
    setActiveSection('all');
    const url = new URL(window.location.href);
    url.searchParams.delete('shop');
    url.searchParams.delete('page');
    if (nextSection === 'grocery') {
      url.searchParams.set('section', 'grocery');
    } else {
      url.searchParams.delete('section');
    }
    window.history.pushState({ section: nextSection }, '', url.toString());
    if (isLeavingDetail) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleUpdateQty = (itemKey, nextQty) => {
    setCart((prev) => {
      const next = { ...prev };
      if (nextQty <= 0) {
        delete next[itemKey];
      } else {
        next[itemKey] = Math.min(50, nextQty);
      }
      saveCart(next);
      return next;
    });
  };

  const handleUpdateCustomQty = (customId, nextQty) => {
    setCustomItems((prev) => {
      const next =
        nextQty <= 0
          ? prev.filter((c) => c.id !== customId)
          : prev.map((c) =>
              c.id === customId
                ? { ...c, quantity: Math.min(50, nextQty) }
                : c
            );
      saveCustomCart(next);
      return next;
    });
  };

  const handleClearCart = () => {
    setCart({});
    setCustomItems([]);
    saveCart({});
    saveCustomCart([]);
  };

  const handleRemoveUnavailable = (entries) => {
    const menuKeys = entries
      .filter((e) => e.kind === 'menu')
      .map((e) => e.key);
    const customIds = new Set(
      entries.filter((e) => e.kind === 'custom').map((e) => e.key)
    );

    if (menuKeys.length > 0) {
      setCart((prev) => {
        const next = { ...prev };
        for (const k of menuKeys) delete next[k];
        saveCart(next);
        return next;
      });
    }
    if (customIds.size > 0) {
      setCustomItems((prev) => {
        const next = prev.filter((c) => !customIds.has(c.id));
        saveCustomCart(next);
        return next;
      });
    }
  };

  const handleCustomerChange = (nextProfile) => {
    setCustomer(nextProfile);
    saveCustomerProfile(nextProfile);
  };

  const deliveryStatus = useMemo(
    () => getEffectiveDeliveryStatus(store.config, now),
    [store.config, now]
  );

  const deliveryFeeLabel =
    store.config.deliveryFeeLabel || 'As low as ₹20';

  const activeShop = useMemo(
    () => store.shops.find((s) => s.id === activeShopId) || null,
    [store.shops, activeShopId]
  );

  // Sync palette/section automatically when opening a direct shop link (?shop=...)
  useEffect(() => {
    if (!activeShop) return;
    const shopSec = getShopSection(activeShop);
    if (shopSec !== storeSection) {
      setStoreSection(shopSec);
    }
  }, [activeShop, storeSection]);

  const sectionShopCounts = useMemo(() => {
    let food = 0;
    let grocery = 0;
    for (const shop of store.shops) {
      if (getShopSection(shop) === 'grocery') grocery += 1;
      else food += 1;
    }
    return { food, grocery };
  }, [store.shops]);

  // Home page shop cards with item counts, section previews & search matching
  const homeShopCards = useMemo(() => {
    const q = homeSearch.trim().toLowerCase();

    return store.shops
      .filter((shop) => getShopSection(shop) === storeSection)
      .map((shop) => {
        const allShopItems = store.menuItems.filter(
          (m) => m.shopId === shop.id
        );
        const sections = Array.from(
          new Set(allShopItems.map((m) => m.category || 'Menu'))
        );
        const shopMatches =
          !q ||
          shop.name.toLowerCase().includes(q) ||
          shop.location.toLowerCase().includes(q) ||
          shop.category.toLowerCase().includes(q) ||
          shop.description.toLowerCase().includes(q);

        const matchingItems = q
          ? allShopItems.filter(
              (m) =>
                m.name.toLowerCase().includes(q) ||
                m.category.toLowerCase().includes(q) ||
                m.description.toLowerCase().includes(q)
            )
          : allShopItems;

        const menuCartCount = allShopItems.reduce(
          (sum, item) => sum + getItemCartCount(cart, item.id),
          0
        );
        const customCartCount = customItems
          .filter((c) => c.shopId === shop.id)
          .reduce((sum, c) => sum + (c.quantity || 0), 0);

        return {
          ...shop,
          totalItems: allShopItems.length,
          sections,
          matchingItemCount: q && !shopMatches ? matchingItems.length : 0,
          matches: !q || shopMatches || matchingItems.length > 0,
          cartCount: menuCartCount + customCartCount,
        };
      })
      .filter((s) => s.matches);
  }, [store.shops, store.menuItems, storeSection, homeSearch, cart, customItems]);

  // Dedicated Shop Page items & sections
  const activeShopSections = useMemo(() => {
    if (!activeShop) return { allSectionNames: [], groupedSections: [] };

    const allShopItems = store.menuItems.filter(
      (m) => m.shopId === activeShop.id
    );
    const allSectionNames = Array.from(
      new Set(allShopItems.map((m) => m.category || 'Menu'))
    );

    const q = shopSearch.trim().toLowerCase();
    const filtered = allShopItems.filter((item) => {
      if (vegFilter !== 'all' && item.vegType !== vegFilter) return false;
      if (activeSection !== 'all' && (item.category || 'Menu') !== activeSection) {
        return false;
      }
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        (item.category || '').toLowerCase().includes(q) ||
        (item.description || '').toLowerCase().includes(q)
      );
    });

    const groupedMap = new Map();
    for (const item of filtered) {
      const cat = item.category || 'Menu';
      if (!groupedMap.has(cat)) groupedMap.set(cat, []);
      groupedMap.get(cat).push(item);
    }

    return {
      allSectionNames,
      groupedSections: Array.from(groupedMap.entries()),
    };
  }, [activeShop, store.menuItems, shopSearch, vegFilter, activeSection]);

  const activeShopCustomItems = useMemo(() => {
    if (!activeShop) return [];
    return customItems.filter((c) => c.shopId === activeShop.id);
  }, [activeShop, customItems]);

  const groceryCustomItems = useMemo(
    () => customItems.filter((c) => Boolean(c.isGrocery)),
    [customItems]
  );

  const unlistedCustomItems = useMemo(
    () => customItems.filter((c) => !c.shopId && !c.isGrocery),
    [customItems]
  );

  const cartSummary = useMemo(() => {
    const itemMap = new Map(store.menuItems.map((m) => [m.id, m]));
    const shopMap = new Map(store.shops.map((s) => [s.id, s]));
    let totalItems = 0;
    let subtotal = 0;
    let customCount = 0;

    for (const [cartKey, qty] of Object.entries(cart)) {
      if (!qty || qty <= 0) continue;
      totalItems += qty;
      const { itemId, variantIndex } = parseCartKey(cartKey);
      const item = itemMap.get(itemId);
      const shop = item ? shopMap.get(item.shopId) : null;
      const shopStatus = shop
        ? getEffectiveShopStatus(shop, deliveryStatus, now)
        : null;
      if (item && shop && shopStatus?.isOpen && item.isAvailable) {
        const variants = getItemVariants(item);
        const variant =
          variantIndex !== null ? variants[variantIndex] || null : null;
        if (variantIndex !== null && !variant) continue;
        if (variantIndex === null && variants.length > 1) continue;
        subtotal += (variant ? variant.price : item.price) * qty;
      }
    }

    for (const custom of customItems) {
      if (!custom || !custom.quantity || custom.quantity <= 0) continue;
      totalItems += custom.quantity;
      if (!custom.shopId) {
        if (custom.isGrocery || store.config.allowCustomShopOrders !== false) {
          customCount += custom.quantity;
        }
        continue;
      }
      const shop = shopMap.get(custom.shopId);
      if (shop && getEffectiveShopStatus(shop, deliveryStatus, now).isOpen) {
        customCount += custom.quantity;
      }
    }

    return { totalItems, subtotal, customCount };
  }, [
    cart,
    customItems,
    store.menuItems,
    store.shops,
    store.config.allowCustomShopOrders,
    deliveryStatus,
    now,
  ]);

  const handleAddGroceryItem = (e) => {
    e.preventDefault();
    if (!deliveryStatus.isOpen) return;
    const cleanItem = groceryItemName.trim();
    if (cleanItem.length < 2) return;

    const newEntry = {
      id: `groc_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      shopId: null,
      isGrocery: true,
      customShopName: 'Grocery & Essentials',
      customShopLocation: 'Sourced from open nearby stores',
      name: cleanItem,
      quantity: Math.max(1, Math.min(50, Math.round(Number(groceryQty) || 1))),
      note: groceryNote.trim(),
    };

    setCustomItems((prev) => {
      const next = [...prev, newEntry];
      saveCustomCart(next);
      return next;
    });

    setGroceryItemName('');
    setGroceryQty(1);
    setGroceryNote('');
    setGroceryAddedFlash(true);
    setTimeout(() => setGroceryAddedFlash(false), 2000);
  };

  const handleAddAnyShopCustomItem = (e) => {
    e.preventDefault();
    if (
      !deliveryStatus.isOpen ||
      store.config.allowCustomShopOrders === false
    ) {
      return;
    }
    const cleanShop = anyShopName.trim();
    const cleanItem = anyItemName.trim();
    if (cleanShop.length < 2 || cleanItem.length < 2) return;

    const newEntry = {
      id: `cust_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      shopId: null,
      customShopName: cleanShop,
      customShopLocation:
        anyShopLocation.trim() || 'Gokalpur – Mastana Chowk',
      name: cleanItem,
      quantity: Math.max(1, Math.min(50, Math.round(Number(anyQty) || 1))),
      note: anyNote.trim(),
    };

    setCustomItems((prev) => {
      const next = [...prev, newEntry];
      saveCustomCart(next);
      return next;
    });

    setAnyItemName('');
    setAnyQty(1);
    setAnyNote('');
    setAnyAddedFlash(true);
    setTimeout(() => setAnyAddedFlash(false), 2000);
  };

  const handleAddCustomItem = (e) => {
    e.preventDefault();
    if (!activeShop) return;
    if (!getEffectiveShopStatus(activeShop, deliveryStatus, now).isOpen) return;
    const cleanName = customName.trim();
    if (cleanName.length < 2) return;

    const newEntry = {
      id: `cust_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      shopId: activeShop.id,
      name: cleanName,
      quantity: Math.max(1, Math.min(50, Math.round(Number(customQty) || 1))),
      note: customNote.trim(),
    };

    setCustomItems((prev) => {
      const next = [...prev, newEntry];
      saveCustomCart(next);
      return next;
    });

    setCustomName('');
    setCustomQty(1);
    setCustomNote('');
    setCustomAddedFlash(true);
    setTimeout(() => setCustomAddedFlash(false), 2000);
  };

  const handleSubmitOrder = ({
    groupedShops,
    subtotal,
    hasCustomItems,
    deliveryFeeLabel: feeLabel,
    customer: cleanCustomer,
  }) => {
    const orderCode = generateOrderCode();
    const message = formatWhatsAppOrderMessage({
      brandName: store.config.brandName,
      orderCode,
      customer: cleanCustomer,
      groupedShops,
      subtotal,
      hasCustomItems,
      deliveryFeeLabel: feeLabel,
    });
    const whatsappUrl = buildWhatsAppUrl(store.config.whatsappNumber, message);

    const createdAt = new Date().toISOString();
    const record = {
      orderCode,
      createdAt,
      monthKey: getOrderMonthKey(createdAt),
      customer: cleanCustomer,
      groupedShops,
      subtotal,
      hasCustomItems,
      deliveryFeeLabel: feeLabel,
      whatsappMessage: message,
      whatsappUrl,
    };

    const nextHistory = appendOrderHistory(record);
    setOrderHistory(nextHistory);
    setSubmittedOrder(record);
    setMobileCartOpen(false);
    setCart({});
    setCustomItems([]);
    saveCart({});
    saveCustomCart([]);

    createOrder(record).catch(() => {
      // Non-blocking: WhatsApp checkout still opens immediately
    });

    window.open(whatsappUrl, '_blank', 'noopener,noreferrer');
  };

  const handleCopyMessage = async (text) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard blocked
    }
  };

  const handleSubmitSuggestion = async (e) => {
    e.preventDefault();
    setSuggestionError('');
    if (!suggestionText.trim()) {
      setSuggestionError('Please enter your suggestion first.');
      return;
    }
    setSuggestionSending(true);
    try {
      await createSuggestion({
        message: suggestionText,
        senderName: suggestionName,
      });
      setSuggestionText('');
      setSuggestionName('');
      setSuggestionSent(true);
    } catch (err) {
      setSuggestionError(
        err?.message || 'Could not send suggestion right now. Please try again.'
      );
    } finally {
      setSuggestionSending(false);
    }
  };

  const handleSubmitReview = async (e) => {
    e.preventDefault();
    setReviewError('');
    if (reviewComment.trim().length < 3) {
      setReviewError('Please write a short review first.');
      return;
    }
    setReviewSending(true);
    try {
      await createReview({
        name: reviewName,
        rating: reviewRating,
        itemOrShop: reviewItemOrShop,
        comment: reviewComment,
      });
      setReviewComment('');
      setReviewItemOrShop('');
      setReviewName('');
      setReviewRating(5);
      setReviewSent(true);
    } catch (err) {
      setReviewError(
        err?.message || 'Could not post review right now. Please try again.'
      );
    } finally {
      setReviewSending(false);
    }
  };

  return (
    <div className="min-h-screen bg-nd-surface text-nd-text flex flex-col">
      {/* Top Navbar */}
      <header className="sticky top-0 z-30 border-b border-nd-border bg-nd-surface/95 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-4 py-3 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={goHome}
            className="flex items-center gap-3 min-w-0 text-left cursor-pointer"
          >
            <div className="w-10 h-10 rounded-xl bg-nd-primary text-nd-primary-fg flex items-center justify-center shrink-0 shadow-md shadow-nd-primary/20">
              <Moon className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-lg sm:text-xl font-extrabold tracking-tight truncate text-nd-text">
                  {store.config.brandName || 'NightDrop'}
                </h1>
                <span
                  className={`inline-flex items-center gap-1.5 text-[11px] font-bold px-2.5 py-0.5 rounded-full border ${
                    deliveryStatus.isOpen
                      ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                      : 'bg-rose-100 text-rose-800 border-rose-300'
                  }`}
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      deliveryStatus.isOpen
                        ? 'bg-emerald-600 animate-pulse'
                        : 'bg-rose-600'
                    }`}
                  />
                  {deliveryStatus.isOpen ? 'Deliveries Open' : 'Paused'}
                </span>
              </div>
              <p className="text-xs text-nd-text-muted truncate flex items-center gap-1.5">
                <MapPin className="w-3 h-3 text-nd-primary shrink-0" />
                <span>Gokalpur ↔ Mastana Chowk</span>
                <span className="hidden sm:inline">·</span>
                <span className="hidden sm:inline">
                  {store.config.operatingHoursLabel || 'After 8:30 PM'}
                </span>
              </p>
            </div>
          </button>

          <div className="flex items-center gap-2 shrink-0">
            <div className="hidden md:flex items-center gap-1.5 text-xs bg-nd-accent/30 border border-nd-accent text-nd-text font-semibold rounded-xl px-3 py-1.5">
              <Clock className="w-3.5 h-3.5 text-nd-primary" />
              <span>Delivery: {deliveryFeeLabel}</span>
            </div>
            <button
              type="button"
              onClick={openReviews}
              className={`flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold transition cursor-pointer ${
                showReviews
                  ? 'bg-nd-primary text-nd-primary-fg border-nd-primary'
                  : 'bg-nd-muted hover:bg-nd-border/60 border-nd-border text-nd-text'
              }`}
            >
              <Star
                className={`w-4 h-4 ${
                  showReviews ? 'text-nd-primary-fg fill-current' : 'text-nd-primary'
                }`}
              />
              <span className="hidden sm:inline">Reviews</span>
              {reviews.length > 0 && (
                <span
                  className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full ${
                    showReviews
                      ? 'bg-white/20 text-nd-primary-fg'
                      : 'bg-nd-accent text-nd-accent-fg'
                  }`}
                >
                  {reviews.length}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setHistoryOpen(true)}
              className="flex items-center gap-1.5 rounded-xl bg-nd-muted hover:bg-nd-border/60 border border-nd-border px-3 py-2 text-xs font-bold text-nd-text transition cursor-pointer"
            >
              <History className="w-4 h-4 text-nd-primary" />
              <span className="hidden sm:inline">My Orders</span>
              {orderHistory.length > 0 && (
                <span className="bg-nd-primary text-nd-primary-fg text-[10px] font-bold px-1.5 py-0.5 rounded-full">
                  {orderHistory.length}
                </span>
              )}
            </button>
          </div>
        </div>

        {/* Top Food / Grocery Switcher */}
        <div className="border-t border-nd-border/70 bg-nd-surface/90">
          <div className="max-w-7xl mx-auto px-4 py-2 flex items-center justify-between gap-3">
            <div
              role="tablist"
              aria-label="Store category"
              className="inline-flex items-center rounded-xl bg-nd-muted border border-nd-border p-1 gap-1 w-full sm:w-auto"
            >
              {[
                {
                  id: 'food',
                  label: 'Food',
                  icon: UtensilsCrossed,
                },
                {
                  id: 'grocery',
                  label: 'Grocery',
                  icon: ShoppingBasket,
                },
              ].map((tab) => {
                const Icon = tab.icon;
                const isActive = storeSection === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => switchSection(tab.id)}
                    className={`flex-1 sm:flex-initial inline-flex items-center justify-center gap-2 rounded-lg px-4 py-1.5 text-xs sm:text-sm font-extrabold transition cursor-pointer ${
                      isActive
                        ? 'bg-nd-primary text-nd-primary-fg shadow-sm'
                        : 'text-nd-text-muted hover:text-nd-text'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>

            <p className="hidden md:block text-xs font-medium text-nd-text-muted">
              {storeSection === 'grocery'
                ? 'Add any grocery items — delivered if available nearby'
                : 'Hot food, rolls, momos, dosa & late-night cravings'}
            </p>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 py-5 pb-28 lg:pb-8">
        {/* Mobile delivery range pill */}
        <div className="md:hidden mb-4 flex items-center justify-between gap-2 rounded-xl bg-nd-accent/25 border border-nd-accent/70 px-3.5 py-2 text-xs font-semibold text-nd-text">
          <span className="flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5 text-nd-primary" />
            {store.config.operatingHoursLabel || 'After 8:30 PM'}
          </span>
          <span className="text-nd-primary font-bold">
            Delivery: {deliveryFeeLabel}
          </span>
        </div>

        {/* Status Banner */}
        {!deliveryStatus.isOpen && (
          <div className="mb-5 rounded-2xl bg-rose-100 border border-rose-300 p-4 flex items-start gap-3">
            <Clock className="w-5 h-5 text-rose-700 shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-bold text-rose-900">
                Deliveries are currently closed
              </p>
              <p className="text-xs text-rose-800 mt-0.5">
                {deliveryStatus.reason}
              </p>
            </div>
          </div>
        )}

        {/* Either Dedicated Reviews Page, T&C Page OR 2-column Storefront + Cart */}
        {showReviews ? (
          <section className="max-w-3xl mx-auto space-y-5">
            <button
              type="button"
              onClick={goHome}
              className="inline-flex items-center gap-1.5 rounded-xl bg-nd-muted hover:bg-nd-border/60 border border-nd-border px-3.5 py-2 text-xs font-bold text-nd-text transition cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4 text-nd-primary" />
              <span>Back to {store.config.brandName || 'NightDrop'}</span>
            </button>

            <div className="rounded-2xl bg-nd-muted/75 border border-nd-border p-5 sm:p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-xl bg-nd-primary text-nd-primary-fg flex items-center justify-center shrink-0">
                    <Star className="w-5 h-5 fill-current" />
                  </div>
                  <div>
                    <h2 className="text-xl font-extrabold text-nd-text">
                      Customer Reviews
                    </h2>
                    <p className="text-xs text-nd-text-muted mt-0.5">
                      Showing the latest {Math.min(10, reviews.length || 10)} reviews from campus orders
                    </p>
                  </div>
                </div>

                {reviews.length > 0 && (
                  <div className="inline-flex items-center gap-1.5 rounded-xl bg-white border border-nd-border px-3 py-1.5 text-xs font-extrabold text-nd-text">
                    <Star className="w-4 h-4 text-nd-accent fill-current" />
                    <span>
                      {(
                        reviews.reduce((sum, r) => sum + (Number(r.rating) || 5), 0) /
                        reviews.length
                      ).toFixed(1)}
                      /5
                    </span>
                    <span className="text-nd-text-muted font-medium">
                      ({reviews.length} {reviews.length === 1 ? 'review' : 'reviews'})
                    </span>
                  </div>
                )}
              </div>

              {reviewSent ? (
                <div className="rounded-xl bg-emerald-100 border border-emerald-300 p-4 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2 text-xs font-bold text-emerald-900">
                    <Check className="w-4 h-4 text-emerald-700 shrink-0" />
                    <span>
                      Thank you! Your review has been sent for approval and will appear once approved.
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setReviewSent(false)}
                    className="text-xs font-bold text-emerald-800 hover:underline cursor-pointer"
                  >
                    Write another review
                  </button>
                </div>
              ) : (
                <form
                  onSubmit={handleSubmitReview}
                  className="rounded-xl bg-white border border-nd-border p-4 space-y-3"
                >
                  <p className="text-xs font-extrabold text-nd-primary">
                    Leave a Review
                  </p>

                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-semibold text-nd-text-muted">
                      Rating:
                    </span>
                    <div className="flex items-center gap-1">
                      {[1, 2, 3, 4, 5].map((star) => (
                        <button
                          key={star}
                          type="button"
                          onClick={() => setReviewRating(star)}
                          className="p-1 cursor-pointer transition hover:scale-110"
                          aria-label={`Rate ${star} stars`}
                        >
                          <Star
                            className={`w-5 h-5 ${
                              star <= reviewRating
                                ? 'text-nd-accent fill-current'
                                : 'text-nd-border'
                            }`}
                          />
                        </button>
                      ))}
                    </div>
                    <span className="text-xs font-bold text-nd-text">
                      {reviewRating}/5
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <input
                      type="text"
                      value={reviewName}
                      onChange={(e) => setReviewName(e.target.value)}
                      placeholder="Your name (optional)"
                      maxLength={60}
                      className="rounded-xl bg-nd-surface border border-nd-border px-3 py-2 text-sm text-nd-text placeholder:text-nd-text-muted/65 focus:outline-none focus:border-nd-primary"
                    />
                    <input
                      type="text"
                      value={reviewItemOrShop}
                      onChange={(e) => setReviewItemOrShop(e.target.value)}
                      placeholder="Shop or item ordered (optional)"
                      maxLength={80}
                      className="rounded-xl bg-nd-surface border border-nd-border px-3 py-2 text-sm text-nd-text placeholder:text-nd-text-muted/65 focus:outline-none focus:border-nd-primary"
                    />
                  </div>

                  <textarea
                    rows={3}
                    value={reviewComment}
                    onChange={(e) => setReviewComment(e.target.value)}
                    placeholder="How was your delivery speed, packaging, or food/grocery experience?"
                    maxLength={600}
                    required
                    className="w-full rounded-xl bg-nd-surface border border-nd-border px-3 py-2 text-sm text-nd-text placeholder:text-nd-text-muted/65 focus:outline-none focus:border-nd-primary resize-none"
                  />

                  {reviewError && (
                    <p className="text-xs font-medium text-rose-800 bg-rose-100 border border-rose-300 rounded-lg px-3 py-2">
                      {reviewError}
                    </p>
                  )}

                  <button
                    type="submit"
                    disabled={reviewSending}
                    className="inline-flex items-center gap-2 rounded-xl bg-nd-primary hover:bg-nd-primary-hover disabled:opacity-50 text-nd-primary-fg font-bold px-4 py-2 text-xs sm:text-sm transition cursor-pointer"
                  >
                    <Send className="w-4 h-4" />
                    <span>{reviewSending ? 'Posting...' : 'Post Review'}</span>
                  </button>
                </form>
              )}
            </div>

            <div className="space-y-3">
              <h3 className="text-sm font-extrabold text-nd-text px-1">
                Last 10 Reviews
              </h3>

              {reviews.length === 0 ? (
                <div className="rounded-2xl bg-white border border-nd-border p-10 text-center space-y-2">
                  <Star className="w-7 h-7 text-nd-accent mx-auto" />
                  <p className="text-sm font-bold text-nd-text">
                    No reviews yet
                  </p>
                  <p className="text-xs text-nd-text-muted">
                    Be the first to share your experience with NightDrop!
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {reviews.slice(0, 10).map((rev) => (
                    <article
                      key={rev.id}
                      className="rounded-2xl bg-white border border-nd-border p-4 space-y-2 shadow-xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-sm font-extrabold text-nd-text">
                            {rev.name || 'Verified Customer'}
                          </span>
                          <div className="flex items-center gap-0.5">
                            {[1, 2, 3, 4, 5].map((s) => (
                              <Star
                                key={s}
                                className={`w-3.5 h-3.5 ${
                                  s <= (Number(rev.rating) || 5)
                                    ? 'text-nd-accent fill-current'
                                    : 'text-nd-border'
                                }`}
                              />
                            ))}
                          </div>
                          {rev.itemOrShop && (
                            <span className="text-[11px] font-semibold px-2 py-0.5 rounded-md bg-nd-muted text-nd-text-muted border border-nd-border/70">
                              {rev.itemOrShop}
                            </span>
                          )}
                        </div>
                        <span className="text-[11px] text-nd-text-muted">
                          {rev.createdAt
                            ? new Date(rev.createdAt).toLocaleString()
                            : ''}
                        </span>
                      </div>
                      <p className="text-xs sm:text-sm text-nd-text leading-relaxed whitespace-pre-wrap">
                        {rev.comment}
                      </p>
                    </article>
                  ))}
                </div>
              )}
            </div>
          </section>
        ) : showTerms ? (
          <section className="max-w-3xl mx-auto space-y-5">
            <button
              type="button"
              onClick={goHome}
              className="inline-flex items-center gap-1.5 rounded-xl bg-nd-muted hover:bg-nd-border/60 border border-nd-border px-3.5 py-2 text-xs font-bold text-nd-text transition cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4 text-nd-primary" />
              <span>Back to {store.config.brandName || 'NightDrop'}</span>
            </button>

            <div className="rounded-2xl bg-white border border-nd-border p-5 sm:p-8 space-y-6 shadow-sm">
              <div className="flex items-start gap-3 border-b border-nd-border pb-4">
                <div className="w-10 h-10 rounded-xl bg-nd-primary text-nd-primary-fg flex items-center justify-center shrink-0">
                  <FileText className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-xl sm:text-2xl font-extrabold text-nd-text">
                    Terms &amp; Conditions
                  </h2>
                  <p className="text-xs text-nd-text-muted mt-0.5">
                    {store.config.brandName || 'NightDrop'} · Gokalpur to Mastana Chowk Late-Night Delivery
                  </p>
                </div>
              </div>

              <div className="space-y-5 text-sm text-nd-text leading-relaxed">
                <div className="space-y-1">
                  <h3 className="font-extrabold text-nd-primary">
                    1. Service Area &amp; Operating Hours
                  </h3>
                  <p className="text-xs sm:text-sm text-nd-text-muted">
                    {store.config.brandName || 'NightDrop'} delivers along the{' '}
                    <strong className="text-nd-text">Gokalpur to Mastana Chowk</strong> stretch, primarily{' '}
                    <strong className="text-nd-text">
                      {store.config.operatingHoursLabel || 'After 8:30 PM'}
                    </strong>
                    . Service availability depends on live shop openings and the active delivery toggle.
                  </p>
                </div>

                <div className="space-y-1">
                  <h3 className="font-extrabold text-nd-primary">
                    2. Independent Pickup &amp; Delivery Service
                  </h3>
                  <p className="text-xs sm:text-sm text-nd-text-muted">
                    Unless explicitly stated, {store.config.brandName || 'NightDrop'} operates as an independent campus pickup-and-delivery runner—not the food vendor or restaurant owner. Food preparation, hygiene, packaging, and pricing are determined by the respective shop.
                  </p>
                </div>

                <div className="space-y-1">
                  <h3 className="font-extrabold text-nd-primary">
                    3. Order Confirmation, Rejection &amp; Delivery Fee (WhatsApp)
                  </h3>
                  <p className="text-xs sm:text-sm text-nd-text-muted">
                    Submitting your cart on the website creates an order request redirected to WhatsApp. An order is accepted only after confirmation on WhatsApp. Delivery fees ({deliveryFeeLabel}, decided per order based on distance, time, and conditions) and any custom item prices are confirmed directly on WhatsApp.
                  </p>
                </div>

                <div className="space-y-1">
                  <h3 className="font-extrabold text-nd-primary">
                    4. Prepaid Payment Policy
                  </h3>
                  <p className="text-xs sm:text-sm text-nd-text-muted">
                    All confirmed orders are prepaid via UPI / QR shared on WhatsApp before pickup or dispatch. Orders without completed payment will not be dispatched.
                  </p>
                </div>

                <div className="space-y-1">
                  <h3 className="font-extrabold text-nd-primary">
                    5. Custom Orders, Verification &amp; Refund Policy
                  </h3>
                  <p className="text-xs sm:text-sm text-nd-text-muted">
                    For custom orders (including unlisted shops), we first verify that the shop is genuine and the requested item exists. If an item is confirmed unavailable before payment, no charge is made. If an item turns out to be unavailable after verification/payment,{' '}
                    <strong className="text-nd-text">
                      50% of the delivery fee is deducted to cover runner effort and the remaining amount is refunded
                    </strong>{' '}
                    via UPI.
                  </p>
                </div>

                <div className="space-y-1">
                  <h3 className="font-extrabold text-nd-primary">
                    6. Customer Responsibilities
                  </h3>
                  <p className="text-xs sm:text-sm text-nd-text-muted">
                    Please provide an accurate contact/WhatsApp number, location, and room/landmark address, and stay reachable on call/WhatsApp at delivery time. Once food is purchased and dispatched, cancellations or address changes outside the service area may not be refundable.
                  </p>
                </div>

                <div className="space-y-1">
                  <h3 className="font-extrabold text-nd-primary">
                    7. Support &amp; Updates
                  </h3>
                  <p className="text-xs sm:text-sm text-nd-text-muted">
                    {store.config.brandName || 'NightDrop'} may update these terms, delivery hours, or fee ranges at any time. For order issues, reach out directly on WhatsApp; for general feedback or shop requests, use the Suggestions box on the home page.
                  </p>
                </div>
              </div>
            </div>
          </section>
        ) : (
        <div className="grid grid-cols-1 lg:grid-cols-[1fr_390px] xl:grid-cols-[1fr_420px] gap-6 items-start">
          {/* Left Column: Either Home Shops Directory OR Dedicated Shop Page */}
          <div className="space-y-5 min-w-0">
            {loading ? (
              <div className="rounded-2xl bg-nd-muted/50 border border-nd-border p-12 text-center text-sm text-nd-text-muted">
                Loading shops and menus...
              </div>
            ) : activeShop ? (
              /* ==================== DEDICATED SHOP PAGE ==================== */
              (() => {
                const shopStatus = getEffectiveShopStatus(
                  activeShop,
                  deliveryStatus,
                  now
                );
                const shopEffectivelyOpen = shopStatus.isOpen;

                return (
                  <div className="space-y-5">
                    {/* Top Back Navigation */}
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={goHome}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-nd-muted hover:bg-nd-border/60 border border-nd-border px-3.5 py-2 text-xs font-bold text-nd-text transition cursor-pointer"
                      >
                        <ArrowLeft className="w-4 h-4 text-nd-primary" />
                        <span>All Shops</span>
                      </button>

                      <a
                        href="#shop-custom-order"
                        className="inline-flex items-center gap-1.5 rounded-xl bg-nd-accent/35 hover:bg-nd-accent/55 border border-nd-accent px-3 py-2 text-xs font-bold text-nd-text transition"
                      >
                        <Sparkles className="w-3.5 h-3.5 text-nd-primary" />
                        <span>Custom Order</span>
                      </a>
                    </div>

                    {/* Dedicated Shop Hero Header */}
                    <section className="rounded-2xl bg-nd-muted/75 border border-nd-border p-4 sm:p-6 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h2 className="text-xl sm:text-2xl font-extrabold text-nd-text">
                          {activeShop.name}
                        </h2>
                        <span
                          className={`text-xs font-bold px-3 py-1 rounded-full border ${
                            shopEffectivelyOpen
                              ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                              : 'bg-rose-100 text-rose-800 border-rose-300'
                          }`}
                        >
                          {shopStatus.badgeText}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 text-xs text-nd-text-muted">
                        <span className="inline-flex items-center gap-1 font-semibold text-nd-text">
                          <MapPin className="w-3.5 h-3.5 text-nd-primary" />
                          {activeShop.location}
                        </span>
                        <span>·</span>
                        <span>{activeShop.category}</span>
                        <span>·</span>
                        <span>
                          {activeShopSections.allSectionNames.length}{' '}
                          {activeShopSections.allSectionNames.length === 1
                            ? 'section'
                            : 'sections'}
                        </span>
                        {shopStatus.scheduleLabel && (
                          <>
                            <span>·</span>
                            <span className="inline-flex items-center gap-1 font-semibold text-nd-primary">
                              <Clock className="w-3 h-3" />
                              {shopStatus.scheduleLabel}
                            </span>
                          </>
                        )}
                      </div>

                      {shopStatus.autoClosed && (
                        <p className="text-xs font-semibold text-rose-800 bg-rose-100 border border-rose-300 rounded-xl px-3 py-2">
                          {shopStatus.reason}
                        </p>
                      )}

                      {activeShop.description && (
                        <p className="text-xs sm:text-sm text-nd-text-muted pt-1">
                          {activeShop.description}
                        </p>
                      )}
                    </section>

                    {/* Shop Search, Veg Filter & Section Tabs */}
                    <div className="rounded-2xl bg-nd-muted border border-nd-border p-3.5 space-y-3">
                      <div className="flex flex-col sm:flex-row gap-2.5">
                        <div className="relative flex-1">
                          <Search className="w-4 h-4 text-nd-text-muted absolute left-3 top-1/2 -translate-y-1/2" />
                          <input
                            type="text"
                            value={shopSearch}
                            onChange={(e) => setShopSearch(e.target.value)}
                            placeholder={`Search inside ${activeShop.name}...`}
                            className="w-full rounded-xl bg-white border border-nd-border pl-9 pr-3 py-2 text-sm text-nd-text placeholder:text-nd-text-muted/65 focus:outline-none focus:border-nd-primary"
                          />
                        </div>

                        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                          {[
                            { id: 'all', label: 'All' },
                            { id: 'veg', label: 'Veg', type: 'veg' },
                            { id: 'egg', label: 'Egg', type: 'egg' },
                            { id: 'non-veg', label: 'Non-Veg', type: 'non-veg' },
                          ].map((opt) => (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => setVegFilter(opt.id)}
                              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold border whitespace-nowrap transition cursor-pointer ${
                                vegFilter === opt.id
                                  ? 'bg-nd-primary text-nd-primary-fg border-nd-primary'
                                  : 'bg-nd-surface text-nd-text border-nd-border hover:border-nd-primary/50'
                              }`}
                            >
                              {opt.type && <VegBadge type={opt.type} />}
                              <span>{opt.label}</span>
                            </button>
                          ))}
                        </div>
                      </div>

                      {activeShopSections.allSectionNames.length > 1 && (
                        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pt-1">
                          <button
                            type="button"
                            onClick={() => setActiveSection('all')}
                            className={`px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap transition cursor-pointer border ${
                              activeSection === 'all'
                                ? 'bg-nd-accent text-nd-accent-fg border-nd-accent'
                                : 'bg-nd-surface text-nd-text-muted border-nd-border hover:text-nd-text'
                            }`}
                          >
                            All Sections
                          </button>
                          {activeShopSections.allSectionNames.map((sec) => (
                            <button
                              key={sec}
                              type="button"
                              onClick={() => setActiveSection(sec)}
                              className={`px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap transition cursor-pointer border ${
                                activeSection === sec
                                  ? 'bg-nd-accent text-nd-accent-fg border-nd-accent'
                                  : 'bg-nd-surface text-nd-text-muted border-nd-border hover:text-nd-text'
                              }`}
                            >
                              {sec}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Collapsible Section Dropdowns inside the Dedicated Shop Page */}
                    {activeShopSections.groupedSections.length === 0 ? (
                      <div className="rounded-2xl bg-nd-muted/50 border border-nd-border p-8 text-center space-y-2">
                        <p className="text-sm font-bold text-nd-text">
                          No matching menu items
                        </p>
                        <p className="text-xs text-nd-text-muted">
                          Try clearing your filters, or place a custom order from {activeShop.name} below!
                        </p>
                      </div>
                    ) : (
                      (() => {
                        const isFilteringShop =
                          Boolean(shopSearch.trim()) ||
                          vegFilter !== 'all' ||
                          activeSection !== 'all' ||
                          activeShopSections.groupedSections.length === 1;

                        const allExpanded =
                          activeShopSections.groupedSections.length > 0 &&
                          activeShopSections.groupedSections.every(
                            ([sec]) =>
                              expandedSections[`${activeShop.id}::${sec}`]
                          );

                        const toggleSection = (sec) => {
                          const key = `${activeShop.id}::${sec}`;
                          setExpandedSections((prev) => ({
                            ...prev,
                            [key]: !prev[key],
                          }));
                        };

                        const toggleAllSections = () => {
                          setExpandedSections((prev) => {
                            const next = { ...prev };
                            for (const [sec] of activeShopSections.groupedSections) {
                              next[`${activeShop.id}::${sec}`] = !allExpanded;
                            }
                            return next;
                          });
                        };

                        return (
                          <div className="space-y-3">
                            {activeShopSections.groupedSections.length > 1 &&
                              !isFilteringShop && (
                                <div className="flex items-center justify-between px-1">
                                  <span className="text-xs font-medium text-nd-text-muted">
                                    Tap a section to open its menu
                                  </span>
                                  <button
                                    type="button"
                                    onClick={toggleAllSections}
                                    className="text-xs font-bold text-nd-primary hover:underline cursor-pointer"
                                  >
                                    {allExpanded ? 'Collapse all' : 'Expand all'}
                                  </button>
                                </div>
                              )}

                            {activeShopSections.groupedSections.map(
                              ([sectionName, catItems]) => {
                                const sectionKey = `${activeShop.id}::${sectionName}`;
                                const isSectionOpen =
                                  isFilteringShop ||
                                  Boolean(expandedSections[sectionKey]);
                                const sectionCartCount = catItems.reduce(
                                  (sum, item) =>
                                    sum + getItemCartCount(cart, item.id),
                                  0
                                );

                                return (
                                  <section
                                    key={sectionName}
                                    className="rounded-2xl border border-nd-border overflow-hidden bg-nd-surface shadow-xs"
                                  >
                                    {/* Section Dropdown Trigger */}
                                    <button
                                      type="button"
                                      onClick={() => toggleSection(sectionName)}
                                      aria-expanded={isSectionOpen}
                                      className={`w-full flex items-center justify-between gap-3 px-4 py-3.5 text-left bg-nd-muted/75 hover:bg-nd-muted transition cursor-pointer ${
                                        isSectionOpen
                                          ? 'border-b border-nd-border'
                                          : ''
                                      }`}
                                    >
                                      <div className="flex items-center gap-2 flex-wrap min-w-0">
                                        <h3 className="text-sm sm:text-base font-extrabold uppercase tracking-wider text-nd-primary">
                                          {sectionName}
                                        </h3>
                                        <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-nd-surface border border-nd-border text-nd-text-muted">
                                          {catItems.length}{' '}
                                          {catItems.length === 1
                                            ? 'item'
                                            : 'items'}
                                        </span>
                                        {sectionCartCount > 0 && (
                                          <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-nd-accent text-nd-accent-fg">
                                            {sectionCartCount} added
                                          </span>
                                        )}
                                      </div>

                                      <ChevronDown
                                        className={`w-4 h-4 text-nd-text-muted shrink-0 transition-transform duration-200 ${
                                          isSectionOpen ? 'rotate-180' : ''
                                        }`}
                                      />
                                    </button>

                                    {isSectionOpen && (
                                      <div className="p-3 sm:p-4 grid grid-cols-1 md:grid-cols-2 gap-3 bg-nd-surface">
                                {catItems.map((item) => {
                                  const variants = getItemVariants(item);
                                  const hasVariants = variants.length > 1;
                                  const singleKey = makeCartKey(item.id);
                                  const qty = cart[singleKey] || 0;
                                  const canOrder =
                                    shopEffectivelyOpen && item.isAvailable;

                                  return (
                                    <div
                                      key={item.id}
                                      className={`rounded-xl border p-3.5 flex flex-col gap-3 transition ${
                                        shopEffectivelyOpen && item.isAvailable
                                          ? 'bg-white border-nd-border hover:border-nd-primary/50 shadow-xs'
                                          : 'bg-nd-muted/50 border-nd-border/60 opacity-65'
                                      }`}
                                    >
                                      <div className="flex items-start justify-between gap-3">
                                        <div className="space-y-1 min-w-0">
                                          <div className="flex items-center gap-2">
                                            <VegBadge type={item.vegType} />
                                            <h4 className="font-bold text-sm text-nd-text leading-snug">
                                              {item.name}
                                            </h4>
                                          </div>
                                          <p className="text-sm font-extrabold text-nd-primary tabular-nums">
                                            {formatItemPrice(item)}
                                          </p>
                                          {item.description && (
                                            <p className="text-xs text-nd-text-muted line-clamp-2">
                                              {item.description}
                                            </p>
                                          )}
                                        </div>

                                        {!hasVariants && (
                                          <div className="shrink-0 pt-0.5">
                                            {!shopEffectivelyOpen ? (
                                              <span className="inline-block text-[11px] font-bold text-rose-800 bg-rose-100 border border-rose-300 px-2.5 py-1.5 rounded-lg">
                                                {shopStatus.shortBadge}
                                              </span>
                                            ) : !item.isAvailable ? (
                                              <span className="inline-block text-[11px] font-bold text-nd-text-muted bg-nd-muted border border-nd-border px-2.5 py-1.5 rounded-lg">
                                                Out of Stock
                                              </span>
                                            ) : qty > 0 ? (
                                              <div className="flex items-center bg-nd-primary text-nd-primary-fg rounded-xl font-bold shadow-sm">
                                                <button
                                                  type="button"
                                                  onClick={() =>
                                                    handleUpdateQty(
                                                      singleKey,
                                                      qty - 1
                                                    )
                                                  }
                                                  className="p-2 hover:bg-black/10 rounded-l-xl cursor-pointer"
                                                  aria-label={`Remove one ${item.name}`}
                                                >
                                                  <Minus className="w-3.5 h-3.5" />
                                                </button>
                                                <span className="px-2 text-xs tabular-nums">
                                                  {qty}
                                                </span>
                                                <button
                                                  type="button"
                                                  onClick={() =>
                                                    handleUpdateQty(
                                                      singleKey,
                                                      qty + 1
                                                    )
                                                  }
                                                  className="p-2 hover:bg-black/10 rounded-r-xl cursor-pointer"
                                                  aria-label={`Add one ${item.name}`}
                                                >
                                                  <Plus className="w-3.5 h-3.5" />
                                                </button>
                                              </div>
                                            ) : (
                                              <button
                                                type="button"
                                                onClick={() =>
                                                  handleUpdateQty(singleKey, 1)
                                                }
                                                className="px-3.5 py-1.5 rounded-xl text-xs font-bold border-2 border-nd-primary text-nd-primary hover:bg-nd-primary hover:text-nd-primary-fg transition cursor-pointer"
                                              >
                                                + Add
                                              </button>
                                            )}
                                          </div>
                                        )}

                                        {hasVariants &&
                                          (!shopEffectivelyOpen ||
                                            !item.isAvailable) && (
                                            <div className="shrink-0 pt-0.5">
                                                <span
                                                  className={`inline-block text-[11px] font-bold px-2.5 py-1.5 rounded-lg border ${
                                                    !shopEffectivelyOpen
                                                      ? 'text-rose-800 bg-rose-100 border-rose-300'
                                                      : 'text-nd-text-muted bg-nd-muted border-nd-border'
                                                  }`}
                                                >
                                                  {!shopEffectivelyOpen
                                                    ? shopStatus.shortBadge
                                                    : 'Out of Stock'}
                                                </span>
                                            </div>
                                          )}
                                      </div>

                                      {hasVariants && (
                                        <div className="space-y-1.5 pt-2 border-t border-nd-border/60">
                                          {variants.map((variant, idx) => {
                                            const vKey = makeCartKey(
                                              item.id,
                                              idx
                                            );
                                            const vQty = cart[vKey] || 0;
                                            return (
                                              <div
                                                key={vKey}
                                                className="flex items-center justify-between gap-2 rounded-lg bg-nd-muted/45 px-2.5 py-1.5"
                                              >
                                                <div className="flex items-center gap-2 text-xs">
                                                  <span className="font-bold text-nd-text">
                                                    {variant.label}
                                                  </span>
                                                  <span className="font-extrabold text-nd-primary tabular-nums">
                                                    ₹{variant.price}
                                                  </span>
                                                </div>

                                                {vQty > 0 ? (
                                                  <div className="flex items-center bg-nd-primary text-nd-primary-fg rounded-lg font-bold">
                                                    <button
                                                      type="button"
                                                      onClick={() =>
                                                        handleUpdateQty(
                                                          vKey,
                                                          vQty - 1
                                                        )
                                                      }
                                                      className="p-1.5 hover:bg-black/10 rounded-l-lg cursor-pointer"
                                                      aria-label={`Remove one ${item.name} ${variant.label}`}
                                                    >
                                                      <Minus className="w-3 h-3" />
                                                    </button>
                                                    <span className="px-2 text-[11px] tabular-nums">
                                                      {vQty}
                                                    </span>
                                                    <button
                                                      type="button"
                                                      onClick={() =>
                                                        handleUpdateQty(
                                                          vKey,
                                                          vQty + 1
                                                        )
                                                      }
                                                      disabled={!canOrder}
                                                      className="p-1.5 hover:bg-black/10 rounded-r-lg disabled:opacity-50 cursor-pointer"
                                                      aria-label={`Add one ${item.name} ${variant.label}`}
                                                    >
                                                      <Plus className="w-3 h-3" />
                                                    </button>
                                                  </div>
                                                ) : canOrder ? (
                                                  <button
                                                    type="button"
                                                    onClick={() =>
                                                      handleUpdateQty(vKey, 1)
                                                    }
                                                    className="px-2.5 py-1 rounded-lg text-[11px] font-bold border border-nd-primary text-nd-primary hover:bg-nd-primary hover:text-nd-primary-fg transition cursor-pointer"
                                                  >
                                                    + Add
                                                  </button>
                                                ) : (
                                                  <span className="text-[11px] font-semibold text-nd-text-muted">
                                                    Unavailable
                                                  </span>
                                                )}
                                              </div>
                                            );
                                          })}
                                        </div>
                                      )}
                                    </div>
                                  );
                                })}
                              </div>
                                    )}
                                  </section>
                                );
                              }
                            )}
                          </div>
                        );
                      })()
                    )}

                    {/* Custom Order Area inside the Dedicated Shop Page */}
                    <section
                      id="shop-custom-order"
                      className="rounded-2xl bg-nd-muted/75 border-2 border-dashed border-nd-accent p-4 sm:p-5 space-y-3"
                    >
                      <div className="flex items-start gap-3">
                        <div className="w-9 h-9 rounded-xl bg-nd-accent text-nd-accent-fg flex items-center justify-center shrink-0">
                          <Sparkles className="w-4 h-4" />
                        </div>
                        <div>
                          <h3 className="text-sm sm:text-base font-extrabold text-nd-text">
                            Custom Order from {activeShop.name}
                          </h3>
                          <p className="text-xs text-nd-text-muted mt-0.5">
                            Need something from this shop that isn&apos;t listed above? Type it below and add it straight to your cart — price will be confirmed on WhatsApp.
                          </p>
                        </div>
                      </div>

                      <form
                        onSubmit={handleAddCustomItem}
                        className="space-y-2.5"
                      >
                        <div className="flex flex-col sm:flex-row gap-2.5">
                          <input
                            type="text"
                            value={customName}
                            onChange={(e) => setCustomName(e.target.value)}
                            disabled={!shopEffectivelyOpen}
                            placeholder={`e.g. Cold Drink 750ml, Extra cheese, etc.`}
                            className="flex-1 rounded-xl bg-white border border-nd-border px-3 py-2 text-sm text-nd-text placeholder:text-nd-text-muted/65 focus:outline-none focus:border-nd-primary disabled:opacity-50"
                            required
                          />
                          <div className="flex items-center justify-between sm:justify-start gap-2 rounded-xl bg-white border border-nd-border px-2 py-1">
                            <span className="text-xs font-semibold text-nd-text-muted pl-1">
                              Qty:
                            </span>
                            <div className="flex items-center">
                              <button
                                type="button"
                                disabled={!shopEffectivelyOpen}
                                onClick={() =>
                                  setCustomQty((q) => Math.max(1, q - 1))
                                }
                                className="p-1.5 text-nd-text-muted hover:text-nd-primary disabled:opacity-50 cursor-pointer"
                              >
                                <Minus className="w-3.5 h-3.5" />
                              </button>
                              <span className="px-2 text-xs font-bold tabular-nums">
                                {customQty}
                              </span>
                              <button
                                type="button"
                                disabled={!shopEffectivelyOpen}
                                onClick={() =>
                                  setCustomQty((q) => Math.min(50, q + 1))
                                }
                                className="p-1.5 text-nd-text-muted hover:text-nd-primary disabled:opacity-50 cursor-pointer"
                              >
                                <Plus className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        </div>

                        <input
                          type="text"
                          value={customNote}
                          onChange={(e) => setCustomNote(e.target.value)}
                          disabled={!shopEffectivelyOpen}
                          placeholder="Optional note / brand / approx price (e.g. Sprite chilled, ~₹40)"
                          className="w-full rounded-xl bg-white border border-nd-border px-3 py-2 text-xs sm:text-sm text-nd-text placeholder:text-nd-text-muted/65 focus:outline-none focus:border-nd-primary disabled:opacity-50"
                        />

                        <div className="flex flex-wrap items-center gap-3">
                          <button
                            type="submit"
                            disabled={
                              !shopEffectivelyOpen || customName.trim().length < 2
                            }
                            className="inline-flex items-center gap-2 rounded-xl bg-nd-primary hover:bg-nd-primary-hover disabled:opacity-45 disabled:cursor-not-allowed text-nd-primary-fg font-bold px-4 py-2 text-xs sm:text-sm transition cursor-pointer"
                          >
                            <Plus className="w-4 h-4" />
                            <span>
                              {shopEffectivelyOpen
                                ? 'Add Custom Item to Cart'
                                : shopStatus.badgeText}
                            </span>
                          </button>

                          {customAddedFlash && (
                            <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700">
                              <Check className="w-4 h-4" />
                              Added to cart!
                            </span>
                          )}
                        </div>
                      </form>

                      {activeShopCustomItems.length > 0 && (
                        <div className="pt-2 border-t border-nd-border/80 space-y-2">
                          <p className="text-[11px] font-bold uppercase tracking-wider text-nd-text-muted">
                            Custom items in your cart from {activeShop.name}:
                          </p>
                          <div className="space-y-1.5">
                            {activeShopCustomItems.map((c) => (
                              <div
                                key={c.id}
                                className="flex items-center justify-between gap-2 rounded-xl bg-white border border-nd-border px-3 py-2"
                              >
                                <div className="min-w-0">
                                  <p className="text-xs font-bold text-nd-text truncate">
                                    {c.name}
                                  </p>
                                  {c.note && (
                                    <p className="text-[11px] text-nd-text-muted truncate">
                                      {c.note}
                                    </p>
                                  )}
                                </div>
                                <div className="flex items-center bg-nd-primary text-nd-primary-fg rounded-lg font-bold shrink-0">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleUpdateCustomQty(
                                        c.id,
                                        c.quantity - 1
                                      )
                                    }
                                    className="p-1.5 hover:bg-black/10 rounded-l-lg cursor-pointer"
                                  >
                                    <Minus className="w-3 h-3" />
                                  </button>
                                  <span className="px-2 text-[11px] tabular-nums">
                                    {c.quantity}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleUpdateCustomQty(
                                        c.id,
                                        c.quantity + 1
                                      )
                                    }
                                    className="p-1.5 hover:bg-black/10 rounded-r-lg cursor-pointer"
                                  >
                                    <Plus className="w-3 h-3" />
                                  </button>
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </section>
                  </div>
                );
              })()
            ) : storeSection === 'grocery' ? (
              /* ==================== DIRECT GROCERY ORDERING (NO SPECIFIC SHOP) ==================== */
              <div className="space-y-5">
                {/* Grocery Hero & Ordering Card */}
                <section className="rounded-2xl bg-nd-muted border border-nd-border p-4 sm:p-6 space-y-4">
                  <div className="flex items-start gap-3">
                    <div className="w-11 h-11 rounded-xl bg-nd-primary text-nd-primary-fg flex items-center justify-center shrink-0 shadow-sm">
                      <ShoppingBasket className="w-5 h-5" />
                    </div>
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-lg sm:text-xl font-extrabold text-nd-text">
                          Grocery &amp; Daily Essentials
                        </h2>
                        <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-nd-accent text-nd-accent-fg">
                          No specific shop needed
                        </span>
                      </div>
                      <p className="text-xs sm:text-sm text-nd-text-muted leading-relaxed">
                        Just add the grocery items you want and place your order. We check nearby open stores, confirm availability &amp; prices on WhatsApp, and deliver what&apos;s available.
                      </p>
                    </div>
                  </div>

                  <form onSubmit={handleAddGroceryItem} className="space-y-3 pt-1">
                    <div className="flex flex-col sm:flex-row gap-2.5">
                      <input
                        type="text"
                        value={groceryItemName}
                        onChange={(e) => setGroceryItemName(e.target.value)}
                        disabled={!deliveryStatus.isOpen}
                        placeholder="Item name * (e.g. Amul Gold Milk 1L, Eggs 12 pcs, Soap)"
                        className="flex-1 rounded-xl bg-white border border-nd-border px-3.5 py-2.5 text-sm text-nd-text placeholder:text-nd-text-muted/65 focus:outline-none focus:border-nd-primary disabled:opacity-50"
                        required
                      />
                      <div className="flex items-center justify-between sm:justify-start gap-2 rounded-xl bg-white border border-nd-border px-2.5 py-1.5">
                        <span className="text-xs font-semibold text-nd-text-muted pl-1">
                          Qty:
                        </span>
                        <div className="flex items-center">
                          <button
                            type="button"
                            disabled={!deliveryStatus.isOpen}
                            onClick={() =>
                              setGroceryQty((q) => Math.max(1, q - 1))
                            }
                            className="p-1.5 text-nd-text-muted hover:text-nd-primary disabled:opacity-50 cursor-pointer"
                            aria-label="Decrease quantity"
                          >
                            <Minus className="w-3.5 h-3.5" />
                          </button>
                          <span className="px-2 text-xs font-bold tabular-nums">
                            {groceryQty}
                          </span>
                          <button
                            type="button"
                            disabled={!deliveryStatus.isOpen}
                            onClick={() =>
                              setGroceryQty((q) => Math.min(50, q + 1))
                            }
                            className="p-1.5 text-nd-text-muted hover:text-nd-primary disabled:opacity-50 cursor-pointer"
                            aria-label="Increase quantity"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>

                    <input
                      type="text"
                      value={groceryNote}
                      onChange={(e) => setGroceryNote(e.target.value)}
                      disabled={!deliveryStatus.isOpen}
                      placeholder="Optional brand, size, or substitute note (e.g. Full cream or Mother Dairy ok)"
                      className="w-full rounded-xl bg-white border border-nd-border px-3.5 py-2 text-xs sm:text-sm text-nd-text placeholder:text-nd-text-muted/65 focus:outline-none focus:border-nd-primary disabled:opacity-50"
                    />

                    <div className="flex flex-wrap items-center gap-3">
                      <button
                        type="submit"
                        disabled={
                          !deliveryStatus.isOpen ||
                          groceryItemName.trim().length < 2
                        }
                        className="inline-flex items-center gap-2 rounded-xl bg-nd-primary hover:bg-nd-primary-hover disabled:opacity-45 disabled:cursor-not-allowed text-nd-primary-fg font-bold px-4 py-2.5 text-xs sm:text-sm transition cursor-pointer"
                      >
                        <Plus className="w-4 h-4" />
                        <span>
                          {deliveryStatus.isOpen
                            ? 'Add to Grocery Order'
                            : 'Deliveries Currently Paused'}
                        </span>
                      </button>

                      {groceryAddedFlash && (
                        <span className="inline-flex items-center gap-1 text-xs font-bold text-nd-primary">
                          <Check className="w-4 h-4" />
                          Added to cart!
                        </span>
                      )}
                    </div>
                  </form>

                  <div className="rounded-xl bg-white border border-nd-border p-3 text-[11px] text-nd-text-muted space-y-1">
                    <p className="font-bold text-nd-text">
                      How Grocery Orders Work:
                    </p>
                    <p>
                      • Add all the items you need and submit your order on WhatsApp.
                    </p>
                    <p>
                      • We check availability at open stores nearby, confirm available items &amp; total price with you on WhatsApp, and deliver them to your doorstep.
                    </p>
                  </div>
                </section>

                {/* Added Grocery List */}
                <section className="rounded-2xl bg-white border border-nd-border p-4 sm:p-5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm sm:text-base font-extrabold text-nd-text">
                      Your Grocery Items ({groceryCustomItems.reduce((s, c) => s + (c.quantity || 0), 0)})
                    </h3>
                    {groceryCustomItems.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setMobileCartOpen(true)}
                        className="lg:hidden text-xs font-bold text-nd-primary hover:underline cursor-pointer"
                      >
                        Go to Checkout →
                      </button>
                    )}
                  </div>

                  {groceryCustomItems.length === 0 ? (
                    <div className="rounded-xl bg-nd-muted/55 border border-dashed border-nd-border p-6 text-center space-y-1">
                      <p className="text-xs font-bold text-nd-text">
                        Your grocery list is empty
                      </p>
                      <p className="text-[11px] text-nd-text-muted">
                        Add items above (milk, bread, snacks, toiletries, etc.) to place an order.
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {groceryCustomItems.map((c) => (
                        <div
                          key={c.id}
                          className="flex items-center justify-between gap-3 rounded-xl bg-nd-muted/45 border border-nd-border px-3.5 py-2.5"
                        >
                          <div className="min-w-0">
                            <p className="text-sm font-bold text-nd-text truncate">
                              {c.name}
                            </p>
                            <p className="text-[11px] text-nd-text-muted truncate">
                              {c.note || 'Delivered if available · Price confirmed on WhatsApp'}
                            </p>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            <div className="flex items-center bg-nd-primary text-nd-primary-fg rounded-lg font-bold">
                              <button
                                type="button"
                                onClick={() =>
                                  handleUpdateCustomQty(c.id, c.quantity - 1)
                                }
                                className="p-1.5 hover:bg-black/10 rounded-l-lg cursor-pointer"
                                aria-label={`Decrease ${c.name}`}
                              >
                                <Minus className="w-3 h-3" />
                              </button>
                              <span className="px-2 text-xs tabular-nums">
                                {c.quantity}
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  handleUpdateCustomQty(c.id, c.quantity + 1)
                                }
                                className="p-1.5 hover:bg-black/10 rounded-r-lg cursor-pointer"
                                aria-label={`Increase ${c.name}`}
                              >
                                <Plus className="w-3 h-3" />
                              </button>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleUpdateCustomQty(c.id, 0)}
                              className="p-1.5 rounded-lg text-nd-text-muted hover:text-rose-700 hover:bg-rose-50 transition cursor-pointer"
                              aria-label={`Remove ${c.name}`}
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              </div>
            ) : (
              /* ==================== HOME PAGE: FOOD SHOPS DIRECTORY ==================== */
              <>
                <div className="rounded-2xl bg-nd-muted border border-nd-border p-3.5 space-y-2">
                  <div className="flex flex-col sm:flex-row gap-2.5">
                    <div className="relative flex-1">
                      <Search className="w-4 h-4 text-nd-text-muted absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={homeSearch}
                        onChange={(e) => setHomeSearch(e.target.value)}
                        placeholder="Search shops, dishes, or locations (Gokalpur, Mastana Chowk...)"
                        className="w-full rounded-xl bg-white border border-nd-border pl-9 pr-3 py-2.5 text-sm text-nd-text placeholder:text-nd-text-muted/65 focus:outline-none focus:border-nd-primary"
                      />
                    </div>
                    {store.config.allowCustomShopOrders !== false && (
                      <a
                        href="#any-shop-custom-order"
                        className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-nd-accent hover:bg-nd-accent-hover text-nd-accent-fg font-bold px-3.5 py-2.5 text-xs whitespace-nowrap transition"
                      >
                        <Sparkles className="w-3.5 h-3.5 text-nd-primary" />
                        <span>Order from Any Shop</span>
                      </a>
                    )}
                  </div>
                  <p className="text-[11px] text-nd-text-muted px-0.5">
                    Tap any shop to open its full menu, or use Custom Order below for any shop between Gokalpur &amp; Mastana Chowk.
                  </p>
                </div>

                {sectionShopCounts.food === 0 ? (
                  <div className="rounded-2xl bg-nd-muted/60 border border-nd-border p-12 text-center space-y-3">
                    <div className="w-12 h-12 mx-auto rounded-2xl bg-nd-accent/35 border border-nd-accent flex items-center justify-center text-nd-primary">
                      <Store className="w-6 h-6" />
                    </div>
                    <h2 className="text-base font-bold text-nd-text">
                      No shops listed yet
                    </h2>
                    <p className="text-xs text-nd-text-muted max-w-sm mx-auto">
                      Shops and late-night menus between Gokalpur and Mastana Chowk will appear here as soon as they go live.
                    </p>
                  </div>
                ) : homeShopCards.length === 0 ? (
                  <div className="rounded-2xl bg-nd-muted/60 border border-nd-border p-10 text-center space-y-2">
                    <p className="text-sm font-bold text-nd-text">
                      No matching shops found
                    </p>
                    <p className="text-xs text-nd-text-muted">
                      Try clearing your search query.
                    </p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {homeShopCards.map((shop) => {
                      const shopStatus = getEffectiveShopStatus(
                        shop,
                        deliveryStatus,
                        now
                      );
                      const shopEffectivelyOpen = shopStatus.isOpen;

                      return (
                        <button
                          key={shop.id}
                          type="button"
                          onClick={() => openShop(shop.id)}
                          className={`text-left rounded-2xl border p-4 sm:p-5 transition flex flex-col justify-between gap-4 cursor-pointer group ${
                            shopEffectivelyOpen
                              ? 'bg-white border-nd-border hover:border-nd-primary shadow-sm hover:shadow-md'
                              : 'bg-nd-muted/45 border-nd-border/75 opacity-85 hover:border-nd-border'
                          }`}
                        >
                          <div className="space-y-2.5">
                            <div className="flex items-start justify-between gap-2">
                              <h2 className="text-base sm:text-lg font-extrabold text-nd-text group-hover:text-nd-primary transition">
                                {shop.name}
                              </h2>
                              <span
                                className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full border shrink-0 ${
                                  shopEffectivelyOpen
                                    ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                                    : 'bg-rose-100 text-rose-800 border-rose-300'
                                }`}
                              >
                                {shopStatus.badgeText}
                              </span>
                            </div>

                            <div className="flex flex-wrap items-center gap-2 text-xs text-nd-text-muted">
                              <span className="inline-flex items-center gap-1 font-semibold text-nd-text">
                                <MapPin className="w-3.5 h-3.5 text-nd-primary" />
                                {shop.location}
                              </span>
                              <span>·</span>
                              <span>{shop.category}</span>
                              {shopStatus.scheduleLabel && (
                                <>
                                  <span>·</span>
                                  <span className="inline-flex items-center gap-1 font-semibold text-nd-primary">
                                    <Clock className="w-3 h-3" />
                                    {shopStatus.scheduleLabel}
                                  </span>
                                </>
                              )}
                            </div>

                            {shop.description && (
                              <p className="text-xs text-nd-text-muted line-clamp-2">
                                {shop.description}
                              </p>
                            )}

                            {shop.sections.length > 0 && (
                              <div className="flex flex-wrap gap-1.5 pt-0.5">
                                {shop.sections.slice(0, 4).map((sec) => (
                                  <span
                                    key={sec}
                                    className="text-[11px] font-semibold px-2 py-0.5 rounded-md bg-nd-muted text-nd-text-muted border border-nd-border/70"
                                  >
                                    {sec}
                                  </span>
                                ))}
                                {shop.sections.length > 4 && (
                                  <span className="text-[11px] font-semibold px-2 py-0.5 rounded-md bg-nd-muted text-nd-text-muted">
                                    +{shop.sections.length - 4} more
                                  </span>
                                )}
                              </div>
                            )}
                          </div>

                          <div className="flex items-center justify-between pt-3 border-t border-nd-border/70">
                            <div className="flex items-center gap-2">
                              <span className="text-xs font-bold text-nd-text-muted">
                                {shop.totalItems}{' '}
                                {shop.totalItems === 1 ? 'item' : 'items'}
                              </span>
                              {shop.matchingItemCount > 0 && (
                                <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-nd-accent/45 text-nd-text">
                                  {shop.matchingItemCount} match
                                </span>
                              )}
                              {shop.cartCount > 0 && (
                                <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-nd-primary text-nd-primary-fg">
                                  {shop.cartCount} in cart
                                </span>
                              )}
                            </div>

                            <span className="inline-flex items-center gap-1 text-xs font-extrabold text-nd-primary group-hover:translate-x-0.5 transition-transform">
                              <span>Open Menu</span>
                              <ArrowRight className="w-3.5 h-3.5" />
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}

                {/* Global Custom Order Section (Order from Any Unlisted Shop) */}
                {store.config.allowCustomShopOrders !== false && (
                  <section
                    id="any-shop-custom-order"
                    className="rounded-2xl bg-nd-muted/75 border-2 border-dashed border-nd-accent p-4 sm:p-6 space-y-4"
                  >
                    <div className="flex items-start gap-3">
                      <div className="w-10 h-10 rounded-xl bg-nd-accent text-nd-accent-fg flex items-center justify-center shrink-0">
                        <Sparkles className="w-5 h-5" />
                      </div>
                      <div className="space-y-1">
                        <h2 className="text-base sm:text-lg font-extrabold text-nd-text">
                          Custom Order — Order from Any Shop
                        </h2>
                        <p className="text-xs text-nd-text-muted leading-relaxed">
                          Want something from a restaurant or shop not listed above (for example, <strong>Aloo Paratha from Punjab Daawat</strong>)? Enter the shop &amp; item below — we verify the shop &amp; item, confirm total + delivery fee on WhatsApp, pick it up, and deliver it to you.
                        </p>
                      </div>
                    </div>

                    <div className="rounded-xl bg-nd-surface border border-nd-border p-3 text-[11px] text-nd-text-muted space-y-1">
                      <p className="font-bold text-nd-text">
                        How Verification &amp; Refunds Work:
                      </p>
                      <p>
                        • We call/check that the shop is genuine and the item is available before dispatch.
                      </p>
                      <p>
                        • If an item turns out to be unavailable, <strong>50% of the delivery fee is deducted and the remaining amount is refunded</strong>.
                      </p>
                    </div>

                    <form
                      onSubmit={handleAddAnyShopCustomItem}
                      className="space-y-2.5"
                    >
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <input
                          type="text"
                          value={anyShopName}
                          onChange={(e) => setAnyShopName(e.target.value)}
                          disabled={!deliveryStatus.isOpen}
                          placeholder="Shop Name * (e.g. Punjab Daawat)"
                          className="rounded-xl bg-white border border-nd-border px-3 py-2 text-sm text-nd-text placeholder:text-nd-text-muted/65 focus:outline-none focus:border-nd-primary disabled:opacity-50"
                          required
                        />
                        <input
                          type="text"
                          value={anyShopLocation}
                          onChange={(e) => setAnyShopLocation(e.target.value)}
                          disabled={!deliveryStatus.isOpen}
                          placeholder="Shop Location (e.g. Mastana Chowk, Gokalpur)"
                          className="rounded-xl bg-white border border-nd-border px-3 py-2 text-sm text-nd-text placeholder:text-nd-text-muted/65 focus:outline-none focus:border-nd-primary disabled:opacity-50"
                        />
                      </div>

                      <div className="flex flex-col sm:flex-row gap-2.5">
                        <input
                          type="text"
                          value={anyItemName}
                          onChange={(e) => setAnyItemName(e.target.value)}
                          disabled={!deliveryStatus.isOpen}
                          placeholder="Item Name * (e.g. Aloo Paratha, Cold Coffee)"
                          className="flex-1 rounded-xl bg-white border border-nd-border px-3 py-2 text-sm text-nd-text placeholder:text-nd-text-muted/65 focus:outline-none focus:border-nd-primary disabled:opacity-50"
                          required
                        />
                        <div className="flex items-center justify-between sm:justify-start gap-2 rounded-xl bg-white border border-nd-border px-2 py-1">
                          <span className="text-xs font-semibold text-nd-text-muted pl-1">
                            Qty:
                          </span>
                          <div className="flex items-center">
                            <button
                              type="button"
                              disabled={!deliveryStatus.isOpen}
                              onClick={() =>
                                setAnyQty((q) => Math.max(1, q - 1))
                              }
                              className="p-1.5 text-nd-text-muted hover:text-nd-primary disabled:opacity-50 cursor-pointer"
                            >
                              <Minus className="w-3.5 h-3.5" />
                            </button>
                            <span className="px-2 text-xs font-bold tabular-nums">
                              {anyQty}
                            </span>
                            <button
                              type="button"
                              disabled={!deliveryStatus.isOpen}
                              onClick={() =>
                                setAnyQty((q) => Math.min(50, q + 1))
                              }
                              className="p-1.5 text-nd-text-muted hover:text-nd-primary disabled:opacity-50 cursor-pointer"
                            >
                              <Plus className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      </div>

                      <input
                        type="text"
                        value={anyNote}
                        onChange={(e) => setAnyNote(e.target.value)}
                        disabled={!deliveryStatus.isOpen}
                        placeholder="Optional note / instructions (e.g. With curd & butter, approx ₹90)"
                        className="w-full rounded-xl bg-white border border-nd-border px-3 py-2 text-xs sm:text-sm text-nd-text placeholder:text-nd-text-muted/65 focus:outline-none focus:border-nd-primary disabled:opacity-50"
                      />

                      <div className="flex flex-wrap items-center gap-3">
                        <button
                          type="submit"
                          disabled={
                            !deliveryStatus.isOpen ||
                            anyShopName.trim().length < 2 ||
                            anyItemName.trim().length < 2
                          }
                          className="inline-flex items-center gap-2 rounded-xl bg-nd-primary hover:bg-nd-primary-hover disabled:opacity-45 disabled:cursor-not-allowed text-nd-primary-fg font-bold px-4 py-2.5 text-xs sm:text-sm transition cursor-pointer"
                        >
                          <Plus className="w-4 h-4" />
                          <span>
                            {deliveryStatus.isOpen
                              ? 'Add Custom Shop Order to Cart'
                              : 'Deliveries Currently Paused'}
                          </span>
                        </button>

                        {anyAddedFlash && (
                          <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700">
                            <Check className="w-4 h-4" />
                            Added to cart!
                          </span>
                        )}
                      </div>
                    </form>

                    {unlistedCustomItems.length > 0 && (
                      <div className="pt-2 border-t border-nd-border/80 space-y-2">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-nd-text-muted">
                          Custom shop items in your cart:
                        </p>
                        <div className="space-y-1.5">
                          {unlistedCustomItems.map((c) => (
                            <div
                              key={c.id}
                              className="flex items-center justify-between gap-2 rounded-xl bg-white border border-nd-border px-3 py-2"
                            >
                              <div className="min-w-0">
                                <p className="text-xs font-bold text-nd-text truncate">
                                  {c.name}{' '}
                                  <span className="text-nd-primary font-semibold">
                                    · {c.customShopName}
                                  </span>
                                </p>
                                <p className="text-[11px] text-nd-text-muted truncate">
                                  {c.customShopLocation}
                                  {c.note ? ` · ${c.note}` : ''}
                                </p>
                              </div>
                              <div className="flex items-center bg-nd-primary text-nd-primary-fg rounded-lg font-bold shrink-0">
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleUpdateCustomQty(c.id, c.quantity - 1)
                                  }
                                  className="p-1.5 hover:bg-black/10 rounded-l-lg cursor-pointer"
                                >
                                  <Minus className="w-3 h-3" />
                                </button>
                                <span className="px-2 text-[11px] tabular-nums">
                                  {c.quantity}
                                </span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleUpdateCustomQty(c.id, c.quantity + 1)
                                  }
                                  className="p-1.5 hover:bg-black/10 rounded-r-lg cursor-pointer"
                                >
                                  <Plus className="w-3 h-3" />
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </section>
                )}
              </>
            )}
          </div>

          {/* Right: Desktop / Landscape Sticky Cart */}
          <aside className="hidden lg:block sticky top-20 h-[calc(100vh-6.5rem)]">
            <CartPanel
              cart={cart}
              customItems={customItems}
              shops={store.shops}
              menuItems={store.menuItems}
              config={store.config}
              deliveryStatus={deliveryStatus}
              now={now}
              customer={customer}
              onCustomerChange={handleCustomerChange}
              onUpdateQty={handleUpdateQty}
              onUpdateCustomQty={handleUpdateCustomQty}
              onClearCart={handleClearCart}
              onRemoveUnavailable={handleRemoveUnavailable}
              onSubmitOrder={handleSubmitOrder}
              onOpenTerms={openTerms}
            />
          </aside>
        </div>
        )}

        {/* Private Suggestions Box */}
        {!activePage && (
        <section className="mt-8 rounded-2xl bg-nd-muted/75 border border-nd-border p-4 sm:p-6">
          <div className="max-w-2xl space-y-3">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-nd-accent text-nd-accent-fg flex items-center justify-center shrink-0">
                <Lightbulb className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base font-extrabold text-nd-text">
                  Suggestions &amp; Requests
                </h2>
                <p className="text-xs text-nd-text-muted mt-0.5">
                  Want a new shop, specific item, or have feedback? Send it directly here — it goes privately to us (not through WhatsApp).
                </p>
              </div>
            </div>

            {suggestionSent ? (
              <div className="rounded-xl bg-emerald-100 border border-emerald-300 p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-xs font-bold text-emerald-900">
                  <Check className="w-4 h-4 text-emerald-700 shrink-0" />
                  <span>
                    Thanks! Your suggestion has been received privately.
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setSuggestionSent(false)}
                  className="text-xs font-bold text-emerald-800 hover:underline cursor-pointer"
                >
                  Send another
                </button>
              </div>
            ) : (
              <form onSubmit={handleSubmitSuggestion} className="space-y-2.5">
                <input
                  type="text"
                  value={suggestionName}
                  onChange={(e) => setSuggestionName(e.target.value)}
                  placeholder="Your name or contact (optional — leave blank to stay anonymous)"
                  maxLength={80}
                  className="w-full rounded-xl bg-white border border-nd-border px-3.5 py-2 text-sm text-nd-text placeholder:text-nd-text-muted/65 focus:outline-none focus:border-nd-primary"
                />
                <textarea
                  rows={3}
                  value={suggestionText}
                  onChange={(e) => setSuggestionText(e.target.value)}
                  placeholder="e.g. Please add momos from Gokalpur Gate, or open till 2 AM on weekends..."
                  maxLength={800}
                  required
                  className="w-full rounded-xl bg-white border border-nd-border px-3.5 py-2 text-sm text-nd-text placeholder:text-nd-text-muted/65 focus:outline-none focus:border-nd-primary resize-none"
                />

                {suggestionError && (
                  <p className="text-xs font-medium text-rose-800 bg-rose-100 border border-rose-300 rounded-lg px-3 py-2">
                    {suggestionError}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={suggestionSending}
                  className="inline-flex items-center gap-2 rounded-xl bg-nd-primary hover:bg-nd-primary-hover disabled:opacity-50 text-nd-primary-fg font-bold px-4 py-2.5 text-xs sm:text-sm transition cursor-pointer"
                >
                  <Send className="w-4 h-4" />
                  <span>
                    {suggestionSending ? 'Sending...' : 'Send Suggestion'}
                  </span>
                </button>
              </form>
            )}
          </div>
        </section>
        )}

        {/* Footer with Terms & Conditions Link */}
        <footer className="mt-8 pt-5 border-t border-nd-border flex flex-wrap items-center justify-between gap-3 text-xs text-nd-text-muted">
          <p>
            <strong className="text-nd-text">
              {store.config.brandName || 'NightDrop'}
            </strong>{' '}
            · Gokalpur to Mastana Chowk ·{' '}
            {store.config.operatingHoursLabel || 'After 8:30 PM'}
          </p>
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={openReviews}
              className="inline-flex items-center gap-1.5 font-bold text-nd-primary hover:underline cursor-pointer"
            >
              <Star className="w-3.5 h-3.5" />
              <span>Reviews</span>
            </button>
            <button
              type="button"
              onClick={openTerms}
              className="inline-flex items-center gap-1.5 font-bold text-nd-primary hover:underline cursor-pointer"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>Terms &amp; Conditions</span>
            </button>
          </div>
        </footer>
      </main>

      {/* Mobile Sticky Bottom Cart Bar */}
      {cartSummary.totalItems > 0 && (
        <div className="lg:hidden fixed bottom-0 inset-x-0 z-30 p-3 bg-gradient-to-t from-nd-surface via-nd-surface/95 to-transparent">
          <button
            type="button"
            onClick={() => setMobileCartOpen(true)}
            className="w-full flex items-center justify-between rounded-2xl bg-nd-primary hover:bg-nd-primary-hover text-nd-primary-fg px-4 py-3.5 font-bold shadow-xl shadow-nd-primary/25 cursor-pointer"
          >
            <div className="flex items-center gap-2.5 text-left">
              <ShoppingBag className="w-5 h-5" />
              <div>
                <p className="text-sm leading-tight">
                  {cartSummary.totalItems}{' '}
                  {cartSummary.totalItems === 1 ? 'item' : 'items'} in cart
                </p>
                <p className="text-[11px] opacity-90 font-semibold">
                  {cartSummary.subtotal > 0
                    ? `Items ₹${cartSummary.subtotal}${cartSummary.customCount > 0 ? ' + custom' : ''} · Delivery ${deliveryFeeLabel}`
                    : `Custom order · Delivery ${deliveryFeeLabel}`}
                </p>
              </div>
            </div>
            <span className="text-sm font-extrabold bg-nd-accent text-nd-accent-fg px-3 py-1 rounded-xl">
              View Cart →
            </span>
          </button>
        </div>
      )}

      {/* Mobile Cart Drawer */}
      {mobileCartOpen && (
        <div className="lg:hidden fixed inset-0 z-50 bg-black/55 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="w-full sm:max-w-lg h-[92vh] sm:h-[85vh]">
            <CartPanel
              cart={cart}
              customItems={customItems}
              shops={store.shops}
              menuItems={store.menuItems}
              config={store.config}
              deliveryStatus={deliveryStatus}
              now={now}
              customer={customer}
              onCustomerChange={handleCustomerChange}
              onUpdateQty={handleUpdateQty}
              onUpdateCustomQty={handleUpdateCustomQty}
              onClearCart={handleClearCart}
              onRemoveUnavailable={handleRemoveUnavailable}
              onSubmitOrder={handleSubmitOrder}
              onOpenTerms={openTerms}
              onCloseDrawer={() => setMobileCartOpen(false)}
              isDrawer
            />
          </div>
        </div>
      )}

      {/* WhatsApp Handoff Confirmation Modal */}
      {submittedOrder && (
        <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-nd-surface border border-nd-border p-5 space-y-4 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-xl bg-emerald-100 border border-emerald-300 text-emerald-700 flex items-center justify-center">
                  <MessageCircle className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-base text-nd-text">
                    Complete Order on WhatsApp
                  </h3>
                  <p className="text-xs text-nd-text-muted">
                    Order ID:{' '}
                    <span className="font-bold text-nd-primary">
                      #{submittedOrder.orderCode}
                    </span>{' '}
                    ·{' '}
                    {submittedOrder.subtotal > 0
                      ? `Items ₹${submittedOrder.subtotal} + delivery`
                      : 'Custom order + delivery'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSubmittedOrder(null)}
                className="p-1 text-nd-text-muted hover:text-nd-text cursor-pointer"
                aria-label="Close"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <p className="text-xs text-nd-text-muted leading-relaxed">
              Send this message on WhatsApp to confirm availability, get the exact delivery fee ({submittedOrder.deliveryFeeLabel}), and pay via UPI before dispatch.
            </p>

            <pre className="max-h-48 overflow-y-auto rounded-xl bg-nd-muted border border-nd-border p-3 text-xs text-nd-text whitespace-pre-wrap font-sans">
              {submittedOrder.whatsappMessage}
            </pre>

            <div className="flex flex-col sm:flex-row gap-2.5">
              <a
                href={submittedOrder.whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex-1 flex items-center justify-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold py-2.5 px-4 text-sm transition"
              >
                <MessageCircle className="w-4 h-4" />
                <span>Open WhatsApp</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>

              <button
                type="button"
                onClick={() =>
                  handleCopyMessage(submittedOrder.whatsappMessage)
                }
                className="flex items-center justify-center gap-2 rounded-xl bg-nd-muted hover:bg-nd-border/60 border border-nd-border text-nd-text font-semibold py-2.5 px-4 text-sm transition cursor-pointer"
              >
                {copied ? (
                  <>
                    <Check className="w-4 h-4 text-emerald-700" />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-4 h-4" />
                    <span>Copy Text</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Past Orders Modal (localStorage) */}
      {historyOpen && (
        <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-lg max-h-[85vh] flex flex-col rounded-2xl bg-nd-surface border border-nd-border overflow-hidden shadow-2xl">
            <div className="flex items-center justify-between px-4 py-3.5 border-b border-nd-border bg-nd-muted">
              <div className="flex items-center gap-2">
                <History className="w-4 h-4 text-nd-primary" />
                <h3 className="font-bold text-sm text-nd-text">
                  Your Past Orders (Saved on Device)
                </h3>
              </div>
              <div className="flex items-center gap-2">
                {orderHistory.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setOrderHistory(clearOrderHistory())}
                    className="text-xs text-nd-text-muted hover:text-nd-primary flex items-center gap-1 px-2 py-1 rounded-lg cursor-pointer font-medium"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Clear
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setHistoryOpen(false)}
                  className="p-1 text-nd-text-muted hover:text-nd-text cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {orderHistory.length === 0 ? (
                <p className="text-xs text-nd-text-muted text-center py-8">
                  No orders placed from this browser yet.
                </p>
              ) : (
                orderHistory.map((ord) => (
                  <div
                    key={ord.orderCode}
                    className="rounded-xl bg-nd-muted/50 border border-nd-border p-3.5 space-y-2"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-extrabold text-nd-primary">
                        #{ord.orderCode}
                      </span>
                      <span className="text-[11px] text-nd-text-muted">
                        {new Date(ord.createdAt).toLocaleString()}
                      </span>
                    </div>
                    <div className="text-xs text-nd-text-muted space-y-1">
                      {ord.groupedShops.map((g) => (
                        <div key={g.shopId}>
                          <span className="font-bold text-nd-text">
                            {g.shopName}:
                          </span>{' '}
                          {g.items
                            .map((i) =>
                              i.isCustom
                                ? `${i.name} (Custom) x${i.quantity}`
                                : `${i.name} x${i.quantity}`
                            )
                            .join(', ')}
                        </div>
                      ))}
                    </div>
                    <div className="flex items-center justify-between pt-2 border-t border-nd-border">
                      <span className="text-xs font-bold text-nd-text">
                        {ord.subtotal > 0
                          ? `Items: ₹${ord.subtotal}${ord.hasCustomItems ? ' + custom' : ''} + delivery`
                          : 'Custom order + delivery'}
                      </span>
                      <a
                        href={ord.whatsappUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700 hover:text-emerald-800"
                      >
                        <MessageCircle className="w-3.5 h-3.5" />
                        Open WhatsApp
                      </a>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
