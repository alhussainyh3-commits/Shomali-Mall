import test from 'node:test';
import assert from 'node:assert/strict';
import type { OrderItem, Product, ProductReview } from '../types/marketplace';
import {
  ORDER_TOAST_AUTO_DISMISS_MS,
  buildUnifiedRatingPlan,
  getSingleActiveToast,
  getTrackingStepperState,
  shouldDismissToastOnSwipeUp,
} from './orderJourney';

test('single toast helper enforces 5-second auto-dismiss and returns only the newest toast', () => {
  assert.equal(ORDER_TOAST_AUTO_DISMISS_MS, 5000);
  assert.equal(getSingleActiveToast([]), null);

  const active = getSingleActiveToast([
    { id: 'toast-newest' },
    { id: 'toast-older' },
    { id: 'toast-oldest' },
  ]);
  assert.equal(active?.id, 'toast-newest');
});

test('shouldDismissToastOnSwipeUp detects intentional upward drags and fast flicks', () => {
  assert.equal(shouldDismissToastOnSwipeUp(-40, -0.1), true);
  assert.equal(shouldDismissToastOnSwipeUp(-18, -0.5), true);
  assert.equal(shouldDismissToastOnSwipeUp(-12, -0.1), false);
  assert.equal(shouldDismissToastOnSwipeUp(15, 0.2), false);
});

test('horizontal tracking stepper computes step completion, active indicator, and connector fill', () => {
  const pending = getTrackingStepperState('pending_courier');
  assert.equal(pending.connectorProgressPercent, 0);
  assert.equal(pending.steps[0].current, true);
  assert.equal(pending.steps[0].completed, false);

  const atStore = getTrackingStepperState('at_store');
  assert.equal(atStore.steps[0].completed, true);
  assert.equal(atStore.steps[1].completed, false);
  assert.equal(atStore.connectorProgressPercent, 15);

  const onTheWay = getTrackingStepperState('on_the_way');
  assert.equal(onTheWay.steps[0].completed, true);
  assert.equal(onTheWay.steps[1].completed, true);
  assert.equal(onTheWay.steps[1].current, true);
  assert.equal(onTheWay.steps[2].completed, false);
  assert.equal(onTheWay.connectorProgressPercent, 50);

  const delivered = getTrackingStepperState('delivered');
  assert.equal(delivered.steps.every((s) => s.completed), true);
  assert.equal(delivered.steps[2].current, true);
  assert.equal(delivered.connectorProgressPercent, 100);
});

test('unified rating plan combines merchant/courier rating with commented product reviews in one pass', () => {
  const products: Product[] = [
    {
      id: 'p-1',
      merchantId: 'm-1',
      category: 'restaurants',
      name: 'نفر كباب',
      price: 10000,
      description: 'كباب عراقي',
      image: '/kebab.jpg',
      createdAt: 1,
    },
    {
      id: 'p-2',
      merchantId: 'm-1',
      category: 'restaurants',
      name: 'تكة لحم',
      price: 12000,
      description: 'تكة لحم',
      image: '/tikka.jpg',
      createdAt: 2,
    },
  ];

  const items: OrderItem[] = [
    { productId: 'p-1', name: 'نفر كباب', price: 10000, quantity: 1, image: '/kebab.jpg' },
    { productId: 'p-2', name: 'تكة لحم', price: 12000, quantity: 1, image: '/tikka.jpg' },
  ];

  // First submission: rate order + 1 commented product (second product left blank)
  const firstPlan = buildUnifiedRatingPlan({
    orderId: 'ORD-101',
    merchantId: 'm-1',
    items,
    products,
    productReviews: [],
    isOrderRated: false,
    productDrafts: {
      'p-1': { rating: 5, comment: 'طعم ممتاز وتوصيل سريع' },
      'p-2': { rating: 4, comment: '   ' },
    },
  });
  assert.equal(firstPlan.shouldRateOrder, true);
  assert.equal(firstPlan.productSubmissions.length, 1);
  assert.equal(firstPlan.productSubmissions[0].productId, 'p-1');
  assert.equal(firstPlan.missingCommentError, undefined);

  // Follow-up submission after order is rated and p-1 is already reviewed, with blank comment on p-2
  const existingReviews: ProductReview[] = [
    {
      id: 'rev-1',
      orderId: 'ORD-101',
      productId: 'p-1',
      merchantId: 'm-1',
      customerName: 'علي',
      rating: 5,
      comment: 'طعم ممتاز وتوصيل سريع',
      createdAt: 100,
    },
  ];

  const emptyFollowUp = buildUnifiedRatingPlan({
    orderId: 'ORD-101',
    merchantId: 'm-1',
    items,
    products,
    productReviews: existingReviews,
    isOrderRated: true,
    productDrafts: {
      'p-2': { rating: 4, comment: '' },
    },
  });
  assert.equal(emptyFollowUp.shouldRateOrder, false);
  assert.equal(emptyFollowUp.productSubmissions.length, 0);
  assert.ok(emptyFollowUp.missingCommentError);
});
