import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_FEED_BATCH_SIZE,
  buildInstagramMarketFeed,
  isProductLikedByUser,
  sliceFeedBatch,
  toggleProductLikeInState,
} from './instagramFeed';
import { createTestAppState as createInitialAppState } from './__fixtures__/marketplaceTestState';
import { filterMarketplace } from './marketplace';
import type { Merchant, Order, Product } from '../types/marketplace';

function makeMerchant(id: string, overrides: Partial<Merchant> = {}): Merchant {
  return {
    id,
    storeName: `متجر ${id}`,
    ownerName: 'تاجر',
    phone: `078000000${id}`,
    category: 'supermarket',
    image: '',
    status: 'approved',
    rating: 4.8,
    ratingCount: 20,
    walletBalance: 0,
    todaySales: 0,
    address: 'الشوملي',
    isOpen: true,
    ...overrides,
  };
}

function makeProduct(id: string, merchantId: string, overrides: Partial<Product> = {}): Product {
  return {
    id,
    merchantId,
    name: `منتج ${id}`,
    price: 10000,
    category: 'supermarket',
    image: '/img.jpg',
    description: 'وصف قصير',
    ...overrides,
  };
}

test('buildInstagramMarketFeed interleaves products across stores with zero consecutive same-store items', () => {
  const now = 1_760_000_000_000;
  const merchants = [makeMerchant('m1'), makeMerchant('m2'), makeMerchant('m3')];
  const products = [
    makeProduct('p1', 'm1', { createdAt: now - 1000 }),
    makeProduct('p2', 'm1', { createdAt: now - 2000 }),
    makeProduct('p3', 'm1', { createdAt: now - 3000 }),
    makeProduct('p4', 'm2', { createdAt: now - 1500 }),
    makeProduct('p5', 'm2', { createdAt: now - 2500 }),
    makeProduct('p6', 'm3', { createdAt: now - 1800 }),
    makeProduct('p7', 'm3', { createdAt: now - 2800 }),
  ];

  const feed = buildInstagramMarketFeed({ products, merchants, nowMs: now });
  assert.equal(feed.length, 7);

  // Verify no two consecutive items come from the same store across the entire interleaved prefix
  for (let i = 1; i < feed.length; i += 1) {
    assert.notEqual(
      feed[i].merchant.id,
      feed[i - 1].merchant.id,
      `Items at index ${i - 1} and ${i} both came from ${feed[i].merchant.id}`
    );
  }
});

test('buildInstagramMarketFeed strictly prioritizes open stores ahead of closed stores', () => {
  const now = 1_760_000_000_000;
  const openStore = makeMerchant('m-open', { isOpen: true });
  const closedStore = makeMerchant('m-closed', { isOpen: false });

  const products = [
    // Closed store has brand-new product with lots of likes
    makeProduct('p-closed', 'm-closed', { createdAt: now }),
    // Open store has older product with zero likes
    makeProduct('p-open', 'm-open', { createdAt: now - 5 * 86_400_000 }),
  ];

  const feed = buildInstagramMarketFeed({
    products,
    merchants: [closedStore, openStore],
    productLikes: Array.from({ length: 20 }, (_, i) => ({
      id: `l-${i}`,
      productId: 'p-closed',
      userId: `u-${i}`,
      createdAt: now,
    })),
    nowMs: now,
    includeClosedStores: true,
  });

  assert.deepEqual(
    feed.map((e) => e.product.id),
    ['p-open', 'p-closed']
  );
  assert.equal(feed[0].isStoreOpen, true);
  assert.equal(feed[1].isStoreOpen, false);
});

test('buildInstagramMarketFeed boosts newer and higher-engagement (likes & orders) products', () => {
  const now = 1_760_000_000_000;
  const merchants = [makeMerchant('m1'), makeMerchant('m2'), makeMerchant('m3')];
  const products = [
    makeProduct('p-old-quiet', 'm1', { createdAt: now - 6 * 86_400_000 }),
    makeProduct('p-hot-ordered', 'm2', { createdAt: now - 2 * 3_600_000 }),
    makeProduct('p-fresh-liked', 'm3', { createdAt: now - 10 * 60_000 }),
  ];

  const orders: Order[] = [
    {
      id: 'ORD-1',
      customerName: 'علي',
      customerPhone: '07801112233',
      customerAddress: 'الشوملي',
      merchantId: 'm2',
      merchantName: 'متجر m2',
      courierId: null,
      items: [{ productId: 'p-hot-ordered', name: 'منتج p-hot-ordered', price: 10000, quantity: 3, image: '' }],
      subtotal: 30000,
      deliveryFee: 1000,
      courierShare: 800,
      appCommission: 1800,
      deliveryAppCommission: 200,
      merchantBillingPlan: 'commission',
      total: 31000,
      paymentMethod: 'cash',
      status: 'delivered',
      createdAt: now - 1000,
      dateKey: '2026-11-19',
    },
  ];

  const feed = buildInstagramMarketFeed({
    products,
    merchants,
    orders,
    productLikes: Array.from({ length: 5 }, (_, i) => ({
      id: `like-${i}`,
      productId: 'p-fresh-liked',
      userId: `u-${i}`,
      createdAt: now,
    })),
    nowMs: now,
  });

  assert.equal(feed[0].product.id, 'p-hot-ordered');
  assert.equal(feed[1].product.id, 'p-fresh-liked');
  assert.equal(feed[2].product.id, 'p-old-quiet');
});

test('sliceFeedBatch paginates 10 items per batch and computes remaining/next counts accurately', () => {
  assert.equal(DEFAULT_FEED_BATCH_SIZE, 10);
  const items = Array.from({ length: 18 }, (_, i) => i + 1);

  const batch1 = sliceFeedBatch(items, 10, 10);
  assert.equal(batch1.visibleItems.length, 10);
  assert.equal(batch1.hasMore, true);
  assert.equal(batch1.remainingCount, 8);
  assert.equal(batch1.nextCount, 18);

  const batch2 = sliceFeedBatch(items, batch1.nextCount, 10);
  assert.equal(batch2.visibleItems.length, 18);
  assert.equal(batch2.hasMore, false);
  assert.equal(batch2.remainingCount, 0);
});

test('seeded initial state produces >= 18 interleaved market items with zero back-to-back store duplicates in batch 1', () => {
  const seed = createInitialAppState(Date.parse('2026-11-19T12:00:00Z'));
  const feed = buildInstagramMarketFeed({
    products: seed.products,
    merchants: seed.merchants,
    orders: seed.orders,
    productLikes: seed.productLikes,
    productReels: seed.productReels,
    reelLikes: seed.reelLikes,
    productReviews: seed.productReviews,
    nowMs: Date.parse('2026-11-19T12:00:00Z'),
  });

  assert.ok(feed.length >= 18);
  const firstTen = sliceFeedBatch(feed, 10, 10);
  assert.equal(firstTen.visibleItems.length, 10);
  assert.equal(firstTen.hasMore, true);
  for (let i = 1; i < firstTen.visibleItems.length; i += 1) {
    assert.notEqual(
      firstTen.visibleItems[i].merchant.id,
      firstTen.visibleItems[i - 1].merchant.id
    );
  }
});

test('toggleProductLikeInState toggles like state and updates like count', () => {
  const seed = createInitialAppState(Date.parse('2026-11-19T12:00:00Z'));
  const userId = 'test-viewer-1';
  assert.equal(isProductLikedByUser(seed.productLikes, 'p-sm-2', userId), false);

  const liked = toggleProductLikeInState(seed, 'p-sm-2', userId, 1_760_000_000_000);
  assert.equal(isProductLikedByUser(liked.productLikes, 'p-sm-2', userId), true);

  const unliked = toggleProductLikeInState(liked, 'p-sm-2', userId, 1_760_000_001_000);
  assert.equal(isProductLikedByUser(unliked.productLikes, 'p-sm-2', userId), false);
});

test('buildInstagramMarketFeed filters clothing products by subCategory while keeping legacy untagged items under all', () => {
  const now = 1_760_000_000_000;
  const merchants = [makeMerchant('m-cloth', { category: 'clothing' })];
  const products = [
    makeProduct('p-men', 'm-cloth', { category: 'clothing', subCategory: 'men', createdAt: now - 1000 }),
    makeProduct('p-women', 'm-cloth', { category: 'clothing', subCategory: 'women', createdAt: now - 2000 }),
    makeProduct('p-kids', 'm-cloth', { category: 'clothing', subCategory: 'kids', createdAt: now - 3000 }),
    makeProduct('p-legacy', 'm-cloth', { category: 'clothing', createdAt: now - 4000 }),
    makeProduct('p-other', 'm-cloth', { category: 'supermarket', createdAt: now - 5000 }),
  ];

  const allClothing = buildInstagramMarketFeed({
    products,
    merchants,
    category: 'clothing',
    subCategory: 'all',
    nowMs: now,
  });
  assert.deepEqual(
    allClothing.map((e) => e.product.id),
    ['p-men', 'p-women', 'p-kids', 'p-legacy']
  );

  const menOnly = buildInstagramMarketFeed({
    products,
    merchants,
    category: 'clothing',
    subCategory: 'men',
    nowMs: now,
  });
  assert.deepEqual(
    menOnly.map((e) => e.product.id),
    ['p-men']
  );

  const womenOnly = buildInstagramMarketFeed({
    products,
    merchants,
    category: 'clothing',
    subCategory: 'women',
    nowMs: now,
  });
  assert.deepEqual(
    womenOnly.map((e) => e.product.id),
    ['p-women']
  );

  const kidsOnly = buildInstagramMarketFeed({
    products,
    merchants,
    category: 'clothing',
    subCategory: 'kids',
    nowMs: now,
  });
  assert.deepEqual(
    kidsOnly.map((e) => e.product.id),
    ['p-kids']
  );
});

test('selecting homemade ("منزلي") shows only stores and products classified under homemade', () => {
  const now = 1_760_000_000_000;
  const merchants = [
    makeMerchant('m-home', { storeName: 'مطبخ أم علي البيتي', category: 'homemade' }),
    makeMerchant('m-rest', { storeName: 'مطعم الشوملي', category: 'restaurants' }),
  ];
  const products = [
    makeProduct('p-dolma', 'm-home', { name: 'دولمة بيتية', category: 'homemade', createdAt: now }),
    makeProduct('p-kebab', 'm-rest', { name: 'كباب شوي', category: 'restaurants', createdAt: now }),
  ];

  const feed = buildInstagramMarketFeed({
    products,
    merchants,
    category: 'homemade',
    nowMs: now,
  });
  assert.deepEqual(
    feed.map((e) => e.product.id),
    ['p-dolma']
  );

  const market = filterMarketplace({
    products,
    merchants,
    category: 'homemade',
    query: '',
    nowDate: new Date(now),
  });
  assert.deepEqual(
    market.approvedMerchants.map((m) => m.id),
    ['m-home']
  );
  assert.deepEqual(
    market.filteredProducts.map((p) => p.id),
    ['p-dolma']
  );
});


