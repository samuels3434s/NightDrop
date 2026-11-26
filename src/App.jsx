import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  ChevronDown,
  Clock,
  Copy,
  ExternalLink,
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
  Store,
  Trash2,
  X,
} from 'lucide-react';
import { CartPanel } from './components/CartPanel';
import { VegBadge } from './components/VegBadge';
import {
  createSuggestion,
  DEFAULT_CONFIG,
  subscribeStore,
} from './lib/firestoreStore';
import {
  appendOrderHistory,
  clearOrderHistory,
  loadCart,
  loadCustomerProfile,
  loadOrderHistory,
  saveCart,
  saveCustomerProfile,
} from './lib/localUserStore';
import { getEffectiveDeliveryStatus } from './lib/timeUtils';
import {
  formatItemPrice,
  getItemCartCount,
  getItemVariants,
  makeCartKey,
  parseCartKey,
} from './lib/priceUtils';
import {
  buildWhatsAppUrl,
  formatWhatsAppOrderMessage,
  generateOrderCode,
} from './lib/whatsapp';

export default function App() {
  const [store, setStore] = useState({
    config: DEFAULT_CONFIG,
    shops: [],
    menuItems: [],
  });
  const [loading, setLoading] = useState(true);
  const [now, setNow] = useState(() => new Date());

  const [cart, setCart] = useState(() => loadCart());
  const [customer, setCustomer] = useState(() => loadCustomerProfile());
  const [orderHistory, setOrderHistory] = useState(() => loadOrderHistory());

  const [searchQuery, setSearchQuery] = useState('');
  const [vegFilter, setVegFilter] = useState('all'); // 'all' | 'veg' | 'non-veg' | 'egg'
  const [selectedShopId, setSelectedShopId] = useState('all');
  const [expandedShops, setExpandedShops] = useState({});
  const [expandedSections, setExpandedSections] = useState({});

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
    const timer = setInterval(() => setNow(new Date()), 30000);
    return () => clearInterval(timer);
  }, []);

  const handleUpdateQty = (itemId, nextQty) => {
    setCart((prev) => {
      const next = { ...prev };
      if (nextQty <= 0) {
        delete next[itemId];
      } else {
        next[itemId] = Math.min(50, nextQty);
      }
      saveCart(next);
      return next;
    });
  };

  const handleClearCart = () => {
    setCart({});
    saveCart({});
  };

  const handleRemoveUnavailable = (ids) => {
    setCart((prev) => {
      const next = { ...prev };
      for (const id of ids) delete next[id];
      saveCart(next);
      return next;
    });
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

  const shopsWithFilteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    return store.shops
      .filter((shop) =>
        selectedShopId === 'all' ? true : shop.id === selectedShopId
      )
      .map((shop) => {
        const shopMatches =
          !q ||
          shop.name.toLowerCase().includes(q) ||
          shop.location.toLowerCase().includes(q) ||
          shop.category.toLowerCase().includes(q);

        const items = store.menuItems.filter((item) => {
          if (item.shopId !== shop.id) return false;
          if (vegFilter !== 'all' && item.vegType !== vegFilter) return false;
          if (!q) return true;
          return (
            shopMatches ||
            item.name.toLowerCase().includes(q) ||
            item.category.toLowerCase().includes(q) ||
            item.description.toLowerCase().includes(q)
          );
        });

        return { ...shop, items, shopMatches };
      })
      .filter((shop) => {
        if (!q && vegFilter === 'all') return true;
        return (
          shop.items.length > 0 || (shop.shopMatches && vegFilter === 'all')
        );
      });
  }, [store.shops, store.menuItems, searchQuery, vegFilter, selectedShopId]);

  const cartSummary = useMemo(() => {
    const itemMap = new Map(store.menuItems.map((m) => [m.id, m]));
    const shopMap = new Map(store.shops.map((s) => [s.id, s]));
    let totalItems = 0;
    let subtotal = 0;
    for (const [cartKey, qty] of Object.entries(cart)) {
      if (!qty || qty <= 0) continue;
      totalItems += qty;
      const { itemId, variantIndex } = parseCartKey(cartKey);
      const item = itemMap.get(itemId);
      const shop = item ? shopMap.get(item.shopId) : null;
      if (item && shop && shop.isActive && item.isAvailable) {
        const variants = getItemVariants(item);
        const variant =
          variantIndex !== null ? variants[variantIndex] || null : null;
        if (variantIndex !== null && !variant) continue;
        if (variantIndex === null && variants.length > 1) continue;
        subtotal += (variant ? variant.price : item.price) * qty;
      }
    }
    return { totalItems, subtotal };
  }, [cart, store.menuItems, store.shops]);

  const handleSubmitOrder = ({
    groupedShops,
    subtotal,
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
      deliveryFeeLabel: feeLabel,
    });
    const whatsappUrl = buildWhatsAppUrl(store.config.whatsappNumber, message);

    const record = {
      orderCode,
      createdAt: new Date().toISOString(),
      customer: cleanCustomer,
      groupedShops,
      subtotal,
      deliveryFeeLabel: feeLabel,
      whatsappMessage: message,
      whatsappUrl,
    };

    const nextHistory = appendOrderHistory(record);
    setOrderHistory(nextHistory);
    setSubmittedOrder(record);
    setMobileCartOpen(false);
    setCart({});
    saveCart({});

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

  return (
    <div className="min-h-screen bg-nd-surface text-nd-text flex flex-col">
      {/* Top Navbar */}
      <header className="sticky top-0 z-30 border-b border-nd-border bg-nd-surface/95 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-4 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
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
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div className="hidden md:flex items-center gap-1.5 text-xs bg-nd-accent/30 border border-nd-accent text-nd-text font-semibold rounded-xl px-3 py-1.5">
              <Clock className="w-3.5 h-3.5 text-nd-primary" />
              <span>Delivery: {deliveryFeeLabel}</span>
            </div>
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

        {/* Responsive 2-column layout on landscape/desktop, single column on mobile */}
        <div className="grid grid-cols-1 lg:grid-cols-[1fr_390px] xl:grid-cols-[1fr_420px] gap-6 items-start">
          {/* Left: Browse Shops & Menus */}
          <div className="space-y-5 min-w-0">
            {/* Search & Filters */}
            <div className="rounded-2xl bg-nd-muted border border-nd-border p-3.5 space-y-3">
              <div className="flex flex-col sm:flex-row gap-2.5">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-nd-text-muted absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search shops, Maggi, momos, rolls, Gokalpur..."
                    className="w-full rounded-xl bg-white border border-nd-border pl-9 pr-3 py-2 text-sm text-nd-text placeholder:text-nd-text-muted/65 focus:outline-none focus:border-nd-primary"
                  />
                </div>

                {/* Veg/Non-veg filter */}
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

              {/* Quick Shop Selector */}
              {store.shops.length > 0 && (
                <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pt-1">
                  <button
                    type="button"
                    onClick={() => setSelectedShopId('all')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap transition cursor-pointer border ${
                      selectedShopId === 'all'
                        ? 'bg-nd-accent text-nd-accent-fg border-nd-accent'
                        : 'bg-nd-surface text-nd-text-muted border-nd-border hover:text-nd-text'
                    }`}
                  >
                    All Shops ({store.shops.length})
                  </button>
                  {store.shops.map((shop) => (
                    <button
                      key={shop.id}
                      type="button"
                      onClick={() => {
                        setSelectedShopId(shop.id);
                        setExpandedShops((prev) => ({
                          ...prev,
                          [shop.id]: true,
                        }));
                      }}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap transition cursor-pointer flex items-center gap-1.5 border ${
                        selectedShopId === shop.id
                          ? 'bg-nd-accent text-nd-accent-fg border-nd-accent'
                          : 'bg-nd-surface text-nd-text-muted border-nd-border hover:text-nd-text'
                      }`}
                    >
                      <span
                        className={`w-2 h-2 rounded-full ${
                          deliveryStatus.isOpen && shop.isActive
                            ? 'bg-emerald-600'
                            : 'bg-rose-600'
                        }`}
                      />
                      <span>{shop.name}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Shop List */}
            {loading ? (
              <div className="rounded-2xl bg-nd-muted/50 border border-nd-border p-12 text-center text-sm text-nd-text-muted">
                Loading shops and menus...
              </div>
            ) : store.shops.length === 0 ? (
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
            ) : shopsWithFilteredItems.length === 0 ? (
              <div className="rounded-2xl bg-nd-muted/60 border border-nd-border p-10 text-center space-y-2">
                <p className="text-sm font-bold text-nd-text">
                  No matching items found
                </p>
                <p className="text-xs text-nd-text-muted">
                  Try clearing your search or switching the dietary filter.
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                {shopsWithFilteredItems.map((shop) => {
                  const itemsByCategory = new Map();
                  for (const item of shop.items) {
                    const cat = item.category || 'Menu';
                    if (!itemsByCategory.has(cat)) itemsByCategory.set(cat, []);
                    itemsByCategory.get(cat).push(item);
                  }
                  const sections = Array.from(itemsByCategory.entries());
                  const isSearchingOrFiltering =
                    Boolean(searchQuery.trim()) || vegFilter !== 'all';
                  const isShopOpen =
                    isSearchingOrFiltering || Boolean(expandedShops[shop.id]);

                  const shopCartCount = shop.items.reduce(
                    (sum, item) => sum + getItemCartCount(cart, item.id),
                    0
                  );

                  const toggleShop = () => {
                    setExpandedShops((prev) => ({
                      ...prev,
                      [shop.id]: !prev[shop.id],
                    }));
                  };

                  const toggleSection = (category) => {
                    const key = `${shop.id}::${category}`;
                    setExpandedSections((prev) => ({
                      ...prev,
                      [key]: !prev[key],
                    }));
                  };

                  const allSectionsExpanded =
                    sections.length > 0 &&
                    sections.every(
                      ([cat]) => expandedSections[`${shop.id}::${cat}`]
                    );

                  const toggleAllSections = () => {
                    setExpandedSections((prev) => {
                      const next = { ...prev };
                      for (const [cat] of sections) {
                        next[`${shop.id}::${cat}`] = !allSectionsExpanded;
                      }
                      return next;
                    });
                  };

                  const shopEffectivelyOpen =
                    deliveryStatus.isOpen && shop.isActive;

                  return (
                    <section
                      key={shop.id}
                      className={`rounded-2xl border transition overflow-hidden shadow-sm ${
                        shopEffectivelyOpen
                          ? 'bg-nd-surface border-nd-border'
                          : 'bg-nd-muted/40 border-nd-border/70 opacity-85'
                      }`}
                    >
                      {/* Clickable Shop Header Dropdown */}
                      <button
                        type="button"
                        onClick={toggleShop}
                        aria-expanded={isShopOpen}
                        className={`w-full text-left p-4 sm:p-5 bg-nd-muted/70 hover:bg-nd-muted transition flex items-center justify-between gap-3 cursor-pointer ${
                          isShopOpen ? 'border-b border-nd-border' : ''
                        }`}
                      >
                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <h2 className="text-base sm:text-lg font-extrabold text-nd-text">
                              {shop.name}
                            </h2>
                            <span
                              className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full border ${
                                shopEffectivelyOpen
                                  ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                                  : 'bg-rose-100 text-rose-800 border-rose-300'
                              }`}
                            >
                              {!deliveryStatus.isOpen
                                ? 'Deliveries Paused'
                                : shop.isActive
                                ? 'Accepting Orders'
                                : 'Deliveries Off'}
                            </span>
                            {shopCartCount > 0 && (
                              <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-nd-primary text-nd-primary-fg">
                                {shopCartCount} in cart
                              </span>
                            )}
                          </div>
                          <div className="flex flex-wrap items-center gap-2 text-xs text-nd-text-muted">
                            <span className="inline-flex items-center gap-1 font-medium">
                              <MapPin className="w-3.5 h-3.5 text-nd-primary" />
                              {shop.location}
                            </span>
                            <span>·</span>
                            <span>{shop.category}</span>
                            <span>·</span>
                            <span className="font-semibold text-nd-text">
                              {sections.length}{' '}
                              {sections.length === 1 ? 'section' : 'sections'} ·{' '}
                              {shop.items.length}{' '}
                              {shop.items.length === 1 ? 'item' : 'items'}
                            </span>
                          </div>
                          {shop.description && (
                            <p className="text-xs text-nd-text-muted pt-0.5">
                              {shop.description}
                            </p>
                          )}
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <span className="hidden sm:inline-block text-xs font-bold text-nd-primary">
                            {isShopOpen ? 'Hide Menu' : 'View Menu'}
                          </span>
                          <span
                            className={`w-8 h-8 rounded-xl border border-nd-border bg-nd-surface flex items-center justify-center text-nd-text transition-transform duration-200 ${
                              isShopOpen ? 'rotate-180' : ''
                            }`}
                          >
                            <ChevronDown className="w-4 h-4" />
                          </span>
                        </div>
                      </button>

                      {/* Collapsible Shop Sections & Menu */}
                      {isShopOpen && (
                        <div className="p-4 sm:p-5 space-y-3">
                          {shop.items.length === 0 ? (
                            <p className="text-xs text-nd-text-muted italic">
                              No menu items match the current filter in this shop.
                            </p>
                          ) : (
                            <>
                              {sections.length > 1 && !isSearchingOrFiltering && (
                                <div className="flex items-center justify-between pb-1">
                                  <span className="text-xs font-medium text-nd-text-muted">
                                    Tap a section to open its items
                                  </span>
                                  <button
                                    type="button"
                                    onClick={toggleAllSections}
                                    className="text-xs font-bold text-nd-primary hover:underline cursor-pointer"
                                  >
                                    {allSectionsExpanded
                                      ? 'Collapse all'
                                      : 'Expand all'}
                                  </button>
                                </div>
                              )}

                              {sections.map(([category, catItems]) => {
                                const sectionKey = `${shop.id}::${category}`;
                                const isSectionOpen =
                                  isSearchingOrFiltering ||
                                  Boolean(expandedSections[sectionKey]);
                                const sectionCartCount = catItems.reduce(
                                  (sum, item) =>
                                    sum + getItemCartCount(cart, item.id),
                                  0
                                );

                                return (
                                  <div
                                    key={category}
                                    className="rounded-xl border border-nd-border overflow-hidden bg-nd-muted/35"
                                  >
                                    {/* Section Dropdown Trigger */}
                                    <button
                                      type="button"
                                      onClick={() => toggleSection(category)}
                                      aria-expanded={isSectionOpen}
                                      className={`w-full flex items-center justify-between gap-3 px-3.5 py-3 text-left bg-nd-muted/75 hover:bg-nd-muted transition cursor-pointer ${
                                        isSectionOpen
                                          ? 'border-b border-nd-border'
                                          : ''
                                      }`}
                                    >
                                      <div className="flex items-center gap-2 flex-wrap min-w-0">
                                        <h3 className="text-xs sm:text-sm font-extrabold uppercase tracking-wider text-nd-primary">
                                          {category}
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

                                    {/* Items inside Section */}
                                    {isSectionOpen && (
                                      <div className="p-3 grid grid-cols-1 md:grid-cols-2 gap-3 bg-nd-surface">
                                        {catItems.map((item) => {
                                          const variants = getItemVariants(item);
                                          const hasVariants = variants.length > 1;
                                          const singleKey = makeCartKey(item.id);
                                          const qty = cart[singleKey] || 0;
                                          const canOrder =
                                            shop.isActive &&
                                            item.isAvailable &&
                                            deliveryStatus.isOpen;

                                          return (
                                            <div
                                              key={item.id}
                                              className={`rounded-xl border p-3.5 flex flex-col gap-3 transition ${
                                                shop.isActive &&
                                                item.isAvailable
                                                  ? 'bg-white border-nd-border hover:border-nd-primary/50'
                                                  : 'bg-nd-muted/50 border-nd-border/60 opacity-65'
                                              }`}
                                            >
                                              <div className="flex items-start justify-between gap-3">
                                                <div className="space-y-1 min-w-0">
                                                  <div className="flex items-center gap-2">
                                                    <VegBadge
                                                      type={item.vegType}
                                                    />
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
                                                    {!deliveryStatus.isOpen ? (
                                                      <span className="inline-block text-[11px] font-bold text-rose-800 bg-rose-100 border border-rose-300 px-2.5 py-1.5 rounded-lg">
                                                        Paused
                                                      </span>
                                                    ) : !shop.isActive ? (
                                                      <span className="inline-block text-[11px] font-bold text-rose-800 bg-rose-100 border border-rose-300 px-2.5 py-1.5 rounded-lg">
                                                        Shop Off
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
                                                          disabled={!canOrder}
                                                          className="p-2 hover:bg-black/10 rounded-r-xl disabled:opacity-50 cursor-pointer"
                                                          aria-label={`Add one ${item.name}`}
                                                        >
                                                          <Plus className="w-3.5 h-3.5" />
                                                        </button>
                                                      </div>
                                                    ) : (
                                                      <button
                                                        type="button"
                                                        onClick={() =>
                                                          handleUpdateQty(
                                                            singleKey,
                                                            1
                                                          )
                                                        }
                                                        disabled={!canOrder}
                                                        className="px-3.5 py-1.5 rounded-xl text-xs font-bold border-2 border-nd-primary text-nd-primary hover:bg-nd-primary hover:text-nd-primary-fg disabled:opacity-40 disabled:cursor-not-allowed transition cursor-pointer"
                                                      >
                                                        + Add
                                                      </button>
                                                    )}
                                                  </div>
                                                )}

                                                {hasVariants &&
                                                  (!deliveryStatus.isOpen ||
                                                    !shop.isActive ||
                                                    !item.isAvailable) && (
                                                    <div className="shrink-0 pt-0.5">
                                                      <span
                                                        className={`inline-block text-[11px] font-bold px-2.5 py-1.5 rounded-lg border ${
                                                          !deliveryStatus.isOpen ||
                                                          !shop.isActive
                                                            ? 'text-rose-800 bg-rose-100 border-rose-300'
                                                            : 'text-nd-text-muted bg-nd-muted border-nd-border'
                                                        }`}
                                                      >
                                                        {!deliveryStatus.isOpen
                                                          ? 'Paused'
                                                          : !shop.isActive
                                                          ? 'Shop Off'
                                                          : 'Out of Stock'}
                                                      </span>
                                                    </div>
                                                  )}
                                              </div>

                                              {/* Variant Options (Half / Full etc.) */}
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
                                                              handleUpdateQty(
                                                                vKey,
                                                                1
                                                              )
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
                                  </div>
                                );
                              })}
                            </>
                          )}
                        </div>
                      )}
                    </section>
                  );
                })}
              </div>
            )}
          </div>

          {/* Right: Desktop / Landscape Sticky Cart */}
          <aside className="hidden lg:block sticky top-20 h-[calc(100vh-6.5rem)]">
            <CartPanel
              cart={cart}
              shops={store.shops}
              menuItems={store.menuItems}
              config={store.config}
              deliveryStatus={deliveryStatus}
              customer={customer}
              onCustomerChange={handleCustomerChange}
              onUpdateQty={handleUpdateQty}
              onClearCart={handleClearCart}
              onRemoveUnavailable={handleRemoveUnavailable}
              onSubmitOrder={handleSubmitOrder}
            />
          </aside>
        </div>

        {/* Private Suggestions Box */}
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
                  Items ₹{cartSummary.subtotal} · Delivery {deliveryFeeLabel}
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
              shops={store.shops}
              menuItems={store.menuItems}
              config={store.config}
              deliveryStatus={deliveryStatus}
              customer={customer}
              onCustomerChange={handleCustomerChange}
              onUpdateQty={handleUpdateQty}
              onClearCart={handleClearCart}
              onRemoveUnavailable={handleRemoveUnavailable}
              onSubmitOrder={handleSubmitOrder}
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
                    · Items ₹{submittedOrder.subtotal} + delivery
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
                            .map((i) => `${i.name} x${i.quantity}`)
                            .join(', ')}
                        </div>
                      ))}
                    </div>
                    <div className="flex items-center justify-between pt-2 border-t border-nd-border">
                      <span className="text-xs font-bold text-nd-text">
                        Items: ₹{ord.subtotal} + delivery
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
