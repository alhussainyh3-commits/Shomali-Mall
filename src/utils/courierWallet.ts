import type {
  AppState,
  CourierWithdrawalRequest,
  Order,
  SettlementRecord,
  WithdrawalPayoutMethod,
  WithdrawalRequestStatus,
} from '../types/marketplace';
import { getTodayDateKey } from './marketplace';
import { COURIER_SETTLEMENT_CYCLE } from './settlement';

export const WITHDRAWAL_METHOD_LABELS: Record<WithdrawalPayoutMethod, string> = {
  cash_office: 'استلام نقدي من مكتب الإدارة',
};

export const WITHDRAWAL_STATUS_LABELS: Record<WithdrawalRequestStatus, string> = {
  pending: 'قيد المراجعة',
  approved: 'تم الصرف',
  rejected: 'مرفوض',
};

export interface CourierDailyCommissionRow {
  dateKey: string;
  deliveriesCount: number;
  commissionTotal: number;
}

export interface CourierWalletSummary {
  dailyCommissions: number;
  dailyDeliveriesCount: number;
  receivedPayments: number;
  receivedCount: number;
  remainingBalance: number;
  pendingWithdrawalAmount: number;
  availableToWithdraw: number;
  dailyBreakdown: CourierDailyCommissionRow[];
}

export interface OrderCourierCashBreakdown {
  isCashCollected: boolean;
  collectedFromCustomer: number;
  deliveryWagesTaken: number;
  remainingDueToAdmin: number;
}

export interface CourierCashAccountsSummary {
  collectedCashTotal: number;
  deliveryWagesTaken: number;
  cashDueToAdmin: number;
  unsettledCashOrdersCount: number;
  settledCashOrdersCount: number;
}

export function computeOrderCourierCashBreakdown(
  order: Pick<Order, 'total' | 'courierShare' | 'paymentMethod'>
): OrderCourierCashBreakdown {
  const collectedFromCustomer = Math.max(0, Math.round(order.total));
  const deliveryWagesTaken = Math.min(
    collectedFromCustomer,
    Math.max(0, Math.round(order.courierShare))
  );
  const remainingDueToAdmin = Math.max(0, collectedFromCustomer - deliveryWagesTaken);
  return {
    isCashCollected: true,
    collectedFromCustomer,
    deliveryWagesTaken,
    remainingDueToAdmin,
  };
}

export function computeCourierCashAccountsSummary(
  state: Pick<AppState, 'couriers' | 'orders'>,
  courierId: string
): CourierCashAccountsSummary {
  const courier = state.couriers.find((c) => c.id === courierId);
  let unsettledOrdersCollected = 0;
  let unsettledOrdersWages = 0;
  let unsettledCashOrdersCount = 0;
  let settledCashOrdersCount = 0;

  for (const order of state.orders) {
    if (order.courierId !== courierId || order.status !== 'delivered') continue;
    if (order.courierAdminSettled) {
      settledCashOrdersCount += 1;
    } else {
      unsettledCashOrdersCount += 1;
      const breakdown = computeOrderCourierCashBreakdown(order);
      unsettledOrdersCollected += breakdown.collectedFromCustomer;
      unsettledOrdersWages += breakdown.deliveryWagesTaken;
    }
  }

  const hasExplicitFields =
    typeof courier?.collectedCashTotal === 'number' ||
    typeof courier?.deliveryWagesTaken === 'number' ||
    typeof courier?.cashDueToAdmin === 'number';

  if (hasExplicitFields && courier) {
    const collectedCashTotal = Math.max(0, Math.round(courier.collectedCashTotal ?? 0));
    const deliveryWagesTaken = Math.min(
      collectedCashTotal,
      Math.max(0, Math.round(courier.deliveryWagesTaken ?? 0))
    );
    const cashDueToAdmin = Math.max(
      0,
      Math.round(courier.cashDueToAdmin ?? Math.max(0, collectedCashTotal - deliveryWagesTaken))
    );
    return {
      collectedCashTotal,
      deliveryWagesTaken,
      cashDueToAdmin,
      unsettledCashOrdersCount,
      settledCashOrdersCount,
    };
  }

  return {
    collectedCashTotal: unsettledOrdersCollected,
    deliveryWagesTaken: unsettledOrdersWages,
    cashDueToAdmin: Math.max(0, unsettledOrdersCollected - unsettledOrdersWages),
    unsettledCashOrdersCount,
    settledCashOrdersCount,
  };
}

export function getPendingWithdrawalAmount(
  requests: CourierWithdrawalRequest[] | undefined,
  courierId: string
): number {
  if (!requests || !courierId) return 0;
  return requests
    .filter((r) => r.courierId === courierId && r.status === 'pending')
    .reduce((sum, r) => sum + Math.max(0, Math.round(r.amount)), 0);
}

export function computeCourierWalletSummary(
  state: Pick<AppState, 'orders' | 'couriers' | 'settlementHistory' | 'courierWithdrawalRequests'>,
  courierId: string,
  nowMs: number = Date.now()
): CourierWalletSummary {
  const courier = state.couriers.find((c) => c.id === courierId);
  const remainingBalance = Math.max(0, Math.round(courier?.walletBalance ?? 0));
  const todayKey = getTodayDateKey(nowMs);

  let dailyCommissions = 0;
  let dailyDeliveriesCount = 0;
  const byDay = new Map<string, CourierDailyCommissionRow>();

  for (const order of state.orders) {
    if (order.courierId !== courierId || order.status !== 'delivered') continue;
    const share = Math.max(0, Math.round(order.courierShare));
    if (order.dateKey === todayKey) {
      dailyCommissions += share;
      dailyDeliveriesCount += 1;
    }
    const existing = byDay.get(order.dateKey);
    if (existing) {
      existing.deliveriesCount += 1;
      existing.commissionTotal += share;
    } else {
      byDay.set(order.dateKey, {
        dateKey: order.dateKey,
        deliveriesCount: 1,
        commissionTotal: share,
      });
    }
  }

  const dailyBreakdown = Array.from(byDay.values()).sort((a, b) =>
    b.dateKey.localeCompare(a.dateKey)
  );

  const receivedRecords = (state.settlementHistory ?? []).filter(
    (s) => s.accountType === 'courier' && s.accountId === courierId
  );
  const receivedPayments = receivedRecords.reduce(
    (sum, rec) => sum + Math.max(0, Math.round(rec.amount)),
    0
  );

  const pendingWithdrawalAmount = getPendingWithdrawalAmount(
    state.courierWithdrawalRequests,
    courierId
  );
  const availableToWithdraw = Math.max(0, remainingBalance - pendingWithdrawalAmount);

  return {
    dailyCommissions,
    dailyDeliveriesCount,
    receivedPayments,
    receivedCount: receivedRecords.length,
    remainingBalance,
    pendingWithdrawalAmount,
    availableToWithdraw,
    dailyBreakdown,
  };
}

export function validateCourierWithdrawalInput(params: {
  amount: number;
  availableBalance: number;
  method: WithdrawalPayoutMethod;
  destinationNote?: string;
}): { ok: boolean; error?: string; normalizedAmount?: number } {
  const normalizedAmount = Math.round(Number(params.amount));
  if (!Number.isFinite(normalizedAmount) || normalizedAmount <= 0) {
    return {
      ok: false,
      error: 'يرجى إدخال مبلغ سحب صحيح أكبر من صفر.',
    };
  }

  if (params.availableBalance <= 0) {
    return {
      ok: false,
      error: 'لا يوجد رصيد متاح للسحب حالياً.',
    };
  }

  if (normalizedAmount > params.availableBalance) {
    return {
      ok: false,
      error: `المبلغ المطلوب يتجاوز الرصيد المتاح للسحب (${params.availableBalance.toLocaleString('en-US')} د.ع).`,
    };
  }

  return { ok: true, normalizedAmount };
}

export function createCourierWithdrawalRequestInState(
  state: AppState,
  params: {
    courierId: string;
    amount: number;
    method: WithdrawalPayoutMethod;
    destinationNote?: string;
  },
  nowMs: number = Date.now()
): {
  ok: boolean;
  error?: string;
  state: AppState;
  request?: CourierWithdrawalRequest;
} {
  const courier = state.couriers.find((c) => c.id === params.courierId);
  if (!courier) {
    return { ok: false, error: 'تعذر العثور على حساب المندوب.', state };
  }

  const pendingAmount = getPendingWithdrawalAmount(
    state.courierWithdrawalRequests,
    courier.id
  );
  const availableBalance = Math.max(0, Math.round(courier.walletBalance) - pendingAmount);

  const check = validateCourierWithdrawalInput({
    amount: params.amount,
    availableBalance,
    method: params.method,
    destinationNote: params.destinationNote,
  });

  if (!check.ok || !check.normalizedAmount) {
    return { ok: false, error: check.error, state };
  }

  const note = params.destinationNote?.trim();
  const request: CourierWithdrawalRequest = {
    id: `wdr-${courier.id}-${nowMs}`,
    courierId: courier.id,
    courierName: courier.name,
    courierPhone: courier.phone,
    amount: check.normalizedAmount,
    method: params.method,
    ...(note ? { destinationNote: note } : {}),
    status: 'pending',
    requestedAt: nowMs,
    dateKey: getTodayDateKey(nowMs),
  };

  return {
    ok: true,
    request,
    state: {
      ...state,
      courierWithdrawalRequests: [request, ...(state.courierWithdrawalRequests ?? [])],
    },
  };
}

export function processCourierWithdrawalRequestInState(
  state: AppState,
  requestId: string,
  decision: 'approved' | 'rejected',
  nowMs: number = Date.now()
): {
  ok: boolean;
  error?: string;
  state: AppState;
  request?: CourierWithdrawalRequest;
  settlementRecord?: SettlementRecord;
} {
  const req = (state.courierWithdrawalRequests ?? []).find((r) => r.id === requestId);
  if (!req) {
    return { ok: false, error: 'تعذر العثور على طلب السحب.', state };
  }
  if (req.status !== 'pending') {
    return { ok: false, error: 'تمت معالجة طلب السحب هذا مسبقاً.', state };
  }

  if (decision === 'rejected') {
    const updatedReq: CourierWithdrawalRequest = {
      ...req,
      status: 'rejected',
      processedAt: nowMs,
    };
    return {
      ok: true,
      request: updatedReq,
      state: {
        ...state,
        courierWithdrawalRequests: (state.courierWithdrawalRequests ?? []).map((r) =>
          r.id === requestId ? updatedReq : r
        ),
      },
    };
  }

  const courier = state.couriers.find((c) => c.id === req.courierId);
  if (!courier) {
    return { ok: false, error: 'تعذر العثور على حساب المندوب.', state };
  }
  const currentBalance = Math.max(0, Math.round(courier.walletBalance));
  if (currentBalance < req.amount) {
    return {
      ok: false,
      error: 'الرصيد المتبقي للمندوب غير كافٍ لصرف هذا الطلب.',
      state,
    };
  }

  const updatedReq: CourierWithdrawalRequest = {
    ...req,
    status: 'approved',
    processedAt: nowMs,
  };

  const settlementRecord: SettlementRecord = {
    id: `settle-w-${req.id}-${nowMs}`,
    accountType: 'courier',
    accountId: courier.id,
    accountName: courier.name,
    cycle: COURIER_SETTLEMENT_CYCLE,
    amount: req.amount,
    settledAt: nowMs,
    dateKey: getTodayDateKey(nowMs),
  };

  return {
    ok: true,
    request: updatedReq,
    settlementRecord,
    state: {
      ...state,
      couriers: state.couriers.map((c) =>
        c.id === courier.id
          ? {
              ...c,
              walletBalance: Math.max(0, currentBalance - req.amount),
              settlementCycle: COURIER_SETTLEMENT_CYCLE,
              lastSettledAt: nowMs,
            }
          : c
      ),
      courierWithdrawalRequests: (state.courierWithdrawalRequests ?? []).map((r) =>
        r.id === requestId ? updatedReq : r
      ),
      settlementHistory: [settlementRecord, ...(state.settlementHistory ?? [])],
    },
  };
}

export function getCourierRecentDeliveredOrders(
  orders: Order[],
  courierId: string
): Order[] {
  return orders
    .filter((o) => o.courierId === courierId && o.status === 'delivered')
    .sort((a, b) => b.createdAt - a.createdAt);
}
