import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ARABIC_PUSH_TITLES,
  appendPushNotifications,
  buildOrderStatusSnapshot,
  createPushNotificationEntry,
  detectOrderStatusChanges,
  filterNotificationsByReadState,
  filterNotificationsForAudience,
  formatNotificationRelativeTime,
  formatOrderToastDisplay,
  getNextSimulatedOrderStep,
  getOrderStatusNotificationMeta,
  getUnreadNotificationCount,
  markAllNotificationsAsRead,
  markNotificationAsRead,
} from './orderNotifications';

test('detectOrderStatusChanges returns no alerts when snapshot is null (initial mount)', () => {
  const result = detectOrderStatusChanges(
    null,
    [
      { id: 'ORD-1', merchantName: 'بسطية ابو علي', status: 'pending_courier' },
      { id: 'ORD-2', merchantName: 'صيدلية الشوملي', status: 'delivered' },
    ],
    1000
  );
  assert.equal(result.notifications.length, 0);
  assert.deepEqual(result.nextSnapshot, {
    'ORD-1': 'pending_courier',
    'ORD-2': 'delivered',
  });
});

test('detectOrderStatusChanges emits notifications when order status changes', () => {
  const initialSnapshot = buildOrderStatusSnapshot([
    { id: 'ORD-1041', status: 'pending_courier' },
    { id: 'ORD-1040', status: 'on_the_way' },
  ]);

  const result = detectOrderStatusChanges(
    initialSnapshot,
    [
      { id: 'ORD-1041', merchantName: 'بسطية ابو علي', status: 'on_the_way' },
      { id: 'ORD-1040', merchantName: 'مشويات كباب الشوملي', status: 'on_the_way' },
    ],
    2000
  );

  assert.equal(result.notifications.length, 1);
  assert.equal(result.notifications[0].orderId, 'ORD-1041');
  assert.equal(result.notifications[0].prevStatus, 'pending_courier');
  assert.equal(result.notifications[0].nextStatus, 'on_the_way');
  assert.equal(result.notifications[0].tone, 'active');
  assert.equal(result.notifications[0].title, ARABIC_PUSH_TITLES.DELIVERY_ON_THE_WAY_CUSTOMER);
});

test('detectOrderStatusChanges ignores newly added orders until their status updates', () => {
  const prev = { 'ORD-1': 'at_store' as const };
  const result = detectOrderStatusChanges(
    prev,
    [
      { id: 'ORD-1', merchantName: 'متجر 1', status: 'at_store' },
      { id: 'ORD-NEW', merchantName: 'متجر 2', status: 'pending_courier' },
    ],
    3000
  );
  assert.equal(result.notifications.length, 0);
  assert.equal(result.nextSnapshot['ORD-NEW'], 'pending_courier');
});

test('getOrderStatusNotificationMeta maps delivered and cancelled tones cleanly', () => {
  const delivered = getOrderStatusNotificationMeta({
    id: 'ORD-10',
    merchantName: 'مركز النور',
    status: 'delivered',
  });
  assert.equal(delivered.tone, 'success');
  assert.equal(delivered.statusLabel, 'وصل');

  const cancelled = getOrderStatusNotificationMeta({
    id: 'ORD-11',
    merchantName: 'مركز النور',
    status: 'cancelled',
  });
  assert.equal(cancelled.tone, 'danger');
  assert.equal(cancelled.statusLabel, 'ملغي');
});

test('push notification log helpers append, mark read, filter, and count unread accurately', () => {
  const e1 = createPushNotificationEntry(
    { id: 'ORD-201', merchantName: 'بسطية ابو علي', status: 'pending_courier' },
    'pending_courier',
    1000,
    'simulated_push'
  );
  const e2 = createPushNotificationEntry(
    { id: 'ORD-201', merchantName: 'بسطية ابو علي', status: 'at_store' },
    'pending_courier',
    2000,
    'browser_push'
  );

  const log = appendPushNotifications([e1], [e2]);
  assert.equal(log.length, 2);
  assert.equal(log[0].id, e2.id);
  assert.equal(getUnreadNotificationCount(log), 2);
  assert.equal(filterNotificationsByReadState(log, 'unread').length, 2);

  const afterOneRead = markNotificationAsRead(log, e2.id);
  assert.equal(getUnreadNotificationCount(afterOneRead), 1);
  assert.equal(filterNotificationsByReadState(afterOneRead, 'unread').length, 1);
  assert.equal(filterNotificationsByReadState(afterOneRead, 'all').length, 2);

  const afterAllRead = markAllNotificationsAsRead(afterOneRead);
  assert.equal(getUnreadNotificationCount(afterAllRead), 0);
});

test('getNextSimulatedOrderStep advances active orders sequentially and stops on delivered/cancelled', () => {
  assert.equal(getNextSimulatedOrderStep('pending_courier'), 'at_store');
  assert.equal(getNextSimulatedOrderStep('at_store'), 'on_the_way');
  assert.equal(getNextSimulatedOrderStep('on_the_way'), 'delivered');
  assert.equal(getNextSimulatedOrderStep('delivered'), null);
  assert.equal(getNextSimulatedOrderStep('cancelled'), null);
});

test('formatNotificationRelativeTime returns crisp Arabic relative labels', () => {
  const now = 1_700_000_000_000;
  assert.equal(formatNotificationRelativeTime(now - 10_000, now), 'الآن');
  assert.equal(formatNotificationRelativeTime(now - 5 * 60_000, now), 'منذ 5 د');
  assert.equal(formatNotificationRelativeTime(now - 2 * 3_600_000, now), 'منذ 2 س');
});

test('customer notification metadata covers received, merchant confirmed, on the way, and delivered stages', () => {
  const received = getOrderStatusNotificationMeta({
    id: 'ORD-301',
    merchantName: 'سوبر ماركت الفرات',
    status: 'pending_courier',
  });
  assert.ok(received.title.includes('تم استلام الطلب'));

  const merchantConfirmed = getOrderStatusNotificationMeta(
    {
      id: 'ORD-301',
      merchantName: 'سوبر ماركت الفرات',
      status: 'pending_courier',
    },
    'merchant_confirmed'
  );
  assert.ok(merchantConfirmed.title.includes('تم استلام الطلب'));

  const onTheWay = getOrderStatusNotificationMeta({
    id: 'ORD-301',
    merchantName: 'سوبر ماركت الفرات',
    status: 'on_the_way',
  });
  assert.equal(onTheWay.title, 'طلبك قيد التوصيل الآن مع المندوب');
  assert.equal(onTheWay.statusLabel, 'جاري التوصيل');

  const delivered = getOrderStatusNotificationMeta({
    id: 'ORD-301',
    merchantName: 'سوبر ماركت الفرات',
    status: 'delivered',
  });
  assert.equal(delivered.title, 'تم تسليم الطلب بنجاح!');
  assert.equal(delivered.statusLabel, 'وصل');
});

test('formatOrderToastDisplay removes duplicate order IDs and maps statuses to concise headlines and 3 semantic tones', () => {
  const cancelled = formatOrderToastDisplay({
    title: 'تم إلغاء الطلب',
    merchantName: 'مشويات كباب الشوملي',
    orderId: 'ORD-7860',
    nextStatus: 'cancelled',
    tone: 'danger',
  });
  assert.equal(cancelled.headline, 'تم إلغاء الطلب');
  assert.equal(cancelled.subtitle, 'مشويات كباب الشوملي • #ORD-7860');
  assert.equal(cancelled.visualTone, 'danger');

  const onTheWay = formatOrderToastDisplay({
    title: 'طلبك قيد التوصيل الآن مع المندوب',
    merchantName: 'بسطية ابو علي',
    orderId: '#ORD-1041',
    nextStatus: 'on_the_way',
    tone: 'active',
  });
  assert.equal(onTheWay.headline, 'طلبك قيد التوصيل الآن مع المندوب');
  assert.equal(onTheWay.subtitle, 'بسطية ابو علي • #ORD-1041');
  assert.equal(onTheWay.visualTone, 'info');

  const delivered = formatOrderToastDisplay({
    title: 'تم تسليم الطلب بنجاح!',
    merchantName: 'حلويات الشوملي الملكية',
    orderId: 'ORD-2020',
    nextStatus: 'delivered',
    tone: 'success',
  });
  assert.equal(delivered.headline, 'تم تسليم الطلب بنجاح!');
  assert.equal(delivered.subtitle, 'حلويات الشوملي الملكية • #ORD-2020');
  assert.equal(delivered.visualTone, 'success');

  const merchantAlert = formatOrderToastDisplay({
    title: 'لديك طلبية جديدة بانتظار الموافقة!',
    merchantName: 'مشويات كباب الشوملي',
    orderId: 'ORD-4040',
    nextStatus: 'pending_courier',
    tone: 'active',
  });
  assert.equal(merchantAlert.headline, 'لديك طلبية جديدة بانتظار الموافقة!');

  const accepted = formatOrderToastDisplay({
    title: 'تم استلام الطلب من المتجر',
    merchantName: 'سوبر ماركت الفرات',
    orderId: 'ORD-3030',
    nextStatus: 'pending_courier',
    tone: 'info',
  });
  assert.equal(accepted.headline, 'تم قبول الطلب وجاري التجهيز');
  assert.equal(accepted.subtitle, 'سوبر ماركت الفرات • #ORD-3030');
  assert.equal(accepted.visualTone, 'success');
});

test('filterNotificationsForAudience isolates merchant, courier, and customer alerts cleanly', () => {
  const merchantItem = {
    ...createPushNotificationEntry(
      { id: 'ORD-1', merchantName: 'متجر 1', status: 'pending_courier' },
      'pending_courier',
      1000,
      'in_app_fallback'
    ),
    recipientRole: 'merchant' as const,
    recipientUserId: 'm-grill',
  };
  const courierItem = {
    ...createPushNotificationEntry(
      { id: 'ORD-1', merchantName: 'متجر 1', status: 'pending_courier' },
      'pending_courier',
      1001,
      'in_app_fallback'
    ),
    recipientRole: 'courier' as const,
    recipientUserId: 'd-ali',
  };
  const customerItem = {
    ...createPushNotificationEntry(
      { id: 'ORD-1', merchantName: 'متجر 1', status: 'on_the_way' },
      'at_store',
      1002,
      'in_app_fallback'
    ),
    recipientRole: 'customer' as const,
    recipientUserId: 'cust-1',
  };

  const all = [merchantItem, courierItem, customerItem];
  assert.equal(filterNotificationsForAudience(all, { role: 'merchant', userId: 'm-grill' }).length, 1);
  assert.equal(filterNotificationsForAudience(all, { role: 'merchant', userId: 'm-other' }).length, 0);
  assert.equal(filterNotificationsForAudience(all, { role: 'courier', userId: 'd-ali' }).length, 1);
  assert.equal(filterNotificationsForAudience(all, { role: 'customer', userId: 'cust-1' }).length, 1);
  // Guests (no signed-in user) must never receive order notifications
  assert.equal(filterNotificationsForAudience(all, { role: 'customer', userId: null }).length, 0);
  assert.equal(filterNotificationsForAudience(all, { role: 'customer', userId: '' }).length, 0);
  assert.equal(filterNotificationsForAudience(all, { role: 'merchant', userId: null }).length, 0);
});



