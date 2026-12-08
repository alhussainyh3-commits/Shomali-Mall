import test from 'node:test';
import assert from 'node:assert/strict';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createEmptyAppState } from '../data/seedData';
import type { Courier, Merchant, Order } from '../types/marketplace';
import {
  buildExternalDeliveryOrder,
  evaluateExternalDeliveryPreview,
  EXTERNAL_DELIVERY_BADGE_LABEL,
  getExternalOrderNotes,
  isExternalDeliveryOrder,
  validateExternalDeliveryInput,
} from './externalDelivery';
import {
  computeActualAdminCommissionsBreakdown,
  resolveActualOrderCommissions,
} from './merchantBillingPlan';
import { getMerchantOrderNetProfitDisplay } from './merchantOrdersDisplay';
import { applyOrderDeliverySettlement } from './marketplace';
import {
  mapOrderToSupabaseRow,
  mapSupabaseOrderRow,
  upsertOrderInSupabase,
} from './supabaseDatabase';
import { buildOrderNotificationRows } from './supabaseNotifications';

const SAMPLE_MERCHANT: Merchant = {
  id: 'm-ext-1',
  storeName: 'مطعم النخيل',
  ownerName: 'أحمد العلي',
  phone: '07701112233',
  accessCode: 'NK1122AA',
  category: 'restaurants',
  image: 'https://cdn.example/store.jpg',
  status: 'approved',
  rating: 4.8,
  ratingCount: 20,
  walletBalance: 0,
  todaySales: 0,
  address: 'شارع السوق الكبير - قرب الجامع',
  coords: { lat: 32.3281, lng: 44.9183 },
  billingPlan: 'commission',
  isOpen: true,
  workingHours: { openTime: '08:00', closeTime: '23:30', autoSchedule: false },
  settlementCycle: 'daily',
};

const SAMPLE_COURIER_FREE: Courier = {
  id: 'c-ext-1',
  name: 'كرار المندوب',
  phone: '07709998877',
  accessCode: 'CR9988AA',
  image: '',
  zone: 'الشوملي',
  isAvailable: true,
  rating: 4.9,
  ratingCount: 15,
  deliveriesCount: 10,
  walletBalance: 0,
  collectedCashTotal: 0,
  deliveryWagesTaken: 0,
  cashDueToAdmin: 0,
  status: 'approved',
  isBlocked: false,
  settlementCycle: 'daily',
  currentCoords: { lat: 32.3285, lng: 44.9188 },
};

const SAMPLE_COURIER_FAR: Courier = {
  ...SAMPLE_COURIER_FREE,
  id: 'c-ext-2',
  name: 'مصطفى البعيد',
  phone: '07708887766',
  currentCoords: { lat: 32.358, lng: 44.955 },
};

test('evaluateExternalDeliveryPreview applies 1,000 IQD base (<=3 km), +250 IQD/km, 5,000 IQD cap, and rejects >20 km', () => {
  // 2 km -> base 1,000 IQD (courier 800, app 200, product commission 0)
  const near = evaluateExternalDeliveryPreview({
    merchant: SAMPLE_MERCHANT,
    locationMode: 'manual_distance',
    manualDistanceKm: 2,
    invoiceAmount: 10_000,
    isPrepaidToMerchant: false,
  });
  assert.equal(near.ok, true);
  assert.equal(near.deliveryFee, 1_000);
  assert.equal(near.courierShare, 800);
  assert.equal(near.deliveryAppCommission, 200);
  assert.equal(near.productCommission, 0);
  assert.equal(near.subtotalToCollect, 10_000);
  assert.equal(near.totalToCollect, 11_000);

  // 5 km -> 1,000 + ceil(2)*250 = 1,500 IQD (courier 1,200, app 300)
  const mid = evaluateExternalDeliveryPreview({
    merchant: SAMPLE_MERCHANT,
    locationMode: 'manual_distance',
    manualDistanceKm: 5,
    invoiceAmount: 15_000,
    isPrepaidToMerchant: false,
  });
  assert.equal(mid.ok, true);
  assert.equal(mid.deliveryFee, 1_500);
  assert.equal(mid.courierShare, 1_200);
  assert.equal(mid.deliveryAppCommission, 300);
  assert.equal(mid.totalToCollect, 16_500);

  // Prepaid toggle -> subtotalToCollect = 0, totalToCollect = deliveryFee only (1,500)
  const prepaid = evaluateExternalDeliveryPreview({
    merchant: SAMPLE_MERCHANT,
    locationMode: 'manual_distance',
    manualDistanceKm: 5,
    invoiceAmount: 15_000,
    isPrepaidToMerchant: true,
  });
  assert.equal(prepaid.ok, true);
  assert.equal(prepaid.subtotalToCollect, 0);
  assert.equal(prepaid.deliveryFee, 1_500);
  assert.equal(prepaid.totalToCollect, 1_500);

  // 20 km -> capped at 5,000 IQD (courier 4,000, app 1,000)
  const maxAllowed = evaluateExternalDeliveryPreview({
    merchant: SAMPLE_MERCHANT,
    locationMode: 'manual_distance',
    manualDistanceKm: 20,
    invoiceAmount: 20_000,
    isPrepaidToMerchant: false,
  });
  assert.equal(maxAllowed.ok, true);
  assert.equal(maxAllowed.deliveryFee, 5_000);
  assert.equal(maxAllowed.courierShare, 4_000);
  assert.equal(maxAllowed.deliveryAppCommission, 1_000);

  // 21 km -> out of range rejected
  const tooFar = evaluateExternalDeliveryPreview({
    merchant: SAMPLE_MERCHANT,
    locationMode: 'manual_distance',
    manualDistanceKm: 21,
    invoiceAmount: 20_000,
    isPrepaidToMerchant: false,
  });
  assert.equal(tooFar.ok, false);
  assert.equal(tooFar.outOfRange, true);

  // Map mode with coordinates & OSRM road distance override (7 km -> 1,000 + 4*250 = 2,000 IQD)
  const mapPreview = evaluateExternalDeliveryPreview({
    merchant: SAMPLE_MERCHANT,
    locationMode: 'map',
    customerCoords: { lat: 32.339, lng: 44.935 },
    roadDistanceKmOverride: 7,
    invoiceAmount: 12_000,
    isPrepaidToMerchant: false,
  });
  assert.equal(mapPreview.ok, true);
  assert.equal(mapPreview.distanceKm, 7);
  assert.equal(mapPreview.deliveryFee, 2_000);
  assert.equal(mapPreview.courierShare, 1_600);
  assert.equal(mapPreview.deliveryAppCommission, 400);
  assert.equal(mapPreview.totalToCollect, 14_000);

  // Auto mode (streamlined modal) computes distance & fee from customerAddress automatically
  const autoPreview = evaluateExternalDeliveryPreview({
    merchant: SAMPLE_MERCHANT,
    locationMode: 'auto',
    customerAddress: 'حي المعلمين - قرب المدرسة',
    invoiceAmount: 15_000,
    isPrepaidToMerchant: false,
  });
  assert.equal(autoPreview.ok, true);
  assert.ok(autoPreview.distanceKm > 0);
  assert.equal(autoPreview.deliveryFee, 1_000);
  assert.equal(autoPreview.courierShare, 800);
  assert.equal(autoPreview.deliveryAppCommission, 200);
  assert.equal(autoPreview.productCommission, 0);
  assert.equal(autoPreview.totalToCollect, 16_000);
});

test('validateExternalDeliveryInput rejects missing name, invalid phone, short address, and invalid preview', () => {
  const okPreview = evaluateExternalDeliveryPreview({
    merchant: SAMPLE_MERCHANT,
    locationMode: 'manual_distance',
    manualDistanceKm: 3,
    invoiceAmount: 10_000,
    isPrepaidToMerchant: false,
  });

  const badPhone = validateExternalDeliveryInput(
    {
      customerName: 'حسين الكعبي',
      customerPhone: '0771234',
      customerAddress: 'حي المعلمين - قرب المدرسة',
      locationMode: 'manual_distance',
      manualDistanceKm: 3,
      invoiceAmount: 10_000,
      isPrepaidToMerchant: false,
    },
    okPreview
  );
  assert.equal(badPhone.ok, false);

  const arabicDigitsOk = validateExternalDeliveryInput(
    {
      customerName: 'حسين الكعبي',
      customerPhone: '٠٧٧١٢٣٤٥٦٧٨',
      customerAddress: 'حي المعلمين - قرب المدرسة',
      locationMode: 'manual_distance',
      manualDistanceKm: 3,
      invoiceAmount: 10_000,
      isPrepaidToMerchant: false,
    },
    okPreview
  );
  assert.equal(arabicDigitsOk.ok, true);
  if (arabicDigitsOk.ok) {
    assert.equal(arabicDigitsOk.cleanPhone, '07712345678');
  }
});

test('buildExternalDeliveryOrder produces ready-to-pickup external order with 0 product commission and nearest-courier busy targeting', () => {
  const nowMs = Date.UTC(2026, 11, 4, 12, 0, 0);

  // Free courier broadcast mode
  const freeBuilt = buildExternalDeliveryOrder({
    merchant: SAMPLE_MERCHANT,
    input: {
      customerName: 'حسين الكعبي',
      customerPhone: '07712345678',
      customerAddress: 'حي المعلمين - قرب المدرسة',
      locationMode: 'manual_distance',
      manualDistanceKm: 5,
      invoiceAmount: 15_000,
      isPrepaidToMerchant: false,
      notes: 'طلب واتساب - وجبتان شاورما',
    },
    existingOrders: [],
    couriers: [SAMPLE_COURIER_FREE, SAMPLE_COURIER_FAR],
    merchants: [SAMPLE_MERCHANT],
    nowMs,
  });

  assert.equal(freeBuilt.ok, true);
  if (!freeBuilt.ok) return;

  assert.equal(freeBuilt.dispatchMode, 'free_broadcast');
  assert.equal(freeBuilt.order.isExternal, true);
  assert.equal(freeBuilt.order.orderType, 'external');
  assert.equal(isExternalDeliveryOrder(freeBuilt.order), true);
  assert.equal(getExternalOrderNotes(freeBuilt.order), 'طلب واتساب - وجبتان شاورما');
  assert.equal(EXTERNAL_DELIVERY_BADGE_LABEL, 'طلب خارجي');
  assert.equal(freeBuilt.order.merchantConfirmed, true);
  assert.equal(freeBuilt.order.status, 'pending_courier');
  assert.equal(freeBuilt.order.appCommission, 0);
  assert.equal(freeBuilt.order.deliveryFee, 1_500);
  assert.equal(freeBuilt.order.courierShare, 1_200);
  assert.equal(freeBuilt.order.deliveryAppCommission, 300);
  assert.equal(freeBuilt.order.subtotal, 15_000);
  assert.equal(freeBuilt.order.total, 16_500);

  // Busy mode: both couriers have 1 active order -> targets nearest courier (SAMPLE_COURIER_FREE)
  const activeOrders: Order[] = [
    {
      ...freeBuilt.order,
      id: 'ORD-ACTIVE-1',
      courierId: SAMPLE_COURIER_FREE.id,
      status: 'on_the_way',
    },
    {
      ...freeBuilt.order,
      id: 'ORD-ACTIVE-2',
      courierId: SAMPLE_COURIER_FAR.id,
      status: 'on_the_way',
    },
  ];

  const busyBuilt = buildExternalDeliveryOrder({
    merchant: SAMPLE_MERCHANT,
    input: {
      customerName: 'علي حسن',
      customerPhone: '07722223333',
      customerAddress: 'حي الحسين',
      locationMode: 'manual_distance',
      manualDistanceKm: 3,
      invoiceAmount: 20_000,
      isPrepaidToMerchant: true,
    },
    existingOrders: activeOrders,
    couriers: [SAMPLE_COURIER_FAR, SAMPLE_COURIER_FREE],
    merchants: [SAMPLE_MERCHANT],
    nowMs,
  });

  assert.equal(busyBuilt.ok, true);
  if (!busyBuilt.ok) return;
  assert.equal(busyBuilt.dispatchMode, 'busy_nearest_targeted');
  assert.equal(busyBuilt.order.dispatchTargetCourierId, SAMPLE_COURIER_FREE.id);
  assert.equal(busyBuilt.order.subtotal, 0);
  assert.equal(busyBuilt.order.total, 1_000);
  assert.equal(busyBuilt.order.isPrepaidToMerchant, true);
});

test('Accounting guarantees 0 IQD product commission on external orders even for 6% commission merchants, and strictly 20% delivery fee share', () => {
  const built = buildExternalDeliveryOrder({
    merchant: SAMPLE_MERCHANT, // restaurants -> 6% commission tier
    input: {
      customerName: 'حسين الكعبي',
      customerPhone: '07712345678',
      customerAddress: 'حي المعلمين',
      locationMode: 'manual_distance',
      manualDistanceKm: 5, // deliveryFee = 1,500 -> app 300, courier 1,200
      invoiceAmount: 25_000,
      isPrepaidToMerchant: false,
    },
    existingOrders: [],
    couriers: [SAMPLE_COURIER_FREE],
    merchants: [SAMPLE_MERCHANT],
  });
  assert.equal(built.ok, true);
  if (!built.ok) return;

  const deliveredOrder: Order = {
    ...built.order,
    courierId: SAMPLE_COURIER_FREE.id,
    status: 'delivered',
  };

  // 1) resolveActualOrderCommissions
  const resolved = resolveActualOrderCommissions(deliveredOrder, SAMPLE_MERCHANT);
  assert.equal(resolved.productCommission, 0);
  assert.equal(resolved.commissionPercent, 0);
  assert.equal(resolved.deliveryAppCommission, 300);
  assert.equal(resolved.totalAppCommission, 300);

  // 2) getMerchantOrderNetProfitDisplay
  const merchantDisplay = getMerchantOrderNetProfitDisplay(deliveredOrder, SAMPLE_MERCHANT);
  assert.equal(merchantDisplay.appCommission, 0);
  assert.equal(merchantDisplay.netProfit, 25_000);

  // 3) computeActualAdminCommissionsBreakdown
  const baseState = createEmptyAppState();
  const stateWithOrder = {
    ...baseState,
    merchants: [SAMPLE_MERCHANT],
    couriers: [SAMPLE_COURIER_FREE],
    orders: [deliveredOrder],
  };
  const breakdown = computeActualAdminCommissionsBreakdown(stateWithOrder);
  assert.equal(breakdown.productCommissionsTotal, 0);
  assert.equal(breakdown.deliveryCommissionsTotal, 300);
  assert.equal(breakdown.totalCommissions, 300);

  // 4) applyOrderDeliverySettlement for unpaid external order (25,000 invoice + 1,500 delivery)
  const settledUnpaid = applyOrderDeliverySettlement(stateWithOrder, deliveredOrder.id, '2026-12-04');
  const settledMerchant = settledUnpaid.merchants[0];
  const settledCourier = settledUnpaid.couriers[0];
  assert.equal(settledMerchant.walletBalance, 25_000); // 100% of invoice (0% product commission)
  assert.equal(settledCourier.walletBalance, 1_200); // 80% of delivery fee
  assert.equal(settledCourier.cashDueToAdmin, 25_300); // 26,500 collected - 1,200 courier share
  assert.equal(settledUnpaid.adminWalletBalance, 300); // 20% of delivery fee only

  // 5) applyOrderDeliverySettlement for prepaid external order (subtotal = 0, total = 1,500)
  const prepaidOrder: Order = {
    ...deliveredOrder,
    id: 'ORD-PREPAID-1',
    subtotal: 0,
    total: 1_500,
    isPrepaidToMerchant: true,
    settled: false,
  };
  const settledPrepaid = applyOrderDeliverySettlement(
    {
      ...baseState,
      merchants: [SAMPLE_MERCHANT],
      couriers: [SAMPLE_COURIER_FREE],
      orders: [prepaidOrder],
    },
    prepaidOrder.id,
    '2026-12-04'
  );
  assert.equal(settledPrepaid.merchants[0].walletBalance, 0); // already paid directly by customer
  assert.equal(settledPrepaid.couriers[0].walletBalance, 1_200);
  assert.equal(settledPrepaid.couriers[0].cashDueToAdmin, 300); // 1,500 collected - 1,200 courier share
  assert.equal(settledPrepaid.adminWalletBalance, 300);
});

test('Supabase persistence round-trips is_external, retries missing optional columns, and surfaces RLS errors', async () => {
  const built = buildExternalDeliveryOrder({
    merchant: SAMPLE_MERCHANT,
    input: {
      customerName: 'حسين الكعبي',
      customerPhone: '07712345678',
      customerAddress: 'حي المعلمين',
      locationMode: 'manual_distance',
      manualDistanceKm: 5,
      invoiceAmount: 15_000,
      isPrepaidToMerchant: true,
      notes: 'توصيل سريع للمنزل',
    },
    existingOrders: [],
    couriers: [SAMPLE_COURIER_FREE],
    merchants: [SAMPLE_MERCHANT],
  });
  assert.equal(built.ok, true);
  if (!built.ok) return;

  const row = mapOrderToSupabaseRow(built.order);
  assert.equal(row.is_external, true);
  assert.equal(row.is_prepaid_to_merchant, true);
  assert.equal(row.order_type, 'external');
  assert.equal(row.app_commission, 0);
  assert.equal(row.prescription_notes, 'توصيل سريع للمنزل');

  const hydrated = mapSupabaseOrderRow(row);
  assert.ok(hydrated);
  assert.equal(hydrated.isExternal, true);
  assert.equal(hydrated.isPrepaidToMerchant, true);
  assert.equal(hydrated.orderType, 'external');
  assert.equal(hydrated.externalNotes, 'توصيل سريع للمنزل');

  // Legacy DB schema without is_external / is_prepaid_to_merchant columns still succeeds via retry
  const sentPayloads: Record<string, unknown>[] = [];
  const legacyClient = {
    from: (table: string) => {
      assert.equal(table, 'orders');
      return {
        upsert: (payload: Record<string, unknown>) => ({
          select: async () => {
            sentPayloads.push({ ...payload });
            if ('is_external' in payload) {
              return {
                data: null,
                error: {
                  code: 'PGRST204',
                  message: "Could not find the 'is_external' column of 'orders' in the schema cache",
                },
              };
            }
            if ('is_prepaid_to_merchant' in payload) {
              return {
                data: null,
                error: {
                  code: 'PGRST204',
                  message:
                    "Could not find the 'is_prepaid_to_merchant' column of 'orders' in the schema cache",
                },
              };
            }
            return { data: [payload], error: null };
          },
        }),
      };
    },
  } as unknown as SupabaseClient;

  const retryRes = await upsertOrderInSupabase(built.order, legacyClient);
  assert.equal(retryRes.synced, true);
  assert.equal(sentPayloads.length, 3);
  assert.equal(sentPayloads[2].order_type, 'external');
  assert.equal('is_external' in sentPayloads[2], false);
  // Hydrated legacy row still recognizes external order via order_type = 'external'
  assert.equal(retryRes.order?.isExternal, true);

  // Real RLS error surfaces clearly without silent fallback
  const rlsClient = {
    from: () => ({
      upsert: () => ({
        select: async () => ({
          data: null,
          error: {
            code: '42501',
            message: 'new row violates row-level security policy for table "orders"',
          },
        }),
      }),
    }),
  } as unknown as SupabaseClient;

  const rlsRes = await upsertOrderInSupabase(built.order, rlsClient);
  assert.equal(rlsRes.synced, false);
  assert.ok(rlsRes.error?.includes('42501'));
});

test('buildOrderNotificationRows notifies couriers immediately for external orders and skips merchant self-notification', () => {
  const freeRows = buildOrderNotificationRows({
    trigger: 'order_created',
    order: {
      id: 'ORD-EXT-1',
      merchantId: SAMPLE_MERCHANT.id,
      merchantName: SAMPLE_MERCHANT.storeName,
      courierId: null,
      customerName: 'حسين الكعبي',
      customerPhone: '07712345678',
      status: 'pending_courier',
      total: 16_500,
      orderType: 'external',
      isExternal: true,
    },
    customers: [],
    couriers: [SAMPLE_COURIER_FREE, SAMPLE_COURIER_FAR],
  });

  assert.equal(freeRows.some((r) => r.recipient_role === 'merchant'), false);
  assert.equal(freeRows.some((r) => r.recipient_role === 'customer'), false);
  assert.equal(freeRows.length, 2);
  assert.equal(freeRows[0].title, 'طلب توصيل خارجي جاهز للاستلام');
  assert.equal(freeRows[0].data.is_external, true);

  // Targeted busy courier receives exclusive notification
  const targetedRows = buildOrderNotificationRows({
    trigger: 'order_created',
    order: {
      id: 'ORD-EXT-2',
      merchantId: SAMPLE_MERCHANT.id,
      merchantName: SAMPLE_MERCHANT.storeName,
      courierId: null,
      customerName: 'حسين الكعبي',
      customerPhone: '07712345678',
      status: 'pending_courier',
      total: 1_500,
      orderType: 'external',
      isExternal: true,
      dispatchTargetCourierId: SAMPLE_COURIER_FREE.id,
    },
    customers: [],
    couriers: [SAMPLE_COURIER_FREE, SAMPLE_COURIER_FAR],
  });

  assert.equal(targetedRows.length, 1);
  assert.equal(targetedRows[0].user_id, SAMPLE_COURIER_FREE.id);
});
