export function normalizeWhatsAppNumber(raw) {
  const digits = String(raw || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.length === 10) return `91${digits}`;
  return digits;
}

export function generateOrderCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  for (let i = 0; i < 4; i++) {
    suffix += chars[Math.floor(Math.random() * chars.length)];
  }
  return `ND-${suffix}`;
}

export function formatWhatsAppOrderMessage({
  brandName,
  orderCode,
  customer,
  groupedShops,
  subtotal,
  hasCustomItems = false,
  deliveryFeeLabel = 'As low as ₹20',
}) {
  const lines = [
    `*${brandName || 'NightDrop'} — New Order*`,
    `Order ID: *#${orderCode}*`,
    '',
    `*Customer Details*`,
    `Name: ${customer.name}`,
    `Phone: ${customer.phone}`,
    `Location: ${customer.location}`,
    `Address: ${customer.address}`,
  ];

  if (customer.notes && customer.notes.trim()) {
    lines.push(`Notes: ${customer.notes.trim()}`);
  }

  lines.push('', `*Order Items*`);

  let detectedCustom = hasCustomItems;
  for (const group of groupedShops) {
    const tag = group.isGrocery
      ? ' [Grocery]'
      : group.isCustomShop
      ? ' [Custom Shop]'
      : '';
    lines.push(`*${group.shopName}* (${group.shopLocation})${tag}`);
    for (const item of group.items) {
      if (item.isGrocery) {
        detectedCustom = true;
        const notePart = item.note ? ` (${item.note})` : '';
        lines.push(
          `• [GROCERY] ${item.name} x${item.quantity}${notePart} — Price if available on WhatsApp`
        );
      } else if (item.isCustom) {
        detectedCustom = true;
        const notePart = item.note ? ` (${item.note})` : '';
        lines.push(
          `• [CUSTOM] ${item.name} x${item.quantity}${notePart} — Price on WhatsApp`
        );
      } else {
        lines.push(`• ${item.name} x${item.quantity} = ₹${item.lineTotal}`);
      }
    }
    lines.push('');
  }

  lines.push(`*Payment Summary (Pay via WhatsApp)*`);

  if (detectedCustom && subtotal > 0) {
    lines.push(
      `Menu Items Subtotal: ₹${subtotal}`,
      `Custom Items: Price confirmed on WhatsApp`,
      `Delivery Fee: Decided per order (${deliveryFeeLabel})`,
      `*Total: ₹${subtotal} + Custom Items + Delivery Fee*`
    );
  } else if (detectedCustom) {
    lines.push(
      `Items: Custom order (prices confirmed on WhatsApp)`,
      `Delivery Fee: Decided per order (${deliveryFeeLabel})`,
      `*Total: Custom Items + Delivery Fee*`
    );
  } else {
    lines.push(
      `Items Subtotal: ₹${subtotal}`,
      `Delivery Fee: Decided per order (${deliveryFeeLabel})`,
      `*Total: ₹${subtotal} + Delivery Fee*`
    );
  }

  lines.push(
    '',
    `Please confirm item availability, exact delivery fee, and share UPI / QR here so I can pay before dispatch.`
  );

  if (detectedCustom) {
    lines.push(
      `_Custom order policy: If an item is unavailable after verification, 50% of the delivery fee is deducted and the remaining amount is refunded._`
    );
  }

  return lines.join('\n');
}

export function buildWhatsAppUrl(rawNumber, message) {
  const normalized = normalizeWhatsAppNumber(rawNumber);
  const encoded = encodeURIComponent(message);
  if (normalized) {
    return `https://wa.me/${normalized}?text=${encoded}`;
  }
  return `https://wa.me/?text=${encoded}`;
}
