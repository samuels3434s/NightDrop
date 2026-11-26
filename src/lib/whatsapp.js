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

  for (const group of groupedShops) {
    lines.push(`*${group.shopName}* (${group.shopLocation})`);
    for (const item of group.items) {
      lines.push(`• ${item.name} x${item.quantity} = ₹${item.lineTotal}`);
    }
    lines.push('');
  }

  lines.push(
    `*Payment Summary (Pay via WhatsApp)*`,
    `Items Subtotal: ₹${subtotal}`,
    `Delivery Fee: Decided per order (${deliveryFeeLabel})`,
    `*Total: ₹${subtotal} + Delivery Fee*`,
    '',
    `Please confirm item availability, exact delivery fee, and share UPI / QR here so I can pay before dispatch.`
  );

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
