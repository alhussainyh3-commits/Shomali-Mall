import type { AdminSettings, Courier, GeoCoordinates, Merchant } from '../types/marketplace';
import {
  computeDistanceKm,
  getStoreCoordinates,
  isValidGeoCoords,
  resolveCustomerGpsTuple,
  type LatLngTuple,
} from './tracking';

/** Road tortuosity multiplier applied to straight-line Haversine distance. */
export const ROAD_TORTUOSITY_FACTOR = 1.3;

/** Maximum allowed delivery coverage distance in kilometers (inclusive). */
export const MAX_DELIVERY_RANGE_KM = 20;

/** Base distance included in the minimum delivery fee (0..3 km). */
export const BASE_DELIVERY_DISTANCE_KM = 3;

/** Fixed delivery fee for distances up to 3 km (IQD). */
export const BASE_DELIVERY_FEE_IQD = 1000;

/** Additional fee per extra 1 km (or fraction thereof) beyond 3 km (IQD). */
export const EXTRA_KM_FEE_IQD = 250;

/** Maximum delivery fee ceiling within the allowed 20 km range (IQD). */
export const MAX_DELIVERY_FEE_IQD = 5000;

/** App share of the delivery fee (20%); courier keeps the remaining 80%. */
export const APP_DELIVERY_COMMISSION_PERCENT = 20;
export const APP_DELIVERY_COMMISSION_RATE = APP_DELIVERY_COMMISSION_PERCENT / 100;

/** Maximum unpaid admin debt a courier may accumulate before settlement is required. */
export const COURIER_ADMIN_DEBT_LIMIT_IQD = 150_000;

export const OUT_OF_RANGE_ERROR_MESSAGE = 'عذرًا، موقعك خارج نطاق التوصيل الحالي';

export const COURIER_DEBT_LIMIT_WARNING_MESSAGE =
  'وصلت ذمتك المالية للإدارة إلى 150,000 د.ع أو أكثر. يرجى تسوية الحساب مع الإدارة لتفعيل استلام الطلبات الجديدة.';

export interface DeliveryPricingRules {
  baseDeliveryFee: number;
  extraKmFee: number;
  maxDeliveryFee: number;
  maxRangeKm: number;
  deliveryAppSharePercent: number;
  courierDebtLimitIqd: number;
}

export interface DeliveryFeeSplit {
  deliveryFee: number;
  appDeliveryCommission: number;
  courierShare: number;
  appSharePercent: number;
  courierSharePercent: number;
}

export interface OrderDeliveryQuote {
  ok: boolean;
  outOfRange: boolean;
  distanceKm: number;
  straightLineKm: number;
  distanceSource: 'osrm' | 'haversine_fallback';
  deliveryFee: number;
  appDeliveryCommission: number;
  courierShare: number;
  maxRangeKm: number;
  error?: string;
}

export interface CourierSettlementBlockStatus {
  isBlockedByDebtLimit: boolean;
  cashDueToAdmin: number;
  limitIqd: number;
  remainingBeforeLimit: number;
  warningMessage?: string;
}

export function extractDeliveryPricingRules(
  settings?: Partial<AdminSettings> | null
): DeliveryPricingRules {
  const baseDeliveryFee =
    typeof settings?.deliveryFee === 'number' && Number.isFinite(settings.deliveryFee) && settings.deliveryFee >= 0
      ? Math.round(settings.deliveryFee)
      : BASE_DELIVERY_FEE_IQD;
  const extraKmFee =
    typeof settings?.extraKmFee === 'number' && Number.isFinite(settings.extraKmFee) && settings.extraKmFee >= 0
      ? Math.round(settings.extraKmFee)
      : EXTRA_KM_FEE_IQD;
  const rawMaxFee =
    typeof settings?.maxDeliveryFee === 'number' && Number.isFinite(settings.maxDeliveryFee) && settings.maxDeliveryFee >= 0
      ? Math.round(settings.maxDeliveryFee)
      : MAX_DELIVERY_FEE_IQD;
  const maxDeliveryFee = Math.max(baseDeliveryFee, rawMaxFee);
  const maxRangeKm =
    typeof settings?.maxCoverageKm === 'number' && Number.isFinite(settings.maxCoverageKm) && settings.maxCoverageKm >= 1
      ? Math.round(settings.maxCoverageKm)
      : MAX_DELIVERY_RANGE_KM;
  const deliveryAppSharePercent =
    typeof settings?.deliveryAppSharePercent === 'number' && Number.isFinite(settings.deliveryAppSharePercent)
      ? Math.max(0, Math.min(100, Number(settings.deliveryAppSharePercent)))
      : APP_DELIVERY_COMMISSION_PERCENT;
  const courierDebtLimitIqd =
    typeof settings?.courierDebtLimitIqd === 'number' && Number.isFinite(settings.courierDebtLimitIqd) && settings.courierDebtLimitIqd >= 1000
      ? Math.round(settings.courierDebtLimitIqd)
      : COURIER_ADMIN_DEBT_LIMIT_IQD;

  return {
    baseDeliveryFee,
    extraKmFee,
    maxDeliveryFee,
    maxRangeKm,
    deliveryAppSharePercent,
    courierDebtLimitIqd,
  };
}

/**
 * Computes estimated real road distance (km) between two [lat, lng] points
 * using Haversine × 1.3 road tortuosity multiplier.
 */
export function calculateRoadDistanceKm(
  storeCoords: LatLngTuple,
  customerCoords: LatLngTuple
): { straightLineKm: number; roadDistanceKm: number } {
  const straightLineKm = Math.max(0, computeDistanceKm(storeCoords, customerCoords));
  const roadDistanceKm = Number((straightLineKm * ROAD_TORTUOSITY_FACTOR).toFixed(2));
  return {
    straightLineKm: Number(straightLineKm.toFixed(2)),
    roadDistanceKm,
  };
}

/**
 * Calculates delivery fee (IQD) by road distance (km):
 * - 0..3 km: baseDeliveryFee (default 1,000 IQD fixed)
 * - > 3 km: +extraKmFee (default 250 IQD) per additional 1 km (or fraction thereof)
 * - Capped at maxDeliveryFee (default 5,000 IQD max)
 */
export function calculateDeliveryFeeByDistance(
  distanceKm: number,
  rules?: Partial<Pick<DeliveryPricingRules, 'baseDeliveryFee' | 'extraKmFee' | 'maxDeliveryFee'>>
): number {
  const safeDistance = Number.isFinite(distanceKm) ? Math.max(0, distanceKm) : 0;
  const baseFee =
    typeof rules?.baseDeliveryFee === 'number' && Number.isFinite(rules.baseDeliveryFee)
      ? Math.max(0, Math.round(rules.baseDeliveryFee))
      : BASE_DELIVERY_FEE_IQD;
  const extraFee =
    typeof rules?.extraKmFee === 'number' && Number.isFinite(rules.extraKmFee)
      ? Math.max(0, Math.round(rules.extraKmFee))
      : EXTRA_KM_FEE_IQD;
  const maxFee = Math.max(
    baseFee,
    typeof rules?.maxDeliveryFee === 'number' && Number.isFinite(rules.maxDeliveryFee)
      ? Math.max(0, Math.round(rules.maxDeliveryFee))
      : MAX_DELIVERY_FEE_IQD
  );

  const rawFee =
    safeDistance <= BASE_DELIVERY_DISTANCE_KM
      ? baseFee
      : baseFee + Math.ceil(safeDistance - BASE_DELIVERY_DISTANCE_KM) * extraFee;
  return Math.min(maxFee, rawFee);
}

/**
 * Splits delivery fee between App (default 20%) and Courier (default 80%).
 */
export function calculateDeliveryFeeSplit(
  deliveryFee: number,
  appSharePercent: number = APP_DELIVERY_COMMISSION_PERCENT
): DeliveryFeeSplit {
  const safeFee = Number.isFinite(deliveryFee) ? Math.max(0, Math.round(deliveryFee)) : 0;
  const safeAppPercent = Number.isFinite(appSharePercent)
    ? Math.max(0, Math.min(100, Number(appSharePercent)))
    : APP_DELIVERY_COMMISSION_PERCENT;
  const appDeliveryCommission = Math.round(safeFee * (safeAppPercent / 100));
  const courierShare = Math.max(0, safeFee - appDeliveryCommission);
  return {
    deliveryFee: safeFee,
    appDeliveryCommission,
    courierShare,
    appSharePercent: safeAppPercent,
    courierSharePercent: Number((100 - safeAppPercent).toFixed(1)),
  };
}

/**
 * Evaluates full delivery quote for an order from store to customer.
 * Uses actual OSRM driving distance when provided via roadDistanceKmOverride,
 * otherwise falls back automatically to Haversine × 1.3.
 * Reads directly from unified AdminSettings and rejects orders exceeding maxRangeKm (default 20 km).
 */
export function evaluateOrderDeliveryQuote(params: {
  merchant?: Pick<Merchant, 'id' | 'coords'> | null;
  storeCoords?: GeoCoordinates | LatLngTuple;
  customerCoords?: GeoCoordinates;
  customerAddress?: string;
  settings?: Partial<AdminSettings> | null;
  maxRangeKm?: number;
  roadDistanceKmOverride?: number | null;
}): OrderDeliveryQuote {
  const rules = extractDeliveryPricingRules(params.settings);
  const maxRangeKm =
    typeof params.maxRangeKm === 'number' && Number.isFinite(params.maxRangeKm) && params.maxRangeKm > 0
      ? params.maxRangeKm
      : rules.maxRangeKm;

  let resolvedStoreTuple: LatLngTuple;
  if (Array.isArray(params.storeCoords)) {
    resolvedStoreTuple = params.storeCoords;
  } else if (isValidGeoCoords(params.storeCoords)) {
    resolvedStoreTuple = [params.storeCoords.lat, params.storeCoords.lng];
  } else if (isValidGeoCoords(params.merchant?.coords)) {
    resolvedStoreTuple = [params.merchant!.coords!.lat, params.merchant!.coords!.lng];
  } else {
    resolvedStoreTuple = getStoreCoordinates(params.merchant?.id ?? '');
  }

  const resolvedCustomerTuple = resolveCustomerGpsTuple(
    params.customerCoords,
    params.customerAddress ?? ''
  );

  const { straightLineKm, roadDistanceKm: haversineRoadKm } = calculateRoadDistanceKm(
    resolvedStoreTuple,
    resolvedCustomerTuple
  );

  const hasOsrmOverride =
    typeof params.roadDistanceKmOverride === 'number' &&
    Number.isFinite(params.roadDistanceKmOverride) &&
    params.roadDistanceKmOverride >= 0;

  const roadDistanceKm = hasOsrmOverride
    ? Number(params.roadDistanceKmOverride!.toFixed(2))
    : haversineRoadKm;
  const distanceSource: 'osrm' | 'haversine_fallback' = hasOsrmOverride
    ? 'osrm'
    : 'haversine_fallback';

  if (roadDistanceKm > maxRangeKm) {
    return {
      ok: false,
      outOfRange: true,
      distanceKm: roadDistanceKm,
      straightLineKm,
      distanceSource,
      deliveryFee: 0,
      appDeliveryCommission: 0,
      courierShare: 0,
      maxRangeKm,
      error: OUT_OF_RANGE_ERROR_MESSAGE,
    };
  }

  const deliveryFee = calculateDeliveryFeeByDistance(roadDistanceKm, rules);
  const split = calculateDeliveryFeeSplit(deliveryFee, rules.deliveryAppSharePercent);

  return {
    ok: true,
    outOfRange: false,
    distanceKm: roadDistanceKm,
    straightLineKm,
    distanceSource,
    deliveryFee: split.deliveryFee,
    appDeliveryCommission: split.appDeliveryCommission,
    courierShare: split.courierShare,
    maxRangeKm,
  };
}

/**
 * Checks whether a courier has reached the configured unpaid admin settlement ceiling (default 150,000 IQD).
 */
export function getCourierSettlementBlockStatus(
  courier: Pick<Courier, 'cashDueToAdmin' | 'collectedCashTotal' | 'deliveryWagesTaken' | 'walletBalance'> | null | undefined,
  limitIqd: number = COURIER_ADMIN_DEBT_LIMIT_IQD
): CourierSettlementBlockStatus {
  const safeLimit =
    typeof limitIqd === 'number' && Number.isFinite(limitIqd) && limitIqd >= 1000
      ? Math.round(limitIqd)
      : COURIER_ADMIN_DEBT_LIMIT_IQD;
  if (!courier) {
    return {
      isBlockedByDebtLimit: false,
      cashDueToAdmin: 0,
      limitIqd: safeLimit,
      remainingBeforeLimit: safeLimit,
    };
  }

  const collected = Math.max(0, Math.round(courier.collectedCashTotal ?? 0));
  const wages = Math.max(0, Math.round(courier.deliveryWagesTaken ?? 0));
  const cashDueToAdmin = Math.max(
    0,
    Math.round(
      typeof courier.cashDueToAdmin === 'number' && Number.isFinite(courier.cashDueToAdmin)
        ? courier.cashDueToAdmin
        : Math.max(0, collected - wages)
    )
  );

  const isBlockedByDebtLimit = cashDueToAdmin >= safeLimit;
  const warningMessage =
    safeLimit === COURIER_ADMIN_DEBT_LIMIT_IQD
      ? COURIER_DEBT_LIMIT_WARNING_MESSAGE
      : `وصلت ذمتك المالية للإدارة إلى ${safeLimit.toLocaleString('en-US')} د.ع أو أكثر. يرجى تسوية الحساب مع الإدارة لتفعيل استلام الطلبات الجديدة.`;

  return {
    isBlockedByDebtLimit,
    cashDueToAdmin,
    limitIqd: safeLimit,
    remainingBeforeLimit: Math.max(0, safeLimit - cashDueToAdmin),
    warningMessage: isBlockedByDebtLimit ? warningMessage : undefined,
  };
}
