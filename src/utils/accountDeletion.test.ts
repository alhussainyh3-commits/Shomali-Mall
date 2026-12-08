import test from 'node:test';
import assert from 'node:assert/strict';
import { createTestAppState as createInitialAppState } from './__fixtures__/marketplaceTestState';
import {
  analyzeCourierDeletionImpact,
  analyzeMerchantDeletionImpact,
  deleteCourierAccountInState,
  deleteCourierInSupabase,
  deleteMerchantAccountInState,
  deleteMerchantInSupabase,
  detectDeletedSessionLogout,
  type SupabaseDeleteTableClient,
} from './accountDeletion';

test('analyzeMerchantDeletionImpact flags active orders and unsettled wallet balances', () => {
  const state = createInitialAppState();
  const targetMerchant = state.merchants[0];
  assert.ok(targetMerchant);

  state.merchants = state.merchants.map((m) =>
    m.id === targetMerchant.id ? { ...m, walletBalance: 45_000 } : m
  );
  state.orders.push({
    id: 'ORD-ACTIVE-1',
    customerName: 'سجاد الموسوي',
    customerPhone: '07804521900',
    customerAddress: 'حي الحسين',
    merchantId: targetMerchant.id,
    merchantName: targetMerchant.storeName,
    courierId: null,
    items: [{ name: 'صنف تجريبي', price: 15_000, quantity: 1, image: '' }],
    subtotal: 15_000,
    deliveryFee: 1250,
    courierShare: 1000,
    appCommission: 250,
    total: 16_250,
    paymentMethod: 'cash',
    status: 'at_store',
    createdAt: Date.now(),
    dateKey: '2026-05-01',
  });

  const impact = analyzeMerchantDeletionImpact(state, targetMerchant.id);
  assert.ok(impact);
  assert.equal(impact.unsettledBalance, 45_000);
  assert.ok(impact.activeOrdersCount >= 1);
  assert.equal(impact.hasRiskWarning, true);
});

test('deleteMerchantAccountInState removes merchant, products, reels, and orphan likes while preserving historical orders and settlements', () => {
  const state = createInitialAppState();
  const targetMerchant = state.merchants.find((m) =>
    state.orders.some((o) => o.merchantId === m.id)
  ) ?? state.merchants[0];
  assert.ok(targetMerchant);

  const initialOrdersCount = state.orders.length;
  const initialAdminWallet = state.adminWalletBalance;
  const initialDailyLogCount = state.dailyCommissionLog.length;

  const merchantProductsBefore = state.products.filter(
    (p) => p.merchantId === targetMerchant.id
  );
  assert.ok(merchantProductsBefore.length > 0);

  // Add a reel and likes for this merchant to ensure full cascade cleanup
  const testReelId = 'reel-delete-test-1';
  state.productReels = [
    ...(state.productReels ?? []),
    {
      id: testReelId,
      merchantId: targetMerchant.id,
      productId: merchantProductsBefore[0].id,
      videoUrl: 'idb://reel-video/test',
      caption: 'ريلز تجريبي',
      durationSeconds: 12,
      createdAt: Date.now(),
    },
  ];
  state.reelLikes = [
    ...(state.reelLikes ?? []),
    { id: 'rl-del-1', reelId: testReelId, userId: 'u-1', createdAt: Date.now() },
  ];
  state.productLikes = [
    ...(state.productLikes ?? []),
    {
      id: 'pl-del-1',
      productId: merchantProductsBefore[0].id,
      userId: 'u-1',
      createdAt: Date.now(),
    },
  ];

  const result = deleteMerchantAccountInState(state, targetMerchant.id);
  assert.equal(result.ok, true);
  assert.equal(
    result.state.merchants.some((m) => m.id === targetMerchant.id),
    false
  );
  assert.equal(
    result.state.products.some((p) => p.merchantId === targetMerchant.id),
    false
  );
  assert.equal(
    (result.state.productReels ?? []).some((r) => r.merchantId === targetMerchant.id),
    false
  );
  assert.equal(
    (result.state.reelLikes ?? []).some((l) => l.reelId === testReelId),
    false
  );
  assert.equal(
    (result.state.productLikes ?? []).some((l) => l.productId === merchantProductsBefore[0].id),
    false
  );
  assert.ok(result.deletedReelIds.includes(testReelId));

  // Historical orders, merchantName text, admin wallet & daily log remain intact
  assert.equal(result.state.orders.length, initialOrdersCount);
  const historicalMerchantOrders = result.state.orders.filter(
    (o) => o.merchantId === targetMerchant.id
  );
  for (const ord of historicalMerchantOrders) {
    assert.ok(ord.merchantName.trim().length > 0);
  }
  assert.equal(result.state.adminWalletBalance, initialAdminWallet);
  assert.equal(result.state.dailyCommissionLog.length, initialDailyLogCount);
});

test('analyzeCourierDeletionImpact detects active deliveries, cash due to admin, and pending withdrawals', () => {
  const state = createInitialAppState();
  const courier = state.couriers[0];
  assert.ok(courier);

  state.couriers = state.couriers.map((c) =>
    c.id === courier.id
      ? { ...c, walletBalance: 12_000, collectedCashTotal: 52_000, deliveryWagesTaken: 12_000, cashDueToAdmin: 40_000 }
      : c
  );
  state.courierWithdrawalRequests = [
    {
      id: 'wd-1',
      courierId: courier.id,
      courierName: courier.name,
      courierPhone: courier.phone,
      amount: 10_000,
      method: 'cash_office',
      status: 'pending',
      requestedAt: Date.now(),
      dateKey: '2026-05-01',
    },
  ];

  const impact = analyzeCourierDeletionImpact(state, courier.id);
  assert.ok(impact);
  assert.equal(impact.unsettledDueToAdmin, 40_000);
  assert.equal(impact.unsettledWalletBalance, 12_000);
  assert.equal(impact.pendingWithdrawalsCount, 1);
  assert.equal(impact.pendingWithdrawalsTotal, 10_000);
  assert.equal(impact.hasRiskWarning, true);
});

test('deleteCourierAccountInState preserves historical deliveries with courierName and returns active orders to pending_courier', () => {
  const state = createInitialAppState();
  const courier = state.couriers[0];
  assert.ok(courier);

  state.orders.push(
    {
      id: 'ORD-HIST-DELIV',
      customerName: 'علي حسن',
      customerPhone: '07801112223',
      customerAddress: 'مركز الشوملي',
      merchantId: state.merchants[0].id,
      merchantName: state.merchants[0].storeName,
      courierId: courier.id,
      items: [{ name: 'وجبة', price: 10_000, quantity: 1, image: '' }],
      subtotal: 10_000,
      deliveryFee: 1250,
      courierShare: 1000,
      appCommission: 250,
      total: 11_250,
      paymentMethod: 'cash',
      status: 'delivered',
      createdAt: Date.now() - 3600_000,
      dateKey: '2026-05-01',
    },
    {
      id: 'ORD-LIVE-OTW',
      customerName: 'كريم جبار',
      customerPhone: '07803334445',
      customerAddress: 'حي الزهراء',
      merchantId: state.merchants[0].id,
      merchantName: state.merchants[0].storeName,
      courierId: courier.id,
      items: [{ name: 'طلب حي', price: 8_000, quantity: 1, image: '' }],
      subtotal: 8_000,
      deliveryFee: 1250,
      courierShare: 1000,
      appCommission: 250,
      total: 9_250,
      paymentMethod: 'cash',
      status: 'on_the_way',
      createdAt: Date.now(),
      dateKey: '2026-05-01',
    }
  );
  state.courierWithdrawalRequests = [
    {
      id: 'wd-del-1',
      courierId: courier.id,
      courierName: courier.name,
      courierPhone: courier.phone,
      amount: 5_000,
      method: 'cash_office',
      status: 'pending',
      requestedAt: Date.now(),
      dateKey: '2026-05-01',
    },
  ];

  const result = deleteCourierAccountInState(state, courier.id, 1700000000000);
  assert.equal(result.ok, true);
  assert.equal(
    result.state.couriers.some((c) => c.id === courier.id),
    false
  );

  const histOrder = result.state.orders.find((o) => o.id === 'ORD-HIST-DELIV');
  assert.ok(histOrder);
  assert.equal(histOrder.status, 'delivered');
  assert.equal(histOrder.courierId, null);
  assert.equal(histOrder.courierName, courier.name);

  const liveOrder = result.state.orders.find((o) => o.id === 'ORD-LIVE-OTW');
  assert.ok(liveOrder);
  assert.equal(liveOrder.status, 'pending_courier');
  assert.equal(liveOrder.courierId, null);

  const wd = result.state.courierWithdrawalRequests.find((w) => w.id === 'wd-del-1');
  assert.ok(wd);
  assert.equal(wd.status, 'rejected');
  assert.equal(result.rejectedWithdrawalsCount, 1);
});

test('deleteMerchantInSupabase and deleteCourierInSupabase run FK-safe table updates and deletes', async () => {
  const ops: string[] = [];
  const mockClient: SupabaseDeleteTableClient = {
    from(table) {
      return {
        update(values) {
          return {
            async eq(col, val) {
              ops.push(`UPDATE ${table} SET ${Object.keys(values).join(',')} WHERE ${col}=${val}`);
              return { error: null };
            },
          };
        },
        delete() {
          return {
            async eq(col, val) {
              ops.push(`DELETE ${table} WHERE ${col}=${val}`);
              return { error: null };
            },
          };
        },
      };
    },
  };

  const mRes = await deleteMerchantInSupabase({
    merchantId: 'm-123',
    storeName: 'مطعم الفرات',
    client: mockClient,
  });
  assert.equal(mRes.synced, true);
  assert.deepEqual(ops, [
    'UPDATE orders SET merchant_name WHERE merchant_id=m-123',
    'DELETE product_reels WHERE merchant_id=m-123',
    'DELETE products WHERE merchant_id=m-123',
    'DELETE merchants WHERE id=m-123',
  ]);

  ops.length = 0;
  const cRes = await deleteCourierInSupabase({
    courierId: 'c-456',
    courierName: 'حيدر السائق',
    client: mockClient,
  });
  assert.equal(cRes.synced, true);
  assert.deepEqual(ops, [
    'UPDATE orders SET courier_name,courier_id WHERE courier_id=c-456',
    'DELETE couriers WHERE id=c-456',
  ]);
});

test('detectDeletedSessionLogout triggers forced logout and Arabic message for deleted signed-in merchant or courier', () => {
  const state = createInitialAppState();
  const activeMerchant = state.merchants[0];
  const activeCourier = state.couriers[0];

  // Active sessions stay logged in
  const okDecision = detectDeletedSessionLogout({
    authMerchantId: activeMerchant.id,
    authCourierId: activeCourier.id,
    merchants: state.merchants,
    couriers: state.couriers,
  });
  assert.equal(okDecision.logoutMerchant, false);
  assert.equal(okDecision.logoutCourier, false);
  assert.equal(okDecision.noticeMessage, null);

  // Deleted merchant triggers forced logout + clear store name in message
  const merchantDeleted = detectDeletedSessionLogout({
    authMerchantId: 'm-deleted-1',
    authCourierId: null,
    merchants: state.merchants,
    couriers: state.couriers,
    deletedMarkers: [
      {
        accountType: 'merchant',
        accountId: 'm-deleted-1',
        accountName: 'مشويات كباب الشوملي',
        deletedAt: Date.now(),
      },
    ],
  });
  assert.equal(merchantDeleted.logoutMerchant, true);
  assert.equal(merchantDeleted.logoutCourier, false);
  assert.ok(merchantDeleted.noticeMessage?.includes('مشويات كباب الشوملي'));
  assert.ok(merchantDeleted.noticeMessage?.includes('تم حذف'));

  // Deleted courier triggers forced logout + clear courier name in message
  const courierDeleted = detectDeletedSessionLogout({
    authMerchantId: null,
    authCourierId: 'c-deleted-1',
    merchants: state.merchants,
    couriers: state.couriers,
    deletedMarkers: [
      {
        accountType: 'courier',
        accountId: 'c-deleted-1',
        accountName: 'مصطفى كاظم',
        deletedAt: Date.now(),
      },
    ],
  });
  assert.equal(courierDeleted.logoutMerchant, false);
  assert.equal(courierDeleted.logoutCourier, true);
  assert.ok(courierDeleted.noticeMessage?.includes('مصطفى كاظم'));
  assert.ok(courierDeleted.noticeMessage?.includes('تم حذف'));
});
