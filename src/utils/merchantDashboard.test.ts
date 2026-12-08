import test from 'node:test';
import assert from 'node:assert/strict';
import type { Merchant, Order, Product } from '../types/marketplace';
import {
  computeMerchantFinancialSummary,
  computeMerchantOrderFilterCounts,
  computeMerchantProductFilterCounts,
  filterMerchantOrdersByStatus,
  filterMerchantProducts,
  getMerchantLedgerRowDisplay,
  maskMerchantAccessCode,
  setProductCoverImage,
  sortProductsWithPinnedFirst,
} from './merchantDashboard';

const sampleMerchant: Merchant = {
  id: 'm-grill',
  storeName: 'مشويات كباب الشوملي',
  ownerName: 'حيدر السلطاني',
  phone: '07705561122',
  accessCode: '1122',
  category: 'restaurants',
  image: '/img.jpg',
  status: 'approved',
  rating: 4.7,
  ratingCount: 64,
  walletBalance: 182000,
  todaySales: 48000,
  address: 'الشارع العام',
  isOpen: true,
  settlementCycle: 'daily',
};

function makeOrder(overrides: Partial<Order>): Order {
  return {
    id: 'ORD-1',
    customerName: 'سجاد الموسوي',
    customerPhone: '07804521900',
    customerAddress: 'حي الحسين · موقعي الحالي (32.3237, 44.9295)',
    merchantId: 'm-grill',
    merchantName: 'مشويات كباب الشوملي',
    courierId: null,
    items: [{ name: 'نفر كباب', price: 10000, quantity: 2, image: '/img.jpg' }],
    subtotal: 20000,
    deliveryFee: 1000,
    courierShare: 800,
    appCommission: 1200, // 6% restaurant
    deliveryAppCommission: 200,
    merchantBillingPlan: 'commission',
    total: 21000,
    paymentMethod: 'cash',
    status: 'pending_courier',
    createdAt: Date.now(),
    dateKey: '2026-11-20',
    ...overrides,
  };
}

test('maskMerchantAccessCode masks by default and reveals when toggled', () => {
  assert.equal(maskMerchantAccessCode('1122', false), '••••••••');
  assert.equal(maskMerchantAccessCode('1122', true), '1122');
  assert.equal(maskMerchantAccessCode('', true), '••••••••');
});

test('filterMerchantOrdersByStatus and computeMerchantOrderFilterCounts separate in-progress and delivered orders accurately', () => {
  const orders: Order[] = [
    makeOrder({ id: 'ORD-1', status: 'pending_courier' }),
    makeOrder({ id: 'ORD-2', status: 'at_store' }),
    makeOrder({ id: 'ORD-3', status: 'on_the_way' }),
    makeOrder({ id: 'ORD-4', status: 'delivered' }),
    makeOrder({ id: 'ORD-5', status: 'cancelled' }),
  ];

  const counts = computeMerchantOrderFilterCounts(orders);
  assert.deepEqual(counts, { all: 5, inProgress: 3, delivered: 1, cancelled: 1, history: 2 });

  assert.equal(filterMerchantOrdersByStatus(orders, 'all').length, 5);
  assert.deepEqual(
    filterMerchantOrdersByStatus(orders, 'in_progress').map((o) => o.id),
    ['ORD-1', 'ORD-2', 'ORD-3']
  );
  assert.deepEqual(
    filterMerchantOrdersByStatus(orders, 'history').map((o) => o.id),
    ['ORD-4', 'ORD-5']
  );
  assert.deepEqual(
    filterMerchantOrdersByStatus(orders, 'delivered').map((o) => o.id),
    ['ORD-4']
  );
});

test('computeMerchantFinancialSummary unifies balance, today, weekly, COD sales, net profit, and billing-plan commission', () => {
  const orders: Order[] = [
    // Even if legacy order had appCommission: 250, restaurant (6%) calculates strictly 6% of 20,000 = 1,200 and 6% of 12,000 = 720
    makeOrder({ id: 'ORD-10', subtotal: 20000, appCommission: 250, merchantBillingPlan: undefined, status: 'delivered' }),
    makeOrder({ id: 'ORD-11', subtotal: 12000, appCommission: 250, merchantBillingPlan: undefined, status: 'on_the_way' }),
    makeOrder({ id: 'ORD-12', subtotal: 15000, appCommission: 900, status: 'cancelled' }),
    makeOrder({ id: 'ORD-OTHER', merchantId: 'm-other', subtotal: 99000, status: 'delivered' }),
  ];

  const summary = computeMerchantFinancialSummary({ merchant: sampleMerchant, orders });
  assert.equal(summary.balanceDue, 182000);
  assert.equal(summary.todaySales, 48000);
  assert.equal(summary.weeklySales, 182000);
  assert.equal(summary.totalOrdersCount, 2);
  assert.equal(summary.deliveredOrdersCount, 1);
  assert.equal(summary.totalCommission, 1920); // 1200 + 720
  assert.equal(summary.totalNetProfit, 30080); // 32000 - 1920
  assert.ok(summary.totalCodSales >= 32000);

  // Active monthly subscription merchant pays 0 IQD product commission
  const subscribedMerchant: Merchant = {
    ...sampleMerchant,
    billingPlan: 'subscription',
    subscriptionExpiresAt: Date.now() + 20 * 86_400_000,
  };
  const subSummary = computeMerchantFinancialSummary({ merchant: subscribedMerchant, orders });
  assert.equal(subSummary.totalCommission, 0);
  assert.equal(subSummary.totalNetProfit, 32000);
});

test('getMerchantLedgerRowDisplay strips GPS coordinates and returns unified net profit & billing-plan commission', () => {
  const order = makeOrder({
    id: 'ORD-44',
    subtotal: 25000,
    appCommission: 1500, // 6% of 25,000
    status: 'delivered',
    customerAddress: 'حي العسكري - قرب السوق · موقعي الحالي (32.3237, 44.9295)',
  });

  const row = getMerchantLedgerRowDisplay(order, sampleMerchant);
  assert.equal(row.orderId, 'ORD-44');
  assert.equal(row.cleanAddress, 'حي العسكري - قرب السوق');
  assert.equal(row.netProfit, 23500);
  assert.equal(row.appCommission, 1500);
  assert.equal(row.isDelivered, true);
  assert.equal(row.statusLabel, 'تم التسليم والتسوية');
  assert.ok(row.netProfitFormatted.includes('23,500'));
  assert.ok(row.commissionFormatted.includes('1,500'));
});

test('filterMerchantProducts and computeMerchantProductFilterCounts filter by name and availability cleanly', () => {
  const products: Pick<Product, 'id' | 'name' | 'description' | 'isAvailable'>[] = [
    { id: 'p1', name: 'نفر كباب عراقي', description: 'مشوي على الفحم', isAvailable: true },
    { id: 'p2', name: 'نفر تكة لحم', description: 'مع خبز حار', isAvailable: false },
    { id: 'p3', name: 'دجاج شوي', description: 'تتبيلة خاصة', isAvailable: undefined },
  ];

  assert.deepEqual(computeMerchantProductFilterCounts(products), {
    all: 3,
    available: 2,
    outOfStock: 1,
  });

  assert.deepEqual(
    filterMerchantProducts(products, '', 'available').map((p) => p.id),
    ['p1', 'p3']
  );
  assert.deepEqual(
    filterMerchantProducts(products, '', 'out_of_stock').map((p) => p.id),
    ['p2']
  );
  assert.deepEqual(
    filterMerchantProducts(products, 'كباب', 'all').map((p) => p.id),
    ['p1']
  );
  assert.deepEqual(
    filterMerchantProducts(products, 'تكة', 'available').map((p) => p.id),
    []
  );
  assert.deepEqual(
    filterMerchantProducts(products, 'تكة', 'out_of_stock').map((p) => p.id),
    ['p2']
  );
});

test('setProductCoverImage promotes selected image to index 0 without losing or duplicating images', () => {
  const original = ['img-a.jpg', 'img-b.jpg', 'img-c.jpg'];
  const promoted = setProductCoverImage(original, 2);

  assert.deepEqual(promoted, ['img-c.jpg', 'img-a.jpg', 'img-b.jpg']);
  // Original array remains unmutated
  assert.deepEqual(original, ['img-a.jpg', 'img-b.jpg', 'img-c.jpg']);
  // Index 0 or invalid indices safely return a copy
  assert.deepEqual(setProductCoverImage(original, 0), original);
  assert.deepEqual(setProductCoverImage(original, 99), original);
});

test('sortProductsWithPinnedFirst & filterMerchantProducts always place pinned products first even when newer unpinned products exist', () => {
  const products = [
    { id: 'newest-unpinned', name: 'منتج جديد', description: '', isAvailable: true, isPinned: false, createdAt: 3000 },
    { id: 'older-pinned', name: 'منتج قديم مثبت', description: '', isAvailable: true, isPinned: true, createdAt: 1000 },
    { id: 'mid-unpinned', name: 'منتج متوسط', description: '', isAvailable: true, isPinned: false, createdAt: 2000 },
    { id: 'newer-pinned', name: 'منتج أحدث مثبت', description: '', isAvailable: true, isPinned: true, createdAt: 2500 },
  ];

  assert.deepEqual(
    sortProductsWithPinnedFirst(products).map((p) => p.id),
    ['newer-pinned', 'older-pinned', 'newest-unpinned', 'mid-unpinned']
  );

  assert.deepEqual(
    filterMerchantProducts(products, '', 'all').map((p) => p.id),
    ['newer-pinned', 'older-pinned', 'newest-unpinned', 'mid-unpinned']
  );

  // Unpinned newest product still stays behind older pinned product
  assert.deepEqual(
    filterMerchantProducts([products[0], products[1]], '', 'available').map((p) => p.id),
    ['older-pinned', 'newest-unpinned']
  );
});


