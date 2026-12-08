import type {
  AdminSettings,
  AppState,
  Courier,
  Merchant,
  Order,
  OrderTrackingStep,
} from '../types/marketplace';
import { getCourierStatus } from './courierAuth';
import {
  getBabilTimeParts,
  getTodayDateKey,
} from './marketplace';
import {
  APP_DELIVERY_COMMISSION_PERCENT,
  BASE_DELIVERY_FEE_IQD,
  COURIER_ADMIN_DEBT_LIMIT_IQD,
  EXTRA_KM_FEE_IQD,
  MAX_DELIVERY_FEE_IQD,
  MAX_DELIVERY_RANGE_KM,
} from './deliveryPricing';
import {
  CUSTOMER_SUPPORT_WHATSAPP_LINE,
  PARTNER_SUPPORT_WHATSAPP_LINE,
} from './supportContact';
import { normalizeDigits } from './cards';
import {
  calculateMerchantProductCommission,
  computeActualAdminCommissionsBreakdown,
  getMerchantBillingSummary,
  resolveActualOrderCommissions,
} from './merchantBillingPlan';

export type AdminDashboardSection =
  | 'overview'
  | 'approvals'
  | 'orders'
  | 'merchants'
  | 'couriers'
  | 'finance'
  | 'gmail'
  | 'reels_settings';

export type AdminOrderStatusFilter = 'all' | OrderTrackingStep;
export type AdminOrdersViewScope = 'active' | 'history';

export function isActiveOrderStatus(status: OrderTrackingStep): boolean {
  return status === 'pending_courier' || status === 'at_store' || status === 'on_the_way';
}

export function isHistoryOrderStatus(status: OrderTrackingStep): boolean {
  return status === 'delivered' || status === 'cancelled';
}

export interface AdminDashboardKPIs {
  activeOrdersCount: number;
  todayOrdersCount: number;
  todaySalesTotal: number;
  todayCommissionTotal: number;
  totalAdminWallet: number;
  openMerchantsCount: number;
  approvedMerchantsCount: number;
  pendingMerchantsCount: number;
  availableCouriersCount: number;
  approvedCouriersCount: number;
  pendingCouriersCount: number;
  pendingWithdrawalsCount: number;
  delayedOrdersCount: number;
}

export interface DelayedOrderAlert {
  order: Order;
  elapsedMinutes: number;
  reasonLabel: string;
  severity: 'warning' | 'critical';
}

export interface AdminGrowthPoint {
  key: string;
  label: string;
  shortLabel: string;
  subLabel: string;
  ordersCount: number;
  salesTotal: number;
  commissionTotal: number;
}

export interface MerchantFinancialSummaryRow {
  merchant: Merchant;
  totalOrdersCount: number;
  grossSalesTotal: number;
  appCommissionTotal: number;
  commissionRateLabel: string;
  dueForSettlement: number;
}

export interface CourierFinancialSummaryRow {
  courier: Courier;
  deliveriesCount: number;
  collectedCashTotal: number;
  deliveryWagesTaken: number;
  dueToAdmin: number;
  walletBalance: number;
}

export interface ResolvedSystemSettings {
  deliveryFee: number;
  extraKmFee: number;
  maxDeliveryFee: number;
  maxCoverageKm: number;
  deliveryAppSharePercent: number;
  courierDebtLimitIqd: number;
  pricingSchemaVersion: number;
  supportPhone1: string;
  supportPhone2: string;
  isAppPaused: boolean;
  autoApproveMerchants: boolean;
}

export const CURRENT_PRICING_SCHEMA_VERSION = 2;
export const DEFAULT_BASE_DELIVERY_FEE_IQD = BASE_DELIVERY_FEE_IQD;
export const DEFAULT_EXTRA_KM_FEE_IQD = EXTRA_KM_FEE_IQD;
export const DEFAULT_MAX_DELIVERY_FEE_IQD = MAX_DELIVERY_FEE_IQD;
export const DEFAULT_MAX_COVERAGE_KM = MAX_DELIVERY_RANGE_KM;
export const DEFAULT_DELIVERY_APP_SHARE_PERCENT = APP_DELIVERY_COMMISSION_PERCENT;
export const DEFAULT_COURIER_DEBT_LIMIT_IQD = COURIER_ADMIN_DEBT_LIMIT_IQD;
export const DELAYED_ORDER_THRESHOLD_MINUTES = 10;

const LEGACY_PRICING_STORAGE_KEYS: readonly string[] = [
  'shomali_mall_state',
  'shomali_mall_state_v1',
  'shomali_mall_settings',
  'shomali_settings',
  'shomali_admin_settings',
  'shomali_pricing_settings',
  'app_settings_cache',
];

/**
 * Purges any legacy localStorage keys that could hold old pricing defaults (1250 / 1000 / 250).
 */
export function purgeLegacyPricingLocalStorageCache(): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    for (const key of LEGACY_PRICING_STORAGE_KEYS) {
      window.localStorage.removeItem(key);
    }
  } catch {
    // Ignore storage access restrictions
  }
}

/**
 * Detects whether a settings snapshot came from the deprecated v1 fixed-commission schema
 * (e.g., 1250 IQD delivery fee, 1000 IQD fixed courier share, 250 IQD fixed app commission).
 */
export function isLegacySettingsSnapshot(raw: unknown): boolean {
  if (!raw || typeof raw !== 'object') return false;
  const obj = raw as Record<string, unknown>;
  const schemaVersion = Number(obj.pricingSchemaVersion ?? obj.pricing_schema_version ?? 0);
  if (schemaVersion >= CURRENT_PRICING_SCHEMA_VERSION) {
    return false;
  }
  const hasNewFields =
    (obj.maxDeliveryFee !== undefined && obj.maxDeliveryFee !== null) ||
    (obj.max_delivery_fee !== undefined && obj.max_delivery_fee !== null) ||
    (obj.deliveryAppSharePercent !== undefined && obj.deliveryAppSharePercent !== null) ||
    (obj.delivery_app_share_percent !== undefined && obj.delivery_app_share_percent !== null);
  if (hasNewFields) {
    return false;
  }
  const fee = Number(obj.deliveryFee ?? obj.delivery_fee);
  const legacyCourier = Number(obj.courierShare ?? obj.courier_share);
  const legacyAppComm = Number(obj.appCommission ?? obj.app_commission);
  const legacyCoverage = Number(obj.maxCoverageKm ?? obj.max_coverage_km);
  return (
    fee === 1250 ||
    legacyCourier === 1000 ||
    legacyAppComm === 250 ||
    legacyCoverage === 15
  );
}

const ARABIC_WEEKDAY_SHORT: readonly string[] = [
  'الأحد',
  'الإثنين',
  'الثلاثاء',
  'الأربعاء',
  'الخميس',
  'الجمعة',
  'السبت',
];

const ARABIC_WEEKDAY_COMPACT: readonly string[] = [
  'أحد',
  'إثنين',
  'ثلاثاء',
  'أربعاء',
  'خميس',
  'جمعة',
  'سبت',
];

/**
 * Single source of truth for daily sales subtotal across both Admin KPI cards and Growth charts.
 */
export function computeOrdersSalesSubtotalForDate(orders: Order[], dateKey: string): number {
  let total = 0;
  for (const order of orders) {
    if (order.status === 'cancelled' || order.dateKey !== dateKey) continue;
    total += Math.round(order.subtotal);
  }
  return total;
}

export const ADMIN_ORDER_STATUS_LABELS: Record<OrderTrackingStep, string> = {
  pending_courier: 'جديد',
  at_store: 'قيد التجهيز',
  on_the_way: 'في الطريق',
  delivered: 'مكتمل',
  cancelled: 'ملغى',
};

export function resolveSystemSettings(settings: AdminSettings): ResolvedSystemSettings {
  const ignoreLegacyPricing = isLegacySettingsSnapshot(settings);

  const deliveryFee =
    !ignoreLegacyPricing && Number.isFinite(settings.deliveryFee) && settings.deliveryFee >= 0
      ? Math.round(settings.deliveryFee)
      : DEFAULT_BASE_DELIVERY_FEE_IQD;
  const extraKmFee =
    !ignoreLegacyPricing && typeof settings.extraKmFee === 'number' && Number.isFinite(settings.extraKmFee) && settings.extraKmFee >= 0
      ? Math.round(settings.extraKmFee)
      : DEFAULT_EXTRA_KM_FEE_IQD;
  const rawMaxDeliveryFee =
    !ignoreLegacyPricing && typeof settings.maxDeliveryFee === 'number' && Number.isFinite(settings.maxDeliveryFee) && settings.maxDeliveryFee >= 0
      ? Math.round(settings.maxDeliveryFee)
      : DEFAULT_MAX_DELIVERY_FEE_IQD;
  const maxDeliveryFee = Math.max(deliveryFee, rawMaxDeliveryFee);
  const maxCoverageKm =
    !ignoreLegacyPricing && typeof settings.maxCoverageKm === 'number' && Number.isFinite(settings.maxCoverageKm) && settings.maxCoverageKm >= 1
      ? Math.round(settings.maxCoverageKm)
      : DEFAULT_MAX_COVERAGE_KM;
  const deliveryAppSharePercent =
    !ignoreLegacyPricing &&
    typeof settings.deliveryAppSharePercent === 'number' &&
    Number.isFinite(settings.deliveryAppSharePercent)
      ? Math.max(0, Math.min(100, Number(settings.deliveryAppSharePercent)))
      : DEFAULT_DELIVERY_APP_SHARE_PERCENT;
  const courierDebtLimitIqd =
    !ignoreLegacyPricing &&
    typeof settings.courierDebtLimitIqd === 'number' &&
    Number.isFinite(settings.courierDebtLimitIqd) &&
    settings.courierDebtLimitIqd >= 1000
      ? Math.round(settings.courierDebtLimitIqd)
      : DEFAULT_COURIER_DEBT_LIMIT_IQD;

  return {
    deliveryFee,
    extraKmFee,
    maxDeliveryFee,
    maxCoverageKm,
    deliveryAppSharePercent,
    courierDebtLimitIqd,
    pricingSchemaVersion: CURRENT_PRICING_SCHEMA_VERSION,
    supportPhone1: settings.supportPhone1?.trim() || PARTNER_SUPPORT_WHATSAPP_LINE.displayPhone,
    supportPhone2: settings.supportPhone2?.trim() || CUSTOMER_SUPPORT_WHATSAPP_LINE.displayPhone,
    isAppPaused: Boolean(settings.isAppPaused),
    autoApproveMerchants: Boolean(settings.autoApproveMerchants),
  };
}

function toLatinNumerals(input: string): string {
  return input
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0));
}

export function validateAdminSystemSettingsForm(input: {
  deliveryFee: string;
  extraKmFee: string;
  maxDeliveryFee: string;
  maxCoverageKm: string;
  deliveryAppSharePercent: string;
  courierDebtLimitIqd: string;
  supportPhone1: string;
  supportPhone2: string;
}): {
  ok: boolean;
  error?: string;
  values?: Omit<ResolvedSystemSettings, 'isAppPaused' | 'autoApproveMerchants'>;
} {
  const deliveryFee = Number(toLatinNumerals(input.deliveryFee).trim());
  const extraKmFee = Number(toLatinNumerals(input.extraKmFee).trim());
  const maxDeliveryFee = Number(toLatinNumerals(input.maxDeliveryFee).trim());
  const maxCoverageKm = Number(toLatinNumerals(input.maxCoverageKm).trim());
  const deliveryAppSharePercent = Number(toLatinNumerals(input.deliveryAppSharePercent).trim());
  const courierDebtLimitIqd = Number(toLatinNumerals(input.courierDebtLimitIqd).trim());
  const supportPhone1 = normalizeDigits(input.supportPhone1);
  const supportPhone2 = normalizeDigits(input.supportPhone2);

  if (!Number.isFinite(deliveryFee) || deliveryFee < 0) {
    return { ok: false, error: 'يرجى إدخال قيمة صحيحة للرسوم الأساسية للتوصيل' };
  }
  if (!Number.isFinite(extraKmFee) || extraKmFee < 0) {
    return { ok: false, error: 'يرجى إدخال قيمة صحيحة لسعر الكيلومتر الإضافي' };
  }
  if (!Number.isFinite(maxDeliveryFee) || maxDeliveryFee < deliveryFee) {
    return {
      ok: false,
      error: 'السقف الأعلى لأجرة التوصيل يجب أن يكون مساوياً أو أكبر من الرسوم الأساسية',
    };
  }
  if (!Number.isFinite(maxCoverageKm) || maxCoverageKm < 1 || maxCoverageKm > 200) {
    return { ok: false, error: 'أقصى مسافة تغطية يجب أن تكون بين 1 و 200 كم' };
  }
  if (
    !Number.isFinite(deliveryAppSharePercent) ||
    deliveryAppSharePercent < 0 ||
    deliveryAppSharePercent > 100
  ) {
    return { ok: false, error: 'نسبة حصة التطبيق من التوصيل يجب أن تكون بين 0% و 100%' };
  }
  if (!Number.isFinite(courierDebtLimitIqd) || courierDebtLimitIqd < 1000) {
    return { ok: false, error: 'سقف تصفية حساب المندوب يجب أن يكون 1,000 د.ع فأكثر' };
  }
  const cleanDigits1 = supportPhone1.replace(/\D/g, '');
  const cleanDigits2 = supportPhone2.replace(/\D/g, '');
  if (cleanDigits1.length < 10) {
    return { ok: false, error: 'يرجى إدخال رقم صحيح للدعم 1 (التجار والمندوبون)' };
  }
  if (cleanDigits2.length < 10) {
    return { ok: false, error: 'يرجى إدخال رقم صحيح للدعم 2 (خدمة دعم الزبائن)' };
  }

  return {
    ok: true,
    values: {
      deliveryFee: Math.round(deliveryFee),
      extraKmFee: Math.round(extraKmFee),
      maxDeliveryFee: Math.round(maxDeliveryFee),
      maxCoverageKm: Math.round(maxCoverageKm),
      deliveryAppSharePercent: Number(deliveryAppSharePercent.toFixed(1)),
      courierDebtLimitIqd: Math.round(courierDebtLimitIqd),
      pricingSchemaVersion: CURRENT_PRICING_SCHEMA_VERSION,
      supportPhone1: cleanDigits1,
      supportPhone2: cleanDigits2,
    },
  };
}

export function getDelayedOrders(
  orders: Order[],
  nowMs: number = Date.now(),
  thresholdMinutes: number = DELAYED_ORDER_THRESHOLD_MINUTES
): DelayedOrderAlert[] {
  const thresholdMs = Math.max(1, thresholdMinutes) * 60_000;
  const alerts: DelayedOrderAlert[] = [];

  for (const order of orders) {
    if (order.status === 'delivered' || order.status === 'cancelled') continue;
    const elapsedMs = Math.max(0, nowMs - order.createdAt);
    if (elapsedMs < thresholdMs) continue;

    const elapsedMinutes = Math.floor(elapsedMs / 60_000);
    if (order.status === 'pending_courier' && !order.courierId) {
      alerts.push({
        order,
        elapsedMinutes,
        reasonLabel: 'بانتظار قبول مندوب',
        severity: elapsedMinutes >= 20 ? 'critical' : 'warning',
      });
    } else if (order.status === 'at_store' && !order.merchantConfirmed) {
      alerts.push({
        order,
        elapsedMinutes,
        reasonLabel: 'بانتظار تأكيد وتجهيز المتجر',
        severity: elapsedMinutes >= 25 ? 'critical' : 'warning',
      });
    } else if (order.status === 'on_the_way' && elapsedMinutes >= 45) {
      alerts.push({
        order,
        elapsedMinutes,
        reasonLabel: 'تأخر في التوصيل للزبون',
        severity: 'critical',
      });
    }
  }

  return alerts.sort((a, b) => b.elapsedMinutes - a.elapsedMinutes);
}

export function computeAdminDashboardKPIs(
  state: AppState,
  nowMs: number = Date.now()
): AdminDashboardKPIs {
  const todayKey = getTodayDateKey(nowMs);
  const merchantById = new Map(state.merchants.map((m) => [m.id, m]));
  const activeOrders = state.orders.filter(
    (o) => o.status !== 'delivered' && o.status !== 'cancelled'
  );
  const todayValidOrders = state.orders.filter(
    (o) => o.dateKey === todayKey && o.status !== 'cancelled'
  );
  const todaySalesTotal = computeOrdersSalesSubtotalForDate(state.orders, todayKey);

  const todayCommissionTotal = state.orders
    .filter((o) => o.dateKey === todayKey && o.status === 'delivered')
    .reduce(
      (sum, o) =>
        sum +
        resolveActualOrderCommissions(o, merchantById.get(o.merchantId), state.settings, nowMs)
          .totalAppCommission,
      0
    );

  const actualCommissions = computeActualAdminCommissionsBreakdown(state, nowMs);

  const approvedMerchants = state.merchants.filter((m) => m.status === 'approved');
  const openMerchants = approvedMerchants.filter((m) => m.isOpen !== false);
  const pendingMerchants = state.merchants.filter((m) => m.status === 'pending');

  const approvedCouriers = state.couriers.filter((c) => getCourierStatus(c) === 'approved');
  const availableCouriers = approvedCouriers.filter((c) => c.isAvailable !== false);
  const pendingCouriers = state.couriers.filter((c) => getCourierStatus(c) === 'pending');
  const pendingWithdrawals = (state.courierWithdrawalRequests ?? []).filter(
    (w) => w.status === 'pending'
  );

  const delayedOrders = getDelayedOrders(state.orders, nowMs);

  return {
    activeOrdersCount: activeOrders.length,
    todayOrdersCount: todayValidOrders.length,
    todaySalesTotal,
    todayCommissionTotal,
    totalAdminWallet: actualCommissions.totalCommissions,
    openMerchantsCount: openMerchants.length,
    approvedMerchantsCount: approvedMerchants.length,
    pendingMerchantsCount: pendingMerchants.length,
    availableCouriersCount: availableCouriers.length,
    approvedCouriersCount: approvedCouriers.length,
    pendingCouriersCount: pendingCouriers.length,
    pendingWithdrawalsCount: pendingWithdrawals.length,
    delayedOrdersCount: delayedOrders.length,
  };
}

export function buildAdminSalesGrowthSeries(
  state: AppState,
  period: 'daily' | 'weekly',
  nowMs: number = Date.now()
): AdminGrowthPoint[] {
  const merchantById = new Map(state.merchants.map((m) => [m.id, m]));
  const validOrders = state.orders.filter((o) => o.status !== 'cancelled');

  const calcDeliveredCommissions = (orders: Order[]): number =>
    orders
      .filter((o) => o.status === 'delivered')
      .reduce(
        (sum, o) =>
          sum +
          resolveActualOrderCommissions(o, merchantById.get(o.merchantId), state.settings, nowMs)
            .totalAppCommission,
        0
      );

  if (period === 'daily') {
    const points: AdminGrowthPoint[] = [];
    for (let offset = 6; offset >= 0; offset -= 1) {
      const ts = nowMs - offset * 86_400_000;
      const dateKey = getTodayDateKey(ts);
      const parts = getBabilTimeParts(new Date(ts));
      const dayOfWeek = new Date(Date.UTC(parts.year, parts.month - 1, parts.day)).getUTCDay();
      const weekday = ARABIC_WEEKDAY_SHORT[dayOfWeek];
      const compactWeekday = ARABIC_WEEKDAY_COMPACT[dayOfWeek];
      const dayOrders = validOrders.filter((o) => o.dateKey === dateKey);

      const deliveriesCount = dayOrders.length;
      const salesTotal = computeOrdersSalesSubtotalForDate(validOrders, dateKey);
      const commissionTotal = calcDeliveredCommissions(dayOrders);

      points.push({
        key: dateKey,
        label: offset === 0 ? 'اليوم' : offset === 1 ? 'أمس' : weekday,
        shortLabel: offset === 0 ? 'اليوم' : offset === 1 ? 'أمس' : compactWeekday,
        subLabel: `${String(parts.day).padStart(2, '0')}/${String(parts.month).padStart(2, '0')}`,
        ordersCount: deliveriesCount,
        salesTotal,
        commissionTotal,
      });
    }
    return points;
  }

  // Weekly series: last 4 weeks
  const weeklyLabels = ['قبل 3 أسابيع', 'قبل أسبوعين', 'الأسبوع الماضي', 'هذا الأسبوع'];
  const weeklyShortLabels = ['أسبوع 1', 'أسبوع 2', 'الماضي', 'الحالي'];
  const points: AdminGrowthPoint[] = [];

  for (let weekIdx = 0; weekIdx < 4; weekIdx += 1) {
    const weeksAgo = 3 - weekIdx;
    const endOffset = weeksAgo * 7;
    const startOffset = endOffset + 6;
    const startKey = getTodayDateKey(nowMs - startOffset * 86_400_000);
    const endKey = getTodayDateKey(nowMs - endOffset * 86_400_000);

    let ordersCount = 0;
    let salesTotal = 0;
    let commissionTotal = 0;

    for (let d = startOffset; d >= endOffset; d -= 1) {
      const dateKey = getTodayDateKey(nowMs - d * 86_400_000);
      const dayOrders = validOrders.filter((o) => o.dateKey === dateKey);

      ordersCount += dayOrders.length;
      salesTotal += computeOrdersSalesSubtotalForDate(validOrders, dateKey);
      commissionTotal += calcDeliveredCommissions(dayOrders);
    }

    points.push({
      key: `${startKey}_${endKey}`,
      label: weeklyLabels[weekIdx],
      shortLabel: weeklyShortLabels[weekIdx],
      subLabel: `${startKey.slice(5)} → ${endKey.slice(5)}`,
      ordersCount,
      salesTotal,
      commissionTotal,
    });
  }

  return points;
}

export function filterAdminOrders(
  orders: Order[],
  query: string,
  statusFilter: AdminOrderStatusFilter
): Order[] {
  const normalizedQuery = toLatinNumerals(query).trim().toLowerCase();
  return [...orders]
    .filter((order) => {
      if (statusFilter !== 'all' && order.status !== statusFilter) return false;
      if (!normalizedQuery) return true;
      const haystacks = [
        toLatinNumerals(order.id),
        order.customerName,
        normalizeDigits(order.customerPhone),
        order.merchantName,
        order.customerAddress,
        order.courierName ?? '',
      ];
      return haystacks.some((h) => h.toLowerCase().includes(normalizedQuery));
    })
    .sort((a, b) => b.createdAt - a.createdAt);
}

/**
 * Separates live operational orders (pending_courier, at_store, on_the_way)
 * from historical closed orders (delivered, cancelled), then applies status & text filtering.
 */
export function filterAdminOrdersByScope(
  orders: Order[],
  query: string,
  scope: AdminOrdersViewScope,
  statusFilter: AdminOrderStatusFilter
): Order[] {
  const scoped = orders.filter((order) =>
    scope === 'active'
      ? isActiveOrderStatus(order.status)
      : isHistoryOrderStatus(order.status)
  );
  return filterAdminOrders(scoped, query, statusFilter);
}

/**
 * Formats an order's elapsed time in natural Arabic (e.g. "الآن", "منذ دقيقة", "منذ 5 دقائق", "منذ ساعة").
 */
export function formatOrderRelativeTimeAr(
  createdAt: number,
  nowMs: number = Date.now()
): string {
  const diffMs = Math.max(0, nowMs - createdAt);
  const mins = Math.floor(diffMs / 60_000);
  if (mins < 1) return 'الآن';
  if (mins === 1) return 'منذ دقيقة';
  if (mins === 2) return 'منذ دقيقتين';
  if (mins <= 10) return `منذ ${mins} دقائق`;
  if (mins < 60) return `منذ ${mins} دقيقة`;

  const hours = Math.floor(mins / 60);
  if (hours === 1) return 'منذ ساعة';
  if (hours === 2) return 'منذ ساعتين';
  if (hours <= 10) return `منذ ${hours} ساعات`;
  if (hours < 24) return `منذ ${hours} ساعة`;

  const days = Math.floor(hours / 24);
  if (days === 1) return 'منذ يوم';
  if (days === 2) return 'منذ يومين';
  if (days <= 10) return `منذ ${days} أيام`;
  return `منذ ${days} يوم`;
}

/**
 * Formats exact order date and 12-hour clock time in Iraq/Babil timezone (Asia/Baghdad).
 */
export function formatOrderExactDateTimeAr(createdAt: number): string {
  const parts = getBabilTimeParts(new Date(createdAt));
  const day = String(parts.day).padStart(2, '0');
  const month = String(parts.month).padStart(2, '0');
  const period = parts.hours >= 12 ? 'م' : 'ص';
  const hour12 = parts.hours % 12 === 0 ? 12 : parts.hours % 12;
  const hourStr = String(hour12).padStart(2, '0');
  const minuteStr = String(parts.minutes).padStart(2, '0');
  return `${parts.year}/${month}/${day} · ${hourStr}:${minuteStr} ${period}`;
}

export function calculateMerchantEffectiveCommission(
  grossSales: number,
  _settings: AdminSettings,
  merchant: Pick<
    Merchant,
    'commissionRatePercent' | 'category' | 'storeType' | 'billingPlan' | 'subscriptionExpiresAt'
  >
): number {
  if (!Number.isFinite(grossSales) || grossSales <= 0) return 0;
  return calculateMerchantProductCommission(grossSales, merchant).commissionAmount;
}

export function computeMerchantFinancialRows(
  state: AppState,
  nowMs: number = Date.now()
): MerchantFinancialSummaryRow[] {
  return state.merchants.map((merchant) => {
    const merchantOrders = state.orders.filter(
      (o) => o.merchantId === merchant.id && o.status !== 'cancelled'
    );
    const ordersSubtotal = merchantOrders.reduce((sum, o) => sum + Math.round(o.subtotal), 0);
    const grossSalesTotal = Math.max(
      ordersSubtotal,
      Math.round(merchant.walletBalance),
      Math.round(merchant.todaySales || 0)
    );

    const billing = getMerchantBillingSummary(merchant, nowMs);
    const hasCustomRate =
      typeof merchant.commissionRatePercent === 'number' &&
      Number.isFinite(merchant.commissionRatePercent);

    const appCommissionTotal = billing.isSubscriptionActive
      ? 0
      : Math.round((grossSalesTotal * billing.effectiveCommissionPercent) / 100);

    const commissionRateLabel = billing.isSubscriptionActive
      ? `اشتراك شهري ساري (0%)`
      : hasCustomRate
        ? `مخصص ${merchant.commissionRatePercent}%`
        : `عمولة ${billing.effectiveCommissionPercent}%`;

    return {
      merchant,
      totalOrdersCount: merchantOrders.length,
      grossSalesTotal,
      appCommissionTotal,
      commissionRateLabel,
      dueForSettlement: Math.max(0, Math.round(merchant.walletBalance)),
    };
  });
}

export function computeCourierFinancialRows(state: AppState): CourierFinancialSummaryRow[] {
  return state.couriers.map((courier) => {
    const collectedCashTotal = Math.max(0, Math.round(courier.collectedCashTotal ?? 0));
    const deliveryWagesTaken = Math.max(
      0,
      Math.round(courier.deliveryWagesTaken ?? courier.walletBalance)
    );
    const dueToAdmin = Math.max(
      0,
      Math.round(
        courier.cashDueToAdmin ?? Math.max(0, collectedCashTotal - deliveryWagesTaken)
      )
    );
    return {
      courier,
      deliveriesCount: courier.deliveriesCount,
      collectedCashTotal,
      deliveryWagesTaken,
      dueToAdmin,
      walletBalance: Math.max(0, Math.round(courier.walletBalance)),
    };
  });
}

function escapeCsvCell(value: string | number | null | undefined): string {
  const str = value === null || value === undefined ? '' : String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildAdminFinancialCSV(state: AppState): string {
  const lines: string[] = [];

  // Section 1: Orders Report
  lines.push(
    [
      'القسم',
      'رقم الطلب / المعرف',
      'الطرف / الزبون',
      'المتجر / التفاصيل',
      'الحالة / النظام',
      'إجمالي المبلغ (د.ع)',
      'عمولة التطبيق (د.ع)',
      'المبلغ المستحق / الإجمالي (د.ع)',
      'التاريخ',
    ]
      .map(escapeCsvCell)
      .join(',')
  );

  const merchantById = new Map(state.merchants.map((m) => [m.id, m]));
  for (const order of state.orders) {
    const resolved = resolveActualOrderCommissions(
      order,
      merchantById.get(order.merchantId),
      state.settings
    );
    lines.push(
      [
        'الطلبات',
        order.id,
        order.customerName,
        order.merchantName,
        ADMIN_ORDER_STATUS_LABELS[order.status],
        Math.round(order.subtotal),
        resolved.totalAppCommission,
        Math.round(order.total),
        order.dateKey,
      ]
        .map(escapeCsvCell)
        .join(',')
    );
  }

  // Section 2: Merchant Settlements
  const merchantRows = computeMerchantFinancialRows(state);
  for (const row of merchantRows) {
    lines.push(
      [
        'حسابات التجار',
        row.merchant.id,
        row.merchant.storeName,
        row.merchant.ownerName,
        row.commissionRateLabel,
        row.grossSalesTotal,
        row.appCommissionTotal,
        row.dueForSettlement,
        getTodayDateKey(),
      ]
        .map(escapeCsvCell)
        .join(',')
    );
  }

  // Section 3: Courier Settlements
  const courierRows = computeCourierFinancialRows(state);
  for (const row of courierRows) {
    lines.push(
      [
        'حسابات المناديب',
        row.courier.id,
        row.courier.name,
        row.courier.phone,
        `توصيلات: ${row.deliveriesCount}`,
        row.collectedCashTotal,
        row.deliveryWagesTaken,
        row.dueToAdmin,
        getTodayDateKey(),
      ]
        .map(escapeCsvCell)
        .join(',')
    );
  }

  // UTF-8 BOM for clean Arabic display in Excel
  return `\uFEFF${lines.join('\r\n')}`;
}
