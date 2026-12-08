import type {
  AdminSettings,
  Courier,
  GeoCoordinates,
  Merchant,
  Order,
} from '../types/marketplace';
import { normalizeDigits } from './cards';
import { evaluateOrderDispatch } from './courierDispatch';
import {
  calculateDeliveryFeeByDistance,
  calculateDeliveryFeeSplit,
  evaluateOrderDeliveryQuote,
  extractDeliveryPricingRules,
  OUT_OF_RANGE_ERROR_MESSAGE,
} from './deliveryPricing';
import { generateUniqueOrderId, getTodayDateKey } from './marketplace';
import { isValidGeoCoords } from './tracking';

export type ExternalDeliveryLocationMode = 'auto' | 'map' | 'manual_distance';

export interface ExternalDeliveryOrderInput {
  customerName: string;
  customerPhone: string;
  customerAddress: string;
  locationMode: ExternalDeliveryLocationMode;
  customerCoords?: GeoCoordinates;
  /** Optional real OSRM road distance computed by the map picker */
  roadDistanceKmOverride?: number | null;
  /** Manual approximate distance in km when customer did not share GPS location */
  manualDistanceKm?: number | null;
  /** Invoice amount (IQD) to collect from customer when not prepaid */
  invoiceAmount: number;
  /** When true, customer already paid merchant directly; courier collects delivery fee only */
  isPrepaidToMerchant: boolean;
  /** Optional short notes/details for the courier */
  notes?: string;
}

export interface ExternalDeliveryQuotePreview {
  ok: boolean;
  outOfRange: boolean;
  distanceKm: number;
  deliveryFee: number;
  courierShare: number;
  deliveryAppCommission: number;
  productCommission: number;
  subtotalToCollect: number;
  totalToCollect: number;
  maxRangeKm: number;
  error?: string;
}

export const EXTERNAL_DELIVERY_BADGE_LABEL = 'طلب خارجي';

export const EXTERNAL_DELIVERY_QUICK_DISTANCES_KM = [1, 2, 3, 5, 8, 12] as const;

export function isExternalDeliveryOrder(
  order?: Pick<Order, 'isExternal' | 'orderType'> | null
): boolean {
  if (!order) return false;
  return Boolean(order.isExternal) || order.orderType === 'external';
}

export function getExternalOrderNotes(
  order?: Pick<Order, 'externalNotes' | 'prescriptionNotes' | 'isExternal' | 'orderType'> | null
): string {
  if (!order || !isExternalDeliveryOrder(order)) return '';
  return (order.externalNotes || order.prescriptionNotes || '').trim();
}

/**
 * Evaluates live delivery fee, courier share (80%), app share (20% of delivery only),
 * 0 IQD product commission, and total cash to collect from the customer.
 */
export function evaluateExternalDeliveryPreview(params: {
  merchant?: Pick<Merchant, 'id' | 'coords'> | null;
  locationMode: ExternalDeliveryLocationMode;
  customerCoords?: GeoCoordinates;
  customerAddress?: string;
  roadDistanceKmOverride?: number | null;
  manualDistanceKm?: number | null;
  invoiceAmount: number;
  isPrepaidToMerchant: boolean;
  settings?: Partial<AdminSettings> | null;
}): ExternalDeliveryQuotePreview {
  const rules = extractDeliveryPricingRules(params.settings);
  const safeInvoice =
    Number.isFinite(params.invoiceAmount) && params.invoiceAmount > 0
      ? Math.round(params.invoiceAmount)
      : 0;
  const subtotalToCollect = params.isPrepaidToMerchant ? 0 : safeInvoice;

  if (params.locationMode === 'manual_distance') {
    const rawDist = params.manualDistanceKm;
    if (typeof rawDist !== 'number' || !Number.isFinite(rawDist) || rawDist < 0) {
      return {
        ok: false,
        outOfRange: false,
        distanceKm: 0,
        deliveryFee: rules.baseDeliveryFee,
        courierShare: calculateDeliveryFeeSplit(
          rules.baseDeliveryFee,
          rules.deliveryAppSharePercent
        ).courierShare,
        deliveryAppCommission: calculateDeliveryFeeSplit(
          rules.baseDeliveryFee,
          rules.deliveryAppSharePercent
        ).appDeliveryCommission,
        productCommission: 0,
        subtotalToCollect,
        totalToCollect: subtotalToCollect + rules.baseDeliveryFee,
        maxRangeKm: rules.maxRangeKm,
        error: 'يرجى إدخال المسافة التقريبية بالكيلومتر بشكل صحيح',
      };
    }

    const roundedDist = Number(rawDist.toFixed(2));
    if (roundedDist > rules.maxRangeKm) {
      return {
        ok: false,
        outOfRange: true,
        distanceKm: roundedDist,
        deliveryFee: 0,
        courierShare: 0,
        deliveryAppCommission: 0,
        productCommission: 0,
        subtotalToCollect,
        totalToCollect: subtotalToCollect,
        maxRangeKm: rules.maxRangeKm,
        error: `${OUT_OF_RANGE_ERROR_MESSAGE} (الحد الأقصى ${rules.maxRangeKm} كم)`,
      };
    }

    const deliveryFee = calculateDeliveryFeeByDistance(roundedDist, rules);
    const split = calculateDeliveryFeeSplit(deliveryFee, rules.deliveryAppSharePercent);
    return {
      ok: true,
      outOfRange: false,
      distanceKm: roundedDist,
      deliveryFee: split.deliveryFee,
      courierShare: split.courierShare,
      deliveryAppCommission: split.appDeliveryCommission,
      productCommission: 0,
      subtotalToCollect,
      totalToCollect: subtotalToCollect + split.deliveryFee,
      maxRangeKm: rules.maxRangeKm,
    };
  }

  // Strict map mode requires explicit coordinates; 'auto' mode automatically resolves
  // from customerCoords if provided or customerAddress neighborhood coordinates otherwise.
  if (params.locationMode === 'map' && !isValidGeoCoords(params.customerCoords)) {
    const baseSplit = calculateDeliveryFeeSplit(
      rules.baseDeliveryFee,
      rules.deliveryAppSharePercent
    );
    return {
      ok: false,
      outOfRange: false,
      distanceKm: 0,
      deliveryFee: baseSplit.deliveryFee,
      courierShare: baseSplit.courierShare,
      deliveryAppCommission: baseSplit.appDeliveryCommission,
      productCommission: 0,
      subtotalToCollect,
      totalToCollect: subtotalToCollect + baseSplit.deliveryFee,
      maxRangeKm: rules.maxRangeKm,
      error: 'يرجى تحديد موقع الزبون على الخريطة أو التبديل إلى إدخال المسافة التقريبية',
    };
  }

  const quote = evaluateOrderDeliveryQuote({
    merchant: params.merchant,
    customerCoords: isValidGeoCoords(params.customerCoords) ? params.customerCoords : undefined,
    customerAddress: params.customerAddress,
    settings: params.settings,
    roadDistanceKmOverride: params.roadDistanceKmOverride,
  });

  if (!quote.ok) {
    return {
      ok: false,
      outOfRange: quote.outOfRange,
      distanceKm: quote.distanceKm,
      deliveryFee: 0,
      courierShare: 0,
      deliveryAppCommission: 0,
      productCommission: 0,
      subtotalToCollect,
      totalToCollect: subtotalToCollect,
      maxRangeKm: quote.maxRangeKm,
      error: quote.error ?? OUT_OF_RANGE_ERROR_MESSAGE,
    };
  }

  return {
    ok: true,
    outOfRange: false,
    distanceKm: quote.distanceKm,
    deliveryFee: quote.deliveryFee,
    courierShare: quote.courierShare,
    deliveryAppCommission: quote.appDeliveryCommission,
    productCommission: 0,
    subtotalToCollect,
    totalToCollect: subtotalToCollect + quote.deliveryFee,
    maxRangeKm: quote.maxRangeKm,
  };
}

export function validateExternalDeliveryInput(
  input: ExternalDeliveryOrderInput,
  preview: ExternalDeliveryQuotePreview
): { ok: true; cleanPhone: string } | { ok: false; error: string } {
  const cleanName = input.customerName.trim();
  if (cleanName.length < 2) {
    return { ok: false, error: 'يرجى إدخال اسم الزبون' };
  }

  const cleanPhone = normalizeDigits(input.customerPhone).trim();
  if (!/^07\d{9}$/.test(cleanPhone)) {
    return {
      ok: false,
      error: 'يرجى إدخال رقم هاتف عراقي صحيح يبدأ بـ 07 ويتكون من 11 رقماً',
    };
  }

  if (input.customerAddress.trim().length < 3) {
    return { ok: false, error: 'يرجى إدخال المنطقة والعنوان التفصيلي للزبون' };
  }

  if (!input.isPrepaidToMerchant) {
    if (!Number.isFinite(input.invoiceAmount) || input.invoiceAmount < 0) {
      return { ok: false, error: 'يرجى إدخال مبلغ الفاتورة المطلوب تحصيله بشكل صحيح' };
    }
  }

  if (!preview.ok) {
    return {
      ok: false,
      error: preview.error ?? 'تعذر احتساب أجرة التوصيل، يرجى التحقق من الموقع أو المسافة',
    };
  }

  return { ok: true, cleanPhone };
}

/**
 * Constructs an authoritative External Delivery Order ready for immediate Supabase insertion
 * and instant nearest-courier / free-courier dispatch.
 *
 * Accounting guarantees:
 * - `isExternal: true` & `orderType: 'external'`
 * - Product sales commission (`appCommission`) is ALWAYS 0 IQD
 * - App delivery commission (`deliveryAppCommission`) is strictly 20% of delivery fee
 * - Courier share (`courierShare`) is strictly 80% of delivery fee
 * - When `isPrepaidToMerchant` is true, `subtotal = 0` and `total = deliveryFee`
 */
export function buildExternalDeliveryOrder(params: {
  merchant: Merchant;
  input: ExternalDeliveryOrderInput;
  existingOrders: readonly Order[];
  couriers: readonly Courier[];
  merchants: readonly Merchant[];
  settings?: Partial<AdminSettings> | null;
  nowMs?: number;
}): {
  ok: true;
  order: Order;
  dispatchMode: 'free_broadcast' | 'busy_nearest_targeted' | 'no_eligible_couriers';
  targetedCourierName?: string;
} | {
  ok: false;
  error: string;
} {
  const {
    merchant,
    input,
    existingOrders,
    couriers,
    merchants,
    settings,
    nowMs = Date.now(),
  } = params;

  const preview = evaluateExternalDeliveryPreview({
    merchant,
    locationMode: input.locationMode,
    customerCoords: input.customerCoords,
    customerAddress: input.customerAddress,
    roadDistanceKmOverride: input.roadDistanceKmOverride,
    manualDistanceKm: input.manualDistanceKm,
    invoiceAmount: input.invoiceAmount,
    isPrepaidToMerchant: input.isPrepaidToMerchant,
    settings,
  });

  const validation = validateExternalDeliveryInput(input, preview);
  if (!validation.ok) {
    return { ok: false, error: validation.error };
  }

  const orderId = generateUniqueOrderId(existingOrders as Order[], nowMs);
  const cleanNotes = (input.notes ?? '').trim();
  const itemSummary = cleanNotes
    ? `طلب توصيل خارجي — ${cleanNotes}`
    : input.isPrepaidToMerchant
      ? 'طلب توصيل خارجي (مدفوع مسبقاً للتاجر)'
      : 'طلب توصيل خارجي';

  const baseOrder: Order = {
    id: orderId,
    customerName: input.customerName.trim(),
    customerPhone: validation.cleanPhone,
    customerAddress: input.customerAddress.trim(),
    customerCoords:
      input.locationMode === 'map' && isValidGeoCoords(input.customerCoords)
        ? input.customerCoords
        : undefined,
    merchantId: merchant.id,
    merchantName: merchant.storeName,
    courierId: null,
    items: [
      {
        name: itemSummary,
        price: preview.subtotalToCollect,
        quantity: 1,
        image: merchant.image || '',
      },
    ],
    subtotal: preview.subtotalToCollect,
    deliveryFee: preview.deliveryFee,
    courierShare: preview.courierShare,
    appCommission: 0,
    deliveryAppCommission: preview.deliveryAppCommission,
    distanceKm: preview.distanceKm,
    merchantBillingPlan: merchant.billingPlan ?? 'commission',
    total: preview.totalToCollect,
    paymentMethod: 'cash',
    status: 'pending_courier',
    createdAt: nowMs,
    dateKey: getTodayDateKey(nowMs),
    merchantConfirmed: true,
    settled: false,
    orderType: 'external',
    isExternal: true,
    isPrepaidToMerchant: input.isPrepaidToMerchant,
    ...(cleanNotes
      ? { externalNotes: cleanNotes, prescriptionNotes: cleanNotes }
      : {}),
  };

  // Run immediate dispatch calculation so busy-mode nearest courier gets targeted right away
  const dispatchDecision = evaluateOrderDispatch({
    order: baseOrder,
    couriers,
    orders: existingOrders,
    merchants,
    debtLimitIqd: settings?.courierDebtLimitIqd,
    nowMs,
  });

  const finalOrder: Order =
    dispatchDecision.mode === 'busy_nearest_targeted' && dispatchDecision.targetedCourierId
      ? {
          ...baseOrder,
          dispatchTargetCourierId: dispatchDecision.targetedCourierId,
          dispatchOfferStartedAt: nowMs,
        }
      : baseOrder;

  const targetedCourierName =
    dispatchDecision.targetedCourierId
      ? couriers.find((c) => c.id === dispatchDecision.targetedCourierId)?.name
      : undefined;

  return {
    ok: true,
    order: finalOrder,
    dispatchMode:
      dispatchDecision.mode === 'not_dispatchable'
        ? 'no_eligible_couriers'
        : dispatchDecision.mode,
    targetedCourierName,
  };
}
