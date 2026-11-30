import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ExternalLink,
  MessageCircle,
  Minus,
  Plus,
  ShoppingBag,
  ShoppingBasket,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { getItemVariants, parseCartKey } from '../lib/priceUtils';
import { getEffectiveShopStatus } from '../lib/timeUtils';
import { VegBadge } from './VegBadge';

export function CartPanel({
  cart,
  customItems = [],
  shops,
  menuItems,
  config,
  deliveryStatus,
  now,
  customer,
  onCustomerChange,
  onUpdateQty,
  onUpdateCustomQty,
  onClearCart,
  onRemoveUnavailable,
  onSubmitOrder,
  onOpenTerms,
  onCloseDrawer,
  isDrawer = false,
}) {
  const [formError, setFormError] = useState('');

  const {
    groupedShops,
    unavailableEntries,
    subtotal,
    customCount,
    totalCount,
    hasItems,
  } = useMemo(() => {
    const shopMap = new Map(shops.map((s) => [s.id, s]));
    const itemMap = new Map(menuItems.map((m) => [m.id, m]));
    const groups = new Map();
    const unavailable = [];
    let sub = 0;
    let cCount = 0;
    let count = 0;

    for (const [cartKey, qty] of Object.entries(cart)) {
      if (!qty || qty <= 0) continue;
      count += qty;
      const { itemId, variantIndex } = parseCartKey(cartKey);
      const item = itemMap.get(itemId);
      const shop = item ? shopMap.get(item.shopId) : null;
      const variants = item ? getItemVariants(item) : [];
      const selectedVariant =
        variantIndex !== null ? variants[variantIndex] || null : null;

      const variantInvalid =
        (variantIndex !== null && !selectedVariant) ||
        (variantIndex === null && variants.length > 1);

      const shopStatus = shop
        ? getEffectiveShopStatus(shop, deliveryStatus, now)
        : null;

      if (
        !item ||
        !shop ||
        !shopStatus?.isOpen ||
        !item.isAvailable ||
        variantInvalid
      ) {
        unavailable.push({
          kind: 'menu',
          key: cartKey,
          qty,
          name: item?.name || 'Removed item',
          reason:
            !item || !shop
              ? 'Item no longer exists'
              : !shopStatus?.isOpen
              ? shopStatus?.reason || `${shop.name} is currently closed`
              : variantInvalid
              ? 'Selected option updated'
              : 'Out of stock',
        });
        continue;
      }

      const unitPrice = selectedVariant ? selectedVariant.price : item.price;
      const displayName = selectedVariant
        ? `${item.name} (${selectedVariant.label})`
        : item.name;
      const lineTotal = unitPrice * qty;
      sub += lineTotal;

      if (!groups.has(shop.id)) {
        groups.set(shop.id, {
          shopId: shop.id,
          shopName: shop.name,
          shopLocation: shop.location,
          items: [],
        });
      }
      groups.get(shop.id).items.push({
        isCustom: false,
        cartKey,
        itemId: item.id,
        name: displayName,
        price: unitPrice,
        vegType: item.vegType,
        quantity: qty,
        lineTotal,
      });
    }

    for (const custom of customItems) {
      if (!custom || !custom.quantity || custom.quantity <= 0) continue;
      count += custom.quantity;

      // Direct Grocery list item (no specific shop)
      if (custom.isGrocery && !custom.shopId) {
        const groupKey = 'grocery:list';
        cCount += custom.quantity;
        if (!groups.has(groupKey)) {
          groups.set(groupKey, {
            shopId: groupKey,
            shopName: 'Grocery & Essentials',
            shopLocation: 'Sourced from open nearby stores',
            isGrocery: true,
            isCustomShop: false,
            items: [],
          });
        }
        groups.get(groupKey).items.push({
          isCustom: true,
          isGrocery: true,
          cartKey: custom.id,
          name: custom.name,
          note: custom.note || '',
          quantity: custom.quantity,
          lineTotal: 0,
        });
        continue;
      }

      // Unlisted / custom shop order (e.g. "Punjab Daawat")
      if (!custom.shopId) {
        if (config.allowCustomShopOrders === false) {
          unavailable.push({
            kind: 'custom',
            key: custom.id,
            qty: custom.quantity,
            name: `${custom.name} (${custom.customShopName || 'Custom Shop'})`,
            reason: 'Custom shop orders are currently disabled',
          });
          continue;
        }

        const shopName = String(custom.customShopName || 'Custom Shop').trim();
        const shopLocation =
          String(custom.customShopLocation || '').trim() ||
          'Gokalpur – Mastana Chowk';
        const groupKey = `custom:${shopName.toLowerCase()}`;

        cCount += custom.quantity;
        if (!groups.has(groupKey)) {
          groups.set(groupKey, {
            shopId: groupKey,
            shopName,
            shopLocation,
            isCustomShop: true,
            items: [],
          });
        }
        groups.get(groupKey).items.push({
          isCustom: true,
          cartKey: custom.id,
          name: custom.name,
          note: custom.note || '',
          quantity: custom.quantity,
          lineTotal: 0,
        });
        continue;
      }

      const shop = shopMap.get(custom.shopId);
      const shopStatus = shop
        ? getEffectiveShopStatus(shop, deliveryStatus, now)
        : null;

      if (!shop || !shopStatus?.isOpen) {
        unavailable.push({
          kind: 'custom',
          key: custom.id,
          qty: custom.quantity,
          name: `${custom.name} (Custom)`,
          reason: !shop
            ? 'Shop no longer exists'
            : shopStatus?.reason || `${shop.name} is currently closed`,
        });
        continue;
      }

      cCount += custom.quantity;
      if (!groups.has(shop.id)) {
        groups.set(shop.id, {
          shopId: shop.id,
          shopName: shop.name,
          shopLocation: shop.location,
          isCustomShop: false,
          items: [],
        });
      }
      groups.get(shop.id).items.push({
        isCustom: true,
        cartKey: custom.id,
        name: custom.name,
        note: custom.note || '',
        quantity: custom.quantity,
        lineTotal: 0,
      });
    }

    return {
      groupedShops: Array.from(groups.values()),
      unavailableEntries: unavailable,
      subtotal: sub,
      customCount: cCount,
      totalCount: count,
      hasItems: count > 0,
    };
  }, [cart, customItems, shops, menuItems, config.allowCustomShopOrders, deliveryStatus, now]);

  const deliveryFeeLabel = config.deliveryFeeLabel || 'As low as ₹20';

  const handleCheckoutSubmit = (e) => {
    e.preventDefault();
    setFormError('');

    if (!deliveryStatus.isOpen) {
      setFormError(deliveryStatus.reason);
      return;
    }
    if (unavailableEntries.length > 0) {
      setFormError('Please remove unavailable items before ordering.');
      return;
    }
    if (groupedShops.length === 0) {
      setFormError('Your cart is empty.');
      return;
    }

    const cleanName = customer.name.trim();
    const cleanDigits = customer.phone.replace(/\D/g, '');
    const cleanLocation = customer.location.trim();
    const cleanAddress = customer.address.trim();

    if (cleanName.length < 2) {
      setFormError('Please enter your name.');
      return;
    }
    if (cleanDigits.length < 10 || cleanDigits.length > 13) {
      setFormError('Please enter a valid 10-digit contact / WhatsApp number.');
      return;
    }
    if (cleanLocation.length < 2) {
      setFormError(
        'Please enter your location (e.g., Gokalpur / Mastana Chowk).'
      );
      return;
    }
    if (cleanAddress.length < 4) {
      setFormError('Please enter your hostel/room/house address or landmark.');
      return;
    }

    onSubmitOrder({
      groupedShops,
      subtotal,
      hasCustomItems: customCount > 0,
      deliveryFeeLabel,
      customer: {
        name: cleanName,
        phone:
          cleanDigits.length === 10 ? cleanDigits : cleanDigits.slice(-10),
        location: cleanLocation,
        address: cleanAddress,
        notes: customer.notes.trim(),
      },
    });
  };

  return (
    <div className="flex flex-col h-full bg-nd-surface border border-nd-border rounded-2xl overflow-hidden shadow-lg shadow-nd-text/5">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3.5 border-b border-nd-border bg-nd-muted">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-nd-primary text-nd-primary-fg flex items-center justify-center">
            <ShoppingBag className="w-4 h-4" />
          </div>
          <div>
            <h2 className="font-bold text-base text-nd-text leading-tight">
              Your Cart
            </h2>
            <p className="text-xs text-nd-text-muted">
              {totalCount === 0
                ? 'Add items from open shops'
                : `${totalCount} ${totalCount === 1 ? 'item' : 'items'} · ${groupedShops.length} ${groupedShops.length === 1 ? 'shop' : 'shops'}`}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {hasItems && (
            <button
              type="button"
              onClick={onClearCart}
              className="text-xs text-nd-text-muted hover:text-nd-primary transition px-2 py-1 rounded-lg hover:bg-nd-surface flex items-center gap-1 cursor-pointer font-medium"
              title="Clear cart"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Clear
            </button>
          )}
          {isDrawer && (
            <button
              type="button"
              onClick={onCloseDrawer}
              className="p-1.5 rounded-lg text-nd-text-muted hover:text-nd-text hover:bg-nd-surface cursor-pointer"
              aria-label="Close cart"
            >
              <X className="w-5 h-5" />
            </button>
          )}
        </div>
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {!hasItems ? (
          <div className="py-12 text-center space-y-2.5">
            <div className="w-12 h-12 mx-auto rounded-full bg-nd-muted flex items-center justify-center text-nd-primary">
              <ShoppingBag className="w-6 h-6" />
            </div>
            <p className="text-sm font-bold text-nd-text">Your cart is empty</p>
            <p className="text-xs text-nd-text-muted max-w-[240px] mx-auto">
              Open any food shop or switch to Grocery to add items, then confirm &amp; pay on WhatsApp.
            </p>
          </div>
        ) : (
          <>
            {unavailableEntries.length > 0 && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-300 space-y-2">
                <div className="flex items-start gap-2 text-rose-900 text-xs font-semibold">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
                  <div>
                    <p>Some items in your cart are currently unavailable:</p>
                    <ul className="mt-1 space-y-0.5 text-rose-700 list-disc list-inside font-normal">
                      {unavailableEntries.map((u) => (
                        <li key={`${u.kind}:${u.key}`}>
                          {u.name} ({u.reason})
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onRemoveUnavailable(unavailableEntries)}
                  className="text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 px-2.5 py-1 rounded-lg transition cursor-pointer"
                >
                  Remove unavailable items
                </button>
              </div>
            )}

            {/* Grouped shop items */}
            <div className="space-y-3">
              {groupedShops.map((group) => (
                <div
                  key={group.shopId}
                  className="rounded-xl bg-nd-muted/55 border border-nd-border p-3 space-y-2.5"
                >
                  <div className="flex items-center justify-between border-b border-nd-border pb-2 gap-2">
                    <div>
                      <p className="text-xs font-extrabold text-nd-primary uppercase tracking-wide">
                        {group.shopName}
                      </p>
                      <p className="text-[11px] text-nd-text-muted">
                        {group.shopLocation}
                      </p>
                    </div>
                    {group.isGrocery ? (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-nd-primary text-nd-primary-fg shrink-0">
                        Grocery
                      </span>
                    ) : group.isCustomShop ? (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-nd-accent/45 text-nd-text shrink-0">
                        Custom Shop
                      </span>
                    ) : null}
                  </div>
                  <div className="space-y-2">
                    {group.items.map((item) => (
                      <div
                        key={item.cartKey}
                        className="flex items-center justify-between gap-2 text-sm"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          {item.isGrocery ? (
                            <span className="inline-flex items-center gap-0.5 text-[10px] font-extrabold uppercase px-1.5 py-0.5 rounded bg-nd-primary/15 text-nd-primary shrink-0">
                              <ShoppingBasket className="w-2.5 h-2.5" />
                              Grocery
                            </span>
                          ) : item.isCustom ? (
                            <span className="inline-flex items-center gap-0.5 text-[10px] font-extrabold uppercase px-1.5 py-0.5 rounded bg-nd-accent text-nd-accent-fg shrink-0">
                              <Sparkles className="w-2.5 h-2.5" />
                              Custom
                            </span>
                          ) : (
                            <VegBadge type={item.vegType} />
                          )}
                          <div className="min-w-0">
                            <p className="text-nd-text font-semibold truncate text-xs sm:text-sm">
                              {item.name}
                            </p>
                            <p className="text-[11px] text-nd-text-muted truncate">
                              {item.isCustom
                                ? item.note || 'Price confirmed on WhatsApp'
                                : `₹${item.price} each`}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <div className="flex items-center bg-nd-surface border border-nd-border rounded-lg">
                            <button
                              type="button"
                              onClick={() =>
                                item.isCustom
                                  ? onUpdateCustomQty?.(
                                      item.cartKey,
                                      item.quantity - 1
                                    )
                                  : onUpdateQty(item.cartKey, item.quantity - 1)
                              }
                              className="p-1.5 text-nd-text-muted hover:text-nd-primary cursor-pointer"
                              aria-label={`Decrease ${item.name}`}
                            >
                              <Minus className="w-3.5 h-3.5" />
                            </button>
                            <span className="px-2 text-xs font-bold text-nd-text tabular-nums">
                              {item.quantity}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                item.isCustom
                                  ? onUpdateCustomQty?.(
                                      item.cartKey,
                                      item.quantity + 1
                                    )
                                  : onUpdateQty(item.cartKey, item.quantity + 1)
                              }
                              className="p-1.5 text-nd-text-muted hover:text-nd-primary cursor-pointer"
                              aria-label={`Increase ${item.name}`}
                            >
                              <Plus className="w-3.5 h-3.5" />
                            </button>
                          </div>
                          <span className="w-14 text-right text-xs font-bold text-nd-text tabular-nums">
                            {item.isCustom ? 'TBD' : `₹${item.lineTotal}`}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>

            {/* Customer Details Form */}
            <form
              id="checkout-form"
              onSubmit={handleCheckoutSubmit}
              className="space-y-3 pt-2 border-t border-nd-border"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold uppercase tracking-wider text-nd-text-muted">
                  Delivery Details (Saved on device)
                </h3>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-2.5">
                <div>
                  <label className="block text-xs font-medium text-nd-text-muted mb-1">
                    Full Name *
                  </label>
                  <input
                    type="text"
                    value={customer.name}
                    onChange={(e) =>
                      onCustomerChange({ ...customer, name: e.target.value })
                    }
                    placeholder="e.g. Rohan Sharma"
                    className="w-full rounded-xl bg-white border border-nd-border px-3 py-2 text-sm text-nd-text placeholder:text-nd-text-muted/60 focus:outline-none focus:border-nd-primary"
                    required
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-nd-text-muted mb-1">
                    Contact / WhatsApp Number *
                  </label>
                  <input
                    type="tel"
                    inputMode="numeric"
                    value={customer.phone}
                    onChange={(e) =>
                      onCustomerChange({ ...customer, phone: e.target.value })
                    }
                    placeholder="10-digit mobile number"
                    className="w-full rounded-xl bg-white border border-nd-border px-3 py-2 text-sm text-nd-text placeholder:text-nd-text-muted/60 focus:outline-none focus:border-nd-primary"
                    required
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-nd-text-muted mb-1">
                  Your Location (Gokalpur – Mastana Chowk) *
                </label>
                <input
                  type="text"
                  value={customer.location}
                  onChange={(e) =>
                    onCustomerChange({ ...customer, location: e.target.value })
                  }
                  placeholder="Type your area, hostel, PG or chowk"
                  className="w-full rounded-xl bg-white border border-nd-border px-3 py-2 text-sm text-nd-text placeholder:text-nd-text-muted/60 focus:outline-none focus:border-nd-primary"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-nd-text-muted mb-1">
                  Complete Address / Room No. / Landmark *
                </label>
                <textarea
                  rows={2}
                  value={customer.address}
                  onChange={(e) =>
                    onCustomerChange({ ...customer, address: e.target.value })
                  }
                  placeholder="Room no., building/hostel name, nearby landmark"
                  className="w-full rounded-xl bg-white border border-nd-border px-3 py-2 text-sm text-nd-text placeholder:text-nd-text-muted/60 focus:outline-none focus:border-nd-primary resize-none"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-nd-text-muted mb-1">
                  Order Notes (Optional)
                </label>
                <input
                  type="text"
                  value={customer.notes}
                  onChange={(e) =>
                    onCustomerChange({ ...customer, notes: e.target.value })
                  }
                  placeholder="e.g. Call when at main gate, extra spicy"
                  className="w-full rounded-xl bg-white border border-nd-border px-3 py-2 text-sm text-nd-text placeholder:text-nd-text-muted/60 focus:outline-none focus:border-nd-primary"
                />
              </div>

              {/* Bill Summary */}
              <div className="rounded-xl bg-nd-muted p-3 space-y-2 border border-nd-border">
                {subtotal > 0 && (
                  <div className="flex justify-between text-xs text-nd-text-muted">
                    <span>Menu Items Subtotal</span>
                    <span className="tabular-nums text-nd-text font-bold">
                      ₹{subtotal}
                    </span>
                  </div>
                )}
                {customCount > 0 && (
                  <div className="flex justify-between text-xs text-nd-text-muted gap-2">
                    <span>Custom Items ({customCount})</span>
                    <span className="font-semibold text-nd-text">
                      Price on WhatsApp
                    </span>
                  </div>
                )}
                <div className="flex justify-between items-center text-xs text-nd-text-muted gap-2">
                  <span>Delivery Fee</span>
                  <span className="text-right font-semibold text-nd-primary">
                    {deliveryFeeLabel} (decided per order)
                  </span>
                </div>
                <div className="flex justify-between text-sm font-extrabold text-nd-text pt-2 border-t border-nd-border">
                  <span>Order Total</span>
                  <span className="tabular-nums text-nd-primary">
                    {subtotal > 0
                      ? customCount > 0
                        ? `₹${subtotal} + custom + delivery`
                        : `₹${subtotal} + delivery`
                      : 'Confirmed on WhatsApp'}
                  </span>
                </div>
                <div className="mt-2 flex items-start gap-2 rounded-lg bg-nd-accent/25 border border-nd-accent/60 px-2.5 py-2 text-[11px] text-nd-text">
                  <MessageCircle className="w-4 h-4 shrink-0 text-nd-primary mt-0.5" />
                  <span>
                    <strong>Pay via WhatsApp:</strong> Order confirmation/rejection, exact item/delivery pricing, and UPI payment happen on WhatsApp before dispatch.
                    {customCount > 0 && (
                      <>
                        {' '}
                        If a custom item is unavailable after verification, 50% of the delivery fee is deducted and the rest is refunded.
                      </>
                    )}{' '}
                    {onOpenTerms && (
                      <button
                        type="button"
                        onClick={onOpenTerms}
                        className="underline font-bold text-nd-primary hover:text-nd-primary-hover cursor-pointer"
                      >
                        Read Terms &amp; Conditions
                      </button>
                    )}
                  </span>
                </div>
              </div>

              {formError && (
                <p className="text-xs font-medium text-rose-800 bg-rose-100 border border-rose-300 rounded-lg px-3 py-2">
                  {formError}
                </p>
              )}
            </form>
          </>
        )}
      </div>

      {/* Footer CTA */}
      {hasItems && (
        <div className="p-4 border-t border-nd-border bg-nd-muted/70">
          <button
            type="submit"
            form="checkout-form"
            disabled={
              !deliveryStatus.isOpen ||
              unavailableEntries.length > 0 ||
              groupedShops.length === 0
            }
            className="w-full flex items-center justify-center gap-2 rounded-xl bg-nd-primary hover:bg-nd-primary-hover disabled:opacity-45 disabled:cursor-not-allowed text-nd-primary-fg font-bold py-3 px-4 text-sm transition cursor-pointer shadow-md shadow-nd-primary/20"
          >
            <MessageCircle className="w-4 h-4" />
            <span>
              {deliveryStatus.isOpen
                ? subtotal > 0
                  ? `Order & Pay via WhatsApp · ₹${subtotal} + delivery`
                  : 'Order & Pay via WhatsApp'
                : 'Deliveries Currently Paused'}
            </span>
            <ExternalLink className="w-3.5 h-3.5 opacity-90" />
          </button>
        </div>
      )}
    </div>
  );
}
