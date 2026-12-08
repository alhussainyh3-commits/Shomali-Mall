import test from 'node:test';
import assert from 'node:assert/strict';
import type { Order } from '../types/marketplace';
import {
  getActiveCustomerOrdersCount,
  getCustomerOrdersForDisplay,
  getCustomerOrderStatusDisplay,
} from './customerOrders';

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
    deliveryFee: 1000,
    courierShare: 800,
    appCommission: 300,
    deliveryAppCommission: 200,
    merchantBillingPlan: 'commission',
    total: 6000,
    paymentMethod: 'cash',
    status: 'pending_courier',
    createdAt: 1000,
    dateKey: '2026-11-17',
    merchantConfirmed: true,
    settled: false,
    ...overrides,
  };
}

test('getCustomerOrdersForDisplay puts active orders first, excludes partner orders, and sorts newest first', () => {
  const orders: Order[] = [
    makeOrder({ id: 'ORD-DELIVERED-NEW', status: 'delivered', createdAt: 5000 }),
    makeOrder({ id: 'ORD-ACTIVE-OLD', status: 'at_store', createdAt: 2000 }),
    makeOrder({ id: 'ORD-PARTNER-MERCHANT', buyerMerchantId: 'm2', status: 'on_the_way', createdAt: 9000 }),
    makeOrder({ id: 'ORD-PARTNER-COURIER', buyerCourierId: 'c1', status: 'on_the_way', createdAt: 9500 }),
    makeOrder({ id: 'ORD-ACTIVE-NEW', status: 'on_the_way', createdAt: 4000 }),
    makeOrder({ id: 'ORD-CANCELLED', status: 'cancelled', createdAt: 6000 }),
  ];

  const sorted = getCustomerOrdersForDisplay(orders);
  assert.deepEqual(
    sorted.map((o) => o.id),
    ['ORD-ACTIVE-NEW', 'ORD-ACTIVE-OLD', 'ORD-CANCELLED', 'ORD-DELIVERED-NEW']
  );
  assert.equal(getActiveCustomerOrdersCount(orders), 2);
});

test('getCustomerOrderStatusDisplay handles custom quotes, live delivery steps, and completed orders', () => {
  const pricingRx = makeOrder({
    orderType: 'prescription',
    merchantConfirmed: false,
    prescriptionApprovalStatus: 'pending_pricing',
  });
  const pricingInfo = getCustomerOrderStatusDisplay(pricingRx);
  assert.equal(pricingInfo.statusLabel, 'بانتظار تسعير الصيدلية');
  assert.equal(pricingInfo.typeBadge, 'وصفة طبية');
  assert.equal(pricingInfo.isAwaitingPricing, true);
  assert.equal(pricingInfo.isActive, true);

  const reviewMarket = makeOrder({
    orderType: 'market_list',
    merchantConfirmed: true,
    prescriptionApprovalStatus: 'pending_customer',
  });
  const reviewInfo = getCustomerOrderStatusDisplay(reviewMarket);
  assert.equal(reviewInfo.statusLabel, 'مسعرة — بانتظار موافقتك');
  assert.equal(reviewInfo.typeBadge, 'قائمة مشتريات');
  assert.equal(reviewInfo.isAwaitingApproval, true);
  assert.equal(reviewInfo.actionLabel, 'مراجعة السعر');

  const onTheWay = makeOrder({ status: 'on_the_way' });
  const onTheWayInfo = getCustomerOrderStatusDisplay(onTheWay);
  assert.equal(onTheWayInfo.statusLabel, 'في الطريق');
  assert.equal(onTheWayInfo.actionLabel, 'تتبع الطلب');

  const delivered = makeOrder({ status: 'delivered' });
  const deliveredInfo = getCustomerOrderStatusDisplay(delivered);
  assert.equal(deliveredInfo.statusLabel, 'وصل');
  assert.equal(deliveredInfo.isActive, false);
  assert.equal(deliveredInfo.actionLabel, 'تقييم الطلب');
});
