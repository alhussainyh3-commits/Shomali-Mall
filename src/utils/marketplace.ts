import type {
  AdminSettings,
  AppState,
  CartItem,
  CategoryId,
  ClothingSubCategoryFilter,
  Merchant,
  Order,
  OrderTrackingStep,
  Product,
  StoreWorkingHours,
} from '../types/marketplace';
import { matchesClothingSubCategory } from './clothingSubCategories';
import {
  calculateDeliveryFeeByDistance,
  calculateDeliveryFeeSplit,
  extractDeliveryPricingRules,
} from './deliveryPricing';
import {
  computeActualAdminCommissionsBreakdown,
  resolveActualOrderCommissions,
} from './merchantBillingPlan';

export function formatIQD(amount: number): string {
  const rounded = Math.round(amount);
  return `${rounded.toLocaleString('en-US')} د.ع`;
}

export const BABIL_TIMEZONE = 'Asia/Baghdad';

export interface BabilTimeParts {
  year: number;
  month: number;
  day: number;
  hours: number;
  minutes: number;
  seconds: number;
}

export function getBabilTimeParts(nowDate: Date = new Date()): BabilTimeParts {
  try {
    const formatter = new Intl.DateTimeFormat('en-GB', {
      timeZone: BABIL_TIMEZONE,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    });
    const parts = formatter.formatToParts(nowDate);
    const map: Record<string, string> = {};
    for (const part of parts) {
      if (part.type !== 'literal') {
        map[part.type] = part.value;
      }
    }
    const year = Number(map.year);
    const month = Number(map.month);
    const day = Number(map.day);
    const hours = Number(map.hour) % 24;
    const minutes = Number(map.minute);
    const seconds = Number(map.second);
    if (
      Number.isFinite(year) &&
      Number.isFinite(month) &&
      Number.isFinite(day) &&
      Number.isFinite(hours) &&
      Number.isFinite(minutes) &&
      Number.isFinite(seconds)
    ) {
      return { year, month, day, hours, minutes, seconds };
    }
  } catch {
    // Fallback to Iraq standard offset UTC+3
  }
  const shifted = new Date(nowDate.getTime() + 3 * 3_600_000);
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth() + 1,
    day: shifted.getUTCDate(),
    hours: shifted.getUTCHours(),
    minutes: shifted.getUTCMinutes(),
    seconds: shifted.getUTCSeconds(),
  };
}

export function getTodayDateKey(nowMs: number = Date.now()): string {
  const { year, month, day } = getBabilTimeParts(new Date(nowMs));
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function calculateMerchantOrderFinancials(
  orderSubtotal: number,
  explicitCommission?: number
): {
  orderPrice: number;
  appCommission: number;
  netProfit: number;
} {
  const orderPrice = Math.max(0, Math.round(orderSubtotal));
  const appCommission =
    explicitCommission !== undefined && Number.isFinite(explicitCommission)
      ? Math.min(orderPrice, Math.max(0, Math.round(explicitCommission)))
      : 0;
  return {
    orderPrice,
    appCommission,
    netProfit: Math.max(0, orderPrice - appCommission),
  };
}

export function formatMerchantOrderBreakdownArabic(
  orderSubtotal: number,
  explicitCommission?: number
): string {
  const { orderPrice, appCommission, netProfit } = calculateMerchantOrderFinancials(
    orderSubtotal,
    explicitCommission
  );
  return `سعر الطلب: ${formatIQD(orderPrice)} - عمولة التطبيق: ${formatIQD(appCommission)} - صافي ربحك: ${formatIQD(netProfit)}`;
}

export function calculateOrderTotals(
  items: Pick<CartItem, 'price' | 'quantity'>[],
  deliveryFee: number
): {
  subtotal: number;
  baseDeliveryFee: number;
  deliveryFee: number;
  total: number;
} {
  const subtotal = items.reduce((sum, item) => sum + item.price * item.quantity, 0);
  if (items.length === 0 || subtotal <= 0) {
    return {
      subtotal: 0,
      baseDeliveryFee: 0,
      deliveryFee: 0,
      total: 0,
    };
  }
  const safeDeliveryFee = Math.max(0, Math.round(deliveryFee));

  return {
    subtotal,
    baseDeliveryFee: safeDeliveryFee,
    deliveryFee: safeDeliveryFee,
    total: subtotal + safeDeliveryFee,
  };
}

export function calculateDeliverySplit(
  settings: AdminSettings,
  distanceKm: number = 0
): {
  deliveryFee: number;
  courierShare: number;
  deliveryAppCommission: number;
} {
  const rules = extractDeliveryPricingRules(settings);
  const deliveryFee = calculateDeliveryFeeByDistance(distanceKm, rules);
  const split = calculateDeliveryFeeSplit(deliveryFee, rules.deliveryAppSharePercent);
  return {
    deliveryFee: split.deliveryFee,
    courierShare: split.courierShare,
    deliveryAppCommission: split.appDeliveryCommission,
  };
}

export const DEFAULT_WORKING_HOURS: StoreWorkingHours = {
  openTime: '08:00',
  closeTime: '23:00',
  autoSchedule: false,
};

export function parseTimeToMinutes(hhmm: string): number | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec(hhmm.trim());
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (!Number.isInteger(hours) || !Number.isInteger(minutes)) return null;
  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) return null;
  return hours * 60 + minutes;
}

export function formatArabicTime12h(hhmm: string): string {
  const totalMinutes = parseTimeToMinutes(hhmm);
  if (totalMinutes === null) return hhmm;
  const hours24 = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  const period = hours24 >= 12 ? 'م' : 'ص';
  const hours12 = hours24 % 12 === 0 ? 12 : hours24 % 12;
  return `${hours12}:${String(mins).padStart(2, '0')} ${period}`;
}

export function formatBabilCurrentTime12h(nowDate: Date = new Date()): string {
  const { hours, minutes } = getBabilTimeParts(nowDate);
  const hhmm = `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
  return formatArabicTime12h(hhmm);
}

export function formatWorkingHoursLabel(hours?: StoreWorkingHours): string {
  const resolved = hours ?? DEFAULT_WORKING_HOURS;
  if (resolved.openTime === resolved.closeTime) {
    return 'مفتوح 24 ساعة';
  }
  return `${formatArabicTime12h(resolved.openTime)} - ${formatArabicTime12h(resolved.closeTime)}`;
}

export function isTimeWithinSchedule(
  openTime: string,
  closeTime: string,
  nowDate: Date = new Date()
): boolean {
  const openMins = parseTimeToMinutes(openTime);
  const closeMins = parseTimeToMinutes(closeTime);
  if (openMins === null || closeMins === null) return true;
  if (openMins === closeMins) return true;

  const { hours, minutes } = getBabilTimeParts(nowDate);
  const currentMins = hours * 60 + minutes;
  if (openMins < closeMins) {
    return currentMins >= openMins && currentMins < closeMins;
  }
  // Overnight window (e.g., 16:00 -> 02:00)
  return currentMins >= openMins || currentMins < closeMins;
}

export function isMerchantAcceptingOrders(
  merchant?: Merchant | null,
  _nowDate: Date = new Date()
): {
  open: boolean;
  reason?: string;
  statusLabel: string;
  scheduleLabel: string;
} {
  if (!merchant || merchant.status !== 'approved') {
    return {
      open: false,
      reason: 'هذا المتجر غير متاح لاستقبال الطلبات حالياً',
      statusLabel: 'غير متاح',
      scheduleLabel: 'غير متاح',
    };
  }

  if (merchant.isOpen === false) {
    return {
      open: false,
      reason: `عذراً، متجر "${merchant.storeName}" مغلق حالياً ولا يستقبل طلبات`,
      statusLabel: 'مغلق حالياً',
      scheduleLabel: 'مغلق حالياً',
    };
  }

  return {
    open: true,
    statusLabel: 'مفتوح الآن',
    scheduleLabel: 'مفتوح الآن',
  };
}

export function canPlaceOrder(
  items: CartItem[],
  merchants?: Merchant[],
  nowDate: Date = new Date(),
  buyerMerchantId?: string
): { ok: boolean; reason?: string } {
  if (items.length === 0) {
    return { ok: false, reason: 'السلة فارغة، أضف منتجات أولاً' };
  }
  const merchantIds = new Set(items.map((item) => item.merchantId));
  if (merchantIds.size > 1) {
    return { ok: false, reason: 'يرجى الطلب من متجر واحد في كل مرة' };
  }
  if (buyerMerchantId && items[0].merchantId === buyerMerchantId) {
    return { ok: false, reason: 'لا يمكنك تقديم طلب من متجرك الحالي، اختر متجراً آخر من السوق' };
  }
  if (merchants) {
    const targetId = items[0].merchantId;
    const merchant = merchants.find((m) => m.id === targetId);
    const availability = isMerchantAcceptingOrders(merchant, nowDate);
    if (!availability.open) {
      return {
        ok: false,
        reason: availability.reason ?? 'هذا المتجر مغلق حالياً ولا يستقبل طلبات',
      };
    }
  }
  return { ok: true };
}

export function sortMerchantsByTopRating(merchants: Merchant[]): Merchant[] {
  return [...merchants].sort((a, b) => {
    if (b.rating !== a.rating) {
      return b.rating - a.rating;
    }
    return b.ratingCount - a.ratingCount;
  });
}

export function getFeaturedTopRatedMerchants(
  merchants: Merchant[],
  limit: number = 6
): Merchant[] {
  return sortMerchantsByTopRating(merchants).slice(0, Math.max(0, limit));
}

export function filterMarketplace(params: {
  products: Product[];
  merchants: Merchant[];
  category: CategoryId;
  subCategory?: ClothingSubCategoryFilter;
  query: string;
  nowDate?: Date;
}): {
  filteredProducts: Product[];
  approvedMerchants: Merchant[];
} {
  const { products, merchants, category, subCategory = 'all', query, nowDate } = params;
  const normalizedQuery = query.trim().toLowerCase();

  const approvedMerchantMap = new Map<string, Merchant>();
  for (const m of merchants) {
    if (m.status === 'approved') {
      approvedMerchantMap.set(m.id, m);
    }
  }

  const approvedMerchants = sortMerchantsByTopRating(
    Array.from(approvedMerchantMap.values()).filter((m) => {
      const matchesCat = category === 'all' || m.category === category;
      const matchesQuery =
        !normalizedQuery ||
        m.storeName.toLowerCase().includes(normalizedQuery) ||
        m.address.toLowerCase().includes(normalizedQuery);
      return matchesCat && matchesQuery;
    })
  );

  const filteredProducts = products.filter((product) => {
    const merchant = approvedMerchantMap.get(product.merchantId);
    if (!merchant) return false;
    if (!isMerchantAcceptingOrders(merchant, nowDate).open) return false;
    const matchesCat = category === 'all' || product.category === category;
    if (!matchesCat) return false;
    if (!matchesClothingSubCategory(product, category, subCategory)) return false;
    const matchesQuery =
      !normalizedQuery ||
      product.name.toLowerCase().includes(normalizedQuery) ||
      merchant.storeName.toLowerCase().includes(normalizedQuery) ||
      (product.description ?? '').toLowerCase().includes(normalizedQuery);
    return matchesQuery;
  });

  return { filteredProducts, approvedMerchants };
}

export function sortMerchantsForBrowser(
  merchants: Merchant[],
  currentMerchantId?: string
): Merchant[] {
  return [...merchants].sort((a, b) => {
    const aIsSelf = currentMerchantId ? a.id === currentMerchantId : false;
    const bIsSelf = currentMerchantId ? b.id === currentMerchantId : false;
    if (aIsSelf !== bIsSelf) {
      return aIsSelf ? 1 : -1;
    }
    if (b.rating !== a.rating) {
      return b.rating - a.rating;
    }
    return b.ratingCount - a.ratingCount;
  });
}

export function getMerchantPlacedOrders(orders: Order[], merchantId: string): Order[] {
  return orders.filter((o) => o.buyerMerchantId === merchantId);
}

export function getCourierPlacedOrders(orders: Order[], courierId: string): Order[] {
  return orders.filter((o) => o.buyerCourierId === courierId);
}

export function mapAdminOrderStatusLabel(status: OrderTrackingStep): 'جديد' | 'في الطريق' | 'تم' | 'ملغي' {
  switch (status) {
    case 'pending_courier':
    case 'at_store':
      return 'جديد';
    case 'on_the_way':
      return 'في الطريق';
    case 'delivered':
      return 'تم';
    case 'cancelled':
      return 'ملغي';
  }
}

export function computeAdminStats(state: AppState, todayKey: string): {
  customersToday: number;
  ordersTodayCount: number;
  merchantsCount: number;
  couriersCount: number;
  todayDeliveredCount: number;
  todayDeliveryEarnings: number;
  monthlyEarnings: number;
} {
  const merchantById = new Map(state.merchants.map((m) => [m.id, m]));
  const ordersToday = state.orders.filter((o) => o.dateKey === todayKey && o.status !== 'cancelled');
  const uniqueCustomers = new Set(ordersToday.map((o) => o.customerPhone || o.customerName));
  const todayDeliveredOrders = state.orders.filter(
    (o) => o.dateKey === todayKey && o.status === 'delivered'
  );

  const todayDeliveredCount = todayDeliveredOrders.length;
  const todayDeliveryEarnings = todayDeliveredOrders.reduce(
    (sum, o) =>
      sum +
      resolveActualOrderCommissions(o, merchantById.get(o.merchantId), state.settings)
        .totalAppCommission,
    0
  );

  const currentMonthPrefix = todayKey.slice(0, 7);
  const monthlyEarnings = state.orders
    .filter((o) => o.status === 'delivered' && o.dateKey.startsWith(currentMonthPrefix))
    .reduce(
      (sum, o) =>
        sum +
        resolveActualOrderCommissions(o, merchantById.get(o.merchantId), state.settings)
          .totalAppCommission,
      0
    );

  return {
    customersToday: Math.max(state.todayVisitors, uniqueCustomers.size),
    ordersTodayCount: ordersToday.length,
    merchantsCount: state.merchants.length,
    couriersCount: state.couriers.length,
    todayDeliveredCount,
    todayDeliveryEarnings,
    monthlyEarnings,
  };
}

export function applyOrderDeliverySettlement(
  state: AppState,
  orderId: string,
  todayKey: string
): AppState {
  const targetOrder = state.orders.find((o) => o.id === orderId);
  if (!targetOrder || targetOrder.settled) {
    return state;
  }

  const targetMerchant = state.merchants.find((m) => m.id === targetOrder.merchantId);
  const resolvedCommissions = resolveActualOrderCommissions(
    targetOrder,
    targetMerchant,
    state.settings
  );

  const updatedOrders: Order[] = state.orders.map((o) =>
    o.id === orderId
      ? {
          ...o,
          status: 'delivered',
          settled: true,
          appCommission: resolvedCommissions.productCommission,
          deliveryAppCommission: resolvedCommissions.deliveryAppCommission,
          merchantBillingPlan: resolvedCommissions.appliedPlan,
        }
      : o
  );

  const cashCollected = Math.max(0, Math.round(targetOrder.total));
  const wageTakenFromCash = Math.min(
    cashCollected,
    Math.max(0, Math.round(targetOrder.courierShare))
  );
  const remainingDueToAdmin = Math.max(0, cashCollected - wageTakenFromCash);

  const updatedCouriers = state.couriers.map((c) =>
    c.id === targetOrder.courierId
      ? {
          ...c,
          deliveriesCount: c.deliveriesCount + 1,
          walletBalance: c.walletBalance + targetOrder.courierShare,
          collectedCashTotal: Math.max(0, Math.round(c.collectedCashTotal ?? 0)) + cashCollected,
          deliveryWagesTaken: Math.max(0, Math.round(c.deliveryWagesTaken ?? 0)) + wageTakenFromCash,
          cashDueToAdmin: Math.max(0, Math.round(c.cashDueToAdmin ?? 0)) + remainingDueToAdmin,
        }
      : c
  );

  const updatedMerchants = state.merchants.map((m) =>
    m.id === targetOrder.merchantId
      ? {
          ...m,
          walletBalance: m.walletBalance + targetOrder.subtotal,
          todaySales: m.todaySales + targetOrder.subtotal,
        }
      : m
  );

  const totalAdminCommission = resolvedCommissions.totalAppCommission;

  const existingRow = state.dailyCommissionLog.find((r) => r.dateKey === todayKey);
  const updatedLog = existingRow
    ? state.dailyCommissionLog.map((r) =>
        r.dateKey === todayKey
          ? {
              ...r,
              deliveries: r.deliveries + 1,
              earnings: r.earnings + totalAdminCommission,
            }
          : r
      )
    : [
        {
          dateKey: todayKey,
          label: 'اليوم',
          deliveries: 1,
          earnings: totalAdminCommission,
        },
        ...state.dailyCommissionLog,
      ];

  const recalculatedWallet = computeActualAdminCommissionsBreakdown({
    orders: updatedOrders,
    merchants: updatedMerchants,
    settings: state.settings,
  }).totalCommissions;

  return {
    ...state,
    orders: updatedOrders,
    couriers: updatedCouriers,
    merchants: updatedMerchants,
    adminWalletBalance: recalculatedWallet,
    dailyCommissionLog: updatedLog,
  };
}

export const MAX_PRODUCT_IMAGES = 10;
export const MAX_PRODUCT_VIDEO_SECONDS = 45;

export function appendProductImages(
  existing: string[],
  incoming: string[],
  maxImages: number = MAX_PRODUCT_IMAGES
): { images: string[]; truncated: boolean } {
  const seen = new Set<string>();
  const combined: string[] = [];
  for (const url of existing) {
    const trimmed = typeof url === 'string' ? url.trim() : '';
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    combined.push(trimmed);
  }
  let truncated = false;
  for (const url of incoming) {
    const trimmed = typeof url === 'string' ? url.trim() : '';
    if (!trimmed || seen.has(trimmed)) continue;
    if (combined.length >= maxImages) {
      truncated = true;
      break;
    }
    seen.add(trimmed);
    combined.push(trimmed);
  }
  return { images: combined, truncated };
}

export function validateVideoDuration(
  durationSec: number,
  maxSeconds: number = MAX_PRODUCT_VIDEO_SECONDS
): { ok: boolean; error?: string } {
  if (!Number.isFinite(durationSec) || durationSec <= 0) {
    return { ok: false, error: 'تعذر قراءة مدة الفيديو، يرجى اختيار ملف فيديو صالح' };
  }
  if (durationSec > maxSeconds) {
    return {
      ok: false,
      error: `مدة الفيديو (${Math.ceil(durationSec)} ثانية) تتجاوز الحد المسموح (${maxSeconds} ثانية)`,
    };
  }
  return { ok: true };
}

export function generateUniqueOrderId(
  existingOrders: Array<Pick<Order, 'id'>>,
  nowMs: number = Date.now()
): string {
  const existingIds = new Set(existingOrders.map((o) => o.id));
  let num = Math.floor(1042 + (Math.abs(nowMs) % 8900));
  while (existingIds.has(`ORD-${num}`)) {
    num += 1;
  }
  return `ORD-${num}`;
}


