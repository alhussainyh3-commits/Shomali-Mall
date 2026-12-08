import type { AppState, Order, OrderTrackingStep } from '../types/marketplace';

/** Exact 3-minute customer cancellation window (180 seconds). */
export const CUSTOMER_CANCEL_WINDOW_SECONDS = 180;
export const CUSTOMER_CANCEL_WINDOW_MS = CUSTOMER_CANCEL_WINDOW_SECONDS * 1000;

export const CUSTOMER_CANCEL_REASONS = [
  'طلبت بالخطأ',
  'أريد تعديل المنتجات',
  'تغيير العنوان',
  'سبب آخر',
] as const;

export type CustomerCancelReasonOption = (typeof CUSTOMER_CANCEL_REASONS)[number];

export const COURIER_CANCEL_REASONS = [
  'الزبون لا يرد على الهاتف',
  'العنوان غير دقيق أو خارج النطاق',
  'المتجر مغلق أو الطلب غير متوفر',
  'طلب الزبون إلغاء الطلب عبر الهاتف',
] as const;

export interface OrderCancellationState {
  inEarlyStage: boolean;
  isOnTheWay: boolean;
  isPreparationStarted: boolean;
  canCancel: boolean;
  isWindowExpired: boolean;
  elapsedMs: number;
  remainingMs: number;
  remainingSeconds: number;
  formattedCountdown: string;
}

/**
 * Only early stages prior to courier departure or delivery allow direct customer cancellation.
 */
export function isOrderInCancellableStage(status: OrderTrackingStep): boolean {
  return status === 'pending_courier' || status === 'at_store';
}

/**
 * Formats seconds into zero-padded MM:SS (e.g. 179 -> "02:59", 0 -> "00:00").
 */
export function formatCancelCountdown(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

/**
 * Computes live cancellation eligibility and countdown from order.createdAt, status, and merchantConfirmed.
 * Customers may cancel only before preparation/pickup starts and never once status is 'on_the_way'.
 */
export function getOrderCancellationState(
  order: Pick<Order, 'createdAt' | 'status' | 'merchantConfirmed'>,
  nowMs: number = Date.now()
): OrderCancellationState {
  const isOnTheWay = order.status === 'on_the_way';
  const isPreparationStarted = Boolean(order.merchantConfirmed) && isOrderInCancellableStage(order.status);
  const inEarlyStage = isOrderInCancellableStage(order.status) && !isPreparationStarted;
  const elapsedMs = Math.max(0, nowMs - order.createdAt);
  const remainingMs = Math.max(0, CUSTOMER_CANCEL_WINDOW_MS - elapsedMs);
  const remainingSeconds =
    remainingMs > 0 ? Math.min(CUSTOMER_CANCEL_WINDOW_SECONDS, Math.ceil(remainingMs / 1000)) : 0;

  return {
    inEarlyStage,
    isOnTheWay,
    isPreparationStarted,
    canCancel: inEarlyStage && remainingMs > 0,
    isWindowExpired: inEarlyStage && remainingMs <= 0,
    elapsedMs,
    remainingMs,
    remainingSeconds,
    formattedCountdown: formatCancelCountdown(remainingSeconds),
  };
}

/**
 * Formats cancellation timestamp concisely for customer, merchant, and courier UIs.
 */
export function formatCancellationTime(timestamp?: number): string {
  if (!timestamp || !Number.isFinite(timestamp)) return '';
  try {
    return new Intl.DateTimeFormat('ar-IQ', {
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(timestamp));
  } catch {
    const d = new Date(timestamp);
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  }
}

/**
 * Pure immutable state transition for customer-initiated direct cancellation
 * before preparation/pickup starts and strictly never once 'on_the_way'.
 */
export function cancelCustomerOrderInState(
  state: AppState,
  orderId: string,
  reason?: string,
  nowMs: number = Date.now()
): { ok: boolean; state: AppState; order?: Order; error?: string } {
  const target = state.orders.find((o) => o.id === orderId);
  if (!target) {
    return { ok: false, state, error: 'الطلب غير موجود' };
  }
  if (target.status === 'cancelled') {
    return { ok: false, state, error: 'تم إلغاء الطلب مسبقاً' };
  }

  const cancelState = getOrderCancellationState(target, nowMs);
  if (cancelState.isOnTheWay) {
    return {
      ok: false,
      state,
      error: 'الطلب في الطريق مع المندوب ولا يمكن إلغاؤه مباشرة — يتم الإلغاء فقط عبر المندوب أو الإدارة',
    };
  }
  if (cancelState.isPreparationStarted) {
    return {
      ok: false,
      state,
      error: 'بدأ المتجر بتحضير الطلب — لا يمكن الإلغاء المباشر الآن، يرجى التواصل مع المندوب أو الإدارة',
    };
  }
  if (!cancelState.inEarlyStage) {
    return {
      ok: false,
      state,
      error: 'لا يمكن إلغاء الطلب بعد انطلاق المندوب أو تسليم الطلب',
    };
  }
  if (!cancelState.canCancel) {
    return {
      ok: false,
      state,
      error: 'انتهت مهلة الإلغاء المباشر، للمساعدة تواصل مع الدعم',
    };
  }

  const trimmedReason = reason?.trim() || undefined;
  const updatedOrder: Order = {
    ...target,
    status: 'cancelled',
    cancellationReason: trimmedReason,
    cancelledAt: nowMs,
    cancelledBy: 'customer',
  };

  return {
    ok: true,
    order: updatedOrder,
    state: {
      ...state,
      orders: state.orders.map((o) => (o.id === orderId ? updatedOrder : o)),
    },
  };
}

/**
 * Pure immutable state transition allowing the assigned courier to cancel an active order
 * (e.g. customer unreachable during delivery).
 */
export function cancelCourierOrderInState(
  state: AppState,
  orderId: string,
  courierId: string,
  reason: string,
  nowMs: number = Date.now()
): { ok: boolean; state: AppState; order?: Order; error?: string } {
  const target = state.orders.find((o) => o.id === orderId);
  if (!target) {
    return { ok: false, state, error: 'الطلب غير موجود' };
  }
  if (target.courierId !== courierId) {
    return { ok: false, state, error: 'هذا الطلب غير مسند إلى حسابك' };
  }
  if (target.status === 'delivered' || target.status === 'cancelled') {
    return { ok: false, state, error: 'لا يمكن إلغاء طلب مكتمل أو ملغى مسبقاً' };
  }
  const trimmedReason = reason.trim();
  if (trimmedReason.length < 3) {
    return { ok: false, state, error: 'يرجى تحديد أو كتابة سبب واضح لإلغاء الطلب' };
  }

  const updatedOrder: Order = {
    ...target,
    status: 'cancelled',
    cancellationReason: trimmedReason,
    cancelledAt: nowMs,
    cancelledBy: 'courier',
  };

  return {
    ok: true,
    order: updatedOrder,
    state: {
      ...state,
      orders: state.orders.map((o) => (o.id === orderId ? updatedOrder : o)),
    },
  };
}

/**
 * Selects recent cancelled orders that should be surfaced to a courier
 * (either previously assigned to them or cancelled directly by customer)
 * so couriers clearly see the cancellation badge and avoid picking up/delivering it.
 */
export function getCourierCancelledNoticeOrders(
  orders: Order[],
  courierId: string,
  limit: number = 5
): Order[] {
  return orders
    .filter(
      (o) =>
        o.status === 'cancelled' &&
        (o.courierId === courierId || o.cancelledBy === 'customer')
    )
    .sort((a, b) => (b.cancelledAt ?? b.createdAt) - (a.cancelledAt ?? a.createdAt))
    .slice(0, limit);
}
