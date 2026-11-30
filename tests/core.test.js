import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computeMonthlySummary,
  computeOrderTotals,
  formatMonthLabel,
  getOrderMonthKey,
} from '../src/lib/orderUtils.js';
import {
  formatItemPrice,
  getItemCartCount,
  makeCartKey,
  parseCartKey,
  parsePriceInput,
} from '../src/lib/priceUtils.js';
import { selectReviews } from '../src/lib/reviewUtils.js';
import {
  getShopSection,
  normalizeStoreSection,
} from '../src/lib/sectionUtils.js';
import {
  getEffectiveDeliveryStatus,
  getEffectiveShopStatus,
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

test('parsePriceInput supports single prices and slash-separated variant prices', () => {
  const single = parsePriceInput('60');
  assert.equal(single.valid, true);
  assert.equal(single.price, 60);
  assert.equal(single.priceDisplay, '60');
  assert.deepEqual(single.variants, []);

  const halfFull = parsePriceInput('60/100');
  assert.equal(halfFull.valid, true);
  assert.equal(halfFull.price, 60);
  assert.equal(halfFull.priceDisplay, '60/100');
  assert.deepEqual(halfFull.variants, [
    { label: 'Half', price: 60 },
    { label: 'Full', price: 100 },
  ]);

  const custom = parsePriceInput('50 / 90 / 130', '6 pcs / 10 pcs / 16 pcs');
  assert.equal(custom.valid, true);
  assert.deepEqual(custom.variants, [
    { label: '6 pcs', price: 50 },
    { label: '10 pcs', price: 90 },
    { label: '16 pcs', price: 130 },
  ]);

  assert.equal(parsePriceInput('60/abc').valid, false);
  assert.equal(
    formatItemPrice({ price: 60, priceDisplay: '60/100' }),
    '₹60 / ₹100'
  );
});

test('cart keys support variant indices and item count aggregation', () => {
  const k0 = makeCartKey('item1', 0);
  const k1 = makeCartKey('item1', 1);
  assert.deepEqual(parseCartKey(k0), { itemId: 'item1', variantIndex: 0 });
  assert.deepEqual(parseCartKey('item2'), { itemId: 'item2', variantIndex: null });
  assert.equal(getItemCartCount({ [k0]: 2, [k1]: 1, item2: 5 }, 'item1'), 3);
});

test('formatWhatsAppOrderMessage formats custom order items cleanly', () => {
  const msg = formatWhatsAppOrderMessage({
    brandName: 'NightDrop',
    orderCode: 'ND-9K2L',
    customer: {
      name: 'Riya',
      phone: '9876543210',
      location: 'Gokalpur',
      address: 'PG 4, Room 12',
      notes: '',
    },
    groupedShops: [
      {
        shopId: 's1',
        shopName: 'Gokalpur Mart',
        shopLocation: 'Gokalpur',
        items: [
          {
            isCustom: true,
            name: 'Sprite 750ml',
            note: 'Chilled',
            quantity: 2,
          },
        ],
      },
    ],
    subtotal: 0,
    hasCustomItems: true,
    deliveryFeeLabel: 'As low as ₹20',
  });

  assert.match(msg, /\[CUSTOM\] Sprite 750ml x2 \(Chilled\) — Price on WhatsApp/);
  assert.match(msg, /Custom Items \+ Delivery Fee/);
  assert.match(msg, /50% of the delivery fee is deducted/);
});

test('formatWhatsAppOrderMessage tags custom unlisted shops', () => {
  const msg = formatWhatsAppOrderMessage({
    brandName: 'NightDrop',
    orderCode: 'ND-8P3Q',
    customer: {
      name: 'Kabir',
      phone: '9876543210',
      location: 'Mastana Chowk',
      address: 'Hostel 3, Room 19',
      notes: '',
    },
    groupedShops: [
      {
        shopId: 'custom:punjab daawat',
        shopName: 'Punjab Daawat',
        shopLocation: 'Mastana Chowk',
        isCustomShop: true,
        items: [
          {
            isCustom: true,
            name: 'Aloo Paratha',
            note: 'With curd',
            quantity: 2,
          },
        ],
      },
    ],
    subtotal: 0,
    hasCustomItems: true,
    deliveryFeeLabel: 'As low as ₹20',
  });

  assert.match(msg, /\*Punjab Daawat\* \(Mastana Chowk\) \[Custom Shop\]/);
  assert.match(msg, /\[CUSTOM\] Aloo Paratha x2 \(With curd\)/);
});

test('section helpers normalize store sections and default legacy shops to food', () => {
  assert.equal(normalizeStoreSection('grocery'), 'grocery');
  assert.equal(normalizeStoreSection(' Grocery '), 'grocery');
  assert.equal(normalizeStoreSection('food'), 'food');
  assert.equal(normalizeStoreSection('unknown'), 'food');
  assert.equal(normalizeStoreSection(undefined), 'food');

  assert.equal(getShopSection({ name: 'Hot-N-Cheap' }), 'food');
  assert.equal(getShopSection({ name: 'Dairy Mart', shopType: 'grocery' }), 'grocery');
});

test('formatWhatsAppOrderMessage tags direct grocery items without a specific shop', () => {
  const msg = formatWhatsAppOrderMessage({
    brandName: 'NightDrop',
    orderCode: 'ND-G4K2',
    customer: {
      name: 'Neha',
      phone: '9876543210',
      location: 'Gokalpur',
      address: 'Hostel 2, Room 108',
      notes: '',
    },
    groupedShops: [
      {
        shopId: 'grocery:list',
        shopName: 'Grocery & Essentials',
        shopLocation: 'Sourced from open nearby stores',
        isGrocery: true,
        items: [
          {
            isCustom: true,
            isGrocery: true,
            name: 'Amul Milk 1L',
            note: 'Full cream',
            quantity: 2,
          },
        ],
      },
    ],
    subtotal: 0,
    hasCustomItems: true,
    deliveryFeeLabel: 'As low as ₹20',
  });

  assert.match(msg, /\*Grocery & Essentials\* \(Sourced from open nearby stores\) \[Grocery\]/);
  assert.match(msg, /\[GROCERY\] Amul Milk 1L x2 \(Full cream\) — Price if available on WhatsApp/);
});

test('orderUtils computes order totals, monthly totals, and excludes cancelled orders', () => {
  const month = getOrderMonthKey('2026-11-30T18:45:00Z');
  assert.equal(month, '2026-12'); // 2026-12-01 00:15 IST
  assert.equal(formatMonthLabel('2026-11'), 'November 2026');

  const sampleOrders = [
    {
      monthKey: '2026-11',
      status: 'delivered',
      deliveryFee: 25,
      groupedShops: [
        {
          shopName: 'Hot-N-Cheap',
          items: [
            { name: 'Chilli Paneer', quantity: 2, price: 100, lineTotal: 200 },
            { name: 'Naan', quantity: 2, price: 30, lineTotal: 60 },
          ],
        },
      ],
    },
    {
      monthKey: '2026-11',
      status: 'pending',
      deliveryFee: 20,
      groupedShops: [
        {
          shopName: 'Grocery & Essentials',
          items: [{ name: 'Milk', quantity: 1, price: 68, lineTotal: 68 }],
        },
      ],
    },
    {
      monthKey: '2026-11',
      status: 'cancelled',
      deliveryFee: 30,
      groupedShops: [
        {
          shopName: 'Cake Nation',
          items: [{ name: 'Cake', quantity: 1, price: 400, lineTotal: 400 }],
        },
      ],
    },
    {
      monthKey: '2026-10',
      status: 'delivered',
      deliveryFee: 20,
      groupedShops: [
        {
          shopName: 'Hot-N-Cheap',
          items: [{ name: 'Fried Rice', quantity: 1, price: 90, lineTotal: 90 }],
        },
      ],
    },
  ];

  assert.deepEqual(computeOrderTotals(sampleOrders[0]), {
    itemsTotal: 260,
    deliveryFee: 25,
    grandTotal: 285,
    hasUnpricedItems: false,
    itemCount: 4,
  });

  assert.deepEqual(computeMonthlySummary(sampleOrders, '2026-11'), {
    orderCount: 2,
    itemsTotal: 328,
    deliveryFeeTotal: 45,
    totalAmount: 373,
  });

  assert.deepEqual(computeMonthlySummary(sampleOrders, 'all'), {
    orderCount: 3,
    itemsTotal: 418,
    deliveryFeeTotal: 65,
    totalAmount: 483,
  });
});

test('getEffectiveShopStatus supports per-shop auto turnoff schedule', () => {
  const globalOpen = { isOpen: true, mode: 'manual_on', reason: 'Open' };
  const globalPaused = { isOpen: false, mode: 'manual_off', reason: 'Paused' };

  // 2026-11-30T15:30:00Z = 21:00 IST (9:00 PM)
  const at9pmIst = new Date('2026-11-30T15:30:00Z');
  // 2026-11-30T18:15:00Z = 23:45 IST (11:45 PM)
  const at1145pmIst = new Date('2026-11-30T18:15:00Z');

  const scheduledShop = {
    name: 'Sardarji Kesar Zayka',
    isActive: true,
    autoCloseEnabled: true,
    openTime: '20:30',
    closeTime: '23:30',
  };

  assert.equal(
    getEffectiveShopStatus(scheduledShop, globalOpen, at9pmIst).isOpen,
    true
  );
  const autoClosed = getEffectiveShopStatus(
    scheduledShop,
    globalOpen,
    at1145pmIst
  );
  assert.equal(autoClosed.isOpen, false);
  assert.equal(autoClosed.autoClosed, true);
  assert.equal(autoClosed.badgeText, 'Deliveries Off');
  assert.equal(autoClosed.shortBadge, 'Shop Off');

  assert.equal(
    getEffectiveShopStatus(scheduledShop, globalPaused, at9pmIst).isOpen,
    false
  );
  assert.equal(
    getEffectiveShopStatus({ ...scheduledShop, isActive: false }, globalOpen, at9pmIst).isOpen,
    false
  );
});

test('selectReviews hides pending reviews publicly and limits approved reviews to latest 10', () => {
  const sample = [
    { id: 'pending-1', status: 'pending', createdAt: '2026-11-30T22:55:00Z' },
    { id: 'legacy-1', createdAt: '2026-11-30T22:50:00Z' },
    ...Array.from({ length: 12 }, (_, i) => ({
      id: `app-${i}`,
      status: 'approved',
      createdAt: `2026-11-${String(10 + i).padStart(2, '0')}T10:00:00Z`,
      approvedAt: `2026-11-${String(10 + i).padStart(2, '0')}T12:00:00Z`,
    })),
  ];

  const publicList = selectReviews(sample, { onlyApproved: true, maxItems: 10 });
  assert.equal(publicList.length, 10);
  assert.equal(publicList[0].id, 'app-11');
  assert.equal(publicList[9].id, 'app-2');
  assert.ok(publicList.every((r) => r.status === 'approved'));

  const adminList = selectReviews(sample, { onlyApproved: false });
  assert.equal(adminList.length, 14);
  assert.equal(adminList[0].id, 'pending-1');
});
