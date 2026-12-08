import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_PRODUCT_IMAGES,
  MAX_PRODUCT_VIDEO_SECONDS,
  appendProductImages,
  applyOrderDeliverySettlement,
  calculateDeliverySplit,
  calculateMerchantOrderFinancials,
  calculateOrderTotals,
  canPlaceOrder,
  computeAdminStats,
  filterMarketplace,
  formatArabicTime12h,
  formatBabilCurrentTime12h,
  formatMerchantOrderBreakdownArabic,
  formatWorkingHoursLabel,
  getBabilTimeParts,
  getCourierPlacedOrders,
  getFeaturedTopRatedMerchants,
  getMerchantPlacedOrders,
  getTodayDateKey,
  isMerchantAcceptingOrders,
  isTimeWithinSchedule,
  sortMerchantsByTopRating,
  sortMerchantsForBrowser,
  validateVideoDuration,
} from './marketplace';
import { createTestAppState as createInitialAppState } from './__fixtures__/marketplaceTestState';
import type { AppState, CartItem, Merchant, Order } from '../types/marketplace';

function createTestBaseState(todayKey: string = '2026-11-15'): AppState {
  return {
    customerName: 'علي',
    customerPhone: '07800000000',
    customerAddress: 'حي الحسين',
    customers: [],
    merchants: [
      {
        id: 'm1',
        storeName: 'بسطية ابو علي',
        ownerName: 'ابو علي',
        phone: '07811111111',
        category: 'produce',
        image: '',
        status: 'approved',
        rating: 4.8,
        ratingCount: 10,
        walletBalance: 10000,
        todaySales: 5000,
        address: 'سوق الشوملي',
      },
    ],
    products: [],
    couriers: [
      {
        id: 'd1',
        name: 'علي كريم',
        phone: '07822222222',
        image: '',
        rating: 4.9,
        ratingCount: 12,
        deliveriesCount: 4,
        walletBalance: 4000,
        isBlocked: false,
      },
    ],
    orders: [
      {
        id: 'ord-1',
        customerName: 'زهراء',
        customerPhone: '07833333333',
        customerAddress: 'حي المعلمين',
        merchantId: 'm1',
        merchantName: 'بسطية ابو علي',
        courierId: 'd1',
        items: [{ name: 'خضرة مشكلة', price: 6000, quantity: 1, image: '' }],
        subtotal: 6000,
        deliveryFee: 1000,
        courierShare: 800,
        appCommission: 120, // 2% produce
        deliveryAppCommission: 200, // 20% delivery
        merchantBillingPlan: 'commission',
        total: 7000,
        paymentMethod: 'cash',
        status: 'on_the_way',
        createdAt: 1000,
        dateKey: todayKey,
        settled: false,
      },
    ],
    adminWalletBalance: 0,
    dailyCommissionLog: [],
    productReviews: [],
    pushNotifications: [],
    settlementHistory: [],
    courierWithdrawalRequests: [],
    settings: {
      deliveryFee: 1000,
      extraKmFee: 250,
      maxDeliveryFee: 5000,
      maxCoverageKm: 20,
      deliveryAppSharePercent: 20,
      courierDebtLimitIqd: 150_000,
      pricingSchemaVersion: 2,
      isAppPaused: false,
    },
    todayVisitors: 25,
  };
}

test('calculateOrderTotals adds subtotal and delivery fee accurately', () => {
  const result = calculateOrderTotals(
    [
      { price: 5000, quantity: 2 },
      { price: 3500, quantity: 1 },
    ],
    1250
  );
  assert.equal(result.subtotal, 13500);
  assert.equal(result.deliveryFee, 1250);
  assert.equal(result.total, 14750);
});

test('calculateOrderTotals returns 0 delivery fee when cart is empty', () => {
  const result = calculateOrderTotals([], 1250);
  assert.equal(result.subtotal, 0);
  assert.equal(result.deliveryFee, 0);
  assert.equal(result.total, 0);
});

test('canPlaceOrder checks cart non-empty and single-store constraint', () => {
  const item1: CartItem = {
    id: 'c1',
    sourceType: 'product',
    sourceId: 'p1',
    merchantId: 'm1',
    name: 'كيلو طماطة',
    price: 2000,
    image: '',
    quantity: 2,
  };
  const item2: CartItem = {
    ...item1,
    id: 'c2',
    merchantId: 'm2',
  };
  assert.equal(canPlaceOrder([item1]).ok, true);
  assert.equal(canPlaceOrder([item1, item2]).ok, false);
  assert.equal(canPlaceOrder([]).ok, false);
});

test('calculateMerchantOrderFinancials & formatMerchantOrderBreakdownArabic respect explicit commission and default to 0 (never legacy 250 IQD)', () => {
  // Active monthly subscription (0% commission => 100% net profit)
  const subOrder = calculateMerchantOrderFinancials(15000, 0);
  assert.equal(subOrder.orderPrice, 15000);
  assert.equal(subOrder.appCommission, 0);
  assert.equal(subOrder.netProfit, 15000);
  assert.equal(
    formatMerchantOrderBreakdownArabic(15000, 0),
    'سعر الطلب: 15,000 د.ع - عمولة التطبيق: 0 د.ع - صافي ربحك: 15,000 د.ع'
  );

  // Omitted commission defaults to 0 (zero trace of legacy 250 IQD)
  const omitted = calculateMerchantOrderFinancials(20000);
  assert.equal(omitted.appCommission, 0);
  assert.equal(omitted.netProfit, 20000);

  // 6% restaurant commission on 30,000 IQD subtotal => 1,800 IQD commission, 28,200 IQD net
  const commOrder = calculateMerchantOrderFinancials(30000, 1800);
  assert.equal(commOrder.orderPrice, 30000);
  assert.equal(commOrder.appCommission, 1800);
  assert.equal(commOrder.netProfit, 28200);
  assert.equal(
    formatMerchantOrderBreakdownArabic(30000, 1800),
    'سعر الطلب: 30,000 د.ع - عمولة التطبيق: 1,800 د.ع - صافي ربحك: 28,200 د.ع'
  );
});

test('calculateDeliverySplit computes distance fee with 1000 base, +250/km, 5000 cap and 20%/80% split', () => {
  const settings = {
    deliveryFee: 1000,
    extraKmFee: 250,
    maxDeliveryFee: 5000,
    maxCoverageKm: 20,
    deliveryAppSharePercent: 20,
    courierDebtLimitIqd: 150_000,
    pricingSchemaVersion: 2,
    isAppPaused: false,
  };
  const nearSplit = calculateDeliverySplit(settings, 2.5);
  assert.equal(nearSplit.deliveryFee, 1000);
  assert.equal(nearSplit.courierShare, 800);
  assert.equal(nearSplit.deliveryAppCommission, 200);

  const farSplit = calculateDeliverySplit(settings, 19);
  assert.equal(farSplit.deliveryFee, 5000);
  assert.equal(farSplit.courierShare, 4000);
  assert.equal(farSplit.deliveryAppCommission, 1000);
});

test('applyOrderDeliverySettlement credits courier (+800), admin (2% product + 20% delivery = +320), merchant once, and tracks cash due', () => {
  const todayKey = '2026-11-14';
  const baseState = createTestBaseState(todayKey);

  const settled = applyOrderDeliverySettlement(baseState, 'ord-1', todayKey);
  assert.equal(settled.couriers[0].walletBalance, 4800);
  assert.equal(settled.couriers[0].deliveriesCount, 5);
  assert.equal(settled.couriers[0].collectedCashTotal, 7000);
  assert.equal(settled.couriers[0].deliveryWagesTaken, 800);
  assert.equal(settled.couriers[0].cashDueToAdmin, 6200);
  // 2% of 6000 = 120 product + 20% of 1000 = 200 delivery => 320 IQD
  assert.equal(settled.adminWalletBalance, 320);
  assert.equal(settled.merchants[0].walletBalance, 16000);
  assert.equal(settled.merchants[0].todaySales, 11000);

  const stats = computeAdminStats(settled, todayKey);
  assert.equal(stats.todayDeliveredCount, 1);
  assert.equal(stats.todayDeliveryEarnings, 320);

  const idempotent = applyOrderDeliverySettlement(settled, 'ord-1', todayKey);
  assert.equal(idempotent.adminWalletBalance, 320);
  assert.equal(idempotent.couriers[0].cashDueToAdmin, 6200);
});

test('filterMarketplace excludes pending/blocked merchants and filters cosmetics and supermarket', () => {
  const result = filterMarketplace({
    merchants: [
      {
        id: 'm1',
        storeName: 'كوزمتك نجمة',
        ownerName: 'مريم',
        phone: '0781',
        category: 'cosmetics',
        image: '',
        status: 'approved',
        rating: 5,
        ratingCount: 1,
        walletBalance: 0,
        todaySales: 0,
        address: 'الشوملي',
      },
      {
        id: 'm2',
        storeName: 'سوبر ماركت الفرات',
        ownerName: 'حسين',
        phone: '0782',
        category: 'supermarket',
        image: '',
        status: 'approved',
        rating: 5,
        ratingCount: 1,
        walletBalance: 0,
        todaySales: 0,
        address: 'الشوملي',
      },
      {
        id: 'm3',
        storeName: 'متجر معلق',
        ownerName: 'حسن',
        phone: '0783',
        category: 'cosmetics',
        image: '',
        status: 'pending',
        rating: 5,
        ratingCount: 1,
        walletBalance: 0,
        todaySales: 0,
        address: 'الشوملي',
      },
    ],
    products: [
      { id: 'p1', merchantId: 'm1', name: 'سيروم بشرة', price: 15000, category: 'cosmetics', image: '' },
      { id: 'p2', merchantId: 'm2', name: 'رز عنبر', price: 18000, category: 'supermarket', image: '' },
      { id: 'p3', merchantId: 'm3', name: 'منتج معلق', price: 1000, category: 'cosmetics', image: '' },
    ],
    category: 'cosmetics',
    query: '',
  });

  assert.equal(result.approvedMerchants.length, 1);
  assert.equal(result.approvedMerchants[0].id, 'm1');
  assert.equal(result.filteredProducts.length, 1);
  assert.equal(result.filteredProducts[0].id, 'p1');
});

test('validateVideoDuration allows <= 45s videos and rejects > 45s videos', () => {
  assert.equal(MAX_PRODUCT_VIDEO_SECONDS, 45);
  assert.equal(validateVideoDuration(12.5).ok, true);
  assert.equal(validateVideoDuration(45).ok, true);
  const tooLong = validateVideoDuration(45.5);
  assert.equal(tooLong.ok, false);
  assert.ok(tooLong.error?.includes('45'));
  assert.equal(validateVideoDuration(0).ok, false);
});

test('appendProductImages allows attaching more than 3 photos up to MAX_PRODUCT_IMAGES', () => {
  assert.ok(MAX_PRODUCT_IMAGES > 3);
  const res5 = appendProductImages(['img1'], ['img2', 'img3', 'img4', 'img5']);
  assert.equal(res5.images.length, 5);
  assert.equal(res5.truncated, false);

  const many = Array.from({ length: 12 }, (_, idx) => `img-${idx + 1}`);
  const capped = appendProductImages([], many);
  assert.equal(capped.images.length, MAX_PRODUCT_IMAGES);
  assert.equal(capped.truncated, true);
});

test('applyOrderDeliverySettlement ignores legacy flat commission and settles strictly by merchant billing plan + 20% delivery share', () => {
  const todayKey = '2026-11-15';
  const base = createTestBaseState(todayKey);
  const state: AppState = {
    ...base,
    orders: [
      {
        ...base.orders[0],
        id: 'ORD-200',
        subtotal: 36000,
        deliveryFee: 1500,
        courierShare: 1200,
        appCommission: 250, // legacy flat value MUST be overridden by 2% of 36000 = 720
        deliveryAppCommission: 0, // missing value MUST be resolved to 20% of 1500 = 300
        merchantBillingPlan: undefined,
        total: 37500,
      },
    ],
    adminWalletBalance: 250, // stale legacy wallet MUST be recomputed from delivered orders
    dailyCommissionLog: [],
  };

  const settled = applyOrderDeliverySettlement(state, 'ORD-200', todayKey);
  // Produce store (2% of 36,000 = 720) + Delivery share (20% of 1,500 = 300) = 1,020 IQD
  assert.equal(settled.orders[0].appCommission, 720);
  assert.equal(settled.orders[0].deliveryAppCommission, 300);
  assert.equal(settled.adminWalletBalance, 1020);
  assert.equal(settled.dailyCommissionLog[0].earnings, 1020);
  assert.equal(settled.couriers[0].walletBalance, 5200);
  assert.equal(settled.merchants[0].walletBalance, 46000);
});

test('createInitialAppState seeds all orders with Cash on Delivery only', () => {
  const seed = createInitialAppState(Date.parse('2026-11-18T12:00:00Z'));
  assert.ok(seed.orders.length > 0);
  assert.equal(
    seed.orders.every((o) => o.paymentMethod === 'cash'),
    true
  );
});

test('formatArabicTime12h and formatWorkingHoursLabel format store hours cleanly', () => {
  assert.equal(formatArabicTime12h('08:00'), '8:00 ص');
  assert.equal(formatArabicTime12h('23:00'), '11:00 م');
  assert.equal(formatArabicTime12h('12:30'), '12:30 م');
  assert.equal(formatArabicTime12h('00:15'), '12:15 ص');
  assert.equal(
    formatWorkingHoursLabel({ openTime: '08:00', closeTime: '23:00' }),
    '8:00 ص - 11:00 م'
  );
  assert.equal(
    formatWorkingHoursLabel({ openTime: '09:00', closeTime: '09:00' }),
    'مفتوح 24 ساعة'
  );
});

test('isTimeWithinSchedule handles normal and overnight store hours in Babil time (+03:00)', () => {
  const noon = new Date('2026-11-15T12:00:00+03:00');
  const midnight = new Date('2026-11-15T00:30:00+03:00');
  const dawn = new Date('2026-11-15T05:00:00+03:00');

  assert.equal(isTimeWithinSchedule('08:00', '23:00', noon), true);
  assert.equal(isTimeWithinSchedule('08:00', '23:00', midnight), false);

  // Overnight shift: 16:00 -> 02:00
  assert.equal(isTimeWithinSchedule('16:00', '02:00', midnight), true);
  assert.equal(isTimeWithinSchedule('16:00', '02:00', dawn), false);
});

test('isMerchantAcceptingOrders and canPlaceOrder depend on merchant open/close toggle regardless of time of day', () => {
  const openMerchant: Merchant = {
    id: 'm1',
    storeName: 'سوبر ماركت الفرات',
    ownerName: 'حسين',
    phone: '0780',
    category: 'supermarket',
    image: '',
    status: 'approved',
    rating: 4.9,
    ratingCount: 10,
    walletBalance: 0,
    todaySales: 0,
    address: 'الشوملي',
    isOpen: true,
    workingHours: { openTime: '08:00', closeTime: '22:00', autoSchedule: true },
  };
  const item: CartItem = {
    id: 'c1',
    sourceType: 'product',
    sourceId: 'p1',
    merchantId: 'm1',
    name: 'رز عنبر',
    price: 15000,
    image: '',
    quantity: 1,
  };

  const noon = new Date('2026-11-15T14:00:00+03:00');
  const lateNight = new Date('2026-11-15T23:30:00+03:00');

  assert.equal(isMerchantAcceptingOrders(openMerchant, noon).open, true);
  assert.equal(canPlaceOrder([item], [openMerchant], noon).ok, true);

  // Working-hours timing is stopped: open store remains open even late at night
  assert.equal(isMerchantAcceptingOrders(openMerchant, lateNight).open, true);
  assert.equal(canPlaceOrder([item], [openMerchant], lateNight).ok, true);

  // Manually closed via merchant toggle button
  const manuallyClosed: Merchant = { ...openMerchant, isOpen: false };
  assert.equal(isMerchantAcceptingOrders(manuallyClosed, noon).open, false);
  const manualClosedCheck = canPlaceOrder([item], [manuallyClosed], noon);
  assert.equal(manualClosedCheck.ok, false);
  assert.ok(manualClosedCheck.reason?.includes('مغلق حالياً'));
});

test('sortMerchantsForBrowser places other approved stores first by rating and current merchant last', () => {
  const base: Merchant = {
    id: 'm1',
    storeName: 'متجري',
    ownerName: 'أحمد',
    phone: '0780',
    category: 'supermarket',
    image: '',
    status: 'approved',
    rating: 5.0,
    ratingCount: 20,
    walletBalance: 0,
    todaySales: 0,
    address: 'الشوملي',
  };
  const m2: Merchant = { ...base, id: 'm2', storeName: 'متجر آخر أ', rating: 4.6 };
  const m3: Merchant = { ...base, id: 'm3', storeName: 'متجر آخر ب', rating: 4.9 };

  const sorted = sortMerchantsForBrowser([base, m2, m3], 'm1');
  assert.deepEqual(
    sorted.map((m) => m.id),
    ['m3', 'm2', 'm1']
  );
});

test('canPlaceOrder blocks merchant from ordering from own store while allowing orders from other open stores', () => {
  const m1: Merchant = {
    id: 'm1',
    storeName: 'متجري',
    ownerName: 'حسين',
    phone: '0780',
    category: 'supermarket',
    image: '',
    status: 'approved',
    rating: 4.9,
    ratingCount: 10,
    walletBalance: 0,
    todaySales: 0,
    address: 'الشوملي',
    isOpen: true,
  };
  const m2: Merchant = { ...m1, id: 'm2', storeName: 'كوزمتك نجمة', category: 'cosmetics' };
  const ownItem: CartItem = {
    id: 'c1',
    sourceType: 'product',
    sourceId: 'p1',
    merchantId: 'm1',
    name: 'رز عنبر',
    price: 15000,
    image: '',
    quantity: 1,
  };
  const otherItem: CartItem = { ...ownItem, id: 'c2', merchantId: 'm2', name: 'سيروم' };

  const selfCheck = canPlaceOrder([ownItem], [m1, m2], new Date('2026-11-15T12:00:00+03:00'), 'm1');
  assert.equal(selfCheck.ok, false);
  assert.ok(selfCheck.reason?.includes('متجرك'));

  const otherCheck = canPlaceOrder([otherItem], [m1, m2], new Date('2026-11-15T12:00:00+03:00'), 'm1');
  assert.equal(otherCheck.ok, true);
});

test('getMerchantPlacedOrders filters orders placed by a specific merchant', () => {
  const base = createTestBaseState('2026-11-15');
  const merchantOrder: Order = {
    ...base.orders[0],
    id: 'ORD-M-1',
    buyerMerchantId: 'm1',
    merchantId: 'm2',
    merchantName: 'كوزمتك نجمة',
  };
  const placed = getMerchantPlacedOrders([merchantOrder, ...base.orders], 'm1');
  assert.equal(placed.length, 1);
  assert.equal(placed[0].id, 'ORD-M-1');
});

test('filterMarketplace hides products of closed merchants from customers', () => {
  const base = createTestBaseState('2026-11-15');
  const closedM1: Merchant = { ...base.merchants[0], isOpen: false };
  const openM2: Merchant = {
    ...base.merchants[0],
    id: 'm2',
    storeName: 'سوبر ماركت مفتوح',
    isOpen: true,
  };
  const products = [
    {
      id: 'p1',
      merchantId: 'm1',
      name: 'طماطة',
      price: 2000,
      category: 'produce' as const,
      image: '',
    },
    {
      id: 'p2',
      merchantId: 'm2',
      name: 'رز عنبر',
      price: 5000,
      category: 'supermarket' as const,
      image: '',
    },
  ];
  const result = filterMarketplace({
    products,
    merchants: [closedM1, openM2],
    category: 'all',
    query: '',
  });
  assert.equal(result.filteredProducts.some((p) => p.merchantId === 'm1'), false);
  assert.equal(result.filteredProducts.some((p) => p.merchantId === 'm2'), true);
});

test('getCourierPlacedOrders filters orders placed by a specific courier', () => {
  const base = createTestBaseState('2026-11-15');
  const courierOrder: Order = {
    ...base.orders[0],
    id: 'ORD-C-1',
    buyerCourierId: 'd-ali',
    merchantId: 'm-supermarket',
  };
  const placed = getCourierPlacedOrders([courierOrder, ...base.orders], 'd-ali');
  assert.equal(placed.length, 1);
  assert.equal(placed[0].id, 'ORD-C-1');
});

test('getFeaturedTopRatedMerchants and filterMarketplace surface highest-rated stores first', () => {
  const makeStore = (
    id: string,
    rating: number,
    ratingCount: number,
    status: Merchant['status'] = 'approved'
  ): Merchant => ({
    id,
    storeName: `متجر ${id}`,
    ownerName: 'صاحب متجر',
    phone: `0780000000${id}`,
    category: 'supermarket',
    image: '',
    status,
    rating,
    ratingCount,
    walletBalance: 0,
    todaySales: 0,
    address: 'الشوملي',
  });

  const merchants: Merchant[] = [
    makeStore('low', 4.1, 100),
    makeStore('mid', 4.6, 50),
    makeStore('tie-fewer', 4.9, 12),
    makeStore('top', 5.0, 8),
    makeStore('tie-more', 4.9, 45),
    makeStore('high2', 4.8, 25),
    makeStore('high3', 4.7, 30),
    makeStore('pending-five', 5.0, 99, 'pending'),
  ];

  const sorted = sortMerchantsByTopRating(merchants.filter((m) => m.status === 'approved'));
  assert.deepEqual(
    sorted.map((m) => m.id),
    ['top', 'tie-more', 'tie-fewer', 'high2', 'high3', 'mid', 'low']
  );

  const featured6 = getFeaturedTopRatedMerchants(
    merchants.filter((m) => m.status === 'approved'),
    6
  );
  assert.equal(featured6.length, 6);
  assert.equal(featured6.some((m) => m.id === 'low'), false);

  const filtered = filterMarketplace({
    products: [],
    merchants,
    category: 'all',
    query: '',
  });
  assert.deepEqual(
    filtered.approvedMerchants.slice(0, 6).map((m) => m.id),
    ['top', 'tie-more', 'tie-fewer', 'high2', 'high3', 'mid']
  );
  assert.equal(
    filtered.approvedMerchants.some((m) => m.id === 'pending-five'),
    false
  );
});

test('Babil Asia/Baghdad time formats clock and date keys while seed stores use manual open/close toggle', () => {
  // 18:10 UTC = 21:10 Babil time (+03:00)
  const babilNight = new Date('2026-11-18T18:10:00Z');
  const parts = getBabilTimeParts(babilNight);
  assert.equal(parts.hours, 21);
  assert.equal(parts.minutes, 10);
  assert.equal(formatBabilCurrentTime12h(babilNight), '9:10 م');

  // 22:00 UTC on Nov 18 = 01:00 on Nov 19 in Babil
  assert.equal(getTodayDateKey(Date.parse('2026-11-18T22:00:00Z')), '2026-11-19');

  const seed = createInitialAppState(babilNight.getTime());
  const produce = seed.merchants.find((m) => m.id === 'm-abu-ali')!;
  const supermarket = seed.merchants.find((m) => m.id === 'm-supermarket')!;
  assert.equal(produce.workingHours?.autoSchedule, false);
  assert.equal(supermarket.workingHours?.autoSchedule, false);

  // Stores remain open at 21:10 unless merchant manually closes via isOpen: false
  assert.equal(isMerchantAcceptingOrders(produce, babilNight).open, true);
  assert.equal(isMerchantAcceptingOrders(supermarket, babilNight).open, true);
  assert.equal(isMerchantAcceptingOrders({ ...produce, isOpen: false }, babilNight).open, false);
});

