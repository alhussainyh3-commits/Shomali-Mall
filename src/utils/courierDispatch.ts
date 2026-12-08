import type { Courier, Merchant, Order } from '../types/marketplace';
import { getCourierStatus } from './courierAuth';
import { computeCourierCashAccountsSummary } from './courierWallet';
import { getCourierSettlementBlockStatus } from './deliveryPricing';
import { calculateDistanceKm, toMapPinCoordinates } from './geolocation';
import { isCustomQuoteOrder, isPrescriptionReadyForCourier } from './prescriptionOrder';
import type { LatLngTuple } from './tracking';

const DEFAULT_COURIER_DEBT_LIMIT_IQD = 150_000;

/** 60-second response window before a busy-mode targeted offer escalates to the next nearest courier */
export const COURIER_TARGETED_OFFER_TIMEOUT_MS = 60_000;

/** Friendly conflict message shown when another courier claims the order a split-second earlier */
export const ORDER_ALREADY_CLAIMED_MESSAGE = 'سبقك مندوب آخر بقبول هذا الطلب';

/** Prominent badge shown on targeted nearest-courier offers when all couriers are busy */
export const TARGETED_NEAREST_BADGE_LABEL = 'طلب موجّه لك — الأقرب للمتجر';

export type CourierDispatchAvailabilityState = 'free' | 'busy' | 'ineligible';

export interface CourierDispatchProfile {
  courier: Courier;
  status: CourierDispatchAvailabilityState;
  activeOrdersCount: number;
  isDebtBlocked: boolean;
}

export interface RankedBusyCourierCandidate {
  courier: Courier;
  activeOrdersCount: number;
  distanceKm: number;
  hasLiveGps: boolean;
}

export interface OrderDispatchDecision {
  orderId: string;
  mode: 'not_dispatchable' | 'no_eligible_couriers' | 'free_broadcast' | 'busy_nearest_targeted';
  /** All courier IDs allowed to see this pending order right now */
  visibleToCourierIds: string[];
  /** In busy_nearest_targeted mode, the single closest active candidate courier */
  targetedCourierId: string | null;
  /** Distance from targeted courier to the store in km (busy mode) */
  targetedDistanceKm?: number;
  /** Seconds remaining (1..60) before auto-escalating to the next closest busy courier */
  offerRemainingSeconds?: number;
  /** All non-rejected busy candidates ordered closest-to-store first */
  rankedBusyCandidates: RankedBusyCourierCandidate[];
  /** Count of currently free eligible couriers */
  freeCouriersCount: number;
}

export interface CourierDispatchedOrderItem {
  order: Order;
  dispatchMode: 'free_broadcast' | 'busy_nearest_targeted';
  isTargetedNearest: boolean;
  distanceToStoreKm?: number;
  offerRemainingSeconds?: number;
}

export interface CourierVisibleDispatchResult {
  courierState: CourierDispatchAvailabilityState;
  activeOrdersCount: number;
  freeCouriersCount: number;
  busyCouriersCount: number;
  items: CourierDispatchedOrderItem[];
}

export function isOrderActiveForCourier(order: Pick<Order, 'courierId' | 'status'>, courierId: string): boolean {
  return (
    order.courierId === courierId &&
    (order.status === 'at_store' || order.status === 'on_the_way')
  );
}

export function isOrderPendingForDispatch(order: Order): boolean {
  if (order.status !== 'pending_courier') return false;
  if (order.courierId) return false;
  if (isCustomQuoteOrder(order) && !isPrescriptionReadyForCourier(order)) return false;
  return true;
}

/**
 * Classifies a courier into:
 * - `'free'` (متفرغ): approved, online ("متاح الآن"), unblocked, below 150,000 IQD debt limit, 0 active deliveries
 * - `'busy'` (مشغول): approved, online ("متاح الآن"), unblocked, below 150,000 IQD debt limit, >=1 active deliveries
 * - `'ineligible'`: offline, unapproved, blocked, or at/above settlement debt ceiling
 */
export function getCourierDispatchProfile(
  courier: Courier,
  allOrders: readonly Order[],
  debtLimitIqd: number = DEFAULT_COURIER_DEBT_LIMIT_IQD
): CourierDispatchProfile {
  const activeOrdersCount = allOrders.filter((o) => isOrderActiveForCourier(o, courier.id)).length;

  const isApproved = getCourierStatus(courier) === 'approved';
  const isOnline = courier.isAvailable !== false;
  if (!isApproved || !isOnline || courier.isBlocked) {
    return {
      courier,
      status: 'ineligible',
      activeOrdersCount,
      isDebtBlocked: false,
    };
  }

  const cashAccounts = computeCourierCashAccountsSummary(
    { orders: allOrders as Order[], couriers: [courier] },
    courier.id
  );
  const debtStatus = getCourierSettlementBlockStatus(
    {
      ...courier,
      cashDueToAdmin: Math.max(courier.cashDueToAdmin ?? 0, cashAccounts.cashDueToAdmin),
    },
    debtLimitIqd
  );

  if (debtStatus.isBlockedByDebtLimit) {
    return {
      courier,
      status: 'ineligible',
      activeOrdersCount,
      isDebtBlocked: true,
    };
  }

  return {
    courier,
    status: activeOrdersCount === 0 ? 'free' : 'busy',
    activeOrdersCount,
    isDebtBlocked: false,
  };
}

function resolveStoreCoordsTuple(
  order: Pick<Order, 'merchantId' | 'merchantName'>,
  merchants: readonly Merchant[]
): LatLngTuple {
  const merchant = merchants.find((m) => m.id === order.merchantId);
  return toMapPinCoordinates(
    merchant?.coords,
    merchant?.address || order.merchantName
  );
}

function resolveCourierDistanceToStoreKm(
  courier: Courier,
  storePoint: LatLngTuple
): { distanceKm: number; hasLiveGps: boolean } {
  const coords = courier.currentCoords;
  if (coords && Number.isFinite(coords.lat) && Number.isFinite(coords.lng)) {
    return {
      distanceKm: calculateDistanceKm([coords.lat, coords.lng], storePoint),
      hasLiveGps: true,
    };
  }
  const fallbackPoint = toMapPinCoordinates(
    undefined,
    courier.zone || courier.residenceAddress || ''
  );
  return {
    distanceKm: calculateDistanceKm(fallbackPoint, storePoint),
    hasLiveGps: false,
  };
}

/**
 * Evaluates smart Realtime dispatch for a single pending order:
 * - Case 1 (Free couriers exist): Broadcast exclusively to all FREE couriers (hidden from busy couriers).
 * - Case 2 (All eligible online couriers are busy): Rank busy couriers by GPS distance to the store,
 *   skip explicitly rejected couriers, and target ONLY the closest courier for a 60-second window.
 *   If rejected or 60 seconds elapse, automatically escalates to the next closest courier.
 */
export function evaluateOrderDispatch(params: {
  order: Order;
  couriers: readonly Courier[];
  orders: readonly Order[];
  merchants: readonly Merchant[];
  debtLimitIqd?: number;
  nowMs?: number;
}): OrderDispatchDecision {
  const {
    order,
    couriers,
    orders,
    merchants,
    debtLimitIqd = DEFAULT_COURIER_DEBT_LIMIT_IQD,
    nowMs = Date.now(),
  } = params;

  if (!isOrderPendingForDispatch(order)) {
    return {
      orderId: order.id,
      mode: 'not_dispatchable',
      visibleToCourierIds: [],
      targetedCourierId: null,
      rankedBusyCandidates: [],
      freeCouriersCount: 0,
    };
  }

  const profiles = couriers
    .filter((c) => !order.buyerCourierId || c.id !== order.buyerCourierId)
    .map((c) => getCourierDispatchProfile(c, orders, debtLimitIqd));

  const freeProfiles = profiles.filter((p) => p.status === 'free');
  const busyProfiles = profiles.filter((p) => p.status === 'busy');

  // CASE 1: One or more FREE couriers are online -> broadcast ONLY to free couriers
  if (freeProfiles.length > 0) {
    return {
      orderId: order.id,
      mode: 'free_broadcast',
      visibleToCourierIds: freeProfiles.map((p) => p.courier.id),
      targetedCourierId: null,
      rankedBusyCandidates: [],
      freeCouriersCount: freeProfiles.length,
    };
  }

  // No online eligible couriers at all
  if (busyProfiles.length === 0) {
    return {
      orderId: order.id,
      mode: 'no_eligible_couriers',
      visibleToCourierIds: [],
      targetedCourierId: null,
      rankedBusyCandidates: [],
      freeCouriersCount: 0,
    };
  }

  // CASE 2: All eligible online couriers are BUSY -> route to closest non-rejected courier
  const storePoint = resolveStoreCoordsTuple(order, merchants);
  const rejectedSet = new Set(order.rejectedCourierIds ?? []);

  const rankedBusyCandidates: RankedBusyCourierCandidate[] = busyProfiles
    .filter((p) => !rejectedSet.has(p.courier.id))
    .map((p) => {
      const { distanceKm, hasLiveGps } = resolveCourierDistanceToStoreKm(p.courier, storePoint);
      return {
        courier: p.courier,
        activeOrdersCount: p.activeOrdersCount,
        distanceKm,
        hasLiveGps,
      };
    })
    .sort((a, b) => {
      const distDiff = a.distanceKm - b.distanceKm;
      if (Math.abs(distDiff) > 0.001) return distDiff;
      if (a.hasLiveGps !== b.hasLiveGps) return a.hasLiveGps ? -1 : 1;
      if (a.activeOrdersCount !== b.activeOrdersCount) {
        return a.activeOrdersCount - b.activeOrdersCount;
      }
      return a.courier.id.localeCompare(b.courier.id);
    });

  if (rankedBusyCandidates.length === 0) {
    return {
      orderId: order.id,
      mode: 'no_eligible_couriers',
      visibleToCourierIds: [],
      targetedCourierId: null,
      rankedBusyCandidates: [],
      freeCouriersCount: 0,
    };
  }

  const offerStartMs =
    typeof order.dispatchOfferStartedAt === 'number' && Number.isFinite(order.dispatchOfferStartedAt)
      ? order.dispatchOfferStartedAt
      : order.createdAt;
  const elapsedMs = Math.max(0, nowMs - offerStartMs);
  const timeoutSteps = Math.floor(elapsedMs / COURIER_TARGETED_OFFER_TIMEOUT_MS);
  const activeIndex = timeoutSteps % rankedBusyCandidates.length;
  const activeCandidate = rankedBusyCandidates[activeIndex];

  const elapsedWithinWindowMs = elapsedMs % COURIER_TARGETED_OFFER_TIMEOUT_MS;
  const remainingSeconds = Math.max(
    1,
    Math.ceil((COURIER_TARGETED_OFFER_TIMEOUT_MS - elapsedWithinWindowMs) / 1000)
  );

  return {
    orderId: order.id,
    mode: 'busy_nearest_targeted',
    visibleToCourierIds: [activeCandidate.courier.id],
    targetedCourierId: activeCandidate.courier.id,
    targetedDistanceKm: Number(activeCandidate.distanceKm.toFixed(2)),
    offerRemainingSeconds: remainingSeconds,
    rankedBusyCandidates,
    freeCouriersCount: 0,
  };
}

/**
 * Computes all pending orders currently visible to a specific courier along with their
 * dispatch metadata (free broadcast vs busy nearest-courier targeted offer + 60s countdown).
 */
export function getCourierVisibleDispatchOrders(params: {
  courier: Courier;
  couriers: readonly Courier[];
  orders: readonly Order[];
  merchants: readonly Merchant[];
  debtLimitIqd?: number;
  nowMs?: number;
}): CourierVisibleDispatchResult {
  const {
    courier,
    couriers,
    orders,
    merchants,
    debtLimitIqd = DEFAULT_COURIER_DEBT_LIMIT_IQD,
    nowMs = Date.now(),
  } = params;

  const allProfiles = couriers.map((c) => getCourierDispatchProfile(c, orders, debtLimitIqd));
  const selfProfile =
    allProfiles.find((p) => p.courier.id === courier.id) ??
    getCourierDispatchProfile(courier, orders, debtLimitIqd);

  const freeCouriersCount = allProfiles.filter((p) => p.status === 'free').length;
  const busyCouriersCount = allProfiles.filter((p) => p.status === 'busy').length;

  if (selfProfile.status === 'ineligible') {
    return {
      courierState: 'ineligible',
      activeOrdersCount: selfProfile.activeOrdersCount,
      freeCouriersCount,
      busyCouriersCount,
      items: [],
    };
  }

  const items: CourierDispatchedOrderItem[] = [];
  for (const order of orders) {
    if (!isOrderPendingForDispatch(order)) continue;
    const decision = evaluateOrderDispatch({
      order,
      couriers,
      orders,
      merchants,
      debtLimitIqd,
      nowMs,
    });
    if (!decision.visibleToCourierIds.includes(courier.id)) continue;

    if (decision.mode === 'busy_nearest_targeted' && decision.targetedCourierId === courier.id) {
      items.push({
        order,
        dispatchMode: 'busy_nearest_targeted',
        isTargetedNearest: true,
        distanceToStoreKm: decision.targetedDistanceKm,
        offerRemainingSeconds: decision.offerRemainingSeconds,
      });
    } else if (decision.mode === 'free_broadcast') {
      items.push({
        order,
        dispatchMode: 'free_broadcast',
        isTargetedNearest: false,
      });
    }
  }

  // Targeted nearest-courier offers always float to the top of the list
  items.sort((a, b) => {
    if (a.isTargetedNearest !== b.isTargetedNearest) {
      return a.isTargetedNearest ? -1 : 1;
    }
    return b.order.createdAt - a.order.createdAt;
  });

  return {
    courierState: selfProfile.status,
    activeOrdersCount: selfProfile.activeOrdersCount,
    freeCouriersCount,
    busyCouriersCount,
    items,
  };
}

/**
 * Builds the next persisted order dispatch fields when a busy courier explicitly rejects
 * a targeted offer so the order immediately escalates to the next closest courier with a fresh 60s window.
 */
export function buildNextRejectedOrderDispatchState(params: {
  order: Order;
  rejectingCourierId: string;
  couriers: readonly Courier[];
  orders: readonly Order[];
  merchants: readonly Merchant[];
  debtLimitIqd?: number;
  nowMs?: number;
}): {
  rejectedCourierIds: string[];
  dispatchTargetCourierId: string | null;
  dispatchOfferStartedAt: number;
  nextCourierName?: string;
} {
  const {
    order,
    rejectingCourierId,
    couriers,
    orders,
    merchants,
    debtLimitIqd = DEFAULT_COURIER_DEBT_LIMIT_IQD,
    nowMs = Date.now(),
  } = params;

  const rejectedCourierIds = Array.from(
    new Set([...(order.rejectedCourierIds ?? []), rejectingCourierId])
  );

  const simulatedOrder: Order = {
    ...order,
    rejectedCourierIds,
    dispatchOfferStartedAt: nowMs,
  };

  const nextDecision = evaluateOrderDispatch({
    order: simulatedOrder,
    couriers,
    orders,
    merchants,
    debtLimitIqd,
    nowMs,
  });

  const nextCourier = nextDecision.targetedCourierId
    ? couriers.find((c) => c.id === nextDecision.targetedCourierId)
    : undefined;

  return {
    rejectedCourierIds,
    dispatchTargetCourierId: nextDecision.targetedCourierId,
    dispatchOfferStartedAt: nowMs,
    nextCourierName: nextCourier?.name,
  };
}

/**
 * Formats distance from courier GPS to store cleanly in Arabic (meters under 1 km, km otherwise).
 */
export function formatDistanceToStoreAr(distanceKm?: number): string {
  if (typeof distanceKm !== 'number' || !Number.isFinite(distanceKm) || distanceKm < 0) {
    return 'قريب من المتجر';
  }
  if (distanceKm < 1) {
    const meters = Math.max(50, Math.round((distanceKm * 1000) / 50) * 50);
    return `${meters} م عن المتجر`;
  }
  return `${distanceKm.toFixed(1)} كم عن المتجر`;
}
