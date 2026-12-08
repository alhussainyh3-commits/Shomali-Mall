import type { Merchant, Order } from '../types/marketplace';
import { calculateMerchantOrderFinancials, formatIQD } from './marketplace';
import { resolveActualOrderCommissions } from './merchantBillingPlan';
import { getPrescriptionApprovalStatus, isCustomQuoteOrder } from './prescriptionOrder';

export type MerchantOrderStatusTone = 'warning' | 'active' | 'success' | 'danger' | 'neutral';

/**
 * Strips raw GPS coordinates and GPS-location boilerplate from a customer address
 * so merchants see a clean, concise textual address without long coordinate numbers.
 */
export function stripGpsCoordinatesFromAddress(rawAddress: string | undefined | null): string {
  if (!rawAddress || !rawAddress.trim()) {
    return 'قضاء الشوملي';
  }

  let cleaned = rawAddress;

  // Remove "· موقعي الحالي (lat, lng)" or "· موقعي الحالي GPS (lat, lng)"
  cleaned = cleaned.replace(
    /[·•\-|،,]?\s*موقعي الحالي(?:\s*GPS)?\s*[(\[]?\s*-?\d{1,3}\.\d+\s*[,،\s]+\s*-?\d{1,3}\.\d+\s*[)\]]?/gi,
    ''
  );

  // Remove labeled GPS / coordinates fragments like "GPS: 32.2931, 44.8594" or "إحداثيات (32.2931, 44.8594)"
  cleaned = cleaned.replace(
    /[·•\-|،,]?\s*(?:إحداثيات(?:\s*الموقع|\s*GPS)?|GPS|lat\s*\/?\s*lng)\s*[:：]?\s*[(\[]?\s*-?\d{1,3}\.\d+\s*[,،\s]+\s*-?\d{1,3}\.\d+\s*[)\]]?/gi,
    ''
  );

  // Remove parenthesized or bracketed coordinate pairs like "(32.2931, 44.8594)"
  cleaned = cleaned.replace(
    /[(\[]\s*-?\d{1,3}\.\d{2,}\s*[,،\s]+\s*-?\d{1,3}\.\d{2,}\s*[)\]]/g,
    ''
  );

  // Remove standalone decimal coordinate pairs like "32.2931, 44.8594"
  cleaned = cleaned.replace(
    /(?:^|[\s·•\-|،,])(-?\d{1,3}\.\d{2,}\s*[,،]\s*-?\d{1,3}\.\d{2,})(?=$|[\s·•\-|،,])/g,
    ' '
  );

  // Remove leftover empty "موقعي الحالي" or "GPS" labels if coordinates were stripped separately
  cleaned = cleaned.replace(/[·•\-|،,]?\s*موقعي الحالي(?:\s*GPS)?\s*/gi, ' ');
  cleaned = cleaned.replace(/\bGPS\b\s*[:：]?/gi, ' ');

  // Normalize punctuation and whitespace
  cleaned = cleaned
    .replace(/\s*[·•|]\s*(?=[·•|]|$)/g, ' ')
    .replace(/^[\s·•\-|،,:：]+/, '')
    .replace(/[\s·•\-|،,:：]+$/, '')
    .replace(/\s{2,}/g, ' ')
    .trim();

  return cleaned || 'قضاء الشوملي';
}

/**
 * Returns a concise Arabic status label and semantic visual tone for a merchant's incoming order.
 */
export function getMerchantOrderStatusMeta(order: Order): {
  label: string;
  tone: MerchantOrderStatusTone;
} {
  if (order.status === 'cancelled') {
    return { label: 'ملغي', tone: 'danger' };
  }

  const isCustomQuote = isCustomQuoteOrder(order);
  const rxApprovalStatus = getPrescriptionApprovalStatus(order);
  const isUnpricedCustomQuote = isCustomQuote && rxApprovalStatus === 'pending_pricing';

  if (isUnpricedCustomQuote) {
    if (order.orderType === 'market_list') {
      return { label: 'بانتظار تسعير قائمة المشتريات', tone: 'warning' };
    }
    if (order.orderType === 'grocery_list') {
      return { label: 'بانتظار تسعير قائمة المسواك', tone: 'warning' };
    }
    return { label: 'بانتظار تسعير الوصفة', tone: 'warning' };
  }

  if (rxApprovalStatus === 'pending_customer') {
    return { label: 'بانتظار موافقة الزبون', tone: 'warning' };
  }

  if (rxApprovalStatus === 'rejected') {
    return { label: 'ملغي', tone: 'danger' };
  }

  switch (order.status) {
    case 'pending_courier':
      return {
        label: order.merchantConfirmed ? 'مؤكد · بانتظار المندوب' : 'طلب جديد · بانتظار التأكيد',
        tone: order.merchantConfirmed ? 'active' : 'warning',
      };
    case 'at_store':
      return { label: 'المندوب في المتجر', tone: 'active' };
    case 'on_the_way':
      return { label: 'في الطريق للزبون', tone: 'active' };
    case 'delivered':
    default:
      return { label: 'تم التسليم', tone: 'success' };
  }
}

/**
 * Computes single-display merchant net profit values so order cards show net profit
 * cleanly once without duplicating the order price.
 */
export function getMerchantOrderNetProfitDisplay(
  order: Pick<Order, 'subtotal' | 'appCommission'> &
    Partial<
      Pick<
        Order,
        | 'deliveryFee'
        | 'deliveryAppCommission'
        | 'merchantBillingPlan'
        | 'status'
        | 'createdAt'
        | 'isExternal'
        | 'orderType'
      >
    >,
  merchant?:
    | Pick<
        Merchant,
        'category' | 'storeType' | 'billingPlan' | 'subscriptionExpiresAt' | 'commissionRatePercent'
      >
    | null
): {
  netProfit: number;
  appCommission: number;
  netProfitFormatted: string;
  commissionFormatted: string;
} {
  const isExternalOrder = Boolean(order.isExternal) || order.orderType === 'external';
  const effectiveProductCommission = isExternalOrder
    ? 0
    : merchant
      ? resolveActualOrderCommissions(
          {
            subtotal: order.subtotal,
            deliveryFee: order.deliveryFee ?? 0,
            appCommission: order.appCommission,
            deliveryAppCommission: order.deliveryAppCommission,
            merchantBillingPlan: order.merchantBillingPlan,
            status: order.status ?? 'pending_courier',
            createdAt: order.createdAt ?? Date.now(),
            isExternal: order.isExternal,
            orderType: order.orderType,
          },
          merchant
        ).productCommission
      : order.merchantBillingPlan === 'subscription'
        ? 0
        : order.appCommission;

  const { netProfit, appCommission } = calculateMerchantOrderFinancials(
    order.subtotal,
    effectiveProductCommission
  );
  return {
    netProfit,
    appCommission,
    netProfitFormatted: formatIQD(netProfit),
    commissionFormatted: formatIQD(appCommission),
  };
}
