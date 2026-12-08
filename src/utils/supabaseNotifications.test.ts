import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildOrderNotificationRows,
  convertNotificationRowsToInAppEntries,
  getSupabaseConfig,
  insertSupabaseNotifications,
  type SupabaseNotificationRow,
} from './supabaseNotifications';

const sampleCustomers = [
  { id: 'cust-fatima', phone: '07801122334' },
  { id: 'cust-karrar', phone: '07816677889' },
];

const sampleCouriers = [
  { id: 'd-ali', status: 'approved' as const, isBlocked: false, isAvailable: true },
  { id: 'd-haider', status: 'approved' as const, isBlocked: false, isAvailable: true },
  { id: 'd-mustafa', status: 'approved' as const, isBlocked: false, isAvailable: false },
  { id: 'd-pending', status: 'pending' as const, isBlocked: false, isAvailable: true },
];

const baseOrder = {
  id: 'ORD-2050',
  merchantId: 'm-grill',
  merchantName: 'مشويات كباب الشوملي',
  courierId: null as string | null,
  customerName: 'فاطمة حسين',
  customerPhone: '07801122334',
  status: 'pending_courier' as const,
  total: 21250,
};

test('getSupabaseConfig rejects placeholder credentials and accepts valid values', () => {
  assert.equal(
    getSupabaseConfig({
      url: 'https://YOUR_PROJECT_REF.supabase.co',
      anonKey: 'MY_SUPABASE_ANON_KEY',
    }),
    null
  );
  assert.deepEqual(
    getSupabaseConfig({
      url: 'https://abcdefg.supabase.co',
      anonKey: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.test',
    }),
    {
      url: 'https://abcdefg.supabase.co',
      anonKey: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.test',
    }
  );
});

test('buildOrderNotificationRows for standard order_created notifies merchant, available approved couriers, and customer', () => {
  const rows = buildOrderNotificationRows({
    trigger: 'order_created',
    order: baseOrder,
    customers: sampleCustomers,
    couriers: sampleCouriers,
    nowMs: 1700000000000,
  });

  // 1 merchant + 2 available approved couriers (excludes offline & pending) + 1 customer = 4
  assert.equal(rows.length, 4);
  assert.ok(
    rows.some(
      (r) =>
        r.user_id === 'm-grill' &&
        r.recipient_role === 'merchant' &&
        r.event_type === 'new_order_for_merchant' &&
        r.title === 'لديك طلبية جديدة بانتظار الموافقة!'
    )
  );
  assert.ok(
    rows.some(
      (r) =>
        r.user_id === 'd-ali' &&
        r.recipient_role === 'courier' &&
        r.event_type === 'order_available_for_courier' &&
        r.title === 'طلب توصيل جديد متاح في الشوملي'
    )
  );
  assert.ok(
    rows.some(
      (r) =>
        r.user_id === 'd-haider' &&
        r.recipient_role === 'courier' &&
        r.event_type === 'order_available_for_courier' &&
        r.title === 'طلب توصيل جديد متاح في الشوملي'
    )
  );
  assert.equal(rows.some((r) => r.user_id === 'd-mustafa' || r.user_id === 'd-pending'), false);
  assert.ok(
    rows.some(
      (r) =>
        r.user_id === 'cust-fatima' &&
        r.recipient_role === 'customer' &&
        r.event_type === 'order_status_changed_for_customer'
    )
  );
});

test('buildOrderNotificationRows for prescription order_created notifies pharmacy and customer without prematurely alerting couriers', () => {
  const rows = buildOrderNotificationRows({
    trigger: 'order_created',
    order: { ...baseOrder, merchantId: 'm-pharmacy', orderType: 'prescription', total: 0 },
    customers: sampleCustomers,
    couriers: sampleCouriers,
  });

  assert.equal(rows.length, 2);
  assert.equal(rows.some((r) => r.recipient_role === 'courier'), false);
  assert.ok(rows.some((r) => r.user_id === 'm-pharmacy' && r.recipient_role === 'merchant'));
  assert.ok(rows.some((r) => r.user_id === 'cust-fatima' && r.recipient_role === 'customer'));
});

test('buildOrderNotificationRows for status_changed delivered notifies customer and merchant with exact Arabic copy', () => {
  const rows = buildOrderNotificationRows({
    trigger: 'status_changed',
    order: { ...baseOrder, courierId: 'd-ali', status: 'delivered' },
    customers: sampleCustomers,
    couriers: sampleCouriers,
  });

  assert.equal(rows.length, 2);
  assert.ok(
    rows.some(
      (r) =>
        r.user_id === 'cust-fatima' &&
        r.recipient_role === 'customer' &&
        r.title === 'تم تسليم الطلب بنجاح!'
    )
  );
  assert.ok(
    rows.some(
      (r) =>
        r.user_id === 'm-grill' &&
        r.recipient_role === 'merchant' &&
        r.title === 'تم تسليم الطلب بنجاح!'
    )
  );

  const inAppEntries = convertNotificationRowsToInAppEntries(rows, {
    channel: 'in_app_fallback',
    nowMs: 1700000005000,
  });
  assert.equal(inAppEntries.length, 2);
  assert.equal(inAppEntries[0].channel, 'in_app_fallback');
  assert.equal(inAppEntries[0].title, 'تم تسليم الطلب بنجاح!');
});

test('buildOrderNotificationRows for order_cancelled notifies customer, merchant, and assigned courier with reason', () => {
  const rows = buildOrderNotificationRows({
    trigger: 'order_cancelled',
    order: {
      ...baseOrder,
      courierId: 'd-ali',
      status: 'cancelled',
      cancellationReason: 'بطلب من الزبون',
    },
    customers: sampleCustomers,
    couriers: sampleCouriers,
  });

  assert.equal(rows.length, 3);
  assert.ok(rows.every((r) => r.event_type === 'order_cancelled'));
  assert.ok(rows.every((r) => r.body.includes('بطلب من الزبون')));
  assert.ok(rows.some((r) => r.user_id === 'd-ali' && r.recipient_role === 'courier'));
});

test('insertSupabaseNotifications inserts rows into Supabase notifications table via client', async () => {
  const insertedPayloads: { table: string; rows: SupabaseNotificationRow[] }[] = [];
  const mockClient = {
    from: (table: string) => ({
      insert: async (rows: SupabaseNotificationRow[]) => {
        insertedPayloads.push({ table, rows });
        return { error: null };
      },
    }),
  };

  const rows = buildOrderNotificationRows({
    trigger: 'status_changed',
    order: { ...baseOrder, courierId: 'd-ali', status: 'on_the_way' },
    customers: sampleCustomers,
    couriers: sampleCouriers,
  });

  const res = await insertSupabaseNotifications(rows, mockClient);
  assert.equal(res.inserted, true);
  assert.equal(res.count, 1);
  assert.equal(insertedPayloads.length, 1);
  assert.equal(insertedPayloads[0].table, 'notifications');
  assert.equal(insertedPayloads[0].rows[0].user_id, 'cust-fatima');
  assert.equal(insertedPayloads[0].rows[0].order_id, 'ORD-2050');
  assert.equal(insertedPayloads[0].rows[0].title, 'طلبك قيد التوصيل الآن مع المندوب');

  const unconfigured = await insertSupabaseNotifications(rows, null);
  assert.equal(unconfigured.inserted, false);
  assert.equal(unconfigured.count, 1);
});
