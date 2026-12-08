import test from 'node:test';
import assert from 'node:assert/strict';
import type { Courier, Merchant, Order } from '../types/marketplace';
import {
  COURIER_TARGETED_OFFER_TIMEOUT_MS,
  buildNextRejectedOrderDispatchState,
  evaluateOrderDispatch,
  formatDistanceToStoreAr,
  getCourierDispatchProfile,
  getCourierVisibleDispatchOrders,
} from './courierDispatch';

const storeMerchant: Merchant = {
  id: 'm-1',
  storeName: 'مندي صنعاء الشوملي',
  ownerName: 'أبو علي',
  phone: '07801112233',
  category: 'restaurants',
  image: '/store.jpg',
  status: 'approved',
  rating: 4.9,
  ratingCount: 20,
  walletBalance: 0,
  todaySales: 0,
  address: 'مركز الشوملي',
  coords: { lat: 32.3281, lng: 44.9183 },
  isOpen: true,
};

function makeCourier(overrides: Partial<Courier> & { id: string; name: string }): Courier {
  return {
    phone: '07800000000',
    image: '/c.jpg',
    zone: 'السوق الكبير - مركز الشوملي',
    isAvailable: true,
    rating: 5,
    ratingCount: 10,
    deliveriesCount: 5,
    walletBalance: 10000,
    cashDueToAdmin: 0,
    status: 'approved',
    isBlocked: false,
    ...overrides,
  };
}

function makeOrder(overrides: Partial<Order> & { id: string }): Order {
  return {
    customerName: 'سجاد حسن',
    customerPhone: '07810001122',
    customerAddress: 'حي الحسين',
    merchantId: 'm-1',
    merchantName: 'مندي صنعاء الشوملي',
    courierId: null,
    items: [{ name: 'مندي لحم', price: 15000, quantity: 1, image: '/img.jpg' }],
    subtotal: 15000,
    deliveryFee: 1000,
    courierShare: 800,
    appCommission: 0,
    total: 16000,
    paymentMethod: 'cash',
    status: 'pending_courier',
    createdAt: 1_700_000_000_000,
    dateKey: '2026-11-25',
    ...overrides,
  };
}

test('getCourierDispatchProfile classifies free, busy, offline, and debt-capped (>= 150,000 IQD) couriers accurately', () => {
  const freeCourier = makeCourier({ id: 'c-free', name: 'علي المتفرغ', cashDueToAdmin: 45_000 });
  const busyCourier = makeCourier({ id: 'c-busy', name: 'حسين المشغول', cashDueToAdmin: 20_000 });
  const offlineCourier = makeCourier({ id: 'c-off', name: 'كرار غير متاح', isAvailable: false });
  const debtBlockedCourier = makeCourier({ id: 'c-debt', name: 'مرتضى سقف التصفية', cashDueToAdmin: 150_000 });

  const orders: Order[] = [
    makeOrder({ id: 'ord-active', courierId: 'c-busy', status: 'on_the_way' }),
  ];

  assert.equal(getCourierDispatchProfile(freeCourier, orders, 150_000).status, 'free');
  assert.equal(getCourierDispatchProfile(busyCourier, orders, 150_000).status, 'busy');
  assert.equal(getCourierDispatchProfile(offlineCourier, orders, 150_000).status, 'ineligible');
  const debtProfile = getCourierDispatchProfile(debtBlockedCourier, orders, 150_000);
  assert.equal(debtProfile.status, 'ineligible');
  assert.equal(debtProfile.isDebtBlocked, true);
});

test('Case 1 (Free couriers exist): broadcasts new order ONLY to free couriers and hides it from busy couriers', () => {
  const cFree1 = makeCourier({ id: 'c-free-1', name: 'متفرغ 1' });
  const cFree2 = makeCourier({ id: 'c-free-2', name: 'متفرغ 2' });
  const cBusy = makeCourier({ id: 'c-busy', name: 'مشغول 1' });
  const cDebt = makeCourier({ id: 'c-debt', name: 'متجاوز السقف', cashDueToAdmin: 160_000 });

  const activeOrder = makeOrder({ id: 'ord-active', courierId: 'c-busy', status: 'at_store' });
  const newOrder = makeOrder({ id: 'ord-new', status: 'pending_courier' });

  const decision = evaluateOrderDispatch({
    order: newOrder,
    couriers: [cFree1, cFree2, cBusy, cDebt],
    orders: [activeOrder, newOrder],
    merchants: [storeMerchant],
    nowMs: newOrder.createdAt + 5_000,
  });

  assert.equal(decision.mode, 'free_broadcast');
  assert.deepEqual(decision.visibleToCourierIds.sort(), ['c-free-1', 'c-free-2']);
  assert.equal(decision.targetedCourierId, null);

  // Busy courier sees 0 available orders while free couriers exist
  const busyView = getCourierVisibleDispatchOrders({
    courier: cBusy,
    couriers: [cFree1, cFree2, cBusy, cDebt],
    orders: [activeOrder, newOrder],
    merchants: [storeMerchant],
    nowMs: newOrder.createdAt + 5_000,
  });
  assert.equal(busyView.courierState, 'busy');
  assert.equal(busyView.freeCouriersCount, 2);
  assert.equal(busyView.items.length, 0);

  // Free courier sees the order immediately (not marked as busy-mode targeted)
  const freeView = getCourierVisibleDispatchOrders({
    courier: cFree1,
    couriers: [cFree1, cFree2, cBusy, cDebt],
    orders: [activeOrder, newOrder],
    merchants: [storeMerchant],
    nowMs: newOrder.createdAt + 5_000,
  });
  assert.equal(freeView.courierState, 'free');
  assert.equal(freeView.items.length, 1);
  assert.equal(freeView.items[0].order.id, 'ord-new');
  assert.equal(freeView.items[0].isTargetedNearest, false);
});

test('Case 2 (All eligible online couriers busy): targets ONLY nearest courier by GPS and escalates every 60s', () => {
  // Store is at (32.3281, 44.9183)
  const cNearest = makeCourier({
    id: 'c-1-near',
    name: 'الأقرب',
    currentCoords: { lat: 32.3295, lng: 44.9185 }, // ~0.16 km
  });
  const cMid = makeCourier({
    id: 'c-2-mid',
    name: 'المتوسط',
    currentCoords: { lat: 32.3370, lng: 44.9183 }, // ~0.99 km
  });
  const cFar = makeCourier({
    id: 'c-3-far',
    name: 'الأبعد',
    currentCoords: { lat: 32.3550, lng: 44.9183 }, // ~3.0 km
  });

  const baseTime = 1_700_000_000_000;
  const orders: Order[] = [
    makeOrder({ id: 'a1', courierId: cNearest.id, status: 'on_the_way' }),
    makeOrder({ id: 'a2', courierId: cMid.id, status: 'at_store' }),
    makeOrder({ id: 'a3', courierId: cFar.id, status: 'on_the_way' }),
    makeOrder({ id: 'ord-busy-1', status: 'pending_courier', createdAt: baseTime }),
  ];

  // At t = +10s -> ONLY c-1-near receives the targeted offer with ~50s remaining
  const t10 = evaluateOrderDispatch({
    order: orders[3],
    couriers: [cFar, cNearest, cMid],
    orders,
    merchants: [storeMerchant],
    nowMs: baseTime + 10_000,
  });
  assert.equal(t10.mode, 'busy_nearest_targeted');
  assert.equal(t10.targetedCourierId, 'c-1-near');
  assert.deepEqual(t10.visibleToCourierIds, ['c-1-near']);
  assert.equal(t10.offerRemainingSeconds, 50);
  assert.ok((t10.targetedDistanceKm ?? 99) < 0.3);

  // Mid courier does NOT see the order during c-1-near's 60s window
  const midViewAt10 = getCourierVisibleDispatchOrders({
    courier: cMid,
    couriers: [cFar, cNearest, cMid],
    orders,
    merchants: [storeMerchant],
    nowMs: baseTime + 10_000,
  });
  assert.equal(midViewAt10.items.length, 0);

  // At t = +60s -> automatically escalates to 2nd closest courier (c-2-mid) with fresh 60s
  const t60 = evaluateOrderDispatch({
    order: orders[3],
    couriers: [cFar, cNearest, cMid],
    orders,
    merchants: [storeMerchant],
    nowMs: baseTime + COURIER_TARGETED_OFFER_TIMEOUT_MS,
  });
  assert.equal(t60.targetedCourierId, 'c-2-mid');
  assert.deepEqual(t60.visibleToCourierIds, ['c-2-mid']);
  assert.equal(t60.offerRemainingSeconds, 60);

  // At t = +125s -> automatically escalates to 3rd closest courier (c-3-far) with 55s left
  const t125 = evaluateOrderDispatch({
    order: orders[3],
    couriers: [cFar, cNearest, cMid],
    orders,
    merchants: [storeMerchant],
    nowMs: baseTime + COURIER_TARGETED_OFFER_TIMEOUT_MS * 2 + 5_000,
  });
  assert.equal(t125.targetedCourierId, 'c-3-far');
  assert.equal(t125.offerRemainingSeconds, 55);
});

test('Case 2 explicit rejection immediately skips rejecting courier and starts fresh 60s offer for next nearest courier', () => {
  const cNearest = makeCourier({
    id: 'c-1-near',
    name: 'الأقرب',
    currentCoords: { lat: 32.3290, lng: 44.9183 },
  });
  const cSecond = makeCourier({
    id: 'c-2-second',
    name: 'التالي الأقرب',
    currentCoords: { lat: 32.3380, lng: 44.9183 },
  });

  const baseTime = 1_700_000_000_000;
  const pendingOrder = makeOrder({
    id: 'ord-reject-1',
    status: 'pending_courier',
    createdAt: baseTime,
  });
  const orders: Order[] = [
    makeOrder({ id: 'a1', courierId: cNearest.id, status: 'at_store' }),
    makeOrder({ id: 'a2', courierId: cSecond.id, status: 'on_the_way' }),
    pendingOrder,
  ];

  // Nearest courier rejects after 12 seconds
  const rejectAt = baseTime + 12_000;
  const nextState = buildNextRejectedOrderDispatchState({
    order: pendingOrder,
    rejectingCourierId: cNearest.id,
    couriers: [cNearest, cSecond],
    orders,
    merchants: [storeMerchant],
    nowMs: rejectAt,
  });

  assert.deepEqual(nextState.rejectedCourierIds, ['c-1-near']);
  assert.equal(nextState.dispatchTargetCourierId, 'c-2-second');
  assert.equal(nextState.dispatchOfferStartedAt, rejectAt);
  assert.equal(nextState.nextCourierName, 'التالي الأقرب');

  // Immediately after rejection, c-2-second sees the order with a fresh 60s countdown
  const updatedPending: Order = {
    ...pendingOrder,
    rejectedCourierIds: nextState.rejectedCourierIds,
    dispatchTargetCourierId: nextState.dispatchTargetCourierId,
    dispatchOfferStartedAt: nextState.dispatchOfferStartedAt,
  };
  const updatedOrders = [orders[0], orders[1], updatedPending];

  const secondView = getCourierVisibleDispatchOrders({
    courier: cSecond,
    couriers: [cNearest, cSecond],
    orders: updatedOrders,
    merchants: [storeMerchant],
    nowMs: rejectAt + 2_000,
  });
  assert.equal(secondView.items.length, 1);
  assert.equal(secondView.items[0].isTargetedNearest, true);
  assert.equal(secondView.items[0].offerRemainingSeconds, 58);

  // Nearest courier no longer sees the rejected order
  const nearestView = getCourierVisibleDispatchOrders({
    courier: cNearest,
    couriers: [cNearest, cSecond],
    orders: updatedOrders,
    merchants: [storeMerchant],
    nowMs: rejectAt + 2_000,
  });
  assert.equal(nearestView.items.length, 0);
});

test('formatDistanceToStoreAr formats sub-kilometer distances in meters and >=1km in kilometers', () => {
  assert.equal(formatDistanceToStoreAr(0.34), '350 م عن المتجر');
  assert.equal(formatDistanceToStoreAr(2.46), '2.5 كم عن المتجر');
  assert.equal(formatDistanceToStoreAr(undefined), 'قريب من المتجر');
});
