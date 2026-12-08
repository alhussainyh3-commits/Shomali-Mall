import test from 'node:test';
import assert from 'node:assert/strict';
import type { Merchant, Order } from '../types/marketplace';
import { EXTRA_KM_FEE_IQD } from './deliveryPricing';
import {
  MERCHANT_SUBSCRIPTION_DURATION_DAYS,
  MERCHANT_SUBSCRIPTION_DURATION_MS,
  activateOrRenewMerchantSubscription,
  calculateMerchantProductCommission,
  computeActualAdminCommissionsBreakdown,
  formatSubscriptionDate,
  getEffectiveMerchantProductCommissionPercent,
  getMerchantBillingSummary,
  getMerchantCategoryBillingTier,
  getMerchantSubscriptionState,
  isMerchantSubscriptionActive,
  resolveActualOrderCommissions,
  switchMerchantBillingPlan,
} from './merchantBillingPlan';

function makeMerchant(overrides: Partial<Merchant> = {}): Merchant {
  return {
    id: 'm-test',
    storeName: 'متجر تجريبي',
    ownerName: 'أحمد',
    phone: '07801234567',
    category: 'restaurants',
    image: '',
    status: 'approved',
    rating: 5,
    ratingCount: 1,
    walletBalance: 0,
    todaySales: 0,
    address: 'الشوملي',
    ...overrides,
  };
}

test('getMerchantCategoryBillingTier assigns exact 3 tiers by store category, bakery, library, and homemade', () => {
  // Tier 1: البقالة، الماركت، المخبز، منزلي -> 20,000 IQD or 2%
  const produce = getMerchantCategoryBillingTier('produce');
  assert.equal(produce.monthlyFeeIqd, 20_000);
  assert.equal(produce.commissionPercent, 2);

  const supermarket = getMerchantCategoryBillingTier('supermarket');
  assert.equal(supermarket.monthlyFeeIqd, 20_000);
  assert.equal(supermarket.commissionPercent, 2);

  const bakery = getMerchantCategoryBillingTier('restaurants', 'مخبز ومعجنات');
  assert.equal(bakery.monthlyFeeIqd, 20_000);
  assert.equal(bakery.commissionPercent, 2);

  const homemade = getMerchantCategoryBillingTier('homemade');
  assert.equal(homemade.monthlyFeeIqd, 20_000);
  assert.equal(homemade.commissionPercent, 2);

  // Tier 2: الصيدلية، الحلويات، مكتبة -> 25,000 IQD or 4%
  const pharmacy = getMerchantCategoryBillingTier('pharmacy');
  assert.equal(pharmacy.monthlyFeeIqd, 25_000);
  assert.equal(pharmacy.commissionPercent, 4);

  const sweets = getMerchantCategoryBillingTier('sweets');
  assert.equal(sweets.monthlyFeeIqd, 25_000);
  assert.equal(sweets.commissionPercent, 4);

  const library = getMerchantCategoryBillingTier('supermarket', 'مكتبة');
  assert.equal(library.monthlyFeeIqd, 25_000);
  assert.equal(library.commissionPercent, 4);

  // Tier 3: المطاعم، الكوزمتك، الملابس، الإلكترونيات -> 30,000 IQD or 6%
  for (const cat of ['restaurants', 'cosmetics', 'clothing', 'mobiles'] as const) {
    const tier = getMerchantCategoryBillingTier(cat);
    assert.equal(tier.monthlyFeeIqd, 30_000);
    assert.equal(tier.commissionPercent, 6);
    assert.ok(tier.categoriesLabel.includes('الإلكترونيات'));
    assert.equal(tier.categoriesLabel.includes('الموبايلات'), false);
  }
  const electronicsByType = getMerchantCategoryBillingTier('mobiles', 'الإلكترونيات');
  assert.equal(electronicsByType.monthlyFeeIqd, 30_000);
  assert.equal(electronicsByType.commissionPercent, 6);
  const legacyMobilesByType = getMerchantCategoryBillingTier('mobiles', 'موبايلات');
  assert.equal(legacyMobilesByType.monthlyFeeIqd, 30_000);
  assert.equal(legacyMobilesByType.commissionPercent, 6);
});

test('calculateMerchantProductCommission charges 0 IQD for active monthly subscription and full net profit', () => {
  const now = Date.parse('2026-11-20T12:00:00Z');
  const restaurant = makeMerchant({
    category: 'restaurants',
    billingPlan: 'subscription',
    subscriptionStartedAt: now - 5 * 86_400_000,
    subscriptionExpiresAt: now + 25 * 86_400_000,
  });

  assert.equal(isMerchantSubscriptionActive(restaurant, now), true);
  assert.equal(getMerchantSubscriptionState(restaurant, now), 'active');
  assert.equal(getEffectiveMerchantProductCommissionPercent(restaurant, now), 0);

  const breakdown = calculateMerchantProductCommission(50_000, restaurant, now);
  assert.equal(breakdown.commissionPercent, 0);
  assert.equal(breakdown.commissionAmount, 0);
  assert.equal(breakdown.netProfit, 50_000);
  assert.equal(breakdown.isZeroCommissionSubscription, true);
  assert.equal(breakdown.appliedPlan, 'subscription');
});

test('calculateMerchantProductCommission applies 2%, 4%, 6% strictly on product subtotal when on commission plan or expired subscription', () => {
  const now = Date.parse('2026-11-20T12:00:00Z');

  // Produce (2%) on 20,000 subtotal => 400 IQD commission, 19,600 net
  const produce = makeMerchant({ category: 'produce', billingPlan: 'commission' });
  const r1 = calculateMerchantProductCommission(20_000, produce, now);
  assert.equal(r1.commissionPercent, 2);
  assert.equal(r1.commissionAmount, 400);
  assert.equal(r1.netProfit, 19_600);

  // Pharmacy (4%) on 25,000 subtotal => 1,000 IQD commission, 24,000 net
  const pharmacy = makeMerchant({ category: 'pharmacy', billingPlan: 'commission' });
  const r2 = calculateMerchantProductCommission(25_000, pharmacy, now);
  assert.equal(r2.commissionPercent, 4);
  assert.equal(r2.commissionAmount, 1_000);
  assert.equal(r2.netProfit, 24_000);

  // Clothing (6%) on 30,000 subtotal => 1,800 IQD commission, 28,200 net
  const clothing = makeMerchant({ category: 'clothing', billingPlan: 'commission' });
  const r3 = calculateMerchantProductCommission(30_000, clothing, now);
  assert.equal(r3.commissionPercent, 6);
  assert.equal(r3.commissionAmount, 1_800);
  assert.equal(r3.netProfit, 28_200);

  // Expired subscription falls back to category commission rate until admin renews
  const expiredSub = makeMerchant({
    category: 'sweets',
    billingPlan: 'subscription',
    subscriptionExpiresAt: now - 1000,
  });
  assert.equal(getMerchantSubscriptionState(expiredSub, now), 'expired');
  const r4 = calculateMerchantProductCommission(10_000, expiredSub, now);
  assert.equal(r4.commissionPercent, 4);
  assert.equal(r4.commissionAmount, 400);
  assert.equal(r4.isZeroCommissionSubscription, false);

  // Pending activation subscription (merchant selected subscription on signup, admin hasn't activated yet)
  const pendingSub = makeMerchant({
    category: 'supermarket',
    billingPlan: 'subscription',
  });
  assert.equal(getMerchantSubscriptionState(pendingSub, now), 'pending_activation');
  const r5 = calculateMerchantProductCommission(10_000, pendingSub, now);
  assert.equal(r5.commissionPercent, 2);
  assert.equal(r5.commissionAmount, 200);
});

test('activateOrRenewMerchantSubscription activates 30 days and stacks renewals cleanly', () => {
  const now = Date.parse('2026-11-01T10:00:00Z');
  const base = makeMerchant({ category: 'pharmacy', billingPlan: 'commission' });

  const activated = activateOrRenewMerchantSubscription(base, now);
  assert.equal(activated.billingPlan, 'subscription');
  assert.equal(activated.subscriptionStartedAt, now);
  assert.equal(activated.subscriptionExpiresAt, now + MERCHANT_SUBSCRIPTION_DURATION_MS);
  assert.equal(MERCHANT_SUBSCRIPTION_DURATION_DAYS, 30);

  // Renewing 10 days later extends from existing expiry (20 + 30 = 50 days from day 10)
  const tenDaysLater = now + 10 * 86_400_000;
  const renewed = activateOrRenewMerchantSubscription(activated, tenDaysLater);
  assert.equal(renewed.subscriptionStartedAt, now);
  assert.equal(renewed.subscriptionExpiresAt, now + 2 * MERCHANT_SUBSCRIPTION_DURATION_MS);

  const summary = getMerchantBillingSummary(renewed, tenDaysLater);
  assert.equal(summary.isSubscriptionActive, true);
  assert.equal(summary.daysRemaining, 50);
  assert.equal(summary.expiryDateLabel, formatSubscriptionDate(renewed.subscriptionExpiresAt));
  assert.match(summary.shortLabel, /اشتراك شهري · ينتهي/);

  // Switching from monthly subscription to commission MUST zero out the monthly subscription completely
  const switchedToCommission = switchMerchantBillingPlan(renewed, 'commission', tenDaysLater);
  assert.equal(switchedToCommission.billingPlan, 'commission');
  assert.equal(switchedToCommission.subscriptionStartedAt, undefined);
  assert.equal(switchedToCommission.subscriptionExpiresAt, undefined);
  assert.equal(isMerchantSubscriptionActive(switchedToCommission, tenDaysLater), false);
  const commissionSummary = getMerchantBillingSummary(switchedToCommission, tenDaysLater);
  assert.equal(commissionSummary.daysRemaining, 0);
  assert.equal(commissionSummary.expiresAt, undefined);
  assert.equal(commissionSummary.expiryDateLabel, undefined);
  assert.equal(commissionSummary.effectiveCommissionPercent, 4);

  // Returning to monthly subscription later MUST activate a brand-new 30-day month from the exact switch moment
  const returnMoment = tenDaysLater + 5 * 86_400_000;
  const returnedToSub = switchMerchantBillingPlan(
    switchedToCommission,
    'subscription',
    returnMoment
  );
  assert.equal(returnedToSub.billingPlan, 'subscription');
  assert.equal(returnedToSub.subscriptionStartedAt, returnMoment);
  assert.equal(returnedToSub.subscriptionExpiresAt, returnMoment + MERCHANT_SUBSCRIPTION_DURATION_MS);
  assert.equal(isMerchantSubscriptionActive(returnedToSub, returnMoment), true);
  const returnedSummary = getMerchantBillingSummary(returnedToSub, returnMoment);
  assert.equal(returnedSummary.daysRemaining, 30);
  assert.equal(returnedSummary.effectiveCommissionPercent, 0);
  assert.equal(
    returnedSummary.expiryDateLabel,
    formatSubscriptionDate(returnMoment + MERCHANT_SUBSCRIPTION_DURATION_MS)
  );

  // Keeping an already-active subscriber on 'subscription' (e.g. saving modal settings) preserves its active expiry
  const keptActive = switchMerchantBillingPlan(
    returnedToSub,
    'subscription',
    returnMoment + 2 * 86_400_000
  );
  assert.equal(keptActive.subscriptionStartedAt, returnMoment);
  assert.equal(keptActive.subscriptionExpiresAt, returnMoment + MERCHANT_SUBSCRIPTION_DURATION_MS);
});

test('resolveActualOrderCommissions & computeActualAdminCommissionsBreakdown purge legacy 250 flat fee while keeping 250/km extra delivery fee intact', () => {
  const now = Date.parse('2026-11-22T12:00:00Z');
  // Distance extra-km fee (250 IQD/km after 3km) MUST remain untouched
  assert.equal(EXTRA_KM_FEE_IQD, 250);

  const supermarket = makeMerchant({
    id: 'm-market',
    category: 'supermarket',
    billingPlan: 'commission',
  });
  const subscribedRestaurant = makeMerchant({
    id: 'm-rest-sub',
    category: 'restaurants',
    billingPlan: 'subscription',
    subscriptionStartedAt: now - 5 * 86_400_000,
    subscriptionExpiresAt: now + 25 * 86_400_000,
  });
  const pharmacy = makeMerchant({
    id: 'm-pharm',
    category: 'pharmacy',
    billingPlan: 'commission',
  });

  // 1) Empty orders => 0 IQD (never legacy 250)
  const emptyBreakdown = computeActualAdminCommissionsBreakdown(
    {
      orders: [],
      merchants: [supermarket, subscribedRestaurant, pharmacy],
      settings: {
        deliveryFee: 1000,
        extraKmFee: 250,
        maxDeliveryFee: 5000,
        maxCoverageKm: 20,
        deliveryAppSharePercent: 20,
        courierDebtLimitIqd: 150000,
        isAppPaused: false,
      },
    },
    now
  );
  assert.equal(emptyBreakdown.totalCommissions, 0);
  assert.equal(emptyBreakdown.productCommissionsTotal, 0);
  assert.equal(emptyBreakdown.deliveryCommissionsTotal, 0);
  assert.equal(emptyBreakdown.deliveredOrdersCount, 0);

  // 2) Legacy DB order on 2% supermarket carrying stale appCommission: 250 and deliveryAppCommission: 0
  const legacyMarketOrder: Order = {
    id: 'ORD-LEGACY-1',
    customerName: 'زبون',
    customerPhone: '07801112233',
    customerAddress: 'الشوملي',
    merchantId: 'm-market',
    merchantName: 'سوبر ماركت',
    courierId: 'c1',
    items: [],
    subtotal: 10_000,
    deliveryFee: 1_000,
    courierShare: 800,
    appCommission: 250, // legacy flat fee!
    deliveryAppCommission: 0,
    total: 11_000,
    paymentMethod: 'cash',
    status: 'delivered',
    createdAt: now - 3600_000,
    dateKey: '2026-11-22',
  };
  const resolvedMarket = resolveActualOrderCommissions(legacyMarketOrder, supermarket, undefined, now);
  assert.equal(resolvedMarket.productCommission, 200); // exact 2% of 10,000 (NOT 250!)
  assert.equal(resolvedMarket.deliveryAppCommission, 200); // exact 20% of 1,000
  assert.equal(resolvedMarket.totalAppCommission, 400);

  // 3) Legacy DB order on active monthly subscription restaurant carrying stale appCommission: 250
  const legacySubOrder: Order = {
    ...legacyMarketOrder,
    id: 'ORD-LEGACY-2',
    merchantId: 'm-rest-sub',
    merchantName: 'مطعم مشترك',
    subtotal: 25_000,
    deliveryFee: 1_500, // 20% = 300 IQD
    appCommission: 250, // legacy flat fee MUST become 0 IQD!
    deliveryAppCommission: 0,
    total: 26_500,
  };
  const resolvedSub = resolveActualOrderCommissions(legacySubOrder, subscribedRestaurant, undefined, now);
  assert.equal(resolvedSub.productCommission, 0);
  assert.equal(resolvedSub.deliveryAppCommission, 300);
  assert.equal(resolvedSub.totalAppCommission, 300);
  assert.equal(resolvedSub.appliedPlan, 'subscription');

  // 4) Non-delivered and cancelled orders MUST NOT count toward "عمولاتي"
  const pendingPharmOrder: Order = {
    ...legacyMarketOrder,
    id: 'ORD-PENDING-3',
    merchantId: 'm-pharm',
    subtotal: 20_000,
    deliveryFee: 1_000,
    appCommission: 800,
    deliveryAppCommission: 200,
    status: 'on_the_way',
  };
  const cancelledOrder: Order = {
    ...legacyMarketOrder,
    id: 'ORD-CANCELLED-4',
    status: 'cancelled',
  };

  const fullBreakdown = computeActualAdminCommissionsBreakdown(
    {
      orders: [legacyMarketOrder, legacySubOrder, pendingPharmOrder, cancelledOrder],
      merchants: [supermarket, subscribedRestaurant, pharmacy],
      settings: {
        deliveryFee: 1000,
        extraKmFee: 250,
        maxDeliveryFee: 5000,
        maxCoverageKm: 20,
        deliveryAppSharePercent: 20,
        courierDebtLimitIqd: 150000,
        isAppPaused: false,
      },
    },
    now
  );
  assert.equal(fullBreakdown.deliveredOrdersCount, 2);
  assert.equal(fullBreakdown.productCommissionsTotal, 200); // 200 + 0
  assert.equal(fullBreakdown.deliveryCommissionsTotal, 500); // 200 + 300
  assert.equal(fullBreakdown.totalCommissions, 700); // 400 + 300
});

test('homemade category ("منزلي") maps to promotional tier (20,000 IQD monthly or 2% commission)', () => {
  const now = Date.parse('2026-11-22T12:00:00Z');

  // Direct category lookup
  const homemadeTier = getMerchantCategoryBillingTier('homemade');
  assert.equal(homemadeTier.tierId, 'promotional');
  assert.equal(homemadeTier.monthlyFeeIqd, 20_000);
  assert.equal(homemadeTier.commissionPercent, 2);
  assert.match(homemadeTier.tierLabel, /منزلي/);

  // Selecting homemade overrides any previously selected storeType label (e.g. خضرة or مطعم)
  const overridden = getMerchantCategoryBillingTier('homemade', 'خضرة');
  assert.equal(overridden.tierId, 'promotional');
  assert.equal(overridden.monthlyFeeIqd, 20_000);
  assert.equal(overridden.commissionPercent, 2);

  // Commission plan: exact 2% on product sales
  const homemadeCommissionStore = makeMerchant({
    id: 'm-home-1',
    category: 'homemade',
    storeType: 'منزلي',
    billingPlan: 'commission',
  });
  const breakdown = calculateMerchantProductCommission(15_000, homemadeCommissionStore, now);
  assert.equal(breakdown.commissionPercent, 2);
  assert.equal(breakdown.commissionAmount, 300);
  assert.equal(breakdown.netProfit, 14_700);

  // Active subscription plan: 0% commission on orders + 20,000 IQD monthly tier
  const homemadeSubStore = activateOrRenewMerchantSubscription(homemadeCommissionStore, now);
  const subSummary = getMerchantBillingSummary(homemadeSubStore, now);
  assert.equal(subSummary.tier.monthlyFeeIqd, 20_000);
  assert.equal(subSummary.effectiveCommissionPercent, 0);
  const subBreakdown = calculateMerchantProductCommission(15_000, homemadeSubStore, now);
  assert.equal(subBreakdown.commissionAmount, 0);
  assert.equal(subBreakdown.netProfit, 15_000);
});

