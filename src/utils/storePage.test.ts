import test from 'node:test';
import assert from 'node:assert/strict';
import type { Product } from '../types/marketplace';
import {
  buildStoreSharePayload,
  filterStoreProducts,
  getStoreQuickOrderBannerConfig,
} from './storePage';

const sampleProducts: Product[] = [
  {
    id: 'p1',
    merchantId: 'm1',
    category: 'supermarket',
    name: 'رز عنبر عراقي فاخر 5 كيلو',
    price: 12000,
    description: 'حبة طويلة ورائحة طيبة للبيت العراقي',
    image: '/img1.jpg',
    createdAt: 1,
  },
  {
    id: 'p2',
    merchantId: 'm1',
    category: 'supermarket',
    name: 'زيت طبخ نباتي 1 لتر',
    price: 3500,
    description: 'زيت خفيف للقلي والطبخ اليومي',
    image: '/img2.jpg',
    createdAt: 2,
  },
];

test('filterStoreProducts matches by product name or description and returns all when query is blank', () => {
  assert.equal(filterStoreProducts(sampleProducts, '').length, 2);
  assert.equal(filterStoreProducts(sampleProducts, '   ').length, 2);

  const byName = filterStoreProducts(sampleProducts, 'عنبر');
  assert.equal(byName.length, 1);
  assert.equal(byName[0].id, 'p1');

  const byDesc = filterStoreProducts(sampleProducts, 'للقلي');
  assert.equal(byDesc.length, 1);
  assert.equal(byDesc[0].id, 'p2');

  assert.equal(filterStoreProducts(sampleProducts, 'غير موجود').length, 0);
});

test('filterStoreProducts always sorts pinned products first ahead of newer unpinned products', () => {
  const mixedProducts: Product[] = [
    {
      ...sampleProducts[1],
      id: 'newer-unpinned',
      isPinned: false,
      createdAt: 5000,
    },
    {
      ...sampleProducts[0],
      id: 'older-pinned',
      isPinned: true,
      createdAt: 1000,
    },
  ];

  const sorted = filterStoreProducts(mixedProducts, '');
  assert.deepEqual(
    sorted.map((p) => p.id),
    ['older-pinned', 'newer-unpinned']
  );
});

test('buildStoreSharePayload constructs Arabic store share title, text, and URL', () => {
  const payload = buildStoreSharePayload(
    { id: 'm1', storeName: 'سوبر ماركت الفرات', address: 'الشوملي - الشارع العام' },
    'https://shomalimall.app/store/m1'
  );
  assert.equal(payload.title, 'سوبر ماركت الفرات — شوملي مول');
  assert.ok(payload.text.includes('سوبر ماركت الفرات'));
  assert.ok(payload.text.includes('الشوملي - الشارع العام'));
  assert.equal(payload.url, 'https://shomalimall.app/store/m1');
});

test('getStoreQuickOrderBannerConfig maps market, produce, pharmacy, and standard stores cleanly', () => {
  const marketCfg = getStoreQuickOrderBannerConfig(
    { category: 'supermarket', storeType: 'سوبر ماركت', storeName: 'سوبر ماركت الفرات' },
    true
  );
  assert.equal(marketCfg?.kind, 'market');
  assert.equal(marketCfg?.title, 'اكتب قائمة مشترياتك وأرسلها للمتجر');
  assert.equal(marketCfg?.buttonLabel, 'اكتب القائمة');

  const closedProduceCfg = getStoreQuickOrderBannerConfig(
    { category: 'produce', storeType: 'خضرة', storeName: 'بسطية ابو علي' },
    false
  );
  assert.equal(closedProduceCfg?.kind, 'produce');
  assert.equal(closedProduceCfg?.buttonLabel, 'مغلق');

  const pharmacyCfg = getStoreQuickOrderBannerConfig(
    { category: 'pharmacy', storeType: 'صيدلية', storeName: 'صيدلية الشوملي' },
    true
  );
  assert.equal(pharmacyCfg?.kind, 'pharmacy');
  assert.equal(pharmacyCfg?.buttonLabel, 'أرسل الوصفة');

  const restaurantCfg = getStoreQuickOrderBannerConfig(
    { category: 'restaurants', storeType: 'مطعم', storeName: 'مشويات كباب الشوملي' },
    true
  );
  assert.equal(restaurantCfg, null);
});
