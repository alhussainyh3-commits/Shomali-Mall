import type {
  NotificationTone,
  Order,
  OrderTrackingStep,
  PushNotificationChannel,
  PushNotificationEntry,
} from '../types/marketplace';

export type OrderToastTone = NotificationTone;

export interface OrderStatusNotification {
  id: string;
  orderId: string;
  merchantName: string;
  prevStatus: OrderTrackingStep;
  nextStatus: OrderTrackingStep;
  statusLabel: string;
  title: string;
  message: string;
  tone: OrderToastTone;
  createdAt: number;
}

export const LAST_SEEN_ORDER_STATUSES_KEY = 'shomali_last_seen_order_statuses_v1';
export const PUSH_NOTIFICATIONS_STORAGE_KEY = 'shomali_inapp_notifications_v1';

export const ARABIC_PUSH_TITLES = {
  NEW_ORDER_MERCHANT: 'لديك طلبية جديدة بانتظار الموافقة!',
  NEW_ORDER_COURIER: 'طلب توصيل جديد متاح في الشوملي',
  DELIVERY_ON_THE_WAY_CUSTOMER: 'طلبك قيد التوصيل الآن مع المندوب',
  ORDER_DELIVERED: 'تم تسليم الطلب بنجاح!',
} as const;

export type OrderNotificationEvent =
  | 'status_change'
  | 'merchant_confirmed'
  | 'prescription_approved'
  | 'prescription_rejected';

export function getOrderStatusNotificationMeta(
  order: Pick<Order, 'id' | 'merchantName' | 'status'> & {
    orderType?: Order['orderType'];
    total?: number;
  },
  event: OrderNotificationEvent = 'status_change'
): {
  statusLabel: string;
  title: string;
  message: string;
  tone: OrderToastTone;
} {
  if (event === 'prescription_approved') {
    const kindLabel =
      order.orderType === 'market_list'
        ? 'قائمة المشتريات'
        : order.orderType === 'grocery_list'
          ? 'قائمة المسواك'
          : 'الوصفة الطبية';
    return {
      statusLabel: 'تمت الموافقة',
      title: `تمت الموافقة على تسعيرة ${kindLabel}`,
      message: `تم تأكيد طلب ${kindLabel} ${order.id} من ${order.merchantName} وإرساله لأقرب مندوب لتوصيله إليك.`,
      tone: 'success',
    };
  }

  if (event === 'prescription_rejected') {
    const kindLabel =
      order.orderType === 'market_list'
        ? 'قائمة المشتريات'
        : order.orderType === 'grocery_list'
          ? 'قائمة المسواك'
          : 'الوصفة الطبية';
    return {
      statusLabel: 'ملغي',
      title: `تم رفض تسعيرة ${kindLabel} وإلغاء الطلب`,
      message: `تم إلغاء طلب ${kindLabel} ${order.id} بناءً على رفض السعر المحدد.`,
      tone: 'danger',
    };
  }

  if (event === 'merchant_confirmed') {
    if (order.orderType === 'market_list') {
      const priceNote =
        typeof order.total === 'number' && order.total > 0
          ? ` (الإجمالي مع التوصيل: ${order.total.toLocaleString('en-US')} د.ع)`
          : '';
      return {
        statusLabel: 'بانتظار موافقتك',
        title: 'تم تسعير قائمة مشترياتك — بانتظار موافقتك',
        message: `حدد ${order.merchantName} سعر قائمة مشترياتك ${order.id}${priceNote}. افتح الطلب للموافقة عليه أو رفضه.`,
        tone: 'info',
      };
    }
    if (order.orderType === 'grocery_list') {
      const priceNote =
        typeof order.total === 'number' && order.total > 0
          ? ` (الإجمالي مع التوصيل: ${order.total.toLocaleString('en-US')} د.ع)`
          : '';
      return {
        statusLabel: 'بانتظار موافقتك',
        title: 'تم تسعير قائمة مسواكك — بانتظار موافقتك',
        message: `حدد ${order.merchantName} سعر قائمة مسواكك ${order.id}${priceNote}. افتح الطلب للموافقة عليه أو رفضه.`,
        tone: 'info',
      };
    }
    if (order.orderType === 'prescription') {
      const priceNote =
        typeof order.total === 'number' && order.total > 0
          ? ` (الإجمالي مع التوصيل: ${order.total.toLocaleString('en-US')} د.ع)`
          : '';
      return {
        statusLabel: 'بانتظار موافقتك',
        title: 'تم تسعير الوصفة الطبية — بانتظار موافقتك',
        message: `حدد ${order.merchantName} سعر وصفتك الطبية ${order.id}${priceNote}. افتح الطلب للموافقة عليه أو رفضه.`,
        tone: 'info',
      };
    }
    return {
      statusLabel: 'تم الاستلام',
      title: 'تم استلام الطلب من المتجر',
      message: `أكد متجر ${order.merchantName} استلام طلبك ${order.id} وبدأ تجهيزه الآن.`,
      tone: 'info',
    };
  }

  switch (order.status) {
    case 'at_store':
      return {
        statusLabel: 'في المحل',
        title: 'المندوب استلم طلبك من المحل',
        message: `المندوب في ${order.merchantName} لاستلام طلبك ${order.id} وجاري التحضير للانطلاق.`,
        tone: 'info',
      };
    case 'on_the_way':
      return {
        statusLabel: 'جاري التوصيل',
        title: ARABIC_PUSH_TITLES.DELIVERY_ON_THE_WAY_CUSTOMER,
        message: `انطلق المندوب بطلبك ${order.id} من ${order.merchantName} وهو في الطريق إليك الآن.`,
        tone: 'active',
      };
    case 'delivered':
      return {
        statusLabel: 'وصل',
        title: ARABIC_PUSH_TITLES.ORDER_DELIVERED,
        message: `تم توصيل طلبك ${order.id} من ${order.merchantName}. بالعافية وشكراً لتعاملك مع شوملي مول!`,
        tone: 'success',
      };
    case 'cancelled':
      return {
        statusLabel: 'ملغي',
        title: 'تم إلغاء الطلب',
        message: `تم إلغاء الطلب ${order.id} (${order.merchantName}).`,
        tone: 'danger',
      };
    case 'pending_courier':
    default:
      if (order.orderType === 'market_list') {
        return {
          statusLabel: 'قائمة مشتريات',
          title: 'تم إرسال قائمة المشتريات',
          message: `تم إرسال قائمة مشترياتك (${order.id}) إلى ${order.merchantName} وبانتظار التجهيز والتسعير.`,
          tone: 'info',
        };
      }
      if (order.orderType === 'grocery_list') {
        return {
          statusLabel: 'قائمة مسواك',
          title: 'تم إرسال قائمة المسواك',
          message: `تم إرسال قائمة مسواكك (${order.id}) إلى ${order.merchantName} وبانتظار التجهيز والتسعير.`,
          tone: 'info',
        };
      }
      if (order.orderType === 'prescription') {
        return {
          statusLabel: 'وصفة طبية',
          title: 'تم إرسال الوصفة الطبية',
          message: `تم إرسال صورة الوصفة الطبية (${order.id}) إلى ${order.merchantName} وبانتظار مراجعة الصيدلي وتجهيز الأدوية.`,
          tone: 'info',
        };
      }
      return {
        statusLabel: 'تم استلام الطلب',
        title: 'تم استلام الطلب',
        message: `تم استلام طلبك ${order.id} من ${order.merchantName} وبانتظار قبول أقرب مندوب.`,
        tone: 'info',
      };
  }
}

export type OrderToastVisualTone = 'danger' | 'success' | 'info';

export interface FormattedOrderToastDisplay {
  headline: string;
  merchantName: string;
  orderCode: string;
  subtitle: string;
  visualTone: OrderToastVisualTone;
}

/**
 * Formats an order notification into a crisp, non-redundant floating toast:
 * - Single clean headline (e.g. "تم إلغاء الطلب", "طلبك في الطريق")
 * - Single compact subtitle (e.g. "مشويات كباب الشوملي • #ORD-7860")
 * - Unified 3-state visual tone: red (cancel/reject), green (delivered/accepted), blue (preparing/delivery)
 */
export function formatOrderToastDisplay(
  item: Pick<OrderStatusNotification, 'title' | 'merchantName' | 'orderId' | 'nextStatus' | 'tone'>
): FormattedOrderToastDisplay {
  const normalizedOrderId = item.orderId.trim().replace(/^#+/, '');
  const orderCode = normalizedOrderId ? `#${normalizedOrderId}` : '';
  const merchantName = item.merchantName.trim();
  const subtitle =
    merchantName && orderCode
      ? `${merchantName} • ${orderCode}`
      : merchantName || orderCode;

  let visualTone: OrderToastVisualTone = 'info';
  if (item.tone === 'danger' || item.nextStatus === 'cancelled') {
    visualTone = 'danger';
  } else if (item.tone === 'success' || item.nextStatus === 'delivered') {
    visualTone = 'success';
  } else {
    visualTone = 'info';
  }

  let headline = item.title.trim();
  const isRoleSpecificDispatchHeadline =
    headline === ARABIC_PUSH_TITLES.NEW_ORDER_MERCHANT ||
    headline === ARABIC_PUSH_TITLES.NEW_ORDER_COURIER;

  if (isRoleSpecificDispatchHeadline) {
    // Preserve exact Arabic merchant & rider headlines verbatim
  } else if (visualTone === 'danger') {
    if (headline.includes('رفض')) {
      headline = 'تم رفض التسعيرة وإلغاء الطلب';
    } else {
      headline = 'تم إلغاء الطلب';
    }
  } else if (item.nextStatus === 'on_the_way') {
    headline = ARABIC_PUSH_TITLES.DELIVERY_ON_THE_WAY_CUSTOMER;
  } else if (item.nextStatus === 'delivered') {
    headline = ARABIC_PUSH_TITLES.ORDER_DELIVERED;
  } else if (item.nextStatus === 'at_store') {
    headline = 'المندوب استلم طلبك من المتجر';
  } else if (headline.includes('الموافقة')) {
    headline = 'تمت الموافقة على الطلب';
  } else if (headline.includes('تم تسعير')) {
    headline = headline.replace(/\s*—\s*بانتظار موافقتك\s*$/, '').trim();
  } else if (headline.includes('تم استلام الطلب من المتجر')) {
    headline = 'تم قبول الطلب وجاري التجهيز';
    visualTone = 'success';
  }

  return {
    headline,
    merchantName,
    orderCode,
    subtitle,
    visualTone,
  };
}

export function buildOrderStatusSnapshot(
  orders: Pick<Order, 'id' | 'status'>[]
): Record<string, OrderTrackingStep> {
  const map: Record<string, OrderTrackingStep> = {};
  for (const order of orders) {
    map[order.id] = order.status;
  }
  return map;
}

/**
 * Compares current orders against previously seen status snapshot.
 * If prevSnapshot is null (first initialization), emits no notifications so
 * existing seed orders don't trigger false alerts on initial app load.
 */
export function detectOrderStatusChanges(
  prevSnapshot: Record<string, OrderTrackingStep> | null,
  orders: Pick<Order, 'id' | 'merchantName' | 'status'>[],
  nowMs: number = Date.now()
): {
  notifications: OrderStatusNotification[];
  nextSnapshot: Record<string, OrderTrackingStep>;
} {
  const nextSnapshot = buildOrderStatusSnapshot(orders);
  if (!prevSnapshot) {
    return { notifications: [], nextSnapshot };
  }

  const notifications: OrderStatusNotification[] = [];
  for (const order of orders) {
    const prevStatus = prevSnapshot[order.id];
    if (prevStatus && prevStatus !== order.status) {
      const meta = getOrderStatusNotificationMeta(order);
      notifications.push({
        id: `toast-${order.id}-${order.status}-${nowMs}`,
        orderId: order.id,
        merchantName: order.merchantName,
        prevStatus,
        nextStatus: order.status,
        statusLabel: meta.statusLabel,
        title: meta.title,
        message: meta.message,
        tone: meta.tone,
        createdAt: nowMs,
      });
    }
  }

  return { notifications, nextSnapshot };
}

export function createPushNotificationEntry(
  order: Pick<Order, 'id' | 'merchantName' | 'status'> & {
    orderType?: Order['orderType'];
    total?: number;
  },
  prevStatus: OrderTrackingStep = order.status,
  nowMs: number = Date.now(),
  channel: PushNotificationChannel = 'simulated_push',
  event: OrderNotificationEvent = 'status_change'
): PushNotificationEntry {
  const meta = getOrderStatusNotificationMeta(order, event);
  const eventSuffix = event === 'merchant_confirmed' ? 'confirmed' : order.status;
  return {
    id: `push-${order.id}-${eventSuffix}-${nowMs}-${Math.floor(Math.random() * 1000)}`,
    orderId: order.id,
    merchantName: order.merchantName,
    prevStatus,
    nextStatus: order.status,
    statusLabel: meta.statusLabel,
    title: meta.title,
    message: meta.message,
    tone: meta.tone,
    createdAt: nowMs,
    isRead: false,
    channel,
  };
}

export function appendPushNotifications(
  existingLog: PushNotificationEntry[],
  incoming: PushNotificationEntry[],
  maxItems: number = 100
): PushNotificationEntry[] {
  if (incoming.length === 0) return existingLog;
  const merged = [...incoming, ...existingLog];
  const unique = merged.filter(
    (item, idx, arr) => arr.findIndex((other) => other.id === item.id) === idx
  );
  return unique.slice(0, maxItems);
}

export function markNotificationAsRead(
  log: PushNotificationEntry[],
  notificationId: string
): PushNotificationEntry[] {
  return log.map((item) => (item.id === notificationId ? { ...item, isRead: true } : item));
}

export function markAllNotificationsAsRead(
  log: PushNotificationEntry[]
): PushNotificationEntry[] {
  return log.map((item) => (item.isRead ? item : { ...item, isRead: true }));
}

export function getUnreadNotificationCount(log: PushNotificationEntry[]): number {
  return log.reduce((sum, item) => (item.isRead ? sum : sum + 1), 0);
}

export function filterNotificationsByReadState(
  log: PushNotificationEntry[],
  filter: 'all' | 'unread'
): PushNotificationEntry[] {
  return filter === 'unread' ? log.filter((item) => !item.isRead) : log;
}

export function getNextSimulatedOrderStep(
  status: OrderTrackingStep
): Extract<OrderTrackingStep, 'at_store' | 'on_the_way' | 'delivered'> | null {
  switch (status) {
    case 'pending_courier':
      return 'at_store';
    case 'at_store':
      return 'on_the_way';
    case 'on_the_way':
      return 'delivered';
    case 'delivered':
    case 'cancelled':
    default:
      return null;
  }
}

export function formatNotificationRelativeTime(
  createdAt: number,
  nowMs: number = Date.now()
): string {
  const diffSec = Math.max(0, Math.floor((nowMs - createdAt) / 1000));
  if (diffSec < 45) return 'الآن';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `منذ ${diffMin} د`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `منذ ${diffHours} س`;
  const date = new Date(createdAt);
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  return `${date.getFullYear()}/${String(date.getMonth() + 1).padStart(2, '0')}/${String(
    date.getDate()
  ).padStart(2, '0')} · ${hh}:${mm}`;
}

export type BrowserPushPermission = 'granted' | 'denied' | 'default' | 'unsupported';

export function getBrowserPushPermissionStatus(): BrowserPushPermission {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  return window.Notification.permission;
}

export async function requestBrowserPushPermission(): Promise<BrowserPushPermission> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  try {
    return await window.Notification.requestPermission();
  } catch {
    return 'denied';
  }
}

export function dispatchBrowserPushNotification(entry: PushNotificationEntry): boolean {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return false;
  }
  if (window.Notification.permission !== 'granted') {
    return false;
  }
  try {
    new window.Notification(`شوملي مول · ${entry.title}`, {
      body: entry.message,
      tag: entry.id,
      icon: '/pwa-192x192.png',
    });
    return true;
  } catch {
    return false;
  }
}

export function loadLastSeenOrderStatuses(): Record<string, OrderTrackingStep> | null {
  try {
    const raw = window.localStorage.getItem(LAST_SEEN_ORDER_STATUSES_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, OrderTrackingStep>;
    }
    return null;
  } catch {
    return null;
  }
}

export function saveLastSeenOrderStatuses(snapshot: Record<string, OrderTrackingStep>): void {
  try {
    window.localStorage.setItem(LAST_SEEN_ORDER_STATUSES_KEY, JSON.stringify(snapshot));
  } catch {
    // Ignore storage quota errors in restricted environments
  }
}

export function filterNotificationsForAudience(
  log: PushNotificationEntry[],
  audience: {
    role: 'customer' | 'merchant' | 'courier' | 'admin';
    userId?: string | null;
  }
): PushNotificationEntry[] {
  const cleanUserId = audience.userId?.trim() || null;
  // Never expose order notifications to unauthenticated guest sessions
  if (audience.role !== 'admin' && !cleanUserId) {
    return [];
  }
  return log.filter((item) => {
    if (audience.role === 'admin') {
      return !item.recipientRole || item.recipientRole === 'admin';
    }
    const itemRole = item.recipientRole ?? 'customer';
    if (itemRole !== audience.role) return false;
    if (cleanUserId && item.recipientUserId && item.recipientUserId !== cleanUserId) {
      return false;
    }
    return true;
  });
}

export function loadStoredPushNotifications(): PushNotificationEntry[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(PUSH_NOTIFICATIONS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is PushNotificationEntry =>
        Boolean(item && typeof item === 'object' && typeof item.id === 'string' && typeof item.title === 'string')
    );
  } catch {
    return [];
  }
}

export function saveStoredPushNotifications(log: PushNotificationEntry[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      PUSH_NOTIFICATIONS_STORAGE_KEY,
      JSON.stringify(log.slice(0, 100))
    );
  } catch {
    // Ignore storage quota errors in restricted environments
  }
}
