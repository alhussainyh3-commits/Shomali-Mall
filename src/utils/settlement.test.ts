import test from 'node:test';
import assert from 'node:assert/strict';
import { createTestAppState as createInitialAppState } from './__fixtures__/marketplaceTestState';
import { getTodayDateKey } from './marketplace';
import {
  COURIER_SETTLEMENT_CYCLE,
  SETTLEMENT_CYCLE_LABELS,
  SETTLEMENT_CYCLE_SHORT_LABELS,
  buildCashQuickAmounts,
  computeMerchantDailyWeeklyTotals,
  computePayableCashMultiple,
  filterAccountsBySettlementCycle,
  filterSettlementHistoryByAccountType,
  getMerchantSettlementCheckboxLabel,
  getSettlementRecordCashAmount,
  normalizeCourierSettlementCycle,
  normalizeSettlementCycle,
  settleCourierAccountInState,
  settleMerchantAccountInState,
  summarizeSettlementHistoryByType,
  updateMerchantSettlementCycleInState,
} from './settlement';

test('normalizeSettlementCycle returns daily when specified and weekly by default, while courier is always daily', () => {
  assert.equal(normalizeSettlementCycle('daily'), 'daily');
  assert.equal(normalizeSettlementCycle('weekly'), 'weekly');
  assert.equal(normalizeSettlementCycle(undefined), 'weekly');
  assert.equal(normalizeSettlementCycle('monthly'), 'weekly');
  assert.equal(COURIER_SETTLEMENT_CYCLE, 'daily');
  assert.equal(normalizeCourierSettlementCycle(), 'daily');
});

test('settlement cycle Arabic labels and merchant consent wording match daily and weekly options', () => {
  assert.equal(SETTLEMENT_CYCLE_LABELS.daily, 'تصفية يومية');
  assert.equal(SETTLEMENT_CYCLE_LABELS.weekly, 'تصفية أسبوعية');
  assert.equal(SETTLEMENT_CYCLE_SHORT_LABELS.daily, 'يومي');
  assert.equal(SETTLEMENT_CYCLE_SHORT_LABELS.weekly, 'أسبوعي');

  assert.equal(
    getMerchantSettlementCheckboxLabel('daily'),
    'اوافق على ان الدفع يكون كاش عند التوصيل، ويتم تصفية الحساب يومياً'
  );
  assert.equal(
    getMerchantSettlementCheckboxLabel('weekly'),
    'اوافق على ان الدفع يكون كاش عند التوصيل، ويتم تصفية الحساب اسبوعياً'
  );
});

test('updateMerchantSettlementCycleInState switches merchant cycle cleanly', () => {
  const seed = createInitialAppState(Date.UTC(2026, 4, 10, 12, 0, 0));
  const merchantId = seed.merchants[0].id;

  const afterMerchantDaily = updateMerchantSettlementCycleInState(seed, merchantId, 'daily');
  assert.equal(afterMerchantDaily.merchants[0].settlementCycle, 'daily');

  const afterMerchantWeekly = updateMerchantSettlementCycleInState(afterMerchantDaily, merchantId, 'weekly');
  assert.equal(afterMerchantWeekly.merchants[0].settlementCycle, 'weekly');
});

test('settleMerchantAccountInState resets walletBalance, stamps lastSettledAt, and appends settlementHistory', () => {
  const nowMs = Date.UTC(2026, 4, 10, 14, 30, 0);
  const seed = createInitialAppState(nowMs);
  const target = seed.merchants[0];
  const expectedAmount = target.walletBalance;
  assert.ok(expectedAmount > 0);

  const result = settleMerchantAccountInState(seed, target.id, 'daily', nowMs);
  assert.equal(result.ok, true);
  assert.ok(result.record);
  assert.equal(result.record.accountType, 'merchant');
  assert.equal(result.record.accountId, target.id);
  assert.equal(result.record.cycle, 'daily');
  assert.equal(result.record.amount, expectedAmount);

  const updatedMerchant = result.state.merchants.find((m) => m.id === target.id);
  assert.equal(updatedMerchant?.walletBalance, 0);
  assert.equal(updatedMerchant?.settlementCycle, 'daily');
  assert.equal(updatedMerchant?.lastSettledAt, nowMs);
  assert.equal(result.state.settlementHistory.length, 1);

  // Attempting to settle again when balance is 0 fails cleanly
  const second = settleMerchantAccountInState(result.state, target.id, 'daily', nowMs + 1000);
  assert.equal(second.ok, false);
});

test('settleCourierAccountInState resets courier balances, stamps admin handover, and marks delivered cash orders settled', () => {
  const nowMs = Date.UTC(2026, 4, 10, 16, 0, 0);
  const seed = createInitialAppState(nowMs);
  const target = seed.couriers[0];
  const expectedAmount = target.walletBalance;
  const expectedCollected = target.collectedCashTotal ?? 0;
  const expectedWages = target.deliveryWagesTaken ?? 0;
  const expectedHandover = target.cashDueToAdmin ?? 0;
  assert.ok(expectedAmount > 0);
  assert.ok(expectedHandover > 0);

  const stateWithDeliveredCash = {
    ...seed,
    orders: [
      {
        ...seed.orders[0],
        id: 'ORD-CASH-DELIVERED',
        courierId: target.id,
        status: 'delivered' as const,
        paymentMethod: 'cash' as const,
        courierAdminSettled: false,
      },
    ],
  };

  const result = settleCourierAccountInState(stateWithDeliveredCash, target.id, nowMs);
  assert.equal(result.ok, true);
  assert.ok(result.record);
  assert.equal(result.record.accountType, 'courier');
  assert.equal(result.record.accountId, target.id);
  assert.equal(result.record.cycle, 'daily');
  assert.equal(result.record.amount, expectedAmount);
  assert.equal(result.record.cashCollectedAmount, expectedCollected);
  assert.equal(result.record.deliveryWagesDeducted, expectedWages);
  assert.equal(result.record.adminHandoverAmount, expectedHandover);

  const updatedCourier = result.state.couriers.find((c) => c.id === target.id);
  assert.equal(updatedCourier?.walletBalance, 0);
  assert.equal(updatedCourier?.collectedCashTotal, 0);
  assert.equal(updatedCourier?.deliveryWagesTaken, 0);
  assert.equal(updatedCourier?.cashDueToAdmin, 0);
  assert.equal(updatedCourier?.settlementCycle, 'daily');
  assert.equal(updatedCourier?.lastSettledAt, nowMs);
  assert.equal(result.state.settlementHistory[0].id, result.record.id);
  assert.equal(result.state.orders[0].courierAdminSettled, true);

  // Re-settling when wallet and cash due are 0 fails cleanly
  const second = settleCourierAccountInState(result.state, target.id, nowMs + 1000);
  assert.equal(second.ok, false);
});

test('filterAccountsBySettlementCycle filters daily and weekly accounts accurately', () => {
  const accounts = [
    { id: '1', settlementCycle: 'daily' as const },
    { id: '2', settlementCycle: 'weekly' as const },
    { id: '3' }, // defaults to weekly
  ];
  assert.equal(filterAccountsBySettlementCycle(accounts, 'all').length, 3);
  assert.deepEqual(
    filterAccountsBySettlementCycle(accounts, 'daily').map((a) => a.id),
    ['1']
  );
  assert.deepEqual(
    filterAccountsBySettlementCycle(accounts, 'weekly').map((a) => a.id),
    ['2', '3']
  );
});

test('computeMerchantDailyWeeklyTotals aggregates today and 7-day subtotals and excludes cancelled orders', () => {
  const nowMs = Date.UTC(2026, 4, 10, 12, 0, 0);
  const todayKey = getTodayDateKey(nowMs);
  const threeDaysAgoKey = getTodayDateKey(nowMs - 3 * 86400000);
  const tenDaysAgoKey = getTodayDateKey(nowMs - 10 * 86400000);

  const seed = createInitialAppState(nowMs);
  const baseOrder = seed.orders[0];

  const orders = [
    { ...baseOrder, id: 'o1', merchantId: 'm1', subtotal: 10000, dateKey: todayKey, status: 'delivered' as const },
    { ...baseOrder, id: 'o2', merchantId: 'm1', subtotal: 5000, dateKey: todayKey, status: 'cancelled' as const },
    { ...baseOrder, id: 'o3', merchantId: 'm1', subtotal: 25000, dateKey: threeDaysAgoKey, status: 'delivered' as const },
    { ...baseOrder, id: 'o4', merchantId: 'm1', subtotal: 40000, dateKey: tenDaysAgoKey, status: 'delivered' as const },
  ];

  const totals = computeMerchantDailyWeeklyTotals(orders, 'm1', nowMs);
  assert.equal(totals.dailyTotal, 10000);
  assert.equal(totals.dailyOrdersCount, 1);
  assert.equal(totals.weeklyTotal, 35000);
  assert.equal(totals.weeklyOrdersCount, 2);
});

test('computePayableCashMultiple and buildCashQuickAmounts calculate 250 IQD multiples cleanly', () => {
  assert.equal(computePayableCashMultiple(10300), 10250);
  assert.equal(computePayableCashMultiple(10000), 10000);
  assert.equal(computePayableCashMultiple(200), 0);
  assert.equal(computePayableCashMultiple(-500), 0);

  const options = buildCashQuickAmounts(10300);
  assert.equal(options[0].id, 'payable-250');
  assert.equal(options[0].amount, 10250);
  assert.equal(options[1].id, 'full-balance');
  assert.equal(options[1].amount, 10300);
  assert.ok(options.some((o) => o.amount === 10000));
  assert.ok(options.some((o) => o.amount === 5000));

  // When already divisible by 250, payable-250 option is omitted to avoid duplicate chip
  const exactOptions = buildCashQuickAmounts(10000);
  assert.equal(exactOptions[0].id, 'full-balance');
  assert.equal(exactOptions[0].amount, 10000);
});

test('settleMerchantAccountInState supports partial cash settlement and carries over dinar remainder', () => {
  const nowMs = Date.UTC(2026, 4, 10, 15, 0, 0);
  const seed = createInitialAppState(nowMs);
  const targetId = seed.merchants[0].id;
  const customState = {
    ...seed,
    merchants: seed.merchants.map((m) =>
      m.id === targetId ? { ...m, walletBalance: 10300 } : m
    ),
  };

  // Rejects over-balance or zero amounts
  assert.equal(
    settleMerchantAccountInState(customState, targetId, 'daily', nowMs, 0).ok,
    false
  );
  assert.equal(
    settleMerchantAccountInState(customState, targetId, 'daily', nowMs, 10500).ok,
    false
  );

  // Settle 10,000 IQD out of 10,300 IQD -> leaves 300 IQD carried over
  const partial1 = settleMerchantAccountInState(customState, targetId, 'daily', nowMs, 10000);
  assert.equal(partial1.ok, true);
  assert.equal(partial1.remainingBalance, 300);
  assert.equal(partial1.record?.amount, 10000);
  assert.equal(partial1.record?.remainingBalance, 300);
  assert.equal(
    partial1.state.merchants.find((m) => m.id === targetId)?.walletBalance,
    300
  );

  // Settle 250 IQD out of remaining 300 IQD -> leaves 50 IQD
  const partial2 = settleMerchantAccountInState(
    partial1.state,
    targetId,
    'daily',
    nowMs + 60_000,
    250
  );
  assert.equal(partial2.ok, true);
  assert.equal(partial2.remainingBalance, 50);
  assert.equal(partial2.record?.amount, 250);
  assert.equal(partial2.record?.remainingBalance, 50);
  assert.equal(
    partial2.state.merchants.find((m) => m.id === targetId)?.walletBalance,
    50
  );
  assert.equal(partial2.state.settlementHistory.length, 2);
});

test('settleCourierAccountInState supports partial handover deduction while preserving cash invariants', () => {
  const nowMs = Date.UTC(2026, 4, 10, 17, 0, 0);
  const seed = createInitialAppState(nowMs);
  const targetId = seed.couriers[0].id;
  const customState = {
    ...seed,
    couriers: seed.couriers.map((c) =>
      c.id === targetId
        ? {
            ...c,
            walletBalance: 6000,
            deliveryWagesTaken: 6000,
            cashDueToAdmin: 25300,
            collectedCashTotal: 31300,
          }
        : c
    ),
    orders: [
      {
        ...seed.orders[0],
        id: 'ORD-PARTIAL-CASH',
        courierId: targetId,
        status: 'delivered' as const,
        paymentMethod: 'cash' as const,
        courierAdminSettled: false,
      },
    ],
  };

  // Rejects over-balance amount
  assert.equal(settleCourierAccountInState(customState, targetId, nowMs, 30000).ok, false);

  // Partial settlement of 25,250 IQD out of 25,300 IQD -> leaves 50 IQD due
  const partial = settleCourierAccountInState(customState, targetId, nowMs, 25250);
  assert.equal(partial.ok, true);
  assert.equal(partial.remainingBalance, 50);
  assert.equal(partial.record?.amount, 25250);
  assert.equal(partial.record?.adminHandoverAmount, 25250);
  assert.equal(partial.record?.remainingBalance, 50);

  const afterPartial = partial.state.couriers.find((c) => c.id === targetId)!;
  assert.equal(afterPartial.cashDueToAdmin, 50);
  assert.equal(afterPartial.deliveryWagesTaken, 6000);
  assert.equal(afterPartial.collectedCashTotal, 6050); // invariant: 6050 - 6000 === 50
  assert.equal(partial.state.orders[0].courierAdminSettled, false);

  // Settle remaining 50 IQD -> full settlement clears balances and marks order settled
  const finalSettle = settleCourierAccountInState(partial.state, targetId, nowMs + 60_000, 50);
  assert.equal(finalSettle.ok, true);
  assert.equal(finalSettle.remainingBalance, 0);
  assert.equal(finalSettle.record?.amount, 50);
  assert.equal(finalSettle.record?.remainingBalance, 0);
  const afterFinal = finalSettle.state.couriers.find((c) => c.id === targetId)!;
  assert.equal(afterFinal.cashDueToAdmin, 0);
  assert.equal(afterFinal.collectedCashTotal, 0);
  assert.equal(afterFinal.walletBalance, 0);
  assert.equal(finalSettle.state.orders[0].courierAdminSettled, true);
});

test('filterSettlementHistoryByAccountType and summarizeSettlementHistoryByType separate merchants and couriers accurately', () => {
  const now = Date.UTC(2026, 4, 10, 18, 0, 0);
  const records = [
    {
      id: 'sm-1',
      accountType: 'merchant' as const,
      accountId: 'm1',
      accountName: 'مطعم النهرين الشوملي',
      cycle: 'daily' as const,
      amount: 10250,
      remainingBalance: 50,
      settledAt: now,
      dateKey: '2026-05-10',
    },
    {
      id: 'sm-2',
      accountType: 'merchant' as const,
      accountId: 'm2',
      accountName: 'أسواق الفرات',
      cycle: 'weekly' as const,
      amount: 25000,
      remainingBalance: 0,
      settledAt: now - 1000,
      dateKey: '2026-05-10',
    },
    {
      id: 'sc-1',
      accountType: 'courier' as const,
      accountId: 'c1',
      accountName: 'علي كريم المندوب',
      cycle: 'daily' as const,
      amount: 6000,
      adminHandoverAmount: 25000,
      remainingBalance: 300,
      settledAt: now - 2000,
      dateKey: '2026-05-10',
    },
  ];

  const summary = summarizeSettlementHistoryByType(records);
  assert.equal(summary.merchantCount, 2);
  assert.equal(summary.merchantTotalSettled, 35250);
  assert.equal(summary.courierCount, 1);
  assert.equal(summary.courierTotalSettled, 25000);
  assert.equal(getSettlementRecordCashAmount(records[2]), 25000);

  // Strict separation — merchants never mix with couriers
  const merchantOnly = filterSettlementHistoryByAccountType(records, 'merchant');
  assert.deepEqual(
    merchantOnly.map((r) => r.id),
    ['sm-1', 'sm-2']
  );

  const courierOnly = filterSettlementHistoryByAccountType(records, 'courier');
  assert.deepEqual(
    courierOnly.map((r) => r.id),
    ['sc-1']
  );

  // Arabic Alef normalization search works seamlessly (اسواق matches أسواق)
  const searchMerchants = filterSettlementHistoryByAccountType(records, 'merchant', 'اسواق');
  assert.deepEqual(
    searchMerchants.map((r) => r.id),
    ['sm-2']
  );

  // Searching courier name inside merchant tab returns empty (no cross-contamination)
  const crossSearch = filterSettlementHistoryByAccountType(records, 'merchant', 'علي كريم');
  assert.equal(crossSearch.length, 0);
});


