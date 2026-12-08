import test from 'node:test';
import assert from 'node:assert/strict';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createEmptyAppState, createInitialAppState } from '../data/seedData';
import {
  authenticateCourierInSupabase,
  authenticateCustomerInSupabase,
  authenticateMerchantInSupabase,
  buildProductReelSupabaseRow,
  claimOrderConditionallyInSupabase,
  fetchAutoApproveMerchantsFromSupabase,
  fetchFullAppStateFromSupabase,
  formatSupabaseErrorDetails,
  formatSupabaseOperationError,
  formatSupabaseReelWriteError,
  insertProductReelInSupabase,
  mapCourierToSupabaseRow,
  mapFullSupabaseCourierRow,
  mapFullSupabaseMerchantRow,
  mapMerchantToSupabaseRow,
  mapOrderToSupabaseRow,
  mapProductToSupabaseRow,
  mapSupabaseOrderRow,
  mapSupabaseProductRow,
  mapSupabaseReelRow,
  mapSupabaseSettingsRow,
  mergeRealtimeCourierEvent,
  mergeRealtimeCustomerEvent,
  mergeRealtimeMerchantEvent,
  sanitizeSupabaseUpdateFields,
  subscribeToMarketplaceRealtime,
  updateMerchantFieldsInSupabase,
  updateOrderFieldsInSupabase,
  uploadMediaToSupabaseStorage,
  upsertAppSettingsInSupabase,
  upsertProductInSupabase,
  upsertProductReelInSupabase,
  verifyAdminLoginInSupabase,
} from './supabaseDatabase';
import { hashAdminPassword, isHashedAdminPassword } from './adminAuth';

test('Production initial app state contains ZERO mock/seed stores, products, orders, accounts, reels, or default admin PIN', () => {
  const empty = createEmptyAppState();
  const initial = createInitialAppState();

  for (const state of [empty, initial]) {
    assert.equal(state.merchants.length, 0);
    assert.equal(state.products.length, 0);
    assert.equal(state.customers.length, 0);
    assert.equal(state.couriers.length, 0);
    assert.equal(state.orders.length, 0);
    assert.equal(state.productReviews.length, 0);
    assert.equal(state.productReels?.length ?? 0, 0);
    assert.equal(state.reelLikes?.length ?? 0, 0);
    assert.equal(state.productLikes?.length ?? 0, 0);
    assert.equal(state.pushNotifications.length, 0);
    assert.equal(state.settlementHistory.length, 0);
    assert.equal(state.courierWithdrawalRequests.length, 0);
    assert.equal(state.adminWalletBalance, 0);
    assert.equal(state.customerName, '');
    assert.equal(state.customerPhone, '');
    assert.equal(state.settings.adminCredentials, undefined);
  }
});

test('Supabase row mappers round-trip merchants, couriers, products, and orders accurately', () => {
  const merchantRow = mapMerchantToSupabaseRow({
    id: 'm-live-1',
    storeName: 'متجر النور',
    ownerName: 'أحمد كريم',
    phone: '07801112233',
    accessCode: 'NR1122AA',
    category: 'supermarket',
    image: 'https://cdn.example/store.jpg',
    status: 'approved',
    rating: 4.9,
    ratingCount: 12,
    walletBalance: 50000,
    todaySales: 20000,
    address: 'وسط الشوملي',
    isOpen: true,
    workingHours: { openTime: '08:00', closeTime: '23:00', autoSchedule: false },
    settlementCycle: 'daily',
    isVerified: true,
  });
  const mappedMerchant = mapFullSupabaseMerchantRow(merchantRow);
  assert.ok(mappedMerchant);
  assert.equal(mappedMerchant.id, 'm-live-1');
  assert.equal(mappedMerchant.accessCode, 'NR1122AA');
  assert.equal(mappedMerchant.walletBalance, 50000);
  assert.equal(mappedMerchant.isVerified, true);

  const courierRow = mapCourierToSupabaseRow({
    id: 'd-live-1',
    name: 'مصطفى علي',
    phone: '07819998877',
    accessCode: 'CR9988ZZ',
    image: 'https://cdn.example/c.jpg',
    zone: 'الشوملي',
    isAvailable: true,
    rating: 5,
    ratingCount: 5,
    deliveriesCount: 9,
    walletBalance: 13500,
    collectedCashTotal: 50000,
    deliveryWagesTaken: 13500,
    cashDueToAdmin: 36500,
    status: 'approved',
    isBlocked: false,
    settlementCycle: 'daily',
  });
  const mappedCourier = mapFullSupabaseCourierRow(courierRow);
  assert.ok(mappedCourier);
  assert.equal(mappedCourier.id, 'd-live-1');
  assert.equal(mappedCourier.cashDueToAdmin, 36500);

  const productRow = mapProductToSupabaseRow({
    id: 'p-live-1',
    merchantId: 'm-live-1',
    name: 'سكر أبيض 5 كغم',
    price: 7000,
    category: 'supermarket',
    image: 'https://cdn.example/sugar.jpg',
    images: ['https://cdn.example/sugar.jpg'],
    isAvailable: true,
    createdAt: 1_760_000_000_000,
  });
  const mappedProduct = mapSupabaseProductRow(productRow);
  assert.ok(mappedProduct);
  assert.equal(mappedProduct.price, 7000);

  const orderRow = mapOrderToSupabaseRow({
    id: 'ORD-9001',
    customerName: 'سجاد',
    customerPhone: '07801234567',
    customerAddress: 'حي المعلمين',
    merchantId: 'm-live-1',
    merchantName: 'متجر النور',
    courierId: 'd-live-1',
    items: [{ productId: 'p-live-1', name: 'سكر أبيض 5 كغم', price: 7000, quantity: 1, image: 'https://example.test/p-live-1.jpg' }],
    subtotal: 7000,
    deliveryFee: 2000,
    courierShare: 1500,
    appCommission: 500,
    total: 9000,
    paymentMethod: 'cash',
    status: 'delivered',
    createdAt: 1_760_000_000_000,
    dateKey: '2026-11-22',
    settled: true,
  });
  const mappedOrder = mapSupabaseOrderRow(orderRow);
  assert.ok(mappedOrder);
  assert.equal(mappedOrder.total, 9000);
  assert.equal(mappedOrder.status, 'delivered');
});

test('Direct Supabase authentication verifies real database records and rejects wrong/demo codes', async () => {
  const hashedAdminPass = await hashAdminPassword('ShomaliAdmin2026');

  const tables: Record<string, Record<string, unknown>[]> = {
    customers: [
      { id: 'c-1', name: 'زبون حقيقي', phone: '07801112222', access_code: 'CU1122AA', address: 'الشوملي' },
    ],
    merchants: [
      {
        id: 'm-1',
        store_name: 'متجر حقيقي',
        owner_name: 'المالك',
        phone: '07803334444',
        access_code: 'MR3344BB',
        category: 'supermarket',
        status: 'approved',
      },
    ],
    couriers: [
      {
        id: 'd-1',
        name: 'مندوب حقيقي',
        phone: '07805556666',
        access_code: 'DR5566CC',
        status: 'approved',
      },
    ],
    app_settings: [
      {
        id: 'global',
        delivery_fee: 2000,
        courier_share: 1500,
        app_commission: 500,
        admin_credentials: {
          email: 'admin@shomalimall.iq',
          phone: '07748061798',
          password: hashedAdminPass,
        },
      },
    ],
  };

  const mockClient = {
    from: (table: string) => ({
      select: () => ({
        eq: (col: string, val: string) => ({
          limit: async () => ({
            data: (tables[table] ?? []).filter((r) => String(r[col] ?? '') === val),
            error: null,
          }),
        }),
        order: async () => ({ data: tables[table] ?? [], error: null }),
        then: (resolve: (v: { data: Record<string, unknown>[]; error: null }) => void) =>
          resolve({ data: tables[table] ?? [], error: null }),
      }),
    }),
  } as unknown as SupabaseClient;

  // Customer auth
  const okCust = await authenticateCustomerInSupabase('07801112222', 'CU1122AA', mockClient);
  assert.equal(okCust.ok, true);
  const badCust = await authenticateCustomerInSupabase('07801112222', '1234', mockClient);
  assert.equal(badCust.ok, false);

  // Merchant auth
  const okMerch = await authenticateMerchantInSupabase('07803334444', 'MR3344BB', mockClient);
  assert.equal(okMerch.ok, true);
  const badMerch = await authenticateMerchantInSupabase('07803334444', '4444', mockClient);
  assert.equal(badMerch.ok, false);

  // Courier auth
  const okCour = await authenticateCourierInSupabase('07805556666', 'DR5566CC', mockClient);
  assert.equal(okCour.ok, true);
  const badCour = await authenticateCourierInSupabase('07805556666', '6666', mockClient);
  assert.equal(badCour.ok, false);

  // Admin auth
  const baseSettings = createEmptyAppState().settings;
  const okAdmin = await verifyAdminLoginInSupabase(
    { identifier: 'admin@shomalimall.iq', password: 'ShomaliAdmin2026' },
    baseSettings,
    mockClient
  );
  assert.equal(okAdmin.ok, true);

  const badAdmin1234 = await verifyAdminLoginInSupabase(
    { identifier: 'admin@shomalimall.iq', password: '1234' },
    baseSettings,
    mockClient
  );
  assert.equal(badAdmin1234.ok, false);

  // Hydration returns real records when connected, and empty state when disconnected
  const disconnected = await fetchFullAppStateFromSupabase(null);
  assert.equal(disconnected.connected, false);
  assert.equal(disconnected.state.merchants.length, 0);
});

test('upsertAppSettingsInSupabase hashes admin password before storing and uploadMediaToSupabaseStorage returns publicUrl', async () => {
  const captured: Record<string, unknown>[] = [];
  const uploadedPaths: string[] = [];

  const mockClient = {
    from: () => ({
      upsert: async (row: Record<string, unknown>) => {
        captured.push(row);
        return { error: null };
      },
    }),
    storage: {
      from: () => ({
        upload: async (path: string) => {
          uploadedPaths.push(path);
          return { error: null };
        },
        getPublicUrl: (path: string) => ({
          data: { publicUrl: `https://project.supabase.co/storage/v1/object/public/shomali-media/${path}` },
        }),
      }),
    },
  } as unknown as SupabaseClient;

  const baseSettings = createEmptyAppState().settings;
  const saved = await upsertAppSettingsInSupabase(
    {
      ...baseSettings,
      adminCredentials: {
        email: 'owner@shomalimall.iq',
        phone: '07748061798',
        password: 'MyRealPassword99',
      },
    },
    mockClient
  );
  assert.equal(saved.synced, true);
  assert.equal(isHashedAdminPassword(saved.settings.adminCredentials?.password ?? ''), true);
  assert.equal(captured.length, 1);

  const uploadRes = await uploadMediaToSupabaseStorage(
    'products',
    'data:image/jpeg;base64,/9j/4AAQSkZJRg==',
    'prod-1',
    mockClient
  );
  assert.equal(uploadRes.ok, true);
  if (uploadRes.ok) {
    assert.ok(uploadRes.publicUrl.includes('/products/prod-1-'));
  }
  assert.equal(uploadedPaths.length, 1);
});

test('formatSupabaseOperationError maps RLS, missing tables, duplicate phone, unconfigured env, and network errors cleanly', () => {
  const rlsMsg = formatSupabaseOperationError(
    'new row violates row-level security policy for table "merchants" (42501)',
    'merchant_register'
  );
  assert.ok(rlsMsg.includes('RLS'));
  assert.ok(rlsMsg.includes('production_schema.sql'));

  const missingTableMsg = formatSupabaseOperationError(
    "Could not find the table 'public.merchants' in the schema cache (PGRST205)",
    'sync'
  );
  assert.ok(missingTableMsg.includes('production_schema.sql'));

  const dupMsg = formatSupabaseOperationError(
    'duplicate key value violates unique constraint "merchants_active_phone_unique_idx" (23505)',
    'merchant_register'
  );
  assert.ok(dupMsg.includes('مستخدم مسبقًا'));

  const envMsg = formatSupabaseOperationError('Supabase غير مهيأ', 'courier_register');
  assert.ok(envMsg.includes('VITE_SUPABASE_URL'));

  const netMsg = formatSupabaseOperationError('TypeError: Failed to fetch', 'sync');
  assert.ok(netMsg.includes('بالإنترنت'));
});

test('Realtime merge helpers apply INSERT, duplicate INSERT (idempotent), UPDATE, and DELETE without creating duplicates', () => {
  let state = createEmptyAppState();

  const merchantRow = {
    id: 'm-rt-1',
    store_name: 'متجر دجلة',
    owner_name: 'علي حسن',
    phone: '07701234567',
    access_code: 'DJ1234AA',
    category: 'supermarket',
    status: 'pending',
    address: 'وسط الشوملي',
  };

  // INSERT once
  state = mergeRealtimeMerchantEvent(state, 'INSERT', merchantRow);
  assert.equal(state.merchants.length, 1);
  assert.equal(state.merchants[0].status, 'pending');

  // Duplicate INSERT echo must remain idempotent (length still 1)
  state = mergeRealtimeMerchantEvent(state, 'INSERT', merchantRow);
  assert.equal(state.merchants.length, 1);

  // UPDATE status pending -> approved
  state = mergeRealtimeMerchantEvent(state, 'UPDATE', { ...merchantRow, status: 'approved' });
  assert.equal(state.merchants.length, 1);
  assert.equal(state.merchants[0].status, 'approved');

  // DELETE removes merchant
  state = mergeRealtimeMerchantEvent(state, 'DELETE', { id: 'm-rt-1' });
  assert.equal(state.merchants.length, 0);

  // Courier Realtime lifecycle
  const courierRow = {
    id: 'd-rt-1',
    name: 'كرار محمد',
    phone: '07707654321',
    access_code: 'KR7654BB',
    status: 'pending',
    zone: 'الشوملي',
  };
  state = mergeRealtimeCourierEvent(state, 'INSERT', courierRow);
  state = mergeRealtimeCourierEvent(state, 'INSERT', courierRow);
  assert.equal(state.couriers.length, 1);
  state = mergeRealtimeCourierEvent(state, 'UPDATE', { ...courierRow, status: 'approved' });
  assert.equal(state.couriers[0].status, 'approved');
  state = mergeRealtimeCourierEvent(state, 'DELETE', { id: 'd-rt-1' });
  assert.equal(state.couriers.length, 0);

  // Customer Realtime lifecycle
  const customerRow = {
    id: 'cust-rt-1',
    name: 'حسين جاسم',
    phone: '07709998877',
    access_code: 'HS9988CC',
    address: 'حي الشهداء',
  };
  state = mergeRealtimeCustomerEvent(state, 'INSERT', customerRow);
  state = mergeRealtimeCustomerEvent(state, 'INSERT', customerRow);
  assert.equal(state.customers.length, 1);
  state = mergeRealtimeCustomerEvent(state, 'DELETE', { id: 'cust-rt-1' });
  assert.equal(state.customers.length, 0);
});

test('subscribeToMarketplaceRealtime subscribes to all shared tables, dispatches events, and reports channel status', () => {
  const registeredTables: string[] = [];
  const tableCallbacks = new Map<string, (payload: { eventType: string; new: unknown; old: unknown }) => void>();
  let removedChannel = false;

  const mockChannel = {
    on: (
      _type: string,
      filter: { table: string },
      cb: (payload: { eventType: string; new: unknown; old: unknown }) => void
    ) => {
      registeredTables.push(filter.table);
      tableCallbacks.set(filter.table, cb);
      return mockChannel;
    },
    subscribe: (statusCb?: (status: string) => void) => {
      statusCb?.('SUBSCRIBED');
      return mockChannel;
    },
  };

  const mockClient = {
    channel: () => mockChannel,
    removeChannel: async () => {
      removedChannel = true;
    },
  } as unknown as SupabaseClient;

  const received: string[] = [];
  const statuses: string[] = [];

  const unsubscribe = subscribeToMarketplaceRealtime(
    {
      onMerchantChange: (evt, row) => received.push(`merchant:${evt}:${String(row.id)}`),
      onCourierChange: (evt, row) => received.push(`courier:${evt}:${String(row.id)}`),
      onCustomerChange: (evt, row) => received.push(`customer:${evt}:${String(row.id)}`),
      onProductChange: (evt, row) => received.push(`product:${evt}:${String(row.id)}`),
      onOrderChange: (evt, row) => received.push(`order:${evt}:${String(row.id)}`),
      onReelChange: (evt, row) => received.push(`reel:${evt}:${String(row.id)}`),
      onSettlementChange: (evt, row) => received.push(`settlement:${evt}:${String(row.id)}`),
      onWithdrawalChange: (evt, row) => received.push(`withdrawal:${evt}:${String(row.id)}`),
      onSettingsChange: (row) => received.push(`settings:${String(row.id)}`),
      onStatusChange: (status) => statuses.push(status),
    },
    mockClient
  );

  for (const table of [
    'merchants',
    'couriers',
    'customers',
    'products',
    'orders',
    'product_reels',
    'settlement_history',
    'courier_withdrawal_requests',
    'app_settings',
  ]) {
    assert.ok(registeredTables.includes(table), `expected realtime subscription for ${table}`);
  }
  assert.deepEqual(statuses, ['SUBSCRIBED']);

  tableCallbacks.get('merchants')?.({ eventType: 'INSERT', new: { id: 'm-100' }, old: {} });
  tableCallbacks.get('couriers')?.({ eventType: 'UPDATE', new: { id: 'd-100' }, old: {} });
  tableCallbacks.get('customers')?.({ eventType: 'DELETE', new: {}, old: { id: 'c-100' } });

  assert.deepEqual(received, ['merchant:INSERT:m-100', 'courier:UPDATE:d-100', 'customer:DELETE:c-100']);

  unsubscribe();
  assert.equal(removedChannel, true);

  // Unconfigured client reports UNCONFIGURED status cleanly
  const unconfiguredStatuses: string[] = [];
  subscribeToMarketplaceRealtime(
    {
      onMerchantChange: () => {},
      onCourierChange: () => {},
      onProductChange: () => {},
      onOrderChange: () => {},
      onReelChange: () => {},
      onSettingsChange: () => {},
      onStatusChange: (s) => unconfiguredStatuses.push(s),
    },
    null
  );
  assert.deepEqual(unconfiguredStatuses, ['UNCONFIGURED']);
});

test('sanitizeSupabaseUpdateFields converts numeric epoch ms timestamps to ISO strings for timestamptz columns', () => {
  const startMs = Date.UTC(2026, 10, 23, 4, 0, 0);
  const endMs = startMs + 30 * 24 * 60 * 60 * 1000;
  const sanitized = sanitizeSupabaseUpdateFields({
    billing_plan: 'subscription',
    subscription_started_at: startMs,
    subscription_expires_at: endMs,
    cancelled_at: startMs,
    reviewed_at: null,
    commission_rate_percent: undefined,
  });

  assert.equal(sanitized.billing_plan, 'subscription');
  assert.equal(sanitized.subscription_started_at, new Date(startMs).toISOString());
  assert.equal(sanitized.subscription_expires_at, new Date(endMs).toISOString());
  assert.equal(sanitized.cancelled_at, new Date(startMs).toISOString());
  assert.equal(sanitized.reviewed_at, null);
  assert.equal('commission_rate_percent' in sanitized, false);
});

test('updateMerchantFieldsInSupabase verifies returned row via .select().maybeSingle() and rejects silent 0-row RLS blocks', async () => {
  const capturedPayloads: Array<{ table: string; id: string; values: Record<string, unknown> }> = [];
  const startMs = Date.UTC(2026, 10, 23, 6, 0, 0);
  const endMs = startMs + 30 * 24 * 60 * 60 * 1000;

  const successClient = {
    from: (table: string) => ({
      update: (values: Record<string, unknown>) => ({
        eq: (_col: string, id: string) => ({
          select: () => ({
            maybeSingle: async () => {
              capturedPayloads.push({ table, id, values });
              return {
                data: {
                  id,
                  store_name: 'مطعم الشوملي',
                  owner_name: 'حسين',
                  phone: '07801112233',
                  category: 'restaurants',
                  status: 'approved',
                  billing_plan: values.billing_plan,
                  subscription_started_at: values.subscription_started_at,
                  subscription_expires_at: values.subscription_expires_at,
                },
                error: null,
              };
            },
          }),
        }),
      }),
    }),
  } as unknown as SupabaseClient;

  const okRes = await updateMerchantFieldsInSupabase(
    'm-sub-1',
    {
      billing_plan: 'subscription',
      subscription_started_at: startMs,
      subscription_expires_at: endMs,
    },
    successClient
  );

  assert.equal(okRes.synced, true);
  assert.equal(capturedPayloads.length, 1);
  assert.equal(typeof capturedPayloads[0].values.subscription_started_at, 'string');
  assert.equal(
    capturedPayloads[0].values.subscription_started_at,
    new Date(startMs).toISOString()
  );
  assert.equal(okRes.merchant?.billingPlan, 'subscription');
  assert.equal(okRes.merchant?.subscriptionExpiresAt, endMs);

  // Silent 0-row update (e.g. RLS policy blocked UPDATE silently -> PostgREST returns data: null, error: null)
  const silentRlsClient = {
    from: () => ({
      update: () => ({
        eq: () => ({
          select: () => ({
            maybeSingle: async () => ({ data: null, error: null }),
          }),
        }),
      }),
    }),
  } as unknown as SupabaseClient;

  const blockedRes = await updateMerchantFieldsInSupabase(
    'm-sub-1',
    { billing_plan: 'subscription' },
    silentRlsClient
  );
  assert.equal(blockedRes.synced, false);
  assert.ok(blockedRes.error?.includes('لم يتم تحديث أي سجل'));
});

test('updateOrderFieldsInSupabase persists admin order cancellation and rejects RLS/DB failures cleanly', async () => {
  const captured: Record<string, unknown>[] = [];
  const cancelMs = Date.UTC(2026, 10, 23, 8, 30, 0);

  const okClient = {
    from: () => ({
      update: (values: Record<string, unknown>) => ({
        eq: (_col: string, id: string) => ({
          select: () => ({
            maybeSingle: async () => {
              captured.push(values);
              return {
                data: {
                  id,
                  customer_name: 'علي',
                  customer_phone: '07801234567',
                  customer_address: 'الشوملي',
                  merchant_id: 'm-1',
                  merchant_name: 'مطعم الشوملي',
                  items: [],
                  subtotal: 10000,
                  delivery_fee: 1000,
                  courier_share: 1000,
                  app_commission: 600,
                  total: 11000,
                  payment_method: 'cash',
                  status: values.status,
                  cancellation_reason: values.cancellation_reason,
                  cancelled_at: values.cancelled_at,
                  cancelled_by: values.cancelled_by,
                  created_at: new Date(cancelMs - 600_000).toISOString(),
                },
                error: null,
              };
            },
          }),
        }),
      }),
    }),
  } as unknown as SupabaseClient;

  const cancelRes = await updateOrderFieldsInSupabase(
    'ORD-777',
    {
      status: 'cancelled',
      cancellation_reason: 'المتجر مغلق حالياً',
      cancelled_at: cancelMs,
      cancelled_by: 'admin',
    },
    okClient
  );

  assert.equal(cancelRes.synced, true);
  assert.equal(captured[0].status, 'cancelled');
  assert.equal(captured[0].cancelled_at, new Date(cancelMs).toISOString());
  assert.equal(cancelRes.order?.status, 'cancelled');
  assert.equal(cancelRes.order?.cancellationReason, 'المتجر مغلق حالياً');
  assert.equal(cancelRes.order?.cancelledBy, 'admin');

  const errorClient = {
    from: () => ({
      update: () => ({
        eq: () => ({
          select: () => ({
            maybeSingle: async () => ({
              data: null,
              error: { message: 'column "cancellation_reason" of relation "orders" does not exist (42703)' },
            }),
          }),
        }),
      }),
    }),
  } as unknown as SupabaseClient;

  const failedRes = await updateOrderFieldsInSupabase(
    'ORD-777',
    { status: 'cancelled' },
    errorClient
  );
  assert.equal(failedRes.synced, false);
  const formatted = formatSupabaseOperationError(failedRes.error, 'admin_write');
  assert.ok(formatted.includes('production_schema.sql'));
});

test('mapFullSupabaseMerchantRow clears custom commissionRatePercent when DB row returns null', () => {
  const existing = mapFullSupabaseMerchantRow({
    id: 'm-comm-1',
    store_name: 'متجر الأمل',
    owner_name: 'كرار',
    phone: '07809991122',
    category: 'restaurants',
    status: 'approved',
    commission_rate_percent: 8.5,
  });
  assert.equal(existing?.commissionRatePercent, 8.5);

  const cleared = mapFullSupabaseMerchantRow(
    {
      id: 'm-comm-1',
      store_name: 'متجر الأمل',
      owner_name: 'كرار',
      phone: '07809991122',
      category: 'restaurants',
      status: 'approved',
      commission_rate_percent: null,
    },
    existing ?? undefined
  );
  assert.equal(cleared?.commissionRatePercent, undefined);
});

test('mapFullSupabaseMerchantRow clears subscription dates when DB row returns null after switching to commission', () => {
  const startedIso = '2026-11-01T10:00:00.000Z';
  const expiresIso = '2026-12-01T10:00:00.000Z';
  const existing = mapFullSupabaseMerchantRow({
    id: 'm-sub-clear-1',
    store_name: 'صيدلية الشفاء',
    owner_name: 'محمد',
    phone: '07801112233',
    category: 'pharmacy',
    status: 'approved',
    billing_plan: 'subscription',
    subscription_started_at: startedIso,
    subscription_expires_at: expiresIso,
  });
  assert.equal(existing?.billingPlan, 'subscription');
  assert.equal(existing?.subscriptionStartedAt, Date.parse(startedIso));
  assert.equal(existing?.subscriptionExpiresAt, Date.parse(expiresIso));

  const cleared = mapFullSupabaseMerchantRow(
    {
      id: 'm-sub-clear-1',
      store_name: 'صيدلية الشفاء',
      owner_name: 'محمد',
      phone: '07801112233',
      category: 'pharmacy',
      status: 'approved',
      billing_plan: 'commission',
      subscription_started_at: null,
      subscription_expires_at: null,
    },
    existing ?? undefined
  );
  assert.equal(cleared?.billingPlan, 'commission');
  assert.equal(cleared?.subscriptionStartedAt, undefined);
  assert.equal(cleared?.subscriptionExpiresAt, undefined);
});

test('mapSupabaseReelRow and upsertProductReelInSupabase accept null product_id for general store Reels', async () => {
  const mappedGeneral = mapSupabaseReelRow({
    id: 'reel-gen-1',
    merchant_id: 'm-live-1',
    product_id: null,
    video_url: 'https://cdn.example/store-promo.mp4',
    poster_url: 'https://cdn.example/store-logo.jpg',
    caption: 'عروض خاصة داخل متجر النور',
    duration_seconds: 20,
    created_at: '2026-11-25T12:00:00.000Z',
  });

  assert.ok(mappedGeneral);
  assert.equal(mappedGeneral.id, 'reel-gen-1');
  assert.equal(mappedGeneral.merchantId, 'm-live-1');
  assert.equal(mappedGeneral.productId, null);
  assert.equal(mappedGeneral.caption, 'عروض خاصة داخل متجر النور');

  const capturedRows: Record<string, unknown>[] = [];
  const mockClient = {
    from: () => ({
      upsert: async (row: Record<string, unknown>) => {
        capturedRows.push(row);
        return { error: null };
      },
    }),
  } as unknown as SupabaseClient;

  const res = await upsertProductReelInSupabase(mappedGeneral, mockClient);
  assert.equal(res.synced, true);
  assert.equal(capturedRows.length, 1);
  assert.equal(capturedRows[0].product_id, null);
  assert.equal(capturedRows[0].merchant_id, 'm-live-1');
});

test('buildProductReelSupabaseRow matches exact product_reels schema columns and normalizes unlinked product_id to null', () => {
  const createdMs = Date.UTC(2026, 10, 25, 13, 30, 0);
  const row = buildProductReelSupabaseRow({
    id: 'reel-schema-1',
    merchantId: 'm-live-1',
    productId: '',
    videoUrl: 'https://cdn.example/video.mp4',
    posterUrl: '  ',
    caption: '  جولة داخل المتجر  ',
    durationSeconds: 48.7,
    createdAt: createdMs,
  });

  assert.deepEqual(Object.keys(row).sort(), [
    'caption',
    'created_at',
    'duration_seconds',
    'id',
    'merchant_id',
    'poster_url',
    'product_id',
    'video_url',
  ]);
  assert.equal(row.product_id, null);
  assert.equal(row.poster_url, null);
  assert.equal(row.caption, 'جولة داخل المتجر');
  assert.equal(row.duration_seconds, 45);
  assert.equal(row.created_at, new Date(createdMs).toISOString());

  const linkedRow = buildProductReelSupabaseRow({
    id: 'reel-schema-2',
    merchantId: 'm-live-1',
    productId: 'p-10',
    videoUrl: 'https://cdn.example/video2.mp4',
    posterUrl: 'https://cdn.example/poster.jpg',
    caption: 'عرض خاص',
    durationSeconds: 0.2,
    createdAt: createdMs,
  });
  assert.equal(linkedRow.product_id, 'p-10');
  assert.equal(linkedRow.poster_url, 'https://cdn.example/poster.jpg');
  assert.equal(linkedRow.duration_seconds, 1);
});

test('formatSupabaseReelWriteError exposes real Supabase error details and actionable hints', () => {
  const notNullProductId = formatSupabaseReelWriteError({
    code: '23502',
    message: 'null value in column "product_id" of relation "product_reels" violates not-null constraint',
  });
  assert.ok(notNullProductId.includes('product_id'));
  assert.ok(notNullProductId.includes('DROP NOT NULL'));
  assert.ok(notNullProductId.includes('23502'));

  const missingCol = formatSupabaseReelWriteError({
    code: '42703',
    message: 'column "poster_url" of relation "product_reels" does not exist',
  });
  assert.ok(missingCol.includes('poster_url'));
  assert.ok(missingCol.includes('42703'));

  const fkErr = formatSupabaseReelWriteError({
    code: '23503',
    message: 'insert or update on table "product_reels" violates foreign key constraint "product_reels_merchant_id_fkey"',
  });
  assert.ok(fkErr.includes('23503'));
  assert.ok(fkErr.includes('product_reels_merchant_id_fkey'));

  const rlsErr = formatSupabaseReelWriteError({
    code: '42501',
    message: 'new row violates row-level security policy for table "product_reels"',
  });
  assert.ok(rlsErr.includes('RLS'));
  assert.ok(rlsErr.includes('42501'));
});

test('insertProductReelInSupabase awaits confirmed DB insert, returns authoritative row, and surfaces errors without silent fallback', async () => {
  const createdMs = Date.UTC(2026, 10, 25, 14, 0, 0);
  const candidate = {
    id: 'reel-insert-1',
    merchantId: 'm-live-1',
    productId: null,
    videoUrl: 'https://cdn.example/reel.mp4',
    posterUrl: 'https://cdn.example/poster.jpg',
    caption: 'ريلز عام للمتجر',
    durationSeconds: 18,
    createdAt: createdMs,
  };

  const capturedRows: Record<string, unknown>[] = [];
  const okClient = {
    from: (table: string) => {
      assert.equal(table, 'product_reels');
      return {
        insert: (row: Record<string, unknown>) => {
          capturedRows.push(row);
          return {
            select: () => ({
              maybeSingle: async () => ({
                data: row,
                error: null,
              }),
            }),
          };
        },
      };
    },
  } as unknown as SupabaseClient;

  const okRes = await insertProductReelInSupabase(candidate, okClient);
  assert.equal(okRes.synced, true);
  assert.equal(capturedRows.length, 1);
  assert.equal(capturedRows[0].product_id, null);
  assert.equal(okRes.reel?.id, 'reel-insert-1');
  assert.equal(okRes.reel?.productId, null);

  // Postgres 23502 NOT NULL failure must return synced: false with exact error
  const failClient = {
    from: () => ({
      insert: () => ({
        select: () => ({
          maybeSingle: async () => ({
            data: null,
            error: {
              code: '23502',
              message: 'null value in column "product_id" of relation "product_reels" violates not-null constraint',
            },
          }),
        }),
      }),
    }),
  } as unknown as SupabaseClient;

  const failRes = await insertProductReelInSupabase(candidate, failClient);
  assert.equal(failRes.synced, false);
  assert.ok(failRes.error?.includes('product_id'));
  assert.ok(failRes.error?.includes('23502'));

  // Silent 0-row return (data: null, error: null) must also fail rather than fake-publish
  const emptyClient = {
    from: () => ({
      insert: () => ({
        select: () => ({
          maybeSingle: async () => ({ data: null, error: null }),
        }),
      }),
    }),
  } as unknown as SupabaseClient;

  const emptyRes = await insertProductReelInSupabase(candidate, emptyClient);
  assert.equal(emptyRes.synced, false);
  assert.ok(emptyRes.error?.includes('product_reels'));
});

test('mapProductToSupabaseRow and mapSupabaseProductRow round-trip is_pinned accurately', () => {
  const pinnedRow = mapProductToSupabaseRow({
    id: 'p-pin-1',
    merchantId: 'm-1',
    name: 'كباب عراقي خاص',
    price: 12000,
    category: 'restaurants',
    image: 'https://cdn.example/kebab.jpg',
    isAvailable: true,
    isPinned: true,
    createdAt: 1700000000000,
  });
  assert.equal(pinnedRow.is_pinned, true);

  const mappedPinned = mapSupabaseProductRow(pinnedRow);
  assert.ok(mappedPinned);
  assert.equal(mappedPinned.isPinned, true);

  // Omitted is_pinned defaults cleanly to false
  const mappedLegacy = mapSupabaseProductRow({
    id: 'p-pin-2',
    merchant_id: 'm-1',
    name: 'شاورما لحم',
    price: 4500,
    category: 'restaurants',
    image: 'https://cdn.example/shawarma.jpg',
  });
  assert.ok(mappedLegacy);
  assert.equal(mappedLegacy.isPinned, false);
});

test('claimOrderConditionallyInSupabase enforces courier_id IS NULL and detects race-condition conflicts cleanly', async () => {
  const recordedFilters: Array<{ op: string; col: string; val: unknown }> = [];
  let rowClaimedBy: string | null = null;

  const mockClient = {
    from: (table: string) => {
      assert.equal(table, 'orders');
      return {
        update: (payload: Record<string, unknown>) => ({
          eq: (col1: string, val1: unknown) => {
            recordedFilters.push({ op: 'eq', col: col1, val: val1 });
            return {
              is: (col2: string, val2: unknown) => {
                recordedFilters.push({ op: 'is', col: col2, val: val2 });
                return {
                  eq: (col3: string, val3: unknown) => {
                    recordedFilters.push({ op: 'eq', col: col3, val: val3 });
                    return {
                      select: () => ({
                        maybeSingle: async () => {
                          if (rowClaimedBy !== null) {
                            return { data: null, error: null };
                          }
                          rowClaimedBy = String(payload.courier_id);
                          return {
                            data: {
                              id: 'ord-race-1',
                              merchant_id: 'm-1',
                              merchant_name: 'مندي الشوملي',
                              customer_name: 'علي',
                              customer_phone: '07801112233',
                              customer_address: 'حي الحسين',
                              courier_id: rowClaimedBy,
                              courier_name: payload.courier_name,
                              items: [],
                              subtotal: 10000,
                              delivery_fee: 1000,
                              courier_share: 800,
                              app_commission: 0,
                              total: 11000,
                              payment_method: 'cash',
                              status: 'at_store',
                              created_at: new Date().toISOString(),
                              date_key: '2026-11-25',
                            },
                            error: null,
                          };
                        },
                      }),
                    };
                  },
                };
              },
            };
          },
        }),
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({
              data: {
                id: 'ord-race-1',
                merchant_id: 'm-1',
                merchant_name: 'مندي الشوملي',
                customer_name: 'علي',
                customer_phone: '07801112233',
                customer_address: 'حي الحسين',
                courier_id: rowClaimedBy,
                courier_name: 'المندوب الأول',
                items: [],
                subtotal: 10000,
                delivery_fee: 1000,
                courier_share: 800,
                app_commission: 0,
                total: 11000,
                payment_method: 'cash',
                status: 'at_store',
                created_at: new Date().toISOString(),
                date_key: '2026-11-25',
              },
              error: null,
            }),
          }),
        }),
      };
    },
  } as unknown as SupabaseClient;

  // First courier wins atomically
  const firstClaim = await claimOrderConditionallyInSupabase(
    { orderId: 'ord-race-1', courierId: 'c-1', courierName: 'المندوب الأول' },
    mockClient
  );
  assert.equal(firstClaim.claimed, true);
  assert.equal(firstClaim.alreadyTaken, false);
  assert.equal(firstClaim.order?.courierId, 'c-1');
  assert.ok(recordedFilters.some((f) => f.op === 'is' && f.col === 'courier_id' && f.val === null));
  assert.ok(recordedFilters.some((f) => f.op === 'eq' && f.col === 'status' && f.val === 'pending_courier'));

  // Second courier clicking milliseconds later loses cleanly with alreadyTaken: true
  const secondClaim = await claimOrderConditionallyInSupabase(
    { orderId: 'ord-race-1', courierId: 'c-2', courierName: 'المندوب الثاني' },
    mockClient
  );
  assert.equal(secondClaim.claimed, false);
  assert.equal(secondClaim.alreadyTaken, true);
  assert.equal(secondClaim.order?.courierId, 'c-1');
});

test('Product subCategory maps to sub_category in Supabase and falls back cleanly if column is absent', async () => {
  const row = mapProductToSupabaseRow({
    id: 'p-cloth-1',
    merchantId: 'm-1',
    name: 'قميص قطني رجالي',
    price: 25000,
    category: 'clothing',
    subCategory: 'men',
    image: '/shirt.jpg',
    createdAt: 1_760_000_000_000,
  });
  assert.equal(row.sub_category, 'men');

  const roundTrip = mapSupabaseProductRow(row);
  assert.ok(roundTrip);
  assert.equal(roundTrip.subCategory, 'men');

  // Non-clothing strips sub_category
  const foodRow = mapProductToSupabaseRow({
    id: 'p-food-1',
    merchantId: 'm-1',
    name: 'كباب عراقي',
    price: 12000,
    category: 'restaurants',
    subCategory: 'men',
    image: '/grill.jpg',
    createdAt: 1_760_000_000_000,
  });
  assert.equal(foodRow.sub_category, null);

  // Upsert retries omitting sub_category if schema cache does not have the column yet
  const upsertPayloads: Record<string, unknown>[] = [];
  const mockClient = {
    from: () => ({
      upsert: async (payload: Record<string, unknown>) => {
        upsertPayloads.push(payload);
        if ('sub_category' in payload) {
          return {
            error: {
              message: "Could not find the 'sub_category' column of 'products' in the schema cache",
            },
          };
        }
        return { error: null };
      },
    }),
  } as unknown as SupabaseClient;

  const res = await upsertProductInSupabase(
    {
      id: 'p-cloth-2',
      merchantId: 'm-1',
      name: 'فستان صيفي',
      price: 35000,
      category: 'clothing',
      subCategory: 'women',
      image: '/dress.jpg',
    },
    mockClient
  );
  assert.equal(res.synced, true);
  assert.equal(upsertPayloads.length, 2);
  assert.equal(upsertPayloads[0].sub_category, 'women');
  assert.equal('sub_category' in upsertPayloads[1], false);
});

test('auto_approve_merchants persists via app_settings column, falls back to admin_credentials JSONB if column missing, and reads cleanly', async () => {
  const defaults = createEmptyAppState().settings;

  // Direct boolean column mapping
  const mappedDirect = mapSupabaseSettingsRow(
    {
      id: 'global',
      auto_approve_merchants: true,
      pricing_schema_version: 2,
    },
    defaults
  );
  assert.equal(mappedDirect.autoApproveMerchants, true);

  // Fallback reading from admin_credentials JSONB when column isn't added yet
  const mappedFallback = mapSupabaseSettingsRow(
    {
      id: 'global',
      pricing_schema_version: 2,
      admin_credentials: {
        email: 'admin@shomalimall.iq',
        phone: '07748061798',
        password: 'sha256$salt$hash',
        autoApproveMerchants: true,
      },
    },
    defaults
  );
  assert.equal(mappedFallback.autoApproveMerchants, true);
  assert.equal(mappedFallback.adminCredentials?.email, 'admin@shomalimall.iq');

  // Upsert writes auto_approve_merchants in primary payload and falls back gracefully on missing column
  const capturedPayloads: Record<string, unknown>[] = [];
  const fallbackClient = {
    from: () => ({
      upsert: async (payload: Record<string, unknown>) => {
        capturedPayloads.push(payload);
        if ('auto_approve_merchants' in payload) {
          return {
            error: {
              message: "Could not find the 'auto_approve_merchants' column of 'app_settings' in the schema cache (PGRST204)",
            },
          };
        }
        return { error: null };
      },
    }),
  } as unknown as SupabaseClient;

  const upsertRes = await upsertAppSettingsInSupabase(
    {
      ...defaults,
      autoApproveMerchants: true,
    },
    fallbackClient
  );
  assert.equal(upsertRes.synced, true);
  assert.equal(capturedPayloads.length, 2);
  assert.equal(capturedPayloads[0].auto_approve_merchants, true);
  assert.equal('auto_approve_merchants' in capturedPayloads[1], false);
  const storedCreds = capturedPayloads[1].admin_credentials as Record<string, unknown>;
  assert.equal(storedCreds.autoApproveMerchants, true);

  // Authoritative fetch helper reads live auto_approve_merchants value
  const fetchClient = {
    from: () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({
            data: { id: 'global', auto_approve_merchants: true },
            error: null,
          }),
        }),
      }),
    }),
  } as unknown as SupabaseClient;
  const liveFlag = await fetchAutoApproveMerchantsFromSupabase(false, fetchClient);
  assert.equal(liveFlag, true);
});

test('upsertProductInSupabase retries across multiple missing optional columns, uploads base64 to Storage, and surfaces real Supabase errors', async () => {
  assert.equal(
    formatSupabaseErrorDetails(
      { code: '42501', message: 'new row violates row-level security policy', details: 'table products' },
      'fallback'
    ),
    '[42501] new row violates row-level security policy — التفاصيل: table products'
  );

  // 1) Strips BOTH sub_category and is_pinned iteratively AND uploads base64 image to Storage first
  const recordedPayloads: Record<string, unknown>[] = [];
  const uploadedPaths: string[] = [];
  const multiRetryClient = {
    storage: {
      from: () => ({
        upload: async (path: string) => {
          uploadedPaths.push(path);
          return { error: null };
        },
        getPublicUrl: (path: string) => ({
          data: { publicUrl: `https://cdn.shomali.test/storage/v1/object/public/shomali-media/${path}` },
        }),
      }),
    },
    from: (table: string) => {
      assert.equal(table, 'products');
      return {
        upsert: (payload: Record<string, unknown>) => ({
          select: async () => {
            recordedPayloads.push({ ...payload });
            if ('sub_category' in payload) {
              return {
                data: null,
                error: {
                  code: 'PGRST204',
                  message: "Could not find the 'sub_category' column of 'products' in the schema cache",
                },
              };
            }
            if ('is_pinned' in payload) {
              return {
                data: null,
                error: {
                  code: 'PGRST204',
                  message: "Could not find the 'is_pinned' column of 'products' in the schema cache",
                },
              };
            }
            return { data: [payload], error: null };
          },
        }),
      };
    },
  } as unknown as SupabaseClient;

  const tinyPngDataUrl =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

  const okRes = await upsertProductInSupabase(
    {
      id: 'p-sync-1',
      merchantId: 'm-1',
      name: 'رمان شوملي',
      price: 3500.4,
      category: 'produce',
      image: tinyPngDataUrl,
      images: [tinyPngDataUrl],
      isAvailable: true,
      isPinned: false,
      createdAt: 1_760_000_000_000,
    },
    multiRetryClient
  );

  assert.equal(okRes.synced, true);
  assert.equal(uploadedPaths.length, 1);
  assert.ok(okRes.product?.image.startsWith('https://cdn.shomali.test/'));
  assert.equal(recordedPayloads.length, 3);
  assert.equal(recordedPayloads[2].price, 3500);
  assert.equal(String(recordedPayloads[2].image).startsWith('data:'), false);
  assert.equal('sub_category' in recordedPayloads[2], false);
  assert.equal('is_pinned' in recordedPayloads[2], false);

  // 2) Surfaces real RLS error code & message without pretending success
  const rlsFailClient = {
    from: () => ({
      upsert: () => ({
        select: async () => ({
          data: null,
          error: {
            code: '42501',
            message: 'new row violates row-level security policy for table "products"',
          },
        }),
      }),
    }),
  } as unknown as SupabaseClient;

  const rlsRes = await upsertProductInSupabase(
    {
      id: 'p-sync-2',
      merchantId: 'm-1',
      name: 'منتج مرفوض',
      price: 5000,
      category: 'restaurants',
      image: 'https://cdn.shomali.test/img.jpg',
      images: ['https://cdn.shomali.test/img.jpg'],
    },
    rlsFailClient
  );
  assert.equal(rlsRes.synced, false);
  assert.ok(rlsRes.error?.includes('42501'));
  assert.ok(rlsRes.error?.includes('row-level security'));

  // 3) Detects silent RLS zero-row insert when select returns empty array
  const silentEmptyClient = {
    from: () => ({
      upsert: () => ({
        select: async () => ({
          data: [],
          error: null,
        }),
      }),
    }),
  } as unknown as SupabaseClient;

  const emptyRes = await upsertProductInSupabase(
    {
      id: 'p-sync-3',
      merchantId: 'm-1',
      name: 'منتج غير مؤكد',
      price: 5000,
      category: 'restaurants',
      image: 'https://cdn.shomali.test/img.jpg',
      images: ['https://cdn.shomali.test/img.jpg'],
    },
    silentEmptyClient
  );
  assert.equal(emptyRes.synced, false);
  assert.ok(emptyRes.error?.includes('RLS'));

  // 4) Aborts cleanly with Storage error if base64 upload fails (never writes base64 to DB)
  let dbCalled = false;
  const storageFailClient = {
    storage: {
      from: () => ({
        upload: async () => ({
          error: { statusCode: '403', message: 'Bucket policy denied' },
        }),
        getPublicUrl: () => ({ data: { publicUrl: '' } }),
      }),
    },
    from: () => {
      dbCalled = true;
      return { upsert: async () => ({ error: null }) };
    },
  } as unknown as SupabaseClient;

  const uploadFailRes = await upsertProductInSupabase(
    {
      id: 'p-sync-4',
      merchantId: 'm-1',
      name: 'منتج فشل رفع صورته',
      price: 2000,
      category: 'supermarket',
      image: tinyPngDataUrl,
      images: [tinyPngDataUrl],
    },
    storageFailClient
  );
  assert.equal(uploadFailRes.synced, false);
  assert.equal(dbCalled, false);
  assert.ok(uploadFailRes.error?.includes('403'));
  assert.ok(uploadFailRes.error?.includes('Bucket policy denied'));
});








