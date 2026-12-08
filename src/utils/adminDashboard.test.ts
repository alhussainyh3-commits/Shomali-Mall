import test from 'node:test';
import assert from 'node:assert/strict';
import { createTestAppState as createInitialAppState } from './__fixtures__/marketplaceTestState';
import {
  buildAdminFinancialCSV,
  buildAdminSalesGrowthSeries,
  computeAdminDashboardKPIs,
  computeCourierFinancialRows,
  computeMerchantFinancialRows,
  filterAdminOrders,
  filterAdminOrdersByScope,
  formatOrderExactDateTimeAr,
  formatOrderRelativeTimeAr,
  getDelayedOrders,
  isActiveOrderStatus,
  isHistoryOrderStatus,
  resolveSystemSettings,
  validateAdminSystemSettingsForm,
} from './adminDashboard';
import { getSupportWhatsAppLineForAudience, getSupportWhatsAppLineForRole } from './supportContact';

const FIXED_NOW = Date.parse('2026-11-21T10:00:00Z');

test('computeAdminDashboardKPIs accurately summarizes active orders, sales, commissions, merchants, and couriers', () => {
  const state = createInitialAppState(FIXED_NOW);
  const kpis = computeAdminDashboardKPIs(state, FIXED_NOW);

  assert.equal(kpis.activeOrdersCount, 2); // ORD-1041 (pending_courier) + ORD-1040 (on_the_way)
  assert.equal(kpis.todayOrdersCount, 3);
  assert.ok(kpis.todaySalesTotal > 0);
  // Delivered ORD-1039 (m-supermarket, subtotal 6500 @ 2% = 130 + delivery 1000 @ 20% = 200) => 330 IQD
  assert.equal(kpis.todayCommissionTotal, 330);
  assert.equal(kpis.totalAdminWallet, 330);
  assert.equal(kpis.approvedMerchantsCount, 8);
  assert.equal(kpis.openMerchantsCount, 8);
  assert.equal(kpis.pendingMerchantsCount, 1);
  assert.equal(kpis.approvedCouriersCount, 3);
  assert.equal(kpis.availableCouriersCount, 2);
  assert.equal(kpis.delayedOrdersCount, 1); // ORD-1041 is 18 minutes old

  // Even if stale adminWalletBalance = 250 exists with no delivered orders, KPIs return strictly 0
  const emptyOrdersState = {
    ...state,
    orders: [],
    adminWalletBalance: 250,
    dailyCommissionLog: [{ dateKey: state.orders[0].dateKey, label: 'اليوم', deliveries: 1, earnings: 250 }],
  };
  const emptyKpis = computeAdminDashboardKPIs(emptyOrdersState, FIXED_NOW);
  assert.equal(emptyKpis.todayCommissionTotal, 0);
  assert.equal(emptyKpis.totalAdminWallet, 0);
});

test('getDelayedOrders detects unaccepted orders older than 10 minutes and ignores delivered/cancelled/fresh orders', () => {
  const state = createInitialAppState(FIXED_NOW);
  const alerts = getDelayedOrders(state.orders, FIXED_NOW, 10);

  assert.equal(alerts.length, 1);
  assert.equal(alerts[0].order.id, 'ORD-1041');
  assert.equal(alerts[0].elapsedMinutes, 18);
  assert.equal(alerts[0].reasonLabel, 'بانتظار قبول مندوب');
  assert.equal(alerts[0].severity, 'warning');

  // If threshold is 25 minutes, 18-minute order should not trigger
  assert.equal(getDelayedOrders(state.orders, FIXED_NOW, 25).length, 0);
});

test('buildAdminSalesGrowthSeries produces 7 daily points and 4 weekly points unified with KPI todaySalesTotal', () => {
  const baseState = createInitialAppState(FIXED_NOW);
  // Deliberately skew merchant.todaySales to verify KPI and chart both use the exact same order-based source of truth
  const state = {
    ...baseState,
    merchants: baseState.merchants.map((m, i) =>
      i === 0 ? { ...m, todaySales: 999999 } : m
    ),
  };
  const kpis = computeAdminDashboardKPIs(state, FIXED_NOW);
  const daily = buildAdminSalesGrowthSeries(state, 'daily', FIXED_NOW);
  const weekly = buildAdminSalesGrowthSeries(state, 'weekly', FIXED_NOW);

  assert.equal(daily.length, 7);
  assert.equal(daily[6].label, 'اليوم');
  assert.equal(daily[6].shortLabel, 'اليوم');
  assert.equal(daily[5].label, 'أمس');
  assert.equal(daily[5].shortLabel, 'أمس');
  assert.equal(daily[6].ordersCount, 3);
  assert.ok(daily[6].salesTotal > 0);
  assert.equal(kpis.todaySalesTotal, daily[6].salesTotal);
  assert.equal(daily[6].commissionTotal, 330);
  assert.ok(daily.every((p) => p.shortLabel.length > 0 && p.shortLabel.length <= 8));

  assert.equal(weekly.length, 4);
  assert.equal(weekly[3].label, 'هذا الأسبوع');
  assert.equal(weekly[3].shortLabel, 'الحالي');
  assert.equal(weekly[3].ordersCount, 3);
  assert.equal(weekly[3].commissionTotal, 330);
});

test('filterAdminOrders supports Arabic/ID search and status filters', () => {
  const state = createInitialAppState(FIXED_NOW);

  assert.equal(filterAdminOrders(state.orders, '', 'all').length, 3);
  assert.equal(filterAdminOrders(state.orders, '', 'pending_courier').length, 1);
  assert.equal(filterAdminOrders(state.orders, '', 'on_the_way').length, 1);
  assert.equal(filterAdminOrders(state.orders, '', 'delivered').length, 1);
  assert.equal(filterAdminOrders(state.orders, '', 'cancelled').length, 0);

  const byId = filterAdminOrders(state.orders, 'ORD-1041', 'all');
  assert.equal(byId.length, 1);
  assert.equal(byId[0].customerName, 'فاطمة حسين');

  const byCustomer = filterAdminOrders(state.orders, 'كرار', 'all');
  assert.equal(byCustomer.length, 1);
  assert.equal(byCustomer[0].id, 'ORD-1040');
});

test('computeMerchantFinancialRows respects custom merchant commissionRatePercent override', () => {
  const base = createInitialAppState(FIXED_NOW);
  const state = {
    ...base,
    merchants: base.merchants.map((m) =>
      m.id === 'm-supermarket' ? { ...m, commissionRatePercent: 8 } : m
    ),
  };
  const rows = computeMerchantFinancialRows(state);
  const smRow = rows.find((r) => r.merchant.id === 'm-supermarket')!;
  assert.equal(smRow.commissionRateLabel, 'مخصص 8%');
  assert.equal(smRow.appCommissionTotal, Math.round(smRow.grossSalesTotal * 0.08));
  assert.equal(smRow.dueForSettlement, 168000);
});

test('computeCourierFinancialRows returns accurate collected cash, wages, and due-to-admin amounts', () => {
  const state = createInitialAppState(FIXED_NOW);
  const rows = computeCourierFinancialRows(state);
  const ali = rows.find((r) => r.courier.id === 'd-ali')!;

  assert.equal(ali.collectedCashTotal, 95000);
  assert.equal(ali.deliveryWagesTaken, 18000);
  assert.equal(ali.dueToAdmin, 77000);
  assert.equal(ali.walletBalance, 18000);
});

test('buildAdminFinancialCSV starts with UTF-8 BOM and exports orders, merchants, and couriers cleanly', () => {
  const state = createInitialAppState(FIXED_NOW);
  const csv = buildAdminFinancialCSV(state);

  assert.ok(csv.startsWith('\uFEFF'));
  assert.ok(csv.includes('ORD-1041'));
  assert.ok(csv.includes('حسابات التجار'));
  assert.ok(csv.includes('حسابات المناديب'));
  assert.ok(csv.includes('سوبر ماركت الفرات'));
  assert.ok(csv.includes('علي كريم الجبوري'));
});

test('validateAdminSystemSettingsForm validates v2 pricing bounds and resolveSystemSettings ignores legacy 1250/1000/250 snapshots', () => {
  const invalidCoverage = validateAdminSystemSettingsForm({
    deliveryFee: '1000',
    extraKmFee: '250',
    maxDeliveryFee: '5000',
    maxCoverageKm: '0',
    deliveryAppSharePercent: '20',
    courierDebtLimitIqd: '150000',
    supportPhone1: '07748061798',
    supportPhone2: '07712864979',
  });
  assert.equal(invalidCoverage.ok, false);

  const invalidCap = validateAdminSystemSettingsForm({
    deliveryFee: '2000',
    extraKmFee: '250',
    maxDeliveryFee: '1500',
    maxCoverageKm: '20',
    deliveryAppSharePercent: '20',
    courierDebtLimitIqd: '150000',
    supportPhone1: '07748061798',
    supportPhone2: '07712864979',
  });
  assert.equal(invalidCap.ok, false);

  const valid = validateAdminSystemSettingsForm({
    deliveryFee: '1000',
    extraKmFee: '250',
    maxDeliveryFee: '5000',
    maxCoverageKm: '20',
    deliveryAppSharePercent: '20',
    courierDebtLimitIqd: '150000',
    supportPhone1: '07748061798',
    supportPhone2: '07712864979',
  });
  assert.equal(valid.ok, true);
  assert.equal(valid.values?.deliveryFee, 1000);
  assert.equal(valid.values?.extraKmFee, 250);
  assert.equal(valid.values?.maxDeliveryFee, 5000);
  assert.equal(valid.values?.maxCoverageKm, 20);
  assert.equal(valid.values?.deliveryAppSharePercent, 20);
  assert.equal(valid.values?.courierDebtLimitIqd, 150000);

  // Legacy 1250 / 1000 / 250 / 15km snapshot is ignored in favor of clean v2 defaults
  const resolvedFromLegacy = resolveSystemSettings({
    deliveryFee: 1250,
    maxCoverageKm: 15,
    isAppPaused: false,
  });
  assert.equal(resolvedFromLegacy.deliveryFee, 1000);
  assert.equal(resolvedFromLegacy.extraKmFee, 250);
  assert.equal(resolvedFromLegacy.maxDeliveryFee, 5000);
  assert.equal(resolvedFromLegacy.maxCoverageKm, 20);
  assert.equal(resolvedFromLegacy.deliveryAppSharePercent, 20);
  assert.equal(resolvedFromLegacy.courierDebtLimitIqd, 150000);
  assert.equal(resolvedFromLegacy.supportPhone1, '07748061798');
  assert.equal(resolvedFromLegacy.supportPhone2, '07712864979');
});

test('supportContact helpers respect dynamic supportPhone1 and supportPhone2 from AdminSettings', () => {
  const customSettings = {
    supportPhone1: '07801112233',
    supportPhone2: '07709998877',
  };
  const partnerLine = getSupportWhatsAppLineForAudience('partner', customSettings);
  assert.equal(partnerLine.displayPhone, '07801112233');
  assert.equal(partnerLine.internationalPhone, '9647801112233');

  const customerLine = getSupportWhatsAppLineForRole('customer', null, customSettings);
  assert.equal(customerLine.displayPhone, '07709998877');
  assert.equal(customerLine.internationalPhone, '9647709998877');
});

test('filterAdminOrdersByScope cleanly separates active live orders from delivered/cancelled history', () => {
  const base = createInitialAppState(FIXED_NOW);
  const cancelledOrder = {
    ...base.orders[0],
    id: 'ORD-1099',
    status: 'cancelled' as const,
    cancellationReason: 'طلب الزبون إلغاء الطلب',
    createdAt: FIXED_NOW - 120_000,
  };
  const allOrders = [...base.orders, cancelledOrder];

  assert.equal(isActiveOrderStatus('pending_courier'), true);
  assert.equal(isActiveOrderStatus('at_store'), true);
  assert.equal(isActiveOrderStatus('on_the_way'), true);
  assert.equal(isActiveOrderStatus('delivered'), false);
  assert.equal(isActiveOrderStatus('cancelled'), false);

  assert.equal(isHistoryOrderStatus('delivered'), true);
  assert.equal(isHistoryOrderStatus('cancelled'), true);
  assert.equal(isHistoryOrderStatus('pending_courier'), false);

  const activeAll = filterAdminOrdersByScope(allOrders, '', 'active', 'all');
  assert.equal(activeAll.length, 2);
  assert.ok(activeAll.every((o) => isActiveOrderStatus(o.status)));

  const activeOnTheWay = filterAdminOrdersByScope(allOrders, '', 'active', 'on_the_way');
  assert.equal(activeOnTheWay.length, 1);
  assert.equal(activeOnTheWay[0].id, 'ORD-1040');

  // Even if someone passes a history status while in active scope, zero leakage occurs
  assert.equal(filterAdminOrdersByScope(allOrders, '', 'active', 'delivered').length, 0);

  const historyAll = filterAdminOrdersByScope(allOrders, '', 'history', 'all');
  assert.equal(historyAll.length, 2);
  assert.ok(historyAll.every((o) => isHistoryOrderStatus(o.status)));
  assert.equal(historyAll[0].id, 'ORD-1099'); // newest first

  const historyCancelled = filterAdminOrdersByScope(allOrders, '', 'history', 'cancelled');
  assert.equal(historyCancelled.length, 1);
  assert.equal(historyCancelled[0].id, 'ORD-1099');
});

test('formatOrderRelativeTimeAr and formatOrderExactDateTimeAr produce natural Arabic timestamps', () => {
  const now = Date.parse('2026-11-21T10:00:00Z'); // 13:00 in Asia/Baghdad (+3)
  assert.equal(formatOrderRelativeTimeAr(now - 20_000, now), 'الآن');
  assert.equal(formatOrderRelativeTimeAr(now - 60_000, now), 'منذ دقيقة');
  assert.equal(formatOrderRelativeTimeAr(now - 2 * 60_000, now), 'منذ دقيقتين');
  assert.equal(formatOrderRelativeTimeAr(now - 5 * 60_000, now), 'منذ 5 دقائق');
  assert.equal(formatOrderRelativeTimeAr(now - 18 * 60_000, now), 'منذ 18 دقيقة');
  assert.equal(formatOrderRelativeTimeAr(now - 60 * 60_000, now), 'منذ ساعة');
  assert.equal(formatOrderRelativeTimeAr(now - 2 * 60 * 60_000, now), 'منذ ساعتين');
  assert.equal(formatOrderRelativeTimeAr(now - 4 * 60 * 60_000, now), 'منذ 4 ساعات');
  assert.equal(formatOrderRelativeTimeAr(now - 24 * 60 * 60_000, now), 'منذ يوم');
  assert.equal(formatOrderRelativeTimeAr(now - 3 * 24 * 60 * 60_000, now), 'منذ 3 أيام');

  assert.equal(formatOrderExactDateTimeAr(now), '2026/11/21 · 01:00 م');
  assert.equal(
    formatOrderExactDateTimeAr(Date.parse('2026-11-21T06:05:00Z')),
    '2026/11/21 · 09:05 ص'
  );
});

