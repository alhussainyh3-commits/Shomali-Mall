import test from 'node:test';
import assert from 'node:assert/strict';
import { createTestAppState as createInitialAppState } from './__fixtures__/marketplaceTestState';
import {
  addProductReviewToState,
  canReviewOrderProduct,
  computeProductRatingStats,
  resolveOrderItemProductId,
  validateProductReviewInput,
} from './productReviews';

test('validateProductReviewInput validates rating range 1-5 and non-empty comment', () => {
  assert.equal(validateProductReviewInput(0, 'ممتاز').ok, false);
  assert.equal(validateProductReviewInput(6, 'ممتاز').ok, false);
  assert.equal(validateProductReviewInput(5, '   ').ok, false);

  const valid = validateProductReviewInput(5, '  منتج طازج وتوصيل سريع  ');
  assert.equal(valid.ok, true);
  assert.equal(valid.rating, 5);
  assert.equal(valid.comment, 'منتج طازج وتوصيل سريع');
});

test('canReviewOrderProduct only allows delivered orders and prevents duplicates', () => {
  const state = createInitialAppState();
  const pendingOrder = state.orders.find((o) => o.status !== 'delivered')!;
  const deliveredOrder = state.orders.find((o) => o.status === 'delivered')!;

  assert.equal(canReviewOrderProduct(pendingOrder, 'p-1', state.productReviews).ok, false);
  assert.equal(canReviewOrderProduct(deliveredOrder, 'p-3', state.productReviews).ok, true);

  const withReview = [
    ...state.productReviews,
    {
      id: 'rev-dup',
      productId: 'p-3',
      merchantId: deliveredOrder.merchantId,
      orderId: deliveredOrder.id,
      customerName: 'زينب علي',
      rating: 5,
      comment: 'ممتاز جداً',
      createdAt: Date.now(),
    },
  ];
  assert.equal(canReviewOrderProduct(deliveredOrder, 'p-3', withReview).ok, false);
});

test('addProductReviewToState adds review to delivered order and computeProductRatingStats averages accurately', () => {
  const state = createInitialAppState();
  const deliveredOrder = state.orders.find((o) => o.status === 'delivered')!;
  const productId = resolveOrderItemProductId(
    deliveredOrder.items[0],
    deliveredOrder.merchantId,
    state.products
  )!;
  assert.equal(productId, 'p-3');

  const beforeStats = computeProductRatingStats(productId, state.productReviews);
  const res = addProductReviewToState(state, {
    orderId: deliveredOrder.id,
    productId,
    rating: 4,
    comment: 'نوعية جيدة والتغليف ممتاز',
    nowMs: 1_790_000_000_000,
  });

  assert.equal(res.ok, true);
  const afterStats = computeProductRatingStats(productId, res.state.productReviews);
  assert.equal(afterStats.reviewCount, beforeStats.reviewCount + 1);
  assert.ok(afterStats.averageRating >= 4 && afterStats.averageRating <= 5);
  assert.equal(afterStats.reviews[0].comment, 'نوعية جيدة والتغليف ممتاز');

  // Duplicate attempt fails cleanly
  const dupRes = addProductReviewToState(res.state, {
    orderId: deliveredOrder.id,
    productId,
    rating: 5,
    comment: 'تكرار',
  });
  assert.equal(dupRes.ok, false);
});
