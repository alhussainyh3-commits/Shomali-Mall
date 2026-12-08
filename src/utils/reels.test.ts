import test from 'node:test';
import assert from 'node:assert/strict';
import { createTestAppState as createInitialAppState } from './__fixtures__/marketplaceTestState';
import {
  MAX_REEL_DURATION_SECONDS,
  REEL_DURATION_EXCEEDED_ERROR,
  buildReelFirstFrameVideoSrc,
  createProductReelInState,
  deleteProductReelInState,
  formatReelDuration,
  getMerchantReelsTotalLikes,
  getReelLikeStats,
  getReelPreloadStrategy,
  getVisibleProductReels,
  resolveMostVisibleReelIndex,
  shouldTriggerDoubleTapLike,
  toggleReelLikeInState,
  updateProductReelInState,
  validateReelDuration,
} from './reels';

test('validateReelDuration allows <= 45s videos and rejects > 45s with exact Arabic message', () => {
  assert.equal(MAX_REEL_DURATION_SECONDS, 45);
  assert.equal(validateReelDuration(1).ok, true);
  assert.equal(validateReelDuration(12.4).durationSeconds, 12);
  assert.equal(validateReelDuration(45).ok, true);
  assert.equal(validateReelDuration(45).durationSeconds, 45);

  const over45 = validateReelDuration(45.1);
  assert.equal(over45.ok, false);
  assert.equal(over45.error, REEL_DURATION_EXCEEDED_ERROR);
  assert.equal(over45.error, 'عذرًا، يجب ألا تتجاوز مدة الفيديو 45 ثانية');

  const sixtySec = validateReelDuration(60);
  assert.equal(sixtySec.ok, false);
  assert.equal(sixtySec.error, 'عذرًا، يجب ألا تتجاوز مدة الفيديو 45 ثانية');

  assert.equal(validateReelDuration(0).ok, false);
  assert.equal(validateReelDuration(-5).ok, false);
  assert.equal(validateReelDuration(Number.NaN).ok, false);
});

test('createProductReelInState publishes valid merchant reel and blocks > 45s or foreign products', () => {
  const nowMs = Date.UTC(2026, 10, 18, 12, 0, 0);
  const seed = createInitialAppState(nowMs);
  const initialCount = (seed.productReels ?? []).length;

  // Rejects > 45 seconds
  const tooLong = createProductReelInState(
    seed,
    {
      merchantId: 'm-abu-ali',
      productId: 'p-1',
      videoUrl: 'idb://reel-video/too-long',
      caption: 'فيديو طويل',
      durationSeconds: 48,
    },
    nowMs
  );
  assert.equal(tooLong.ok, false);
  assert.equal(tooLong.error, REEL_DURATION_EXCEEDED_ERROR);

  // Rejects product belonging to a different merchant
  const foreignProduct = createProductReelInState(
    seed,
    {
      merchantId: 'm-abu-ali',
      productId: 'p-5', // belongs to m-grill
      videoUrl: 'idb://reel-video/foreign',
      caption: 'منتج متجر آخر',
      durationSeconds: 15,
    },
    nowMs
  );
  assert.equal(foreignProduct.ok, false);

  // Accepts valid <= 45s reel for merchant's own product
  const valid = createProductReelInState(
    seed,
    {
      id: 'reel-test-1',
      merchantId: 'm-abu-ali',
      productId: 'p-1',
      videoUrl: 'idb://reel-video/reel-test-1',
      caption: 'خضرة طازجة اليوم',
      durationSeconds: 22,
    },
    nowMs + 1000
  );
  assert.equal(valid.ok, true);
  assert.ok(valid.reel);
  assert.equal(valid.reel.durationSeconds, 22);
  assert.equal((valid.state.productReels ?? []).length, initialCount + 1);
  assert.equal(valid.state.productReels?.[0].id, 'reel-test-1');

  const visible = getVisibleProductReels(valid.state);
  assert.equal(visible[0].reel.id, 'reel-test-1');
  assert.equal(visible[0].merchant.id, 'm-abu-ali');
  assert.equal(visible[0].product?.id, 'p-1');
});

test('toggleReelLikeInState toggles likes accurately and prevents duplicate likes by the same user', () => {
  const nowMs = Date.UTC(2026, 10, 18, 12, 30, 0);
  const seed = createInitialAppState(nowMs);
  const targetReelId = seed.productReels![0].id;
  const userA = 'customer:07804521900';
  const userB = 'customer:07719998877';

  const initialStats = getReelLikeStats(seed.reelLikes, targetReelId, userA);
  assert.equal(initialStats.likedByCurrentUser, false);
  const baseCount = initialStats.count;

  // First click: User A likes the reel
  const afterLikeA = toggleReelLikeInState(seed, targetReelId, userA, nowMs);
  assert.equal(afterLikeA.ok, true);
  assert.equal(afterLikeA.liked, true);
  assert.equal(afterLikeA.count, baseCount + 1);

  const statsAfterA = getReelLikeStats(afterLikeA.state.reelLikes, targetReelId, userA);
  assert.equal(statsAfterA.likedByCurrentUser, true);
  assert.equal(statsAfterA.count, baseCount + 1);

  // User B also likes the same reel -> independent count +1
  const afterLikeB = toggleReelLikeInState(afterLikeA.state, targetReelId, userB, nowMs + 1000);
  assert.equal(afterLikeB.ok, true);
  assert.equal(afterLikeB.liked, true);
  assert.equal(afterLikeB.count, baseCount + 2);

  // Second click by User A -> unlikes (never duplicates) and decrements by 1
  const afterUnlikeA = toggleReelLikeInState(afterLikeB.state, targetReelId, userA, nowMs + 2000);
  assert.equal(afterUnlikeA.ok, true);
  assert.equal(afterUnlikeA.liked, false);
  assert.equal(afterUnlikeA.count, baseCount + 1);

  const finalStatsA = getReelLikeStats(afterUnlikeA.state.reelLikes, targetReelId, userA);
  assert.equal(finalStatsA.likedByCurrentUser, false);
  assert.equal(finalStatsA.count, baseCount + 1);
});

test('deleteProductReelInState deletes merchant reel and cascades reelLikes removal', () => {
  const nowMs = Date.UTC(2026, 10, 18, 13, 0, 0);
  const seed = createInitialAppState(nowMs);
  const target = seed.productReels![0];

  // Different merchant cannot delete it
  const blocked = deleteProductReelInState(seed, target.id, 'm-other');
  assert.equal(blocked.productReels?.length, seed.productReels?.length);

  // Owning merchant deletes reel and its likes
  const deleted = deleteProductReelInState(seed, target.id, target.merchantId);
  assert.equal(deleted.productReels?.some((r) => r.id === target.id), false);
  assert.equal(deleted.reelLikes?.some((l) => l.reelId === target.id), false);
});

test('formatReelDuration formats seconds cleanly as mm:ss', () => {
  assert.equal(formatReelDuration(0), '0:00');
  assert.equal(formatReelDuration(8), '0:08');
  assert.equal(formatReelDuration(45), '0:45');
});

test('getReelPreloadStrategy preloads active + immediate next reel with auto and distant reels with metadata', () => {
  // Active index = 0 -> 0 and 1 are auto; 2, 3 are metadata
  assert.equal(getReelPreloadStrategy(0, 0), 'auto');
  assert.equal(getReelPreloadStrategy(1, 0), 'auto');
  assert.equal(getReelPreloadStrategy(2, 0), 'metadata');
  assert.equal(getReelPreloadStrategy(3, 0), 'metadata');

  // Active index = 1 -> 0 is metadata; 1 and 2 are auto; 3 is metadata
  assert.equal(getReelPreloadStrategy(0, 1), 'metadata');
  assert.equal(getReelPreloadStrategy(1, 1), 'auto');
  assert.equal(getReelPreloadStrategy(2, 1), 'auto');
  assert.equal(getReelPreloadStrategy(3, 1), 'metadata');
});

test('resolveMostVisibleReelIndex selects dominant intersecting reel and respects threshold', () => {
  const ratios = new Map<number, number>([
    [0, 0.2],
    [1, 0.82],
    [2, 0.0],
  ]);
  assert.equal(resolveMostVisibleReelIndex(ratios, 0, 0.55), 1);

  // If nothing crosses threshold, retain fallback index
  const midScroll = new Map<number, number>([
    [0, 0.45],
    [1, 0.48],
  ]);
  assert.equal(resolveMostVisibleReelIndex(midScroll, 0, 0.55), 0);
});

test('shouldTriggerDoubleTapLike likes unliked reels and never unlikes already-liked reels', () => {
  assert.equal(shouldTriggerDoubleTapLike(false), true);
  assert.equal(shouldTriggerDoubleTapLike(true), false);
});

test('getVisibleProductReels filters strictly to a single merchant when merchantId is provided', () => {
  const nowMs = Date.UTC(2026, 10, 19, 12, 0, 0);
  const seed = createInitialAppState(nowMs);

  // Global customer feed returns all approved merchants' reels
  const allReels = getVisibleProductReels(seed);
  assert.ok(allReels.length >= 3);

  // Scoped to m-abu-ali returns ONLY m-abu-ali's reels
  const abuAliReels = getVisibleProductReels(seed, { merchantId: 'm-abu-ali' });
  assert.equal(abuAliReels.length, 1);
  assert.ok(abuAliReels.every((r) => r.merchant.id === 'm-abu-ali'));
  assert.equal(abuAliReels[0].reel.id, 'reel-produce-2');

  // Scoped to a merchant with no reels returns empty list (never leaks other stores' reels)
  const sweetsReels = getVisibleProductReels(seed, { merchantId: 'm-sweets' });
  assert.equal(sweetsReels.length, 0);
});

test('updateProductReelInState edits caption and linked product for owning merchant only', () => {
  const nowMs = Date.UTC(2026, 10, 21, 8, 0, 0);
  const seed = createInitialAppState(nowMs);
  const target = seed.productReels!.find((r) => r.merchantId === 'm-grill')!;
  const otherProductOfSameMerchant = seed.products.find(
    (p) => p.merchantId === 'm-grill' && p.id !== target.productId
  )!;
  const foreignProduct = seed.products.find((p) => p.merchantId !== 'm-grill')!;

  // Blocks foreign merchant editing
  const wrongOwner = updateProductReelInState(seed, {
    reelId: target.id,
    merchantId: 'm-abu-ali',
    productId: target.productId,
    caption: 'تعديل غير مصرح',
  });
  assert.equal(wrongOwner.ok, false);

  // Blocks linking foreign product
  const wrongProduct = updateProductReelInState(seed, {
    reelId: target.id,
    merchantId: 'm-grill',
    productId: foreignProduct.id,
    caption: 'وصف جديد',
  });
  assert.equal(wrongProduct.ok, false);

  // Blocks caption > 220 chars
  const tooLongCaption = updateProductReelInState(seed, {
    reelId: target.id,
    merchantId: 'm-grill',
    productId: target.productId,
    caption: 'أ'.repeat(221),
  });
  assert.equal(tooLongCaption.ok, false);

  // Succeeds when owning merchant updates caption & switches to another own product
  const updated = updateProductReelInState(seed, {
    reelId: target.id,
    merchantId: 'm-grill',
    productId: otherProductOfSameMerchant.id,
    caption: 'تكة لحم طازجة على الفحم مع صمون حار',
  });
  assert.equal(updated.ok, true);
  assert.equal(updated.reel?.productId, otherProductOfSameMerchant.id);
  assert.equal(updated.reel?.caption, 'تكة لحم طازجة على الفحم مع صمون حار');
  assert.equal(updated.reel?.posterUrl, otherProductOfSameMerchant.image);
  assert.equal(updated.reel?.videoUrl, target.videoUrl);
  assert.equal(
    getReelLikeStats(updated.state.reelLikes, target.id, '').count,
    getReelLikeStats(seed.reelLikes, target.id, '').count
  );
});

test('getMerchantReelsTotalLikes sums deduplicated likes across merchant reels', () => {
  const nowMs = Date.UTC(2026, 10, 21, 8, 5, 0);
  const seed = createInitialAppState(nowMs);
  const grillReels = getVisibleProductReels(seed, { merchantId: 'm-grill' });
  const totalLikes = getMerchantReelsTotalLikes(grillReels, seed.reelLikes);
  assert.equal(totalLikes, 14);
});

test('merchants can publish general store Reels without linking a product and switch between linked and general', () => {
  const nowMs = Date.UTC(2026, 10, 25, 10, 0, 0);
  const seed = createInitialAppState(nowMs);

  // Even a merchant with ZERO products can publish a general store Reel
  const stateWithoutSweetsProducts = {
    ...seed,
    products: seed.products.filter((p) => p.merchantId !== 'm-sweets'),
  };
  const sweetsMerchant = stateWithoutSweetsProducts.merchants.find((m) => m.id === 'm-sweets')!;

  const published = createProductReelInState(
    stateWithoutSweetsProducts,
    {
      id: 'reel-store-general-1',
      merchantId: 'm-sweets',
      productId: null,
      videoUrl: 'idb://reel-video/store-promo',
      caption: 'تخفيضات نهاية الأسبوع على جميع الحلويات الشرقية',
      durationSeconds: 18,
    },
    nowMs + 500
  );

  assert.equal(published.ok, true);
  assert.ok(published.reel);
  assert.equal(published.reel.productId, null);
  assert.equal(published.reel.posterUrl, sweetsMerchant.image);
  assert.equal(published.reel.caption, 'تخفيضات نهاية الأسبوع على جميع الحلويات الشرقية');

  const visibleGlobal = getVisibleProductReels(published.state);
  assert.equal(visibleGlobal[0].reel.id, 'reel-store-general-1');
  assert.equal(visibleGlobal[0].merchant.id, 'm-sweets');
  assert.equal(visibleGlobal[0].product, null);

  const visibleScoped = getVisibleProductReels(published.state, { merchantId: 'm-sweets' });
  assert.equal(visibleScoped.length, 1);
  assert.equal(visibleScoped[0].product, null);

  // An existing product-linked reel can be updated to a general store reel (productId: null)
  const linkedTarget = seed.productReels!.find((r) => r.merchantId === 'm-grill')!;
  const unlinked = updateProductReelInState(seed, {
    reelId: linkedTarget.id,
    merchantId: 'm-grill',
    productId: null,
    caption: 'جولة داخل مطعمنا وأجواء العائلة',
  });
  assert.equal(unlinked.ok, true);
  assert.equal(unlinked.reel?.productId, null);
  assert.equal(unlinked.reel?.caption, 'جولة داخل مطعمنا وأجواء العائلة');

  const hydratedAfterUnlink = getVisibleProductReels(unlinked.state, { merchantId: 'm-grill' }).find(
    (entry) => entry.reel.id === linkedTarget.id
  );
  assert.ok(hydratedAfterUnlink);
  assert.equal(hydratedAfterUnlink.product, null);
});

test('buildReelFirstFrameVideoSrc appends #t=0.5 for real video frame thumbnails and preserves existing fragments', () => {
  assert.equal(
    buildReelFirstFrameVideoSrc('https://cdn.example.com/reels/demo.mp4'),
    'https://cdn.example.com/reels/demo.mp4#t=0.5'
  );
  assert.equal(
    buildReelFirstFrameVideoSrc('https://cdn.example.com/reels/demo.mp4?token=abc'),
    'https://cdn.example.com/reels/demo.mp4?token=abc#t=0.5'
  );
  assert.equal(
    buildReelFirstFrameVideoSrc('https://cdn.example.com/reels/demo.mp4#t=1.2'),
    'https://cdn.example.com/reels/demo.mp4#t=1.2'
  );
  assert.equal(
    buildReelFirstFrameVideoSrc('blob:http://localhost:3000/abc-123'),
    'blob:http://localhost:3000/abc-123#t=0.5'
  );
  assert.equal(buildReelFirstFrameVideoSrc('idb://reel-1'), 'idb://reel-1');
  assert.equal(buildReelFirstFrameVideoSrc(''), '');
});




