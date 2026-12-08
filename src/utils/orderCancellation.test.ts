import test from 'node:test';
import assert from 'node:assert/strict';
import type { AppState, Order } from '../types/marketplace';
import {
  CUSTOMER_CANCEL_WINDOW_MS,
  CUSTOMER_CANCEL_WINDOW_SECONDS,
  cancelCourierOrderInState,
  cancelCustomerOrderInState,
  formatCancelCountdown,
  getCourierCancelledNoticeOrders,
  getOrderCancellationState,
  isOrderInCancellableStage,
} from './orderCancellation';

function makeOrder(overrides: Partial<Order> = {}): Order {
  return {
    id: 'ORD-5001',
    customerName: 'علي حسين',
    customerPhone: '07804521900',
    customerAddress: 'حي الحسين',
    merchantId: 'm1',
    merchantName: 'مشويات كباب الشوملي',
    courierId: null,
    items: [{ productId: 'p1', name: 'نفر كباب', price: 10000, quantity: 1, image: '' }],
    subtotal: 10000,
    deliveryFee: 1000,
    courierShare: 800,
    appCommission: 600,
    deliveryAppCommission: 200,
    merchantBillingPlan: 'commission',
    total: 11000,
    paymentMethod: 'cash',
    status: 'pending_courier',
    createdAt: 1_700_000_000_000,
    dateKey: '2026-11-20',
    ...overrides,
  };
}

function makeMinimalState(orders: Order[]): AppState {
  return {
    customerName: 'علي حسين',
    customerPhone: '07804521900',
    customerAddress: 'حي الحسين',
    customers: [],
    merchants: [],
    products: [],
    couriers: [],
    orders,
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
    todayVisitors: 1,
  };
}

test('formatCancelCountdown formats seconds into zero-padded MM:SS', () => {
  assert.equal(CUSTOMER_CANCEL_WINDOW_SECONDS, 180);
  assert.equal(formatCancelCountdown(180), '03:00');
  assert.equal(formatCancelCountdown(179), '02:59');
  assert.equal(formatCancelCountdown(65), '01:05');
  assert.equal(formatCancelCountdown(9), '00:09');
  assert.equal(formatCancelCountdown(0), '00:00');
  assert.equal(formatCancelCountdown(-5), '00:00');
});

test('isOrderInCancellableStage allows only early stages before courier departs', () => {
  assert.equal(isOrderInCancellableStage('pending_courier'), true);
  assert.equal(isOrderInCancellableStage('at_store'), true);
  assert.equal(isOrderInCancellableStage('on_the_way'), false);
  assert.equal(isOrderInCancellableStage('delivered'), false);
  assert.equal(isOrderInCancellableStage('cancelled'), false);
});

test('getOrderCancellationState computes exact 3-minute window and expiration', () => {
  const createdAt = 1_700_000_000_000;
  const fresh = makeOrder({ createdAt, status: 'pending_courier' });

  const after1Sec = getOrderCancellationState(fresh, createdAt + 1000);
  assert.equal(after1Sec.canCancel, true);
  assert.equal(after1Sec.isWindowExpired, false);
  assert.equal(after1Sec.remainingSeconds, 179);
  assert.equal(after1Sec.formattedCountdown, '02:59');

  const atExactExpiry = getOrderCancellationState(fresh, createdAt + CUSTOMER_CANCEL_WINDOW_MS);
  assert.equal(atExactExpiry.canCancel, false);
  assert.equal(atExactExpiry.isWindowExpired, true);
  assert.equal(atExactExpiry.remainingSeconds, 0);
  assert.equal(atExactExpiry.formattedCountdown, '00:00');

  const onTheWay = makeOrder({ createdAt, status: 'on_the_way' });
  const onTheWayState = getOrderCancellationState(onTheWay, createdAt + 5000);
  assert.equal(onTheWayState.canCancel, false);
  assert.equal(onTheWayState.isOnTheWay, true);
  assert.equal(onTheWayState.isWindowExpired, false);

  const preparing = makeOrder({ createdAt, status: 'at_store', merchantConfirmed: true });
  const preparingState = getOrderCancellationState(preparing, createdAt + 5000);
  assert.equal(preparingState.canCancel, false);
  assert.equal(preparingState.isPreparationStarted, true);
});

test('cancelCustomerOrderInState cancels order within 3 minutes and records reason & time', () => {
  const createdAt = 1_700_000_000_000;
  const order = makeOrder({ id: 'ORD-5010', createdAt, status: 'at_store' });
  const state = makeMinimalState([order]);

  const cancelAt = createdAt + 45_000;
  const res = cancelCustomerOrderInState(state, 'ORD-5010', 'أريد تعديل المنتجات', cancelAt);
  assert.equal(res.ok, true);
  assert.equal(res.order?.status, 'cancelled');
  assert.equal(res.order?.cancellationReason, 'أريد تعديل المنتجات');
  assert.equal(res.order?.cancelledAt, cancelAt);
  assert.equal(res.order?.cancelledBy, 'customer');
  assert.equal(res.state.orders[0].status, 'cancelled');
});

test('cancelCustomerOrderInState rejects cancellation after 3 minutes, after preparation starts, or when on_the_way', () => {
  const createdAt = 1_700_000_000_000;
  const order = makeOrder({ id: 'ORD-5011', createdAt, status: 'pending_courier' });
  const state = makeMinimalState([order]);

  const expiredRes = cancelCustomerOrderInState(
    state,
    'ORD-5011',
    'طلبت بالخطأ',
    createdAt + CUSTOMER_CANCEL_WINDOW_MS + 1000
  );
  assert.equal(expiredRes.ok, false);
  assert.equal(expiredRes.state.orders[0].status, 'pending_courier');

  const preparingOrder = makeOrder({
    id: 'ORD-5013',
    createdAt,
    status: 'at_store',
    merchantConfirmed: true,
  });
  const preparingRes = cancelCustomerOrderInState(
    makeMinimalState([preparingOrder]),
    'ORD-5013',
    'طلبت بالخطأ',
    createdAt + 10_000
  );
  assert.equal(preparingRes.ok, false);
  assert.equal(preparingRes.state.orders[0].status, 'at_store');

  const departedOrder = makeOrder({ id: 'ORD-5012', createdAt, status: 'on_the_way' });
  const departedRes = cancelCustomerOrderInState(
    makeMinimalState([departedOrder]),
    'ORD-5012',
    'طلبت بالخطأ',
    createdAt + 10_000
  );
  assert.equal(departedRes.ok, false);
  assert.equal(departedRes.state.orders[0].status, 'on_the_way');
});

test('cancelCourierOrderInState allows assigned courier to cancel active on_the_way order with a reason', () => {
  const createdAt = 1_700_000_000_000;
  const order = makeOrder({
    id: 'ORD-5020',
    createdAt,
    status: 'on_the_way',
    courierId: 'd-ali',
  });
  const state = makeMinimalState([order]);

  const wrongCourier = cancelCourierOrderInState(state, 'ORD-5020', 'd-other', 'الزبون لا يرد');
  assert.equal(wrongCourier.ok, false);

  const emptyReason = cancelCourierOrderInState(state, 'ORD-5020', 'd-ali', ' ');
  assert.equal(emptyReason.ok, false);

  const valid = cancelCourierOrderInState(
    state,
    'ORD-5020',
    'd-ali',
    'الزبون لا يرد على الهاتف',
    createdAt + 600_000
  );
  assert.equal(valid.ok, true);
  assert.equal(valid.order?.status, 'cancelled');
  assert.equal(valid.order?.cancelledBy, 'courier');
  assert.equal(valid.order?.cancellationReason, 'الزبون لا يرد على الهاتف');
});

test('getCourierCancelledNoticeOrders surfaces customer-cancelled and courier-assigned cancelled orders', () => {
  const orders: Order[] = [
    makeOrder({ id: 'ORD-1', status: 'cancelled', cancelledBy: 'customer', cancelledAt: 5000 }),
    makeOrder({ id: 'ORD-2', status: 'cancelled', courierId: 'd1', cancelledBy: 'admin', cancelledAt: 4000 }),
    makeOrder({ id: 'ORD-3', status: 'cancelled', courierId: 'd2', cancelledBy: 'admin', cancelledAt: 6000 }),
    makeOrder({ id: 'ORD-4', status: 'pending_courier' }),
  ];

  const visibleToD1 = getCourierCancelledNoticeOrders(orders, 'd1');
  assert.deepEqual(
    visibleToD1.map((o) => o.id),
    ['ORD-1', 'ORD-2']
  );
});
