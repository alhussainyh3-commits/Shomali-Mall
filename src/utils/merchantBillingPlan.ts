import type {
  AdminSettings,
  AppState,
  CategoryId,
  Merchant,
  MerchantBillingPlanType,
  Order,
} from '../types/marketplace';
import {
  APP_DELIVERY_COMMISSION_PERCENT,
  calculateDeliveryFeeSplit,
} from './deliveryPricing';

export const MERCHANT_SUBSCRIPTION_DURATION_DAYS = 30;
export const MERCHANT_SUBSCRIPTION_DURATION_MS =
  MERCHANT_SUBSCRIPTION_DURATION_DAYS * 24 * 60 * 60 * 1000;

export type MerchantBillingTierId = 'promotional' | 'essential' | 'specialty' | 'standard';

export interface MerchantBillingTier {
  tierId: MerchantBillingTierId;
  monthlyFeeIqd: number;
  commissionPercent: number;
  tierLabel: string;
  categoriesLabel: string;
}

export type MerchantSubscriptionStatus =
  | 'active'
  | 'pending_activation'
  | 'expired'
  | 'commission';

export interface MerchantBillingSummary {
  plan: MerchantBillingPlanType;
  tier: MerchantBillingTier;
  subscriptionStatus: MerchantSubscriptionStatus;
  isSubscriptionActive: boolean;
  effectiveCommissionPercent: number;
  daysRemaining: number;
  expiresAt?: number;
  expiryDateLabel?: string;
  shortLabel: string;
}

export interface MerchantProductCommissionBreakdown {
  subtotal: number;
  commissionPercent: number;
  commissionAmount: number;
  netProfit: number;
  isZeroCommissionSubscription: boolean;
  appliedPlan: MerchantBillingPlanType;
}

const TIER_PROMOTIONAL: MerchantBillingTier = {
  tierId: 'promotional',
  monthlyFeeIqd: 20_000,
  commissionPercent: 2,
  tierLabel: 'فئة البقالة والماركت والمخبز ومنزلي',
  categoriesLabel: 'البقالة، الماركت، المخبز، منزلي',
};

const TIER_ESSENTIAL: MerchantBillingTier = {
  tierId: 'essential',
  monthlyFeeIqd: 20_000,
  commissionPercent: 2,
  tierLabel: 'فئة البقالة والماركت والمخبز ومنزلي',
  categoriesLabel: 'البقالة، الماركت، المخبز، منزلي',
};

const TIER_SPECIALTY: MerchantBillingTier = {
  tierId: 'specialty',
  monthlyFeeIqd: 25_000,
  commissionPercent: 4,
  tierLabel: 'فئة الصيدلية والحلويات والمكتبة',
  categoriesLabel: 'الصيدلية، الحلويات، مكتبة',
};

const TIER_STANDARD: MerchantBillingTier = {
  tierId: 'standard',
  monthlyFeeIqd: 30_000,
  commissionPercent: 6,
  tierLabel: 'فئة المطاعم والكوزمتك والملابس والإلكترونيات',
  categoriesLabel: 'المطاعم، الكوزمتك، الملابس، الإلكترونيات',
};

export function normalizeMerchantBillingPlan(raw?: unknown): MerchantBillingPlanType {
  return raw === 'subscription' ? 'subscription' : 'commission';
}

/**
 * Resolves the exact billing tier (monthly fee & per-order commission %)
 * for a store based on its category and storeType label:
 * - البقالة، الماركت، المخبز، منزلي: 20,000 د.ع أو عمولة 2%
 * - الصيدلية، الحلويات، مكتبة: 25,000 د.ع أو عمولة 4%
 * - المطاعم، الكوزمتك، الملابس، الإلكترونيات: 30,000 د.ع أو عمولة 6%
 */
export function getMerchantCategoryBillingTier(
  category: Exclude<CategoryId, 'all'> | undefined,
  storeType?: string
): MerchantBillingTier {
  const cleanType = (storeType ?? '').trim();

  if (
    category === 'mobiles' ||
    cleanType.includes('إلكترون') ||
    cleanType.includes('الكترون') ||
    cleanType.includes('موبايل')
  ) {
    return TIER_STANDARD;
  }

  // Explicit specialty store types (including مكتبة / قرطاسية) -> 25,000 IQD or 4%
  if (
    cleanType.includes('صيدلية') ||
    cleanType.includes('حلويات') ||
    cleanType.includes('مكتبة') ||
    cleanType.includes('قرطاسية')
  ) {
    return TIER_SPECIALTY;
  }

  // Home-based businesses ("منزلي"): 20,000 IQD / month OR 2% commission
  if (
    category === 'homemade' ||
    (!category &&
      (cleanType.includes('منزلي') ||
        cleanType.includes('بيتي') ||
        cleanType.includes('مشاريع منزلية')))
  ) {
    return TIER_PROMOTIONAL;
  }

  // Explicit bakery/pastry/grocery/market store types -> 20,000 IQD or 2%
  if (
    cleanType.includes('مخبز') ||
    cleanType.includes('معجنات') ||
    cleanType.includes('فرن') ||
    cleanType.includes('خضرة') ||
    cleanType.includes('بقالة') ||
    cleanType.includes('سوبر ماركت') ||
    cleanType.includes('ماركت')
  ) {
    return TIER_ESSENTIAL;
  }

  if (category === 'produce' || category === 'supermarket') {
    return TIER_ESSENTIAL;
  }

  if (category === 'pharmacy' || category === 'sweets') {
    return TIER_SPECIALTY;
  }

  return TIER_STANDARD;
}

/**
 * Returns the lifecycle state of a merchant's billing plan.
 */
export function getMerchantSubscriptionState(
  merchant: Pick<Merchant, 'billingPlan' | 'subscriptionExpiresAt'>,
  nowMs: number = Date.now()
): MerchantSubscriptionStatus {
  const plan = normalizeMerchantBillingPlan(merchant.billingPlan);
  if (plan !== 'subscription') {
    return 'commission';
  }
  const expiresAt = merchant.subscriptionExpiresAt;
  if (typeof expiresAt !== 'number' || !Number.isFinite(expiresAt) || expiresAt <= 0) {
    return 'pending_activation';
  }
  return expiresAt > nowMs ? 'active' : 'expired';
}

export function isMerchantSubscriptionActive(
  merchant: Pick<Merchant, 'billingPlan' | 'subscriptionExpiresAt'> | null | undefined,
  nowMs: number = Date.now()
): boolean {
  if (!merchant) return false;
  return getMerchantSubscriptionState(merchant, nowMs) === 'active';
}

/**
 * Formats a timestamp as YYYY/MM/DD in Western numerals for clear Arabic RTL badges.
 */
export function formatSubscriptionDate(timestamp?: number): string {
  if (typeof timestamp !== 'number' || !Number.isFinite(timestamp) || timestamp <= 0) {
    return '';
  }
  const date = new Date(timestamp);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}/${month}/${day}`;
}

/**
 * Computes the effective product commission rate (%) for a merchant:
 * - 0% when on an active monthly subscription
 * - Explicit admin custom `commissionRatePercent` override if configured
 * - Otherwise the category tier commission (2%, 4%, or 6%)
 */
export function getEffectiveMerchantProductCommissionPercent(
  merchant:
    | Pick<
        Merchant,
        'category' | 'storeType' | 'billingPlan' | 'subscriptionExpiresAt' | 'commissionRatePercent'
      >
    | null
    | undefined,
  nowMs: number = Date.now()
): number {
  if (!merchant) return TIER_STANDARD.commissionPercent;
  if (isMerchantSubscriptionActive(merchant, nowMs)) {
    return 0;
  }
  if (
    typeof merchant.commissionRatePercent === 'number' &&
    Number.isFinite(merchant.commissionRatePercent) &&
    merchant.commissionRatePercent >= 0
  ) {
    return merchant.commissionRatePercent;
  }
  return getMerchantCategoryBillingTier(merchant.category, merchant.storeType).commissionPercent;
}

/**
 * Calculates product commission strictly on products subtotal (excluding delivery fee).
 */
export function calculateMerchantProductCommission(
  subtotal: number,
  merchant:
    | Pick<
        Merchant,
        'category' | 'storeType' | 'billingPlan' | 'subscriptionExpiresAt' | 'commissionRatePercent'
      >
    | null
    | undefined,
  nowMs: number = Date.now()
): MerchantProductCommissionBreakdown {
  const safeSubtotal = Number.isFinite(subtotal) ? Math.max(0, Math.round(subtotal)) : 0;
  const activeSub = isMerchantSubscriptionActive(merchant, nowMs);
  const commissionPercent = getEffectiveMerchantProductCommissionPercent(merchant, nowMs);
  const commissionAmount = activeSub
    ? 0
    : Math.min(safeSubtotal, Math.round((safeSubtotal * commissionPercent) / 100));
  const netProfit = Math.max(0, safeSubtotal - commissionAmount);

  return {
    subtotal: safeSubtotal,
    commissionPercent,
    commissionAmount,
    netProfit,
    isZeroCommissionSubscription: activeSub,
    appliedPlan: activeSub ? 'subscription' : 'commission',
  };
}

/**
 * Returns full display metadata for Admin and Merchant dashboards.
 */
export function getMerchantBillingSummary(
  merchant: Pick<
    Merchant,
    'category' | 'storeType' | 'billingPlan' | 'subscriptionExpiresAt' | 'commissionRatePercent'
  >,
  nowMs: number = Date.now()
): MerchantBillingSummary {
  const plan = normalizeMerchantBillingPlan(merchant.billingPlan);
  const tier = getMerchantCategoryBillingTier(merchant.category, merchant.storeType);
  const subscriptionStatus = getMerchantSubscriptionState(merchant, nowMs);
  const isSubscriptionActive = subscriptionStatus === 'active';
  const effectiveCommissionPercent = getEffectiveMerchantProductCommissionPercent(merchant, nowMs);

  const expiresAt =
    typeof merchant.subscriptionExpiresAt === 'number' &&
    Number.isFinite(merchant.subscriptionExpiresAt)
      ? merchant.subscriptionExpiresAt
      : undefined;

  const daysRemaining =
    isSubscriptionActive && expiresAt
      ? Math.max(1, Math.ceil((expiresAt - nowMs) / (24 * 60 * 60 * 1000)))
      : 0;
  const expiryDateLabel = expiresAt ? formatSubscriptionDate(expiresAt) : undefined;

  let shortLabel: string;
  if (plan === 'subscription') {
    if (subscriptionStatus === 'active' && expiryDateLabel) {
      shortLabel = `اشتراك شهري · ينتهي ${expiryDateLabel}`;
    } else if (subscriptionStatus === 'expired' && expiryDateLabel) {
      shortLabel = `اشتراك منتهي (${expiryDateLabel}) · عمولة ${effectiveCommissionPercent}%`;
    } else {
      shortLabel = `اشتراك شهري · بانتظار التفعيل`;
    }
  } else {
    shortLabel = `عمولة ${effectiveCommissionPercent}%`;
  }

  return {
    plan,
    tier,
    subscriptionStatus,
    isSubscriptionActive,
    effectiveCommissionPercent,
    daysRemaining,
    expiresAt,
    expiryDateLabel,
    shortLabel,
  };
}

/**
 * Activates or renews a merchant's monthly subscription by 30 days.
 * If already active, extends from current expiry; otherwise starts from nowMs.
 */
export function activateOrRenewMerchantSubscription<
  T extends Pick<Merchant, 'billingPlan' | 'subscriptionStartedAt' | 'subscriptionExpiresAt'>,
>(
  merchant: T,
  nowMs: number = Date.now(),
  durationDays: number = MERCHANT_SUBSCRIPTION_DURATION_DAYS
): T {
  const safeDays = Math.max(1, Math.round(durationDays));
  const durationMs = safeDays * 24 * 60 * 60 * 1000;
  const currentExpiry =
    typeof merchant.subscriptionExpiresAt === 'number' &&
    Number.isFinite(merchant.subscriptionExpiresAt)
      ? merchant.subscriptionExpiresAt
      : 0;
  const baseTime = currentExpiry > nowMs ? currentExpiry : nowMs;
  const nextExpiry = baseTime + durationMs;

  return {
    ...merchant,
    billingPlan: 'subscription',
    subscriptionStartedAt:
      currentExpiry > nowMs && merchant.subscriptionStartedAt
        ? merchant.subscriptionStartedAt
        : nowMs,
    subscriptionExpiresAt: nextExpiry,
  };
}

/**
 * Switches a merchant's billing plan between 'subscription' and 'commission':
 * - Switching to 'commission' immediately zeroes/clears any active monthly subscription
 *   (`subscriptionStartedAt` and `subscriptionExpiresAt` become `undefined`).
 * - Switching from 'commission' (or an inactive/expired subscription) to 'subscription'
 *   immediately activates a brand-new 30-day month starting from `nowMs`.
 * - Saving 'subscription' on an already-active subscriber preserves the existing active expiry.
 */
export function switchMerchantBillingPlan<
  T extends Pick<Merchant, 'billingPlan' | 'subscriptionStartedAt' | 'subscriptionExpiresAt'>,
>(
  merchant: T,
  nextPlan: MerchantBillingPlanType,
  nowMs: number = Date.now(),
  durationDays: number = MERCHANT_SUBSCRIPTION_DURATION_DAYS
): T {
  if (nextPlan === 'commission') {
    return {
      ...merchant,
      billingPlan: 'commission',
      subscriptionStartedAt: undefined,
      subscriptionExpiresAt: undefined,
    };
  }

  const currentPlan = normalizeMerchantBillingPlan(merchant.billingPlan);
  const hasActiveSubscription =
    currentPlan === 'subscription' &&
    typeof merchant.subscriptionExpiresAt === 'number' &&
    Number.isFinite(merchant.subscriptionExpiresAt) &&
    merchant.subscriptionExpiresAt > nowMs;

  if (hasActiveSubscription) {
    return {
      ...merchant,
      billingPlan: 'subscription',
    };
  }

  const safeDays = Math.max(1, Math.round(durationDays));
  const durationMs = safeDays * 24 * 60 * 60 * 1000;

  return {
    ...merchant,
    billingPlan: 'subscription',
    subscriptionStartedAt: nowMs,
    subscriptionExpiresAt: nowMs + durationMs,
  };
}

export interface ResolvedOrderCommissions {
  productCommission: number;
  deliveryAppCommission: number;
  totalAppCommission: number;
  appliedPlan: MerchantBillingPlanType;
  commissionPercent: number;
}

export interface ActualAdminCommissionsBreakdown {
  productCommissionsTotal: number;
  deliveryCommissionsTotal: number;
  totalCommissions: number;
  deliveredOrdersCount: number;
}

/**
 * Authoritatively resolves an order's real app commissions under the current business model:
 * 1) Product commission from merchant:
 *    - 0 IQD when on an active monthly subscription (25k / 30k / 35k IQD)
 *    - Strictly percentage of subtotal (2% / 4% / 6% or explicit admin %) otherwise
 *    - NEVER uses the abolished legacy flat 250 IQD order commission
 * 2) Delivery share from delivery fee:
 *    - Strictly 20% (or configured deliveryAppSharePercent) of the delivery fee
 */
export function resolveActualOrderCommissions(
  order: Pick<
    Order,
    | 'subtotal'
    | 'deliveryFee'
    | 'appCommission'
    | 'deliveryAppCommission'
    | 'merchantBillingPlan'
    | 'status'
    | 'createdAt'
  > & {
    isExternal?: boolean;
    orderType?: Order['orderType'];
  },
  merchant?:
    | Pick<
        Merchant,
        'category' | 'storeType' | 'billingPlan' | 'subscriptionExpiresAt' | 'commissionRatePercent'
      >
    | null,
  settings?: Pick<AdminSettings, 'deliveryAppSharePercent'> | null,
  nowMs: number = Date.now()
): ResolvedOrderCommissions {
  if (order.status === 'cancelled') {
    return {
      productCommission: 0,
      deliveryAppCommission: 0,
      totalAppCommission: 0,
      appliedPlan: normalizeMerchantBillingPlan(order.merchantBillingPlan),
      commissionPercent: 0,
    };
  }

  const safeSubtotal = Number.isFinite(order.subtotal) ? Math.max(0, Math.round(order.subtotal)) : 0;
  const referenceTime =
    typeof order.createdAt === 'number' && Number.isFinite(order.createdAt) && order.createdAt > 0
      ? order.createdAt
      : nowMs;

  let productCommission = 0;
  let appliedPlan: MerchantBillingPlanType = 'commission';
  let commissionPercent = 0;

  const isExternalOrder = Boolean(order.isExternal) || order.orderType === 'external';

  if (isExternalOrder) {
    // External delivery orders ALWAYS incur 0 IQD sales commission on products;
    // the platform earns strictly its 20% share of the delivery fee.
    productCommission = 0;
    appliedPlan = normalizeMerchantBillingPlan(order.merchantBillingPlan ?? merchant?.billingPlan);
    commissionPercent = 0;
  } else if (order.merchantBillingPlan === 'subscription') {
    productCommission = 0;
    appliedPlan = 'subscription';
    commissionPercent = 0;
  } else if (merchant) {
    const breakdown = calculateMerchantProductCommission(safeSubtotal, merchant, referenceTime);
    productCommission = breakdown.commissionAmount;
    appliedPlan = breakdown.appliedPlan;
    commissionPercent = breakdown.commissionPercent;
  } else if (order.merchantBillingPlan === 'commission') {
    const rawCommission = Number.isFinite(order.appCommission)
      ? Math.max(0, Math.round(order.appCommission))
      : 0;
    productCommission = Math.min(safeSubtotal, rawCommission);
    appliedPlan = 'commission';
    commissionPercent =
      safeSubtotal > 0 ? Math.round((productCommission / safeSubtotal) * 1000) / 10 : 0;
  } else {
    // Legacy order with no merchant record and no billing plan tag:
    // Never trust legacy flat 250 IQD — recalculate strictly as standard % of subtotal.
    commissionPercent = TIER_STANDARD.commissionPercent;
    productCommission =
      safeSubtotal > 0
        ? Math.min(safeSubtotal, Math.round((safeSubtotal * commissionPercent) / 100))
        : 0;
    appliedPlan = 'commission';
  }

  const safeDeliveryFee = Number.isFinite(order.deliveryFee)
    ? Math.max(0, Math.round(order.deliveryFee))
    : 0;
  const appSharePercent =
    typeof settings?.deliveryAppSharePercent === 'number' &&
    Number.isFinite(settings.deliveryAppSharePercent)
      ? settings.deliveryAppSharePercent
      : APP_DELIVERY_COMMISSION_PERCENT;

  let deliveryAppCommission = 0;
  if (
    typeof order.deliveryAppCommission === 'number' &&
    Number.isFinite(order.deliveryAppCommission) &&
    order.deliveryAppCommission > 0
  ) {
    deliveryAppCommission = Math.min(safeDeliveryFee, Math.round(order.deliveryAppCommission));
  } else if (safeDeliveryFee > 0) {
    deliveryAppCommission = calculateDeliveryFeeSplit(
      safeDeliveryFee,
      appSharePercent
    ).appDeliveryCommission;
  }

  return {
    productCommission,
    deliveryAppCommission,
    totalAppCommission: productCommission + deliveryAppCommission,
    appliedPlan,
    commissionPercent,
  };
}

/**
 * Computes the live, authoritative Admin commissions total exclusively from delivered orders
 * (merchant % product commissions + 20% delivery fee share).
 * Returns 0 IQD when there are no delivered orders — never returns stale/legacy flat 250 IQD.
 */
export function computeActualAdminCommissionsBreakdown(
  state: Pick<AppState, 'orders' | 'merchants' | 'settings'>,
  nowMs: number = Date.now()
): ActualAdminCommissionsBreakdown {
  const merchantById = new Map(state.merchants.map((m) => [m.id, m]));
  let productCommissionsTotal = 0;
  let deliveryCommissionsTotal = 0;
  let deliveredOrdersCount = 0;

  for (const order of state.orders) {
    if (order.status !== 'delivered') continue;
    deliveredOrdersCount += 1;
    const merchant = merchantById.get(order.merchantId);
    const resolved = resolveActualOrderCommissions(order, merchant, state.settings, nowMs);
    productCommissionsTotal += resolved.productCommission;
    deliveryCommissionsTotal += resolved.deliveryAppCommission;
  }

  return {
    productCommissionsTotal,
    deliveryCommissionsTotal,
    totalCommissions: productCommissionsTotal + deliveryCommissionsTotal,
    deliveredOrdersCount,
  };
}

