import type { Order, OrderTrackingStep } from '../types/marketplace';
import { formatIQD } from './marketplace';
import { stripGpsCoordinatesFromAddress } from './merchantOrdersDisplay';

export type CourierHistoryTab = 'completed' | 'cancelled';

export interface CourierActiveStepItem {
  id: 'arriving_store' | 'picked_up' | 'delivered';
  label: string;
}

export const COURIER_ACTIVE_STEPS: readonly CourierActiveStepItem[] = [
  { id: 'arriving_store', label: 'في المتجر' },
  { id: 'picked_up', label: 'في الطريق' },
  { id: 'delivered', label: 'التسليم' },
] as const;

export interface CourierActiveOrderFlowState {
  /** 0 = heading to store, 1 = at store ready to pick up, 2 = on the way to customer */
  activeStepIndex: 0 | 1 | 2;
  stageBadge: string;
  nextStepAction: Extract<OrderTrackingStep, 'at_store' | 'on_the_way' | 'delivered'>;
  ctaLabel: string;
  ctaHelper: string;
  ctaTone: 'blue' | 'indigo' | 'emerald';
}

/**
 * Computes the single progressive primary CTA and mini stepper state for an active courier order.
 * Prevents accidental mis-taps by advancing one clear step at a time:
 *   1. Heading to store (`at_store`, arrival not yet confirmed) -> "أنا في المحل"
 *   2. At store (`at_store`, arrival confirmed) -> "تأكيد استلام الطلب (أنا في الطريق)"
 *   3. On the way (`on_the_way`) -> "وصلت للزبون · تأكيد التسليم (+أجرتك)"
 */
export function getCourierActiveOrderFlowState(
  status: OrderTrackingStep,
  hasConfirmedArrivalAtStore: boolean,
  courierShare: number
): CourierActiveOrderFlowState {
  if (status === 'on_the_way') {
    return {
      activeStepIndex: 2,
      stageBadge: 'المرحلة 3 من 3 · في الطريق إلى الزبون',
      nextStepAction: 'delivered',
      ctaLabel: `وصلت للزبون · تأكيد التسليم (+${formatIQD(courierShare)})`,
      ctaHelper: 'اضغط بعد تسليم الطلب واستلام المبلغ من الزبون',
      ctaTone: 'emerald',
    };
  }

  if (hasConfirmedArrivalAtStore) {
    return {
      activeStepIndex: 1,
      stageBadge: 'المرحلة 2 من 3 · داخل المتجر لاستلام الطلب',
      nextStepAction: 'on_the_way',
      ctaLabel: 'تأكيد استلام الطلب · أنا في الطريق',
      ctaHelper: 'اضغط فور استلامك الطلب من المتجر للانطلاق نحو الزبون',
      ctaTone: 'indigo',
    };
  }

  return {
    activeStepIndex: 0,
    stageBadge: 'المرحلة 1 من 3 · التوجه إلى المتجر',
    nextStepAction: 'at_store',
    ctaLabel: 'أنا في المحل',
    ctaHelper: 'اضغط عند وصولك إلى المتجر لإبلاغ الزبون',
    ctaTone: 'blue',
  };
}

/**
 * Masks the courier access code by default (`••••••••`) until explicitly revealed.
 */
export function maskCourierAccessCode(code: string, isRevealed: boolean): string {
  const clean = code.trim();
  if (!clean) return '••••••••';
  return isRevealed ? clean : '••••••••';
}

/**
 * Returns a clean, human-readable textual address without raw GPS coordinate numbers.
 */
export function formatCourierDisplayAddress(rawAddress: string | undefined | null): string {
  return stripGpsCoordinatesFromAddress(rawAddress);
}

/**
 * Builds a clean `tel:` href for direct calling from a phone string.
 */
export function buildCustomerTelHref(phone: string | undefined | null): string {
  if (!phone) return '';
  const trimmed = phone.trim();
  const hasPlus = trimmed.startsWith('+');
  const digits = trimmed.replace(/\D+/g, '');
  if (!digits) return '';
  return `tel:${hasPlus ? '+' : ''}${digits}`;
}

/**
 * Returns the localStorage key used to remember which cancelled order alerts
 * a specific courier has already acknowledged and dismissed.
 */
export function getCourierDismissedCancelledStorageKey(courierId: string): string {
  return `shomali_courier_dismissed_cancelled_${courierId}`;
}

/**
 * Safely loads dismissed cancelled order IDs for a courier from localStorage.
 */
export function loadDismissedCancelledOrderIds(courierId: string): string[] {
  if (typeof window === 'undefined' || !courierId) return [];
  try {
    const raw = window.localStorage.getItem(
      getCourierDismissedCancelledStorageKey(courierId)
    );
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return Array.from(
      new Set(parsed.filter((item): item is string => typeof item === 'string' && item.length > 0))
    );
  } catch {
    return [];
  }
}

/**
 * Safely persists dismissed cancelled order IDs for a courier to localStorage.
 */
export function saveDismissedCancelledOrderIds(
  courierId: string,
  orderIds: Iterable<string>
): void {
  if (typeof window === 'undefined' || !courierId) return;
  try {
    const uniqueIds = Array.from(new Set(orderIds)).filter(Boolean);
    window.localStorage.setItem(
      getCourierDismissedCancelledStorageKey(courierId),
      JSON.stringify(uniqueIds)
    );
  } catch {
    // Ignore storage quota or privacy-mode failures cleanly.
  }
}

/**
 * Returns ONLY cancelled orders that were actually assigned to this courier
 * (`order.courierId === courierId`) and have NOT yet been acknowledged/dismissed.
 * Keeps the top active area clean and free of permanently pinned or unrelated cancellations.
 */
export function getCourierAssignedCancelledAlerts(
  orders: readonly Order[],
  courierId: string,
  dismissedOrderIds: Iterable<string>
): Order[] {
  const dismissedSet = new Set(dismissedOrderIds);
  return orders
    .filter(
      (o) =>
        o.status === 'cancelled' &&
        o.courierId === courierId &&
        !dismissedSet.has(o.id)
    )
    .sort((a, b) => (b.cancelledAt ?? b.createdAt) - (a.cancelledAt ?? a.createdAt));
}

/**
 * Returns cancelled orders for the courier's bottom "سجل الطلبات السابقة" -> "ملغاة" sub-tab,
 * sorted newest-first and deduplicated by order ID.
 */
export function getCourierCancelledHistoryOrders(
  orders: readonly Order[],
  courierId: string
): Order[] {
  const seen = new Set<string>();
  return orders
    .filter((o) => {
      if (o.status !== 'cancelled') return false;
      if (o.courierId !== courierId && o.cancelledBy !== 'customer') return false;
      if (seen.has(o.id)) return false;
      seen.add(o.id);
      return true;
    })
    .sort((a, b) => (b.cancelledAt ?? b.createdAt) - (a.cancelledAt ?? a.createdAt));
}
