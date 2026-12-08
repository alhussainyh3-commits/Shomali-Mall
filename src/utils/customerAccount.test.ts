import test from 'node:test';
import assert from 'node:assert/strict';
import type { Order, Product, ProductReel } from '../types/marketplace';
import {
  CUSTOMER_BIO_MAX_LENGTH,
  formatCleanCustomerAddress,
  getCustomerFavorites,
  getOrderRatingSummary,
  migrateUserLikes,
  partitionCustomerOrders,
  resolveCustomerSavedAddresses,
  sanitizeCustomerBio,
  validateCustomerProfileEdit,
} from './customerAccount';

function makeOrder(overrides: Partial<Order> = {}): Order {
  return {
    id: 'ORD-1',
    customerName: 'سجاد الموسوي',
    customerPhone: '07801234567',
    customerAddress: 'حي الحسين',
    merchantId: 'm1',
    merchantName: 'متجر الشوملي',
    courierId: null,
    items: [{ name: 'منتج', price: 5000, quantity: 1, image: '' }],
    subtotal: 5000,
    deliveryFee: 1250,
    courierShare: 1000,
    appCommission: 250,
    total: 6250,
    paymentMethod: 'cash',
    status: 'pending_courier',
    createdAt: 1000,
    dateKey: '2026-11-20',
    ...overrides,
  };
}

test('formatCleanCustomerAddress strips raw GPS coordinates while keeping readable Arabic location', () => {
  assert.equal(
    formatCleanCustomerAddress('حي المعلمين · موقعي الحالي (32.2931, 44.8595)'),
    'حي المعلمين'
  );
  assert.equal(
    formatCleanCustomerAddress('حي الحسين - قرب الجامع (44.9295, 32.3237)'),
    'حي الحسين - قرب الجامع'
  );
  assert.equal(
    formatCleanCustomerAddress('موقعي الحالي GPS (33.3152, 44.3661)'),
    'قضاء الشوملي · موقعي الحالي'
  );
  assert.equal(
    formatCleanCustomerAddress('حي العسكري - قرب السوق'),
    'حي العسكري - قرب السوق'
  );
});

test('partitionCustomerOrders separates current active orders from delivered and cancelled orders', () => {
  const orders: Order[] = [
    makeOrder({ id: 'ORD-RX', orderType: 'prescription', status: 'pending_courier', prescriptionApprovalStatus: 'pending_pricing', createdAt: 3000 }),
    makeOrder({ id: 'ORD-WAY', status: 'on_the_way', createdAt: 4000 }),
    makeOrder({ id: 'ORD-DONE', status: 'delivered', createdAt: 5000 }),
    makeOrder({ id: 'ORD-CANCEL', status: 'cancelled', createdAt: 2000 }),
    makeOrder({ id: 'ORD-MERCHANT-BUY', buyerMerchantId: 'm-1', status: 'on_the_way', createdAt: 9000 }),
  ];

  const { current, previous } = partitionCustomerOrders(orders);
  assert.deepEqual(current.map((o) => o.id), ['ORD-WAY', 'ORD-RX']);
  assert.deepEqual(previous.map((o) => o.id), ['ORD-DONE', 'ORD-CANCEL']);
});

test('getOrderRatingSummary builds star badge only for rated orders', () => {
  assert.deepEqual(getOrderRatingSummary({}), {
    isRated: false,
    averageRating: null,
    displayLabel: null,
  });

  assert.deepEqual(getOrderRatingSummary({ merchantRated: 5, courierRated: 5 }), {
    isRated: true,
    averageRating: 5,
    displayLabel: 'تم التقييم ★ 5',
  });

  assert.deepEqual(getOrderRatingSummary({ merchantRated: 5, courierRated: 4 }), {
    isRated: true,
    averageRating: 4.5,
    displayLabel: 'تم التقييم ★ 4.5',
  });
});

test('resolveCustomerSavedAddresses seeds default home address and strips raw coordinates', () => {
  const seeded = resolveCustomerSavedAddresses(undefined, 'حي الحسين (32.3237, 44.9295)');
  assert.equal(seeded.length, 1);
  assert.equal(seeded[0].label, 'المنزل');
  assert.equal(seeded[0].address, 'حي الحسين');
});

test('validateCustomerProfileEdit validates name, Iraqi phone, backup phone, and address', () => {
  assert.equal(
    validateCustomerProfileEdit({ name: 'أ', phone: '07801234567', address: 'حي الحسين' }).ok,
    false
  );
  assert.equal(
    validateCustomerProfileEdit({ name: 'أحمد علي', phone: '12345', address: 'حي الحسين' }).ok,
    false
  );
  const valid = validateCustomerProfileEdit({
    name: 'أحمد علي',
    phone: '٠٧٨٠١٢٣٤٥٦٧',
    address: 'حي الحسين - قرب السوق (32.3237, 44.9295)',
  });
  assert.equal(valid.ok, true);
  assert.equal(valid.normalizedPhone, '07801234567');
  assert.equal(valid.cleanAddress, 'حي الحسين - قرب السوق');
});

test('getCustomerFavorites returns liked products and reels for the current user only', () => {
  const products: Product[] = [
    { id: 'p1', merchantId: 'm1', name: 'كباب', price: 10000, category: 'restaurants', image: '' },
    { id: 'p2', merchantId: 'm1', name: 'تكة', price: 12000, category: 'restaurants', image: '' },
  ];
  const reels: ProductReel[] = [
    { id: 'r1', merchantId: 'm1', productId: 'p1', videoUrl: 'v1', caption: 'عرض', durationSeconds: 15, createdAt: 1000 },
  ];

  const favs = getCustomerFavorites({
    products,
    productLikes: [
      { id: 'pl1', productId: 'p1', userId: 'u-me', createdAt: 1 },
      { id: 'pl2', productId: 'p2', userId: 'u-other', createdAt: 2 },
    ],
    productReels: reels,
    reelLikes: [{ id: 'rl1', reelId: 'r1', userId: 'u-me', createdAt: 3 }],
    userId: 'u-me',
  });

  assert.deepEqual(favs.favoriteProducts.map((p) => p.id), ['p1']);
  assert.deepEqual(favs.favoriteReels.map((r) => r.id), ['r1']);
  assert.equal(favs.totalCount, 2);
});

test('migrateUserLikes carries over likes across login or phone edits without duplicates', () => {
  const migrated = migrateUserLikes({
    productLikes: [
      { id: 'p1::guest-1', productId: 'p1', userId: 'guest-1', createdAt: 10 },
      { id: 'p2::guest-1', productId: 'p2', userId: 'guest-1', createdAt: 20 },
      { id: 'p2::customer:0780', productId: 'p2', userId: 'customer:0780', createdAt: 5 },
      { id: 'p3::other', productId: 'p3', userId: 'other', createdAt: 30 },
    ],
    reelLikes: [
      { id: 'r1::guest-1', reelId: 'r1', userId: 'guest-1', createdAt: 15 },
    ],
    fromUserId: 'guest-1',
    toUserId: 'customer:0780',
  });

  const customerProductLikes = migrated.productLikes.filter((l) => l.userId === 'customer:0780');
  assert.deepEqual(customerProductLikes.map((l) => l.productId).sort(), ['p1', 'p2']);
  assert.equal(migrated.productLikes.length, 3);
  assert.equal(migrated.reelLikes.length, 1);
  assert.equal(migrated.reelLikes[0].userId, 'customer:0780');
});

test('sanitizeCustomerBio trims empty values and clamps text to 120 characters', () => {
  assert.equal(sanitizeCustomerBio('   '), undefined);
  assert.equal(sanitizeCustomerBio(undefined), undefined);
  assert.equal(
    sanitizeCustomerBio('  من أهالي   الشوملي\nوأحب الطلبات السريعة  '),
    'من أهالي الشوملي وأحب الطلبات السريعة'
  );
  const longBio = 'أ'.repeat(150);
  assert.equal(sanitizeCustomerBio(longBio)?.length, CUSTOMER_BIO_MAX_LENGTH);
});
