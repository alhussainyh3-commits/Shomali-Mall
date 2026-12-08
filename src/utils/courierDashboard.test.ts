import test from 'node:test';
import assert from 'node:assert/strict';
import type { Order } from '../types/marketplace';
import {
  COURIER_ACTIVE_STEPS,
  buildCustomerTelHref,
  formatCourierDisplayAddress,
  getCourierActiveOrderFlowState,
  getCourierAssignedCancelledAlerts,
  getCourierCancelledHistoryOrders,
  getCourierDismissedCancelledStorageKey,
  maskCourierAccessCode,
} from './courierDashboard';
import { getCourierPhaseRoute } from './tracking';

function makeOrder(overrides: Partial<Order>): Order {
  return {
    id: 'ORD-100',
    merchantId: 'm-abu-ali',
    merchantName: 'سوق أبو علي',
    courierId: null,
    customerName: 'علي حسين',
    customerPhone: '07801234567',
    customerAddress: 'حي الحسين',
    items: [],
    subtotal: 10000,
    deliveryFee: 2000,
    courierShare: 1500,
    appCommission: 500,
    total: 12000,
    paymentMethod: 'cash',
    status: 'pending_courier',
    createdAt: 1_700_000_000_000,
    dateKey: '2026-11-21',
    ...overrides,
  };
}

test('getCourierActiveOrderFlowState progresses through 3 distinct single-CTA stages', () => {
  assert.equal(COURIER_ACTIVE_STEPS.length, 3);

  const step1 = getCourierActiveOrderFlowState('at_store', false, 1000);
  assert.equal(step1.activeStepIndex, 0);
  assert.equal(step1.nextStepAction, 'at_store');
  assert.equal(step1.ctaLabel, 'أنا في المحل');

  const step2 = getCourierActiveOrderFlowState('at_store', true, 1000);
  assert.equal(step2.activeStepIndex, 1);
  assert.equal(step2.nextStepAction, 'on_the_way');
  assert.ok(step2.ctaLabel.includes('تأكيد استلام الطلب'));

  const step3 = getCourierActiveOrderFlowState('on_the_way', true, 1000);
  assert.equal(step3.activeStepIndex, 2);
  assert.equal(step3.nextStepAction, 'delivered');
  assert.ok(step3.ctaLabel.includes('وصلت'));
  assert.ok(step3.ctaLabel.includes('1,000'));
});

test('maskCourierAccessCode hides code by default and reveals on toggle', () => {
  assert.equal(maskCourierAccessCode('5661', false), '••••••••');
  assert.equal(maskCourierAccessCode('5661', true), '5661');
  assert.equal(maskCourierAccessCode('SH48K9M2', false), '••••••••');
  assert.equal(maskCourierAccessCode('SH48K9M2', true), 'SH48K9M2');
});

test('formatCourierDisplayAddress removes raw GPS coordinates while keeping readable text', () => {
  assert.equal(
    formatCourierDisplayAddress('حي الحسين · موقعي الحالي (32.3237, 44.9295)'),
    'حي الحسين'
  );
  assert.equal(
    formatCourierDisplayAddress('قرب جامع الشوملي الكبير - GPS: 32.2889, 44.8639'),
    'قرب جامع الشوملي الكبير'
  );
  assert.equal(formatCourierDisplayAddress('32.3237, 44.9295'), 'قضاء الشوملي');
});

test('buildCustomerTelHref normalizes customer phone numbers into clean tel links', () => {
  assert.equal(buildCustomerTelHref('0780 452 1900'), 'tel:07804521900');
  assert.equal(buildCustomerTelHref('+964 780-452-1900'), 'tel:+9647804521900');
  assert.equal(buildCustomerTelHref(''), '');
});

test('getCourierPhaseRoute omits raw GPS coordinate pairs from originLabel and destinationLabel', () => {
  const pickup = getCourierPhaseRoute({
    courierId: 'd-ali',
    merchantId: 'm-abu-ali',
    customerAddress: 'حي الحسين · موقعي الحالي (32.3237, 44.9295)',
    status: 'at_store',
    courierCoords: { lat: 32.3237, lng: 44.9295 },
    courierZone: 'وسط الشوملي',
  });
  assert.equal(/\d{2}\.\d{3,}/.test(pickup.originLabel), false);
  assert.equal(/\d{2}\.\d{3,}/.test(pickup.destinationLabel), false);

  const delivery = getCourierPhaseRoute({
    courierId: 'd-ali',
    merchantId: 'm-abu-ali',
    customerAddress: 'حي المعلمين (32.2932, 44.8594)',
    status: 'on_the_way',
    courierCoords: { lat: 32.3237, lng: 44.9295 },
    customerCoords: { lat: 32.2932, lng: 44.8594 },
    courierZone: 'حي المعلمين',
  });
  assert.equal(/\d{2}\.\d{3,}/.test(delivery.originLabel), false);
  assert.equal(/\d{2}\.\d{3,}/.test(delivery.destinationLabel), false);
  assert.ok(delivery.destinationLabel.includes('حي المعلمين'));
});

test('getCourierAssignedCancelledAlerts only alerts for undismissed cancelled orders assigned to this courier', () => {
  const orders: Order[] = [
    makeOrder({
      id: 'ORD-ASSIGNED-OLD',
      status: 'cancelled',
      courierId: 'd-ali',
      cancelledBy: 'customer',
      cancelledAt: 1_700_000_010_000,
    }),
    makeOrder({
      id: 'ORD-ASSIGNED-NEW',
      status: 'cancelled',
      courierId: 'd-ali',
      cancelledBy: 'customer',
      cancelledAt: 1_700_000_020_000,
    }),
    makeOrder({
      id: 'ORD-UNASSIGNED-CANCELLED',
      status: 'cancelled',
      courierId: null,
      cancelledBy: 'customer',
      cancelledAt: 1_700_000_030_000,
    }),
    makeOrder({
      id: 'ORD-OTHER-COURIER-CANCELLED',
      status: 'cancelled',
      courierId: 'd-haider',
      cancelledBy: 'customer',
      cancelledAt: 1_700_000_040_000,
    }),
    makeOrder({
      id: 'ORD-ACTIVE',
      status: 'at_store',
      courierId: 'd-ali',
    }),
  ];

  // Unassigned and other-courier cancelled orders must NOT trigger top alert
  const initialAlerts = getCourierAssignedCancelledAlerts(orders, 'd-ali', []);
  assert.deepEqual(
    initialAlerts.map((o) => o.id),
    ['ORD-ASSIGNED-NEW', 'ORD-ASSIGNED-OLD']
  );

  // Dismissing one order hides it immediately while keeping remaining undismissed alerts
  const afterDismissOne = getCourierAssignedCancelledAlerts(orders, 'd-ali', [
    'ORD-ASSIGNED-NEW',
  ]);
  assert.deepEqual(
    afterDismissOne.map((o) => o.id),
    ['ORD-ASSIGNED-OLD']
  );

  // Dismissing all removes all top alerts
  const afterDismissAll = getCourierAssignedCancelledAlerts(orders, 'd-ali', [
    'ORD-ASSIGNED-NEW',
    'ORD-ASSIGNED-OLD',
  ]);
  assert.equal(afterDismissAll.length, 0);

  assert.equal(
    getCourierDismissedCancelledStorageKey('d-ali'),
    'shomali_courier_dismissed_cancelled_d-ali'
  );
});

test('getCourierCancelledHistoryOrders lists assigned and customer-cancelled orders newest-first without duplicates', () => {
  const orders: Order[] = [
    makeOrder({
      id: 'ORD-1',
      status: 'cancelled',
      courierId: 'd-ali',
      cancelledAt: 1_700_000_010_000,
    }),
    makeOrder({
      id: 'ORD-2',
      status: 'cancelled',
      courierId: null,
      cancelledBy: 'customer',
      cancelledAt: 1_700_000_030_000,
    }),
    makeOrder({
      id: 'ORD-3',
      status: 'cancelled',
      courierId: 'd-haider',
      cancelledBy: 'merchant',
      cancelledAt: 1_700_000_040_000,
    }),
    makeOrder({
      id: 'ORD-4',
      status: 'delivered',
      courierId: 'd-ali',
    }),
  ];

  const history = getCourierCancelledHistoryOrders(orders, 'd-ali');
  assert.deepEqual(
    history.map((o) => o.id),
    ['ORD-2', 'ORD-1']
  );
});
