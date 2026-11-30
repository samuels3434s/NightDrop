/**
 * Returns the YYYY-MM month key for an ISO timestamp in IST (Asia/Kolkata).
 */
export function getOrderMonthKey(isoString) {
  const date = isoString ? new Date(isoString) : new Date();
  if (Number.isNaN(date.getTime())) return getOrderMonthKey(new Date().toISOString());

  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: '2-digit',
    }).formatToParts(date);
    const year = parts.find((p) => p.type === 'year')?.value;
    const month = parts.find((p) => p.type === 'month')?.value;
    if (year && month) return `${year}-${month}`;
  } catch {
    // Fallback below if Intl timeZone parts unavailable
  }

  const utcMs = date.getTime() + 5.5 * 60 * 60 * 1000;
  const ist = new Date(utcMs);
  const y = ist.getUTCFullYear();
  const m = String(ist.getUTCMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

/**
 * Formats a YYYY-MM key (e.g. "2026-11") into a readable month label ("November 2026").
 */
export function formatMonthLabel(monthKey) {
  const match = /^(\d{4})-(\d{2})$/.exec(String(monthKey || ''));
  if (!match) return String(monthKey || 'All Months');
  const year = Number(match[1]);
  const monthIdx = Number(match[2]) - 1;
  const d = new Date(Date.UTC(year, monthIdx, 1));
  return d.toLocaleDateString('en-IN', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

/**
 * Computes item subtotal, delivery fee, and grand total for an order record.
 */
export function computeOrderTotals(order) {
  const groups = Array.isArray(order?.groupedShops) ? order.groupedShops : [];
  let itemsTotal = 0;
  let hasUnpricedItems = false;
  let itemCount = 0;

  if (groups.length > 0) {
    for (const group of groups) {
      const items = Array.isArray(group?.items) ? group.items : [];
      for (const item of items) {
        const qty = Math.max(1, Number(item?.quantity) || 1);
        itemCount += qty;
        const unitPrice = Number(item?.price);
        const lineTotal =
          Number.isFinite(unitPrice) && unitPrice > 0
            ? Math.round(unitPrice * qty)
            : Number(item?.lineTotal) > 0
            ? Math.round(Number(item.lineTotal))
            : 0;

        if (lineTotal > 0) {
          itemsTotal += lineTotal;
        } else {
          hasUnpricedItems = true;
        }
      }
    }
  } else if (Number(order?.subtotal) > 0) {
    itemsTotal = Math.round(Number(order.subtotal));
  }

  const deliveryFee = Math.max(0, Math.round(Number(order?.deliveryFee) || 0));
  return {
    itemsTotal,
    deliveryFee,
    grandTotal: itemsTotal + deliveryFee,
    hasUnpricedItems,
    itemCount,
  };
}

/**
 * Computes monthly totals across non-cancelled orders matching monthKey (or 'all').
 */
export function computeMonthlySummary(orders, monthKey = 'all') {
  const list = Array.isArray(orders) ? orders : [];
  let orderCount = 0;
  let itemsTotal = 0;
  let deliveryFeeTotal = 0;
  let totalAmount = 0;

  for (const order of list) {
    if (!order || order.status === 'cancelled') continue;
    const orderMonth = order.monthKey || getOrderMonthKey(order.createdAt);
    if (monthKey !== 'all' && orderMonth !== monthKey) continue;

    const totals = computeOrderTotals(order);
    orderCount += 1;
    itemsTotal += totals.itemsTotal;
    deliveryFeeTotal += totals.deliveryFee;
    totalAmount += totals.grandTotal;
  }

  return {
    orderCount,
    itemsTotal,
    deliveryFeeTotal,
    totalAmount,
  };
}
