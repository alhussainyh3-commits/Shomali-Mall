import test from 'node:test';
import assert from 'node:assert/strict';
import { createTestAppState as createInitialAppState } from './__fixtures__/marketplaceTestState';
import { getTodayDateKey } from './marketplace';
import {
  computeCourierCashAccountsSummary,
  computeCourierWalletSummary,
  computeOrderCourierCashBreakdown,
  createCourierWithdrawalRequestInState,
  processCourierWithdrawalRequestInState,
  validateCourierWithdrawalInput,
} from './courierWallet';

test('computeCourierWalletSummary summarizes daily commissions, received payouts, and remaining balance', () => {
  const nowMs = Date.UTC(2026, 4, 15, 13, 0, 0);
  const seed = createInitialAppState(nowMs);
  const courierId = 'd-ali';
  const todayKey = getTodayDateKey(nowMs);
  const yesterdayKey = getTodayDateKey(nowMs - 86400000);

  const stateWithDeliveries = {
    ...seed,
    orders: [
      { ...seed.orders[2], id: 'o-today-1', courierId, status: 'delivered' as const, dateKey: todayKey, courierShare: 1000 },
      { ...seed.orders[2], id: 'o-today-2', courierId, status: 'delivered' as const, dateKey: todayKey, courierShare: 1000 },
      { ...seed.orders[2], id: 'o-yest-1', courierId, status: 'delivered' as const, dateKey: yesterdayKey, courierShare: 1000 },
    ],
    settlementHistory: [
      {
        id: 'settle-prev',
        accountType: 'courier' as const,
        accountId: courierId,
        accountName: 'علي كريم الجبوري',
        cycle: 'daily' as const,
        amount: 6000,
        settledAt: nowMs - 86400000,
        dateKey: yesterdayKey,
      },
    ],
  };

  const summary = computeCourierWalletSummary(stateWithDeliveries, courierId, nowMs);
  assert.equal(summary.dailyCommissions, 2000);
  assert.equal(summary.dailyDeliveriesCount, 2);
  assert.equal(summary.receivedPayments, 6000);
  assert.equal(summary.receivedCount, 1);
  assert.equal(summary.remainingBalance, 18000);
  assert.equal(summary.availableToWithdraw, 18000);
  assert.equal(summary.dailyBreakdown.length, 2);
  assert.equal(summary.dailyBreakdown[0].dateKey, todayKey);
  assert.equal(summary.dailyBreakdown[0].commissionTotal, 2000);
});

test('validateCourierWithdrawalInput validates amount bounds for cash office payout', () => {
  const zeroCheck = validateCourierWithdrawalInput({
    amount: 0,
    availableBalance: 10000,
    method: 'cash_office',
  });
  assert.equal(zeroCheck.ok, false);

  const exceedCheck = validateCourierWithdrawalInput({
    amount: 15000,
    availableBalance: 10000,
    method: 'cash_office',
  });
  assert.equal(exceedCheck.ok, false);

  const validCash = validateCourierWithdrawalInput({
    amount: 8000,
    availableBalance: 10000,
    method: 'cash_office',
  });
  assert.equal(validCash.ok, true);
  assert.equal(validCash.normalizedAmount, 8000);
});

test('createCourierWithdrawalRequestInState reserves available balance and blocks over-withdrawal', () => {
  const nowMs = Date.UTC(2026, 4, 15, 14, 0, 0);
  const seed = createInitialAppState(nowMs);
  const courierId = 'd-ali'; // walletBalance: 18000

  const first = createCourierWithdrawalRequestInState(
    seed,
    {
      courierId,
      amount: 12000,
      method: 'cash_office',
      destinationNote: 'استلام نقدي عصراً',
    },
    nowMs
  );
  assert.equal(first.ok, true);
  assert.ok(first.request);
  assert.equal(first.request.status, 'pending');

  const midSummary = computeCourierWalletSummary(first.state, courierId, nowMs);
  assert.equal(midSummary.remainingBalance, 18000);
  assert.equal(midSummary.pendingWithdrawalAmount, 12000);
  assert.equal(midSummary.availableToWithdraw, 6000);

  // Requesting more than the remaining unreserved 6,000 fails cleanly
  const tooHigh = createCourierWithdrawalRequestInState(
    first.state,
    {
      courierId,
      amount: 8000,
      method: 'cash_office',
    },
    nowMs + 1000
  );
  assert.equal(tooHigh.ok, false);
});

test('processCourierWithdrawalRequestInState deducts balance on approval and updates received payouts', () => {
  const nowMs = Date.UTC(2026, 4, 15, 15, 0, 0);
  const seed = createInitialAppState(nowMs);
  const courierId = 'd-ali'; // walletBalance: 18000

  const created = createCourierWithdrawalRequestInState(
    seed,
    {
      courierId,
      amount: 10000,
      method: 'cash_office',
    },
    nowMs
  );
  assert.equal(created.ok, true);
  assert.ok(created.request);

  const approved = processCourierWithdrawalRequestInState(
    created.state,
    created.request.id,
    'approved',
    nowMs + 5000
  );
  assert.equal(approved.ok, true);
  assert.equal(approved.request?.status, 'approved');
  assert.ok(approved.settlementRecord);

  const afterSummary = computeCourierWalletSummary(approved.state, courierId, nowMs + 5000);
  assert.equal(afterSummary.remainingBalance, 8000);
  assert.equal(afterSummary.receivedPayments, 10000);
  assert.equal(afterSummary.pendingWithdrawalAmount, 0);
  assert.equal(afterSummary.availableToWithdraw, 8000);

  // Second request for remaining 8,000 can be rejected without altering balance
  const secondCreated = createCourierWithdrawalRequestInState(
    approved.state,
    {
      courierId,
      amount: 5000,
      method: 'cash_office',
      destinationNote: 'استلام غداً صباحاً',
    },
    nowMs + 10000
  );
  assert.equal(secondCreated.ok, true);
  assert.ok(secondCreated.request);

  const rejected = processCourierWithdrawalRequestInState(
    secondCreated.state,
    secondCreated.request.id,
    'rejected',
    nowMs + 12000
  );
  assert.equal(rejected.ok, true);
  assert.equal(rejected.request?.status, 'rejected');

  const finalSummary = computeCourierWalletSummary(rejected.state, courierId, nowMs + 12000);
  assert.equal(finalSummary.remainingBalance, 8000);
  assert.equal(finalSummary.availableToWithdraw, 8000);
});

test('computeOrderCourierCashBreakdown deducts only delivery wages from cash collected and keeps rest for admin', () => {
  const cashBreakdown = computeOrderCourierCashBreakdown({
    total: 17250,
    courierShare: 1000,
    paymentMethod: 'cash',
  });
  assert.equal(cashBreakdown.isCashCollected, true);
  assert.equal(cashBreakdown.collectedFromCustomer, 17250);
  assert.equal(cashBreakdown.deliveryWagesTaken, 1000);
  assert.equal(cashBreakdown.remainingDueToAdmin, 16250);
});

test('computeCourierCashAccountsSummary reads explicit courier cash fields and falls back to unsettled delivered cash orders', () => {
  const nowMs = Date.UTC(2026, 4, 15, 16, 0, 0);
  const seed = createInitialAppState(nowMs);

  // Explicit seed courier fields for d-ali
  const explicitSummary = computeCourierCashAccountsSummary(seed, 'd-ali');
  assert.equal(explicitSummary.collectedCashTotal, 95000);
  assert.equal(explicitSummary.deliveryWagesTaken, 18000);
  assert.equal(explicitSummary.cashDueToAdmin, 77000);

  // Fallback computation from orders when explicit fields are omitted
  const legacyState = {
    ...seed,
    couriers: seed.couriers.map((c) =>
      c.id === 'd-ali'
        ? {
            ...c,
            collectedCashTotal: undefined,
            deliveryWagesTaken: undefined,
            cashDueToAdmin: undefined,
          }
        : c
    ),
    orders: [
      {
        ...seed.orders[0],
        id: 'o-cash-1',
        courierId: 'd-ali',
        paymentMethod: 'cash' as const,
        total: 11250,
        courierShare: 1000,
        status: 'delivered' as const,
        courierAdminSettled: false,
      },
      {
        ...seed.orders[0],
        id: 'o-cash-settled',
        courierId: 'd-ali',
        paymentMethod: 'cash' as const,
        total: 8000,
        courierShare: 1000,
        status: 'delivered' as const,
        courierAdminSettled: true,
      },
    ],
  };

  const derived = computeCourierCashAccountsSummary(legacyState, 'd-ali');
  assert.equal(derived.collectedCashTotal, 11250);
  assert.equal(derived.deliveryWagesTaken, 1000);
  assert.equal(derived.cashDueToAdmin, 10250);
  assert.equal(derived.unsettledCashOrdersCount, 1);
  assert.equal(derived.settledCashOrdersCount, 1);
});
