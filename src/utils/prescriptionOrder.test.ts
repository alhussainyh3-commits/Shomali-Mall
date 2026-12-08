import test from 'node:test';
import assert from 'node:assert/strict';
import { createTestAppState as createInitialAppState } from './__fixtures__/marketplaceTestState';
import { filterCourierAvailableOrders } from './courierAuth.ts';
import {
  DEFAULT_PHARMACY_UNAVAILABLE_REASON,
  approvePrescriptionQuoteInState,
  countMerchantActionableIncomingOrders,
  createPrescriptionOrderInState,
  getPrescriptionApprovalStatus,
  isPharmacyMerchant,
  preparePrescriptionOrderInState,
  rejectPrescriptionByPharmacyInState,
  rejectPrescriptionQuoteInState,
  sortMerchantIncomingOrders,
  validatePrescriptionSubmission,
} from './prescriptionOrder.ts';
import { getMerchantOrderStatusMeta } from './merchantOrdersDisplay.ts';

test('isPharmacyMerchant identifies pharmacy merchants exclusively', () => {
  const state = createInitialAppState();
  const pharmacy = state.merchants.find((m) => m.category === 'pharmacy')!;
  const supermarket = state.merchants.find((m) => m.category === 'supermarket')!;
  assert.equal(isPharmacyMerchant(pharmacy), true);
  assert.equal(isPharmacyMerchant(supermarket), false);
  assert.equal(isPharmacyMerchant(null), false);
});

test('validatePrescriptionSubmission requires image and valid customer info for open pharmacy', () => {
  const babilNoon = new Date('2026-11-18T12:00:00+03:00');
  const state = createInitialAppState(babilNoon.getTime());
  const pharmacy = state.merchants.find((m) => m.category === 'pharmacy')!;

  const noImage = validatePrescriptionSubmission(
    {
      merchant: pharmacy,
      prescriptionImage: '',
      customerName: 'علي حسين',
      customerPhone: '07804521900',
      customerAddress: 'حي الحسين',
    },
    babilNoon
  );
  assert.equal(noImage.ok, false);

  const valid = validatePrescriptionSubmission(
    {
      merchant: pharmacy,
      prescriptionImage: 'data:image/png;base64,AAA',
      customerName: 'علي حسين',
      customerPhone: '07804521900',
      customerAddress: 'حي الحسين',
    },
    babilNoon
  );
  assert.equal(valid.ok, true);

  // Manually closed pharmacy rejects prescription submissions
  const closedManually = validatePrescriptionSubmission(
    {
      merchant: { ...pharmacy, isOpen: false },
      prescriptionImage: 'data:image/png;base64,AAA',
      customerName: 'علي حسين',
      customerPhone: '07804521900',
      customerAddress: 'حي الحسين',
    },
    babilNoon
  );
  assert.equal(closedManually.ok, false);
});

test('prescription order stays hidden from couriers during pricing and customer review until customer approves', () => {
  const babilDayMs = Date.parse('2026-11-18T14:00:00+03:00');
  const state = createInitialAppState(babilDayMs);
  const pharmacy = state.merchants.find((m) => m.category === 'pharmacy')!;
  const courier = state.couriers.find((c) => c.status === 'approved')!;

  const created = createPrescriptionOrderInState(
    state,
    {
      merchant: pharmacy,
      prescriptionImage: 'data:image/png;base64,RX_TEST',
      prescriptionNotes: 'مع البديل المناسب',
      customerName: 'علي حسين',
      customerPhone: '07804521900',
      customerAddress: 'حي الحسين - الشوملي',
    },
    babilDayMs + 1234
  );

  assert.equal(created.ok, true);
  assert.equal(created.order?.orderType, 'prescription');
  assert.equal(created.order?.merchantConfirmed, false);
  assert.equal(getPrescriptionApprovalStatus(created.order), 'pending_pricing');

  // Courier should NOT see unpriced prescription order
  const beforePrice = filterCourierAvailableOrders(created.state.orders, courier);
  assert.equal(
    beforePrice.some((o) => o.id === created.order!.id),
    false
  );

  // Reject invalid medicine price
  const invalidPrice = preparePrescriptionOrderInState(created.state, created.order!.id, 0);
  assert.equal(invalidPrice.ok, false);

  // Pharmacy prices prescription at 18,000 IQD -> moves to pending_customer (4% pharmacy commission = 720, nearby <=3km fee = 1,000)
  const priced = preparePrescriptionOrderInState(created.state, created.order!.id, 18000);
  assert.equal(priced.ok, true);
  assert.equal(priced.order?.merchantConfirmed, true);
  assert.equal(getPrescriptionApprovalStatus(priced.order), 'pending_customer');
  assert.equal(priced.order?.subtotal, 18000);
  assert.equal(priced.order?.deliveryFee, 1000);
  assert.equal(priced.order?.courierShare, 800);
  assert.equal(priced.order?.deliveryAppCommission, 200);
  assert.equal(priced.order?.appCommission, 720);
  assert.equal(priced.order?.total, 19000);

  // Courier STILL must NOT see the order before customer approves the price
  const beforeCustomerApproval = filterCourierAvailableOrders(priced.state.orders, courier);
  assert.equal(
    beforeCustomerApproval.some((o) => o.id === created.order!.id),
    false
  );

  // Customer approves the price -> now visible to courier
  const approved = approvePrescriptionQuoteInState(priced.state, created.order!.id);
  assert.equal(approved.ok, true);
  assert.equal(getPrescriptionApprovalStatus(approved.order), 'approved');
  assert.equal(approved.order?.status, 'pending_courier');

  const afterApproval = filterCourierAvailableOrders(approved.state.orders, courier);
  assert.equal(
    afterApproval.some((o) => o.id === created.order!.id),
    true
  );
});

test('customer rejecting priced prescription cancels the order and keeps it hidden from couriers', () => {
  const babilDayMs = Date.parse('2026-11-18T14:00:00+03:00');
  const state = createInitialAppState(babilDayMs);
  const pharmacy = state.merchants.find((m) => m.category === 'pharmacy')!;
  const courier = state.couriers.find((c) => c.status === 'approved')!;

  const created = createPrescriptionOrderInState(
    state,
    {
      merchant: pharmacy,
      prescriptionImage: 'data:image/png;base64,RX_TEST',
      customerName: 'سجاد الموسوي',
      customerPhone: '07804521900',
      customerAddress: 'حي الحسين',
    },
    babilDayMs + 2222
  );
  const priced = preparePrescriptionOrderInState(created.state, created.order!.id, 24000);
  assert.equal(priced.ok, true);

  const rejected = rejectPrescriptionQuoteInState(priced.state, created.order!.id);
  assert.equal(rejected.ok, true);
  assert.equal(getPrescriptionApprovalStatus(rejected.order), 'rejected');
  assert.equal(rejected.order?.status, 'cancelled');
  assert.equal(rejected.order?.courierId, null);

  // Courier never sees rejected/cancelled prescription order
  const courierOrders = filterCourierAvailableOrders(rejected.state.orders, courier);
  assert.equal(
    courierOrders.some((o) => o.id === created.order!.id),
    false
  );
});

test('consecutive prescription orders get unique non-colliding IDs and appear in pharmacy incoming actionable orders', () => {
  const babilDayMs = Date.parse('2026-11-18T14:00:00+03:00');
  const base = createInitialAppState(babilDayMs);
  const pharmacy = base.merchants.find((m) => m.category === 'pharmacy')!;

  const first = createPrescriptionOrderInState(
    base,
    {
      merchant: pharmacy,
      prescriptionImage: 'data:image/png;base64,RX_1',
      customerName: 'سجاد الموسوي',
      customerPhone: '07804521900',
      customerAddress: 'حي الحسين',
    },
    babilDayMs + 1000
  );
  assert.equal(first.ok, true);

  // Even with identical timestamp, second order must receive a distinct ID
  const second = createPrescriptionOrderInState(
    first.state,
    {
      merchant: pharmacy,
      prescriptionImage: 'data:image/png;base64,RX_2',
      customerName: 'سجاد الموسوي',
      customerPhone: '07804521900',
      customerAddress: 'حي الحسين',
    },
    babilDayMs + 1000
  );
  assert.equal(second.ok, true);
  assert.notEqual(second.order!.id, first.order!.id);

  const pharmacyOrders = second.state.orders.filter((o) => o.merchantId === pharmacy.id);
  assert.equal(countMerchantActionableIncomingOrders(pharmacyOrders), 2);
  const sorted = sortMerchantIncomingOrders(pharmacyOrders);
  assert.equal(sorted[0].orderType, 'prescription');
  assert.equal(sorted[0].merchantId, pharmacy.id);
});

test('pharmacy owner rejecting an unpriced prescription marks it cancelled by merchant with unavailable reason and hides it from couriers', () => {
  const babilDayMs = Date.parse('2026-11-18T14:00:00+03:00');
  const base = createInitialAppState(babilDayMs);
  const pharmacy = base.merchants.find((m) => m.category === 'pharmacy')!;
  const courier = base.couriers.find((c) => c.status === 'approved')!;

  const created = createPrescriptionOrderInState(
    base,
    {
      merchant: pharmacy,
      prescriptionImage: 'data:image/png;base64,RX_UNAVAIL',
      prescriptionNotes: 'أوغمنتين 1000',
      customerName: 'ستار أكاديمي',
      customerPhone: '07748061798',
      customerAddress: 'حي الوائلي مقابل سيد هشام',
    },
    babilDayMs + 3000
  );
  assert.equal(created.ok, true);
  assert.equal(
    countMerchantActionableIncomingOrders(
      created.state.orders.filter((o) => o.merchantId === pharmacy.id)
    ),
    1
  );

  // Reject with default unavailable reason
  const rejected = rejectPrescriptionByPharmacyInState(
    created.state,
    created.order!.id,
    undefined,
    babilDayMs + 5000
  );
  assert.equal(rejected.ok, true);
  assert.equal(rejected.order?.status, 'cancelled');
  assert.equal(rejected.order?.prescriptionApprovalStatus, 'rejected');
  assert.equal(rejected.order?.cancelledBy, 'merchant');
  assert.equal(rejected.order?.cancelledAt, babilDayMs + 5000);
  assert.equal(rejected.order?.cancellationReason, DEFAULT_PHARMACY_UNAVAILABLE_REASON);
  assert.equal(rejected.order?.merchantConfirmed, false);
  assert.equal(rejected.order?.courierId, null);

  // No longer actionable for pharmacy and hidden from couriers
  assert.equal(
    countMerchantActionableIncomingOrders(
      rejected.state.orders.filter((o) => o.merchantId === pharmacy.id)
    ),
    0
  );
  assert.equal(
    filterCourierAvailableOrders(rejected.state.orders, courier).some(
      (o) => o.id === created.order!.id
    ),
    false
  );

  // Cancelled orders display a single unified 'ملغي' status badge
  const statusMeta = getMerchantOrderStatusMeta(rejected.order!);
  assert.equal(statusMeta.label, 'ملغي');
  assert.equal(statusMeta.tone, 'danger');
});

test('pharmacy rejection supports custom reason and blocks rejecting delivered or non-prescription orders', () => {
  const babilDayMs = Date.parse('2026-11-18T14:00:00+03:00');
  const base = createInitialAppState(babilDayMs);
  const pharmacy = base.merchants.find((m) => m.category === 'pharmacy')!;

  const created = createPrescriptionOrderInState(
    base,
    {
      merchant: pharmacy,
      prescriptionImage: 'data:image/png;base64,RX_CUSTOM',
      customerName: 'أحمد علي',
      customerPhone: '07804521900',
      customerAddress: 'حي الحسين',
    },
    babilDayMs + 4000
  );
  assert.equal(created.ok, true);

  const customReject = rejectPrescriptionByPharmacyInState(
    created.state,
    created.order!.id,
    'الصنف المطلوب منقطع من المذخر حالياً',
    babilDayMs + 6000
  );
  assert.equal(customReject.ok, true);
  assert.equal(customReject.order?.cancellationReason, 'الصنف المطلوب منقطع من المذخر حالياً');

  // Cannot reject already delivered prescription order
  const deliveredState = {
    ...created.state,
    orders: created.state.orders.map((o) =>
      o.id === created.order!.id ? { ...o, status: 'delivered' as const } : o
    ),
  };
  const blockedDelivered = rejectPrescriptionByPharmacyInState(deliveredState, created.order!.id);
  assert.equal(blockedDelivered.ok, false);

  // Cannot reject standard non-prescription order via pharmacy rejection helper
  const standardOrder = base.orders.find((o) => o.orderType !== 'prescription');
  if (standardOrder) {
    const blockedStandard = rejectPrescriptionByPharmacyInState(base, standardOrder.id);
    assert.equal(blockedStandard.ok, false);
  }
});

