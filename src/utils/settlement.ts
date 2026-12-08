import type {
  AppState,
  Order,
  SettlementCycle,
  SettlementRecord,
} from '../types/marketplace';
import { getBabilTimeParts, getTodayDateKey } from './marketplace';

export const SETTLEMENT_CYCLE_OPTIONS: readonly SettlementCycle[] = ['daily', 'weekly'] as const;

export const COURIER_SETTLEMENT_CYCLE: SettlementCycle = 'daily';

export const SETTLEMENT_CYCLE_LABELS: Record<SettlementCycle, string> = {
  daily: 'تصفية يومية',
  weekly: 'تصفية أسبوعية',
};

export const SETTLEMENT_CYCLE_SHORT_LABELS: Record<SettlementCycle, string> = {
  daily: 'يومي',
  weekly: 'أسبوعي',
};

export const SETTLEMENT_CYCLE_DESCRIPTIONS: Record<SettlementCycle, string> = {
  daily: 'تُصفّى الحسابات المستحقة نهاية كل يوم (كل 24 ساعة)',
  weekly: 'تُصفّى الحسابات المستحقة نهاية كل أسبوع (كل 7 أيام)',
};

export function normalizeSettlementCycle(value?: string | null): SettlementCycle {
  return value === 'daily' ? 'daily' : 'weekly';
}

export function normalizeCourierSettlementCycle(): SettlementCycle {
  return COURIER_SETTLEMENT_CYCLE;
}

export function getMerchantSettlementCheckboxLabel(cycle: SettlementCycle): string {
  const suffix = cycle === 'daily' ? 'يومياً' : 'اسبوعياً';
  return `اوافق على ان الدفع يكون كاش عند التوصيل، ويتم تصفية الحساب ${suffix}`;
}

export function updateMerchantSettlementCycleInState(
  state: AppState,
  merchantId: string,
  cycle: SettlementCycle
): AppState {
  const normalized = normalizeSettlementCycle(cycle);
  return {
    ...state,
    merchants: state.merchants.map((m) =>
      m.id === merchantId ? { ...m, settlementCycle: normalized } : m
    ),
  };
}

export const IQD_CASH_DENOMINATION_STEP = 250;

export interface CashQuickAmountOption {
  id: string;
  label: string;
  amount: number;
  subLabel?: string;
}

/**
 * Returns the largest cash-payable multiple (default 250 IQD) that does not exceed `balance`.
 */
export function computePayableCashMultiple(
  balance: number,
  step: number = IQD_CASH_DENOMINATION_STEP
): number {
  const safeBalance = Math.max(0, Math.round(Number(balance) || 0));
  const safeStep = Math.max(1, Math.round(step));
  return Math.floor(safeBalance / safeStep) * safeStep;
}

/**
 * Generates clean, deduplicated quick-select cash settlement amounts for a given IQD balance.
 */
export function buildCashQuickAmounts(balance: number): CashQuickAmountOption[] {
  const safeBalance = Math.max(0, Math.round(Number(balance) || 0));
  if (safeBalance <= 0) return [];

  const options: CashQuickAmountOption[] = [];
  const seen = new Set<number>();

  const payable250 = computePayableCashMultiple(safeBalance, IQD_CASH_DENOMINATION_STEP);
  if (payable250 > 0 && payable250 < safeBalance) {
    options.push({
      id: 'payable-250',
      label: 'تصفية القابل للصرف',
      amount: payable250,
      subLabel: 'مضاعفات 250 د.ع',
    });
    seen.add(payable250);
  }

  options.push({
    id: 'full-balance',
    label: 'كامل الرصيد',
    amount: safeBalance,
  });
  seen.add(safeBalance);

  const denominations = [50000, 25000, 10000, 5000, 1000];
  let addedDenoms = 0;
  for (const denom of denominations) {
    if (addedDenoms >= 3) break;
    if (denom < safeBalance && !seen.has(denom)) {
      options.push({
        id: `denom-${denom}`,
        label: `${denom.toLocaleString('en-US')} د.ع`,
        amount: denom,
      });
      seen.add(denom);
      addedDenoms += 1;
    }
  }

  return options;
}

export function settleMerchantAccountInState(
  state: AppState,
  merchantId: string,
  cycleOverride?: SettlementCycle,
  nowMs: number = Date.now(),
  settledAmountOverride?: number
): {
  ok: boolean;
  error?: string;
  state: AppState;
  record?: SettlementRecord;
  remainingBalance?: number;
} {
  const merchant = state.merchants.find((m) => m.id === merchantId);
  if (!merchant) {
    return { ok: false, error: 'تعذر العثور على حساب التاجر', state };
  }
  const currentBalance = Math.max(0, Math.round(merchant.walletBalance));
  if (currentBalance <= 0) {
    return { ok: false, error: 'رصيد هذا المتجر مصفّى بالكامل حالياً (0 د.ع)', state };
  }

  let amount = currentBalance;
  if (settledAmountOverride !== undefined) {
    if (!Number.isFinite(settledAmountOverride)) {
      return { ok: false, error: 'يرجى إدخال مبلغ نقدي صحيح بالدنانير', state };
    }
    const parsed = Math.round(settledAmountOverride);
    if (parsed <= 0) {
      return { ok: false, error: 'يجب أن يكون المبلغ المسلّم أكبر من 0 د.ع', state };
    }
    if (parsed > currentBalance) {
      return {
        ok: false,
        error: `المبلغ المدخل (${parsed.toLocaleString('en-US')} د.ع) أكبر من الرصيد المستحق حالياً (${currentBalance.toLocaleString('en-US')} د.ع)`,
        state,
      };
    }
    amount = parsed;
  }

  const remainingBalance = Math.max(0, currentBalance - amount);
  const cycle = normalizeSettlementCycle(cycleOverride ?? merchant.settlementCycle);
  const record: SettlementRecord = {
    id: `settle-m-${merchantId}-${nowMs}`,
    accountType: 'merchant',
    accountId: merchant.id,
    accountName: merchant.storeName,
    cycle,
    amount,
    remainingBalance,
    settledAt: nowMs,
    dateKey: getTodayDateKey(nowMs),
  };

  const nextState: AppState = {
    ...state,
    merchants: state.merchants.map((m) =>
      m.id === merchantId
        ? {
            ...m,
            walletBalance: remainingBalance,
            settlementCycle: cycle,
            lastSettledAt: nowMs,
          }
        : m
    ),
    settlementHistory: [record, ...(state.settlementHistory ?? [])],
  };

  return { ok: true, state: nextState, record, remainingBalance };
}

export function settleCourierAccountInState(
  state: AppState,
  courierId: string,
  nowMs: number = Date.now(),
  settledAmountOverride?: number
): {
  ok: boolean;
  error?: string;
  state: AppState;
  record?: SettlementRecord;
  remainingBalance?: number;
} {
  const courier = state.couriers.find((c) => c.id === courierId);
  if (!courier) {
    return { ok: false, error: 'تعذر العثور على حساب المندوب', state };
  }
  const walletAmount = Math.max(0, Math.round(courier.walletBalance));
  const cashCollectedAmount = Math.max(0, Math.round(courier.collectedCashTotal ?? 0));
  const deliveryWagesDeducted = Math.min(
    cashCollectedAmount,
    Math.max(0, Math.round(courier.deliveryWagesTaken ?? 0))
  );
  const adminHandoverDue = Math.max(
    0,
    Math.round(
      courier.cashDueToAdmin ?? Math.max(0, cashCollectedAmount - deliveryWagesDeducted)
    )
  );

  if (walletAmount <= 0 && adminHandoverDue <= 0) {
    return { ok: false, error: 'رصيد هذا المندوب مصفّى بالكامل حالياً (0 د.ع)', state };
  }

  const settlingAdminHandover = adminHandoverDue > 0;
  const settleableBalance = settlingAdminHandover ? adminHandoverDue : walletAmount;

  let paidAmount = settleableBalance;
  if (settledAmountOverride !== undefined) {
    if (!Number.isFinite(settledAmountOverride)) {
      return { ok: false, error: 'يرجى إدخال مبلغ نقدي صحيح بالدنانير', state };
    }
    const parsed = Math.round(settledAmountOverride);
    if (parsed <= 0) {
      return { ok: false, error: 'يجب أن يكون المبلغ المسلّم أكبر من 0 د.ع', state };
    }
    if (parsed > settleableBalance) {
      return {
        ok: false,
        error: `المبلغ المدخل (${parsed.toLocaleString('en-US')} د.ع) أكبر من الرصيد المستحق حالياً (${settleableBalance.toLocaleString('en-US')} د.ع)`,
        state,
      };
    }
    paidAmount = parsed;
  }

  const remainingBalance = Math.max(0, settleableBalance - paidAmount);
  const isFullSettlement = remainingBalance === 0;
  const cycle: SettlementCycle = COURIER_SETTLEMENT_CYCLE;

  const recordAmount =
    settledAmountOverride === undefined
      ? walletAmount > 0
        ? walletAmount
        : adminHandoverDue
      : paidAmount;

  const record: SettlementRecord = {
    id: `settle-c-${courierId}-${nowMs}`,
    accountType: 'courier',
    accountId: courier.id,
    accountName: courier.name,
    cycle,
    amount: recordAmount,
    remainingBalance,
    cashCollectedAmount,
    deliveryWagesDeducted,
    adminHandoverAmount: settlingAdminHandover ? paidAmount : 0,
    settledAt: nowMs,
    dateKey: getTodayDateKey(nowMs),
  };

  const nextState: AppState = {
    ...state,
    orders:
      isFullSettlement && settlingAdminHandover
        ? state.orders.map((o) =>
            o.courierId === courierId && o.status === 'delivered' && o.paymentMethod === 'cash'
              ? { ...o, courierAdminSettled: true }
              : o
          )
        : state.orders,
    couriers: state.couriers.map((c) => {
      if (c.id !== courierId) return c;
      if (settlingAdminHandover) {
        if (isFullSettlement) {
          return {
            ...c,
            walletBalance: 0,
            collectedCashTotal: 0,
            deliveryWagesTaken: 0,
            cashDueToAdmin: 0,
            settlementCycle: cycle,
            lastSettledAt: nowMs,
          };
        }
        return {
          ...c,
          collectedCashTotal: remainingBalance + deliveryWagesDeducted,
          cashDueToAdmin: remainingBalance,
          settlementCycle: cycle,
          lastSettledAt: nowMs,
        };
      }
      return {
        ...c,
        walletBalance: remainingBalance,
        deliveryWagesTaken: Math.max(0, deliveryWagesDeducted - paidAmount),
        collectedCashTotal: Math.max(0, cashCollectedAmount - paidAmount),
        settlementCycle: cycle,
        lastSettledAt: nowMs,
      };
    }),
    settlementHistory: [record, ...(state.settlementHistory ?? [])],
  };

  return { ok: true, state: nextState, record, remainingBalance };
}

export function filterAccountsBySettlementCycle<
  T extends { settlementCycle?: SettlementCycle },
>(accounts: T[], filter: 'all' | SettlementCycle): T[] {
  if (filter === 'all') return accounts;
  return accounts.filter((acc) => normalizeSettlementCycle(acc.settlementCycle) === filter);
}

export function computeMerchantDailyWeeklyTotals(
  orders: Order[],
  merchantId: string,
  nowMs: number = Date.now()
): {
  dailyTotal: number;
  weeklyTotal: number;
  dailyOrdersCount: number;
  weeklyOrdersCount: number;
} {
  if (!merchantId) {
    return { dailyTotal: 0, weeklyTotal: 0, dailyOrdersCount: 0, weeklyOrdersCount: 0 };
  }

  const todayKey = getTodayDateKey(nowMs);
  const weekStartKey = getTodayDateKey(nowMs - 6 * 86400000);

  let dailyTotal = 0;
  let weeklyTotal = 0;
  let dailyOrdersCount = 0;
  let weeklyOrdersCount = 0;

  for (const order of orders) {
    if (order.merchantId !== merchantId || order.status === 'cancelled') continue;
    const subtotal = Math.round(order.subtotal);
    if (order.dateKey === todayKey) {
      dailyTotal += subtotal;
      dailyOrdersCount += 1;
    }
    if (order.dateKey >= weekStartKey && order.dateKey <= todayKey) {
      weeklyTotal += subtotal;
      weeklyOrdersCount += 1;
    }
  }

  return { dailyTotal, weeklyTotal, dailyOrdersCount, weeklyOrdersCount };
}

export function formatSettlementTimestampArabic(ts: number): string {
  try {
    const datePart = getTodayDateKey(ts);
    const { hours: hNum, minutes: mNum } = getBabilTimeParts(new Date(ts));
    const hours = String(hNum).padStart(2, '0');
    const mins = String(mNum).padStart(2, '0');
    return `${datePart} · ${hours}:${mins}`;
  } catch {
    return '';
  }
}

function normalizeArabicSearchText(input: string): string {
  return input
    .trim()
    .toLowerCase()
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/\s+/g, ' ');
}

/**
 * Returns the actual delivered cash IQD amount represented by a settlement history record.
 */
export function getSettlementRecordCashAmount(record: SettlementRecord): number {
  if (
    record.accountType === 'courier' &&
    record.adminHandoverAmount !== undefined &&
    record.adminHandoverAmount > 0
  ) {
    return Math.max(0, Math.round(record.adminHandoverAmount));
  }
  return Math.max(0, Math.round(record.amount || 0));
}

/**
 * Strictly separates settlement history records by account type ('merchant' or 'courier')
 * and applies an optional Arabic-friendly quick search by account name.
 */
export function filterSettlementHistoryByAccountType(
  records: SettlementRecord[],
  accountType: 'merchant' | 'courier',
  searchQuery: string = ''
): SettlementRecord[] {
  const normalizedQuery = normalizeArabicSearchText(searchQuery);
  return records.filter((rec) => {
    if (rec.accountType !== accountType) return false;
    if (!normalizedQuery) return true;
    const hay = normalizeArabicSearchText(rec.accountName || '');
    return hay.includes(normalizedQuery);
  });
}

export interface SettlementHistorySummaryByType {
  merchantCount: number;
  merchantTotalSettled: number;
  courierCount: number;
  courierTotalSettled: number;
}

/**
 * Computes separate record counts and total settled cash amounts for merchants and couriers.
 */
export function summarizeSettlementHistoryByType(
  records: SettlementRecord[]
): SettlementHistorySummaryByType {
  let merchantCount = 0;
  let merchantTotalSettled = 0;
  let courierCount = 0;
  let courierTotalSettled = 0;

  for (const rec of records) {
    const cash = getSettlementRecordCashAmount(rec);
    if (rec.accountType === 'courier') {
      courierCount += 1;
      courierTotalSettled += cash;
    } else {
      merchantCount += 1;
      merchantTotalSettled += cash;
    }
  }

  return {
    merchantCount,
    merchantTotalSettled,
    courierCount,
    courierTotalSettled,
  };
}

