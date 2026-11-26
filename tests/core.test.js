import assert from 'node:assert/strict';
import test from 'node:test';
import {
  getEffectiveDeliveryStatus,
  isWithinScheduleWindow,
} from '../src/lib/timeUtils.js';
import {
  buildWhatsAppUrl,
  formatWhatsAppOrderMessage,
  normalizeWhatsAppNumber,
} from '../src/lib/whatsapp.js';

test('normalizeWhatsAppNumber adds 91 prefix for 10-digit numbers and keeps full numbers', () => {
  assert.equal(normalizeWhatsAppNumber('9131653090'), '919131653090');
  assert.equal(normalizeWhatsAppNumber('+91 91316-53090'), '919131653090');
  assert.equal(normalizeWhatsAppNumber(''), '');
});

test('formatWhatsAppOrderMessage includes customer, grouped shops, fee display note, and Pay via WhatsApp', () => {
  const msg = formatWhatsAppOrderMessage({
    brandName: 'NightDrop',
    orderCode: 'ND-7X2P',
    customer: {
      name: 'Aman',
      phone: '9876543210',
      location: 'Mastana Chowk',
      address: 'Hostel B, Room 204',
      notes: 'Call at gate',
    },
    groupedShops: [
      {
        shopId: 's1',
        shopName: 'Gokalpur Chai',
        shopLocation: 'Gokalpur',
        items: [{ name: 'Cheese Maggi', quantity: 2, lineTotal: 120 }],
      },
    ],
    subtotal: 120,
    deliveryFeeLabel: 'As low as ₹20',
  });

  assert.match(msg, /NightDrop/);
  assert.match(msg, /#ND-7X2P/);
  assert.match(msg, /Gokalpur Chai/);
  assert.match(msg, /Cheese Maggi x2 = ₹120/);
  assert.match(msg, /As low as ₹20/);
  assert.match(msg, /Total: ₹120 \+ Delivery Fee/);
  assert.match(msg, /Pay via WhatsApp/);

  const url = buildWhatsAppUrl('919131653090', msg);
  assert.ok(url.startsWith('https://wa.me/919131653090?text='));
});

test('isWithinScheduleWindow handles overnight 8:30 PM to 2:00 AM IST window', () => {
  const openNight = new Date('2026-11-27T15:05:00Z');
  const openLateNight = new Date('2026-11-26T20:00:00Z');
  const beforeOpen = new Date('2026-11-27T13:30:00Z');

  assert.equal(isWithinScheduleWindow(openNight, '20:30', '02:00'), true);
  assert.equal(isWithinScheduleWindow(openLateNight, '20:30', '02:00'), true);
  assert.equal(isWithinScheduleWindow(beforeOpen, '20:30', '02:00'), false);
});

test('getEffectiveDeliveryStatus respects manual_on, manual_off, and auto_830pm', () => {
  const beforeOpen = new Date('2026-11-27T13:30:00Z');
  const afterOpen = new Date('2026-11-27T15:10:00Z');

  assert.equal(
    getEffectiveDeliveryStatus({ deliveryMode: 'manual_on' }, beforeOpen).isOpen,
    true
  );
  assert.equal(
    getEffectiveDeliveryStatus({ deliveryMode: 'manual_off' }, afterOpen).isOpen,
    false
  );
  assert.equal(
    getEffectiveDeliveryStatus(
      {
        deliveryMode: 'auto_830pm',
        scheduleStart: '20:30',
        scheduleEnd: '02:00',
      },
      beforeOpen
    ).isOpen,
    false
  );
  assert.equal(
    getEffectiveDeliveryStatus(
      {
        deliveryMode: 'auto_830pm',
        scheduleStart: '20:30',
        scheduleEnd: '02:00',
      },
      afterOpen
    ).isOpen,
    true
  );
});
