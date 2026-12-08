import test from 'node:test';
import assert from 'node:assert/strict';
import type { Merchant, Order } from '../types/marketplace';
import { getTodayDateKey } from './marketplace';
import { buildMerchantSalesAnalytics, formatCompactIQD } from './merchantAnalytics';

const DAY_MS = 86_400_000;

function makeMerchant(overrides: Partial<Merchant> = {}): Merchant {
  return {
    id: 'm-test',
    storeName: 'متجر تجريبي',
    ownerName: 'أحمد',
    phone: '07801112233',
    category: 'supermarket',
    image: '/img.jpg',
    status: 'approved',
    rating: 4.9,
    ratingCount: 10,
    walletBalance: 0,
    todaySales: 0,
    address: 'الشوملي',
    ...overrides,
  };
}

function makeOrder(overrides: Partial<Order> = {}): Order {
  return {
    id: 'ORD-1',
    customerName: 'زبون',
    customerPhone: '07800000000',
    customerAddress: 'حي الحسين',
    merchantId: 'm-test',
    merchantName: 'متجر تجريبي',
    courierId: 'd-1',
    items: [],
    subtotal: 10000,
    deliveryFee: 1000,
    courierShare: 800,
    appCommission: 600,
    deliveryAppCommission: 200,
    merchantBillingPlan: 'commission',
    total: 11000,
    paymentMethod: 'cash',
    status: 'delivered',
    createdAt: Date.now(),
    dateKey: getTodayDateKey(),
    ...overrides,
  };
}

test('buildMerchantSalesAnalytics aggregates real daily and weekly orders and excludes cancelled', () => {
  const nowMs = new Date(2026, 10, 15, 14, 0, 0).getTime();
  const todayKey = getTodayDateKey(nowMs);
  const twoDaysAgoKey = getTodayDateKey(nowMs - 2 * DAY_MS);
  const tenDaysAgoKey = getTodayDateKey(nowMs - 10 * DAY_MS);

  const orders: Order[] = [
    makeOrder({ id: 'o1', dateKey: todayKey, subtotal: 15000, paymentMethod: 'cash' }),
    makeOrder({ id: 'o2', dateKey: todayKey, subtotal: 25000, paymentMethod: 'cash' }),
    makeOrder({ id: 'o3', dateKey: todayKey, subtotal: 99000, status: 'cancelled' }),
    makeOrder({ id: 'o4', dateKey: twoDaysAgoKey, subtotal: 12000, paymentMethod: 'cash' }),
    makeOrder({ id: 'o5', dateKey: tenDaysAgoKey, subtotal: 30000, paymentMethod: 'cash' }),
    makeOrder({ id: 'o6', merchantId: 'other-merchant', dateKey: todayKey, subtotal: 50000 }),
  ];

  const merchant = makeMerchant({
    walletBalance: 82000,
    todaySales: 40000,
  });

  const result = buildMerchantSalesAnalytics({ merchant, orders, nowMs });

  assert.equal(result.daily.length, 7);
  assert.equal(result.weekly.length, 4);

  const todayPoint = result.daily[6];
  assert.equal(todayPoint.dayLabel, 'اليوم');
  assert.equal(todayPoint.shortDayLabel, 'اليوم');
  assert.equal(todayPoint.cashSales, 40000);
  assert.equal(todayPoint.totalSales, 40000);
  assert.equal(todayPoint.ordersCount, 2);
  // Prior 6 days use crisp 1-letter Arabic weekday abbreviations
  for (let i = 0; i < 6; i += 1) {
    assert.equal(result.daily[i].shortDayLabel.length, 1);
  }
  assert.deepEqual(
    result.weekly.map((w) => w.shortWeekLabel),
    ['قبل 3', 'قبل 2', 'الماضي', 'الحالي']
  );

  const twoDaysAgoPoint = result.daily[4];
  assert.equal(twoDaysAgoPoint.totalSales, 12000);
  assert.equal(twoDaysAgoPoint.ordersCount, 1);

  // Week 4 equals sum of the 7 daily bars
  assert.equal(result.weekly[3].totalSales, 52000);
  assert.equal(result.total7DaysSales, 52000);
  // Week 3 ("الأسبوع الماضي") holds the 10-days-ago 30,000 order
  assert.equal(result.weekly[2].cashSales, 30000);
  assert.equal(result.total4WeeksSales, 82000);
  assert.equal(result.bestDayLabel, 'اليوم');
  assert.equal(result.bestDaySales, 40000);
});

test('buildMerchantSalesAnalytics reflects seeded todaySales and walletBalance coherently', () => {
  const nowMs = new Date(2026, 10, 15, 14, 0, 0).getTime();
  const merchant = makeMerchant({
    id: 'm-supermarket',
    walletBalance: 168000,
    todaySales: 42000,
  });

  const result = buildMerchantSalesAnalytics({ merchant, orders: [], nowMs });

  assert.equal(result.daily[6].totalSales, 42000);
  assert.equal(result.weekly[3].totalSales, result.total7DaysSales);
  assert.equal(result.total4WeeksSales, 168000);
  assert.equal(result.totalCashSales, 168000);
  assert.ok(result.total4WeeksSales > result.total7DaysSales);
  assert.ok(result.dailyAverage > 0);
  assert.ok(result.weeklyAverage > 0);
});

test('buildMerchantSalesAnalytics returns clean zeros for brand-new merchant with no sales', () => {
  const merchant = makeMerchant({ walletBalance: 0, todaySales: 0 });
  const result = buildMerchantSalesAnalytics({ merchant, orders: [] });

  assert.equal(result.total7DaysSales, 0);
  assert.equal(result.total4WeeksSales, 0);
  assert.equal(result.dailyAverage, 0);
  assert.equal(result.weeklyAverage, 0);
  assert.equal(result.daily.every((d) => d.totalSales === 0), true);
  assert.equal(result.weekly.every((w) => w.totalSales === 0), true);
});

test('formatCompactIQD formats thousands and millions cleanly for chart axes', () => {
  assert.equal(formatCompactIQD(0), '0');
  assert.equal(formatCompactIQD(750), '750');
  assert.equal(formatCompactIQD(25000), '25k');
  assert.equal(formatCompactIQD(12500), '12.5k');
  assert.equal(formatCompactIQD(1500000), '1.5M');
});
