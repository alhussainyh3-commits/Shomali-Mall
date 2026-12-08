import type { Merchant, Order } from '../types/marketplace';
import { getTodayDateKey } from './marketplace';

export interface DailySalesPoint {
  dateKey: string;
  dayLabel: string;
  shortDayLabel: string;
  shortDate: string;
  cashSales: number;
  totalSales: number;
  ordersCount: number;
}

export interface WeeklySalesPoint {
  weekKey: string;
  weekLabel: string;
  shortWeekLabel: string;
  cashSales: number;
  totalSales: number;
  ordersCount: number;
}

export interface MerchantSalesAnalytics {
  daily: DailySalesPoint[];
  weekly: WeeklySalesPoint[];
  total7DaysSales: number;
  total4WeeksSales: number;
  totalCashSales: number;
  dailyAverage: number;
  weeklyAverage: number;
  bestDayLabel: string;
  bestDaySales: number;
}

const ARABIC_WEEKDAYS = [
  'الأحد',
  'الإثنين',
  'الثلاثاء',
  'الأربعاء',
  'الخميس',
  'الجمعة',
  'السبت',
] as const;

const ARABIC_WEEKDAYS_SHORT = ['ح', 'ن', 'ث', 'ر', 'خ', 'ج', 'س'] as const;

const DAY_MS = 86_400_000;

function roundTo250(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  return Math.round(value / 250) * 250;
}

function hashSeed(str: string): number {
  let hash = 0;
  for (let i = 0; i < str.length; i += 1) {
    hash = (hash * 31 + str.charCodeAt(i)) >>> 0;
  }
  return hash;
}

export function formatCompactIQD(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return '0';
  if (value >= 1_000_000) {
    const millions = value / 1_000_000;
    return `${Number.isInteger(millions) ? millions : millions.toFixed(1)}M`;
  }
  if (value >= 1_000) {
    const thousands = value / 1_000;
    return `${Number.isInteger(thousands) ? thousands : thousands.toFixed(1)}k`;
  }
  return String(Math.round(value));
}

export function buildMerchantSalesAnalytics(params: {
  merchant: Merchant;
  orders: Order[];
  nowMs?: number;
}): MerchantSalesAnalytics {
  const { merchant, orders, nowMs = Date.now() } = params;
  const activeOrders = orders.filter(
    (o) => o.merchantId === merchant.id && o.status !== 'cancelled'
  );

  const byDate = new Map<string, { cash: number; count: number }>();
  let totalRealOrdersSum = 0;

  for (const order of activeOrders) {
    totalRealOrdersSum += order.subtotal;
    const current = byDate.get(order.dateKey) ?? {
      cash: 0,
      count: 0,
    };
    current.cash += order.subtotal;
    current.count += 1;
    byDate.set(order.dateKey, current);
  }

  // 28-day window ending today so the 7-day daily chart aligns 1:1 with Week 4 ("هذا الأسبوع")
  const dayKeys: string[] = [];
  for (let offset = 27; offset >= 0; offset -= 1) {
    dayKeys.push(getTodayDateKey(nowMs - offset * DAY_MS));
  }
  const todayKey = dayKeys[dayKeys.length - 1];

  const realToday = byDate.get(todayKey);
  const realTodayTotal = realToday ? realToday.cash : 0;
  const extraTodaySales = Math.max(0, merchant.todaySales - realTodayTotal);

  const accountedSoFar = totalRealOrdersSum + extraTodaySales;
  const untrackedHistory = Math.max(0, merchant.walletBalance - accountedSoFar);

  const seedBase = hashSeed(merchant.id);
  const recent6Weights = [0.13, 0.16, 0.14, 0.19, 0.17, 0.21];
  const rotatedWeights = recent6Weights.map(
    (_, idx) => recent6Weights[(idx + (seedBase % 6)) % 6]
  );

  // Determine which of the prior 6 days lack real orders
  const emptyPriorDayIndices: number[] = [];
  for (let i = 0; i < 6; i += 1) {
    if (!byDate.get(dayKeys[21 + i])) {
      emptyPriorDayIndices.push(i);
    }
  }

  const recent6Budget =
    emptyPriorDayIndices.length > 0
      ? Math.min(untrackedHistory, roundTo250(untrackedHistory * 0.42))
      : 0;

  // Allocate recent6Budget across emptyPriorDayIndices with exact remainder on last slot
  const recent6Allocations = new Map<number, number>();
  if (recent6Budget > 0 && emptyPriorDayIndices.length > 0) {
    const weightSum = emptyPriorDayIndices.reduce(
      (sum, idx) => sum + rotatedWeights[idx],
      0
    );
    let remainingRecent = recent6Budget;
    emptyPriorDayIndices.forEach((dayIdx, pos) => {
      if (pos === emptyPriorDayIndices.length - 1) {
        recent6Allocations.set(dayIdx, remainingRecent);
      } else {
        const share = Math.min(
          remainingRecent,
          roundTo250((recent6Budget * rotatedWeights[dayIdx]) / (weightSum || 1))
        );
        recent6Allocations.set(dayIdx, share);
        remainingRecent = Math.max(0, remainingRecent - share);
      }
    });
  }

  const older3WeeksBudget = Math.max(0, untrackedHistory - recent6Budget);

  // Build last 7 days (indices 21..27 of dayKeys)
  const daily: DailySalesPoint[] = [];
  for (let i = 0; i < 7; i += 1) {
    const dateMs = nowMs - (6 - i) * DAY_MS;
    const d = new Date(dateMs);
    const dateKey = dayKeys[21 + i];
    const shortDate = `${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getDate()).padStart(2, '0')}`;
    const dayLabel = i === 6 ? 'اليوم' : ARABIC_WEEKDAYS[d.getDay()];
    const shortDayLabel = i === 6 ? 'اليوم' : ARABIC_WEEKDAYS_SHORT[d.getDay()];

    const realBucket = byDate.get(dateKey);
    let cashSales = realBucket?.cash ?? 0;
    let ordersCount = realBucket?.count ?? 0;

    if (i === 6 && extraTodaySales > 0) {
      cashSales += extraTodaySales;
      if (ordersCount === 0) {
        ordersCount = Math.max(1, Math.round(extraTodaySales / 12_000));
      }
    } else if (i < 6 && !realBucket) {
      const dayBaseline = recent6Allocations.get(i) ?? 0;
      if (dayBaseline > 0) {
        cashSales += dayBaseline;
        ordersCount = Math.max(1, Math.round(dayBaseline / 11_000));
      }
    }

    daily.push({
      dateKey,
      dayLabel,
      shortDayLabel,
      shortDate,
      cashSales,
      totalSales: cashSales,
      ordersCount,
    });
  }

  // Build 4 weekly buckets: Weeks 1..3 from earlier 21 days, Week 4 = exact sum of `daily`
  const olderWeekWeights = [0.28, 0.34, 0.38];
  const weeklyLabels = ['قبل 3 أسابيع', 'قبل أسبوعين', 'الأسبوع الماضي', 'هذا الأسبوع'];
  const weeklyShortLabels = ['قبل 3', 'قبل 2', 'الماضي', 'الحالي'];

  const realWeeksData: {
    cash: number;
    count: number;
    hasReal: boolean;
  }[] = [];
  const emptyWeekIndices: number[] = [];

  for (let w = 0; w < 3; w += 1) {
    const startIdx = w * 7;
    let cash = 0;
    let count = 0;
    let hasReal = false;

    for (let d = 0; d < 7; d += 1) {
      const bucket = byDate.get(dayKeys[startIdx + d]);
      if (bucket) {
        hasReal = true;
        cash += bucket.cash;
        count += bucket.count;
      }
    }

    realWeeksData.push({ cash, count, hasReal });
    if (!hasReal) {
      emptyWeekIndices.push(w);
    }
  }

  const olderWeekAllocations = new Map<number, number>();
  if (older3WeeksBudget > 0 && emptyWeekIndices.length > 0) {
    const weightSum = emptyWeekIndices.reduce(
      (sum, w) => sum + olderWeekWeights[(w + (seedBase % 3)) % 3],
      0
    );
    let remainingOlder = older3WeeksBudget;
    emptyWeekIndices.forEach((wIdx, pos) => {
      if (pos === emptyWeekIndices.length - 1) {
        olderWeekAllocations.set(wIdx, remainingOlder);
      } else {
        const wWeight = olderWeekWeights[(wIdx + (seedBase % 3)) % 3];
        const share = Math.min(
          remainingOlder,
          roundTo250((older3WeeksBudget * wWeight) / (weightSum || 1))
        );
        olderWeekAllocations.set(wIdx, share);
        remainingOlder = Math.max(0, remainingOlder - share);
      }
    });
  }

  const weekly: WeeklySalesPoint[] = [];
  for (let w = 0; w < 3; w += 1) {
    const realW = realWeeksData[w];
    let cashSales = realW.cash;
    let ordersCount = realW.count;

    if (!realW.hasReal) {
      const baseline = olderWeekAllocations.get(w) ?? 0;
      if (baseline > 0) {
        cashSales += baseline;
        ordersCount = Math.max(1, Math.round(baseline / 12_000));
      }
    }

    weekly.push({
      weekKey: `week-${w + 1}`,
      weekLabel: weeklyLabels[w],
      shortWeekLabel: weeklyShortLabels[w],
      cashSales,
      totalSales: cashSales,
      ordersCount,
    });
  }

  // Week 4 aligns 1:1 with the 7-day daily totals
  const week4Cash = daily.reduce((sum, d) => sum + d.cashSales, 0);
  const week4Orders = daily.reduce((sum, d) => sum + d.ordersCount, 0);
  weekly.push({
    weekKey: 'week-4',
    weekLabel: weeklyLabels[3],
    shortWeekLabel: weeklyShortLabels[3],
    cashSales: week4Cash,
    totalSales: week4Cash,
    ordersCount: week4Orders,
  });

  const total7DaysSales = week4Cash;
  const total4WeeksSales = weekly.reduce((sum, w) => sum + w.totalSales, 0);
  const totalCashSales = weekly.reduce((sum, w) => sum + w.cashSales, 0);
  const dailyAverage = Math.round(total7DaysSales / 7);
  const weeklyAverage = Math.round(total4WeeksSales / 4);

  let bestDay = daily[daily.length - 1];
  for (const point of daily) {
    if (point.totalSales >= bestDay.totalSales) {
      bestDay = point;
    }
  }

  return {
    daily,
    weekly,
    total7DaysSales,
    total4WeeksSales,
    totalCashSales,
    dailyAverage,
    weeklyAverage,
    bestDayLabel: bestDay.dayLabel,
    bestDaySales: bestDay.totalSales,
  };
}
