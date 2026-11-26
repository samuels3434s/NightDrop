export function getDefaultVariantLabels(count) {
  if (count === 2) return ['Half', 'Full'];
  if (count === 3) return ['Small', 'Medium', 'Large'];
  return Array.from({ length: count }, (_, i) => `Option ${i + 1}`);
}

export function parsePriceInput(rawPrice, rawLabels = '') {
  const input = String(rawPrice ?? '').trim();
  if (!input) {
    return { valid: false, error: 'Please enter a price (e.g. 60 or 60/100).' };
  }

  const parts = input.split('/').map((part) =>
    part
      .trim()
      .replace(/^(₹|rs\.?)/i, '')
      .trim()
  );

  if (parts.some((p) => !p || !/^\d+(\.\d+)?$/.test(p))) {
    return {
      valid: false,
      error: 'Use numbers separated by "/" (e.g. 60 or 60/100 or 50/80/120).',
    };
  }

  const prices = parts.map((p) => Math.round(Number(p)));
  if (prices.some((p) => !Number.isFinite(p) || p <= 0 || p > 50000)) {
    return {
      valid: false,
      error: 'Each price must be greater than ₹0.',
    };
  }

  if (prices.length === 1) {
    return {
      valid: true,
      price: prices[0],
      priceDisplay: String(prices[0]),
      variants: [],
    };
  }

  const defaults = getDefaultVariantLabels(prices.length);
  const customLabels = String(rawLabels || '')
    .split('/')
    .map((l) => l.trim());

  const variants = prices.map((price, idx) => ({
    label: customLabels[idx] || defaults[idx],
    price,
  }));

  return {
    valid: true,
    price: Math.min(...prices),
    priceDisplay: prices.join('/'),
    variants,
  };
}

export function getItemVariants(item) {
  if (Array.isArray(item?.variants) && item.variants.length > 1) {
    return item.variants;
  }
  if (typeof item?.priceDisplay === 'string' && item.priceDisplay.includes('/')) {
    const parsed = parsePriceInput(item.priceDisplay);
    if (parsed.valid && parsed.variants.length > 1) {
      return parsed.variants;
    }
  }
  return [];
}

export function formatItemPrice(item) {
  const variants = getItemVariants(item);
  if (variants.length > 1) {
    return variants.map((v) => `₹${v.price}`).join(' / ');
  }
  return `₹${item?.price ?? 0}`;
}

export function makeCartKey(itemId, variantIndex = null) {
  if (variantIndex === null || variantIndex === undefined) {
    return String(itemId);
  }
  return `${itemId}::${variantIndex}`;
}

export function parseCartKey(cartKey) {
  const str = String(cartKey);
  const sepIndex = str.indexOf('::');
  if (sepIndex === -1) {
    return { itemId: str, variantIndex: null };
  }
  const itemId = str.slice(0, sepIndex);
  const idx = Number(str.slice(sepIndex + 2));
  return {
    itemId,
    variantIndex: Number.isInteger(idx) && idx >= 0 ? idx : null,
  };
}

export function getItemCartCount(cart, itemId) {
  let total = cart[itemId] || 0;
  const prefix = `${itemId}::`;
  for (const [key, qty] of Object.entries(cart)) {
    if (key.startsWith(prefix) && qty > 0) {
      total += qty;
    }
  }
  return total;
}
