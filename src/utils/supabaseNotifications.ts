import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type {
  Courier,
  CustomerProfile,
  NotificationTone,
  Order,
  OrderTrackingStep,
  PushNotificationChannel,
  PushNotificationEntry,
} from '../types/marketplace';
import { normalizeDigits } from './cards';
import { getCourierStatus } from './courierAuth';
import {
  ARABIC_PUSH_TITLES,
  getOrderStatusNotificationMeta,
  type OrderNotificationEvent,
} from './orderNotifications';

/**
 * Expected Supabase `public.notifications` schema for OneSignal Database Webhook:
 *
 * create table if not exists public.notifications (
 *   id uuid primary key default gen_random_uuid(),
 *   user_id text not null,
 *   recipient_role text not null check (recipient_role in ('merchant', 'courier', 'customer')),
 *   order_id text not null,
 *   event_type text not null,
 *   title text not null,
 *   body text not null,
 *   data jsonb not null default '{}'::jsonb,
 *   is_read boolean not null default false,
 *   created_at timestamptz not null default now()
 * );
 */

export type SupabaseNotificationRecipientRole = 'merchant' | 'courier' | 'customer' | 'admin';

export type SupabaseNotificationEventType =
  | 'new_order_for_merchant'
  | 'order_available_for_courier'
  | 'order_assigned_to_courier'
  | 'order_status_changed_for_customer'
  | 'order_cancelled'
  | 'new_onboarding_application'
  | 'merchant_auto_approved'
  | 'account_approved'
  | 'account_rejected';

export interface SupabaseNotificationRow {
  user_id: string;
  recipient_role: SupabaseNotificationRecipientRole;
  order_id: string;
  event_type: SupabaseNotificationEventType;
  title: string;
  body: string;
  data: Record<string, unknown>;
  is_read: boolean;
  created_at: string;
}

export type OrderLifecycleNotificationTrigger =
  | 'order_created'
  | 'merchant_confirmed'
  | 'quote_priced'
  | 'quote_approved'
  | 'courier_assigned'
  | 'status_changed'
  | 'order_cancelled';

export interface BuildOrderNotificationRowsInput {
  trigger: OrderLifecycleNotificationTrigger;
  order: Pick<
    Order,
    | 'id'
    | 'merchantId'
    | 'merchantName'
    | 'courierId'
    | 'customerName'
    | 'customerPhone'
    | 'status'
    | 'total'
  > & {
    orderType?: Order['orderType'];
    isExternal?: boolean;
    dispatchTargetCourierId?: string | null;
    buyerMerchantId?: string;
    buyerCourierId?: string;
    cancellationReason?: string;
  };
  customers: Pick<CustomerProfile, 'id' | 'phone'>[];
  couriers: Pick<Courier, 'id' | 'status' | 'isBlocked' | 'isAvailable'>[];
  assignedByAdmin?: boolean;
  nowMs?: number;
}

export interface SupabaseNotificationsTableClient {
  from: (table: string) => {
    insert: (rows: SupabaseNotificationRow[]) => PromiseLike<{ error: { message: string } | null }>;
  };
}

const SUPABASE_PLACEHOLDER_URLS = new Set([
  '',
  'https://YOUR_PROJECT_REF.supabase.co',
  'YOUR_SUPABASE_URL',
]);
const SUPABASE_PLACEHOLDER_KEYS = new Set([
  '',
  'MY_SUPABASE_ANON_KEY',
  'YOUR_SUPABASE_ANON_KEY',
]);

let cachedSupabaseClient: SupabaseClient | null = null;
let cachedSupabaseKeySignature = '';

export function getSupabaseConfig(overrides?: {
  url?: string | null;
  anonKey?: string | null;
}): { url: string; anonKey: string } | null {
  const env =
    typeof import.meta !== 'undefined'
      ? (import.meta as unknown as { env?: Record<string, string | undefined> }).env
      : undefined;
  const rawUrl = String(overrides?.url ?? env?.VITE_SUPABASE_URL ?? '').trim();
  const rawKey = String(overrides?.anonKey ?? env?.VITE_SUPABASE_ANON_KEY ?? '').trim();

  if (
    !rawUrl ||
    !rawKey ||
    SUPABASE_PLACEHOLDER_URLS.has(rawUrl) ||
    SUPABASE_PLACEHOLDER_KEYS.has(rawKey)
  ) {
    return null;
  }
  return { url: rawUrl, anonKey: rawKey };
}

export function getSupabaseClient(): SupabaseClient | null {
  const config = getSupabaseConfig();
  if (!config) return null;
  const sig = `${config.url}|${config.anonKey}`;
  if (!cachedSupabaseClient || cachedSupabaseKeySignature !== sig) {
    cachedSupabaseClient = createClient(config.url, config.anonKey, {
      auth: { persistSession: false },
    });
    cachedSupabaseKeySignature = sig;
  }
  return cachedSupabaseClient;
}

export function resolveOrderCustomerUserId(
  order: Pick<Order, 'customerPhone'> & {
    buyerMerchantId?: string;
    buyerCourierId?: string;
  },
  customers: Pick<CustomerProfile, 'id' | 'phone'>[]
): string | null {
  if (order.buyerMerchantId) return order.buyerMerchantId;
  if (order.buyerCourierId) return order.buyerCourierId;
  const digits = normalizeDigits(order.customerPhone);
  if (!digits) return null;
  const matched = customers.find((c) => normalizeDigits(c.phone) === digits);
  return matched?.id || `customer:${digits}`;
}

function getEligibleCourierIds(
  couriers: Pick<Courier, 'id' | 'status' | 'isBlocked' | 'isAvailable'>[]
): string[] {
  return couriers
    .filter((c) => getCourierStatus(c) === 'approved' && c.isAvailable !== false)
    .map((c) => c.id);
}

function isQuoteOrderType(orderType?: Order['orderType']): boolean {
  return (
    orderType === 'prescription' ||
    orderType === 'grocery_list' ||
    orderType === 'market_list'
  );
}

/**
 * Pure builder producing all Supabase `notifications` table rows for a marketplace order event.
 * Each inserted row carries `user_id` matching `OneSignal.login(userId)` so a Supabase Database
 * Webhook can push immediately to the right Merchant, Courier(s), and Customer.
 */
export function buildOrderNotificationRows(
  input: BuildOrderNotificationRowsInput
): SupabaseNotificationRow[] {
  const { trigger, order, customers, couriers, assignedByAdmin = false, nowMs = Date.now() } = input;
  const createdAt = new Date(nowMs).toISOString();
  const customerUserId = resolveOrderCustomerUserId(order, customers);
  const rows: SupabaseNotificationRow[] = [];

  const pushRow = (
    userId: string | null | undefined,
    recipientRole: SupabaseNotificationRecipientRole,
    eventType: SupabaseNotificationEventType,
    title: string,
    body: string,
    extraData: Record<string, unknown> = {}
  ) => {
    const cleanId = String(userId ?? '').trim();
    if (!cleanId) return;
    rows.push({
      user_id: cleanId,
      recipient_role: recipientRole,
      order_id: order.id,
      event_type: eventType,
      title,
      body,
      data: {
        order_id: order.id,
        merchant_id: order.merchantId,
        merchant_name: order.merchantName,
        status: order.status,
        order_type: order.orderType ?? 'standard',
        ...extraData,
      },
      is_read: false,
      created_at: createdAt,
    });
  };

  if (trigger === 'order_created') {
    const isExternal = Boolean(order.isExternal) || order.orderType === 'external';
    const kindPrefix = isExternal
      ? 'طلب توصيل خارجي'
      : order.orderType === 'prescription'
        ? 'وصفة طبية جديدة'
        : order.orderType === 'market_list'
          ? 'قائمة مشتريات جديدة'
          : order.orderType === 'grocery_list'
            ? 'قائمة مسواك جديدة'
            : 'طلب جديد';

    const amountHint =
      order.total > 0 ? ` بقيمة ${order.total.toLocaleString('en-US')} د.ع` : '';

    // 1. Notify Merchant (skip self-notification when merchant creates an external delivery order)
    if (!isExternal) {
      pushRow(
        order.merchantId,
        'merchant',
        'new_order_for_merchant',
        ARABIC_PUSH_TITLES.NEW_ORDER_MERCHANT,
        `وصلك ${kindPrefix} (${order.id}) من ${order.customerName}${amountHint}. يرجى المراجعة والموافقة للبدء بالتجهيز.`,
        { total: order.total }
      );
    }

    // 2. Notify Available Couriers (or targeted nearest courier if set) immediately
    if (!isQuoteOrderType(order.orderType) && order.status === 'pending_courier') {
      const targetCourierIds =
        isExternal && order.dispatchTargetCourierId
          ? [order.dispatchTargetCourierId]
          : getEligibleCourierIds(couriers);

      for (const courierId of targetCourierIds) {
        pushRow(
          courierId,
          'courier',
          'order_available_for_courier',
          isExternal
            ? 'طلب توصيل خارجي جاهز للاستلام'
            : ARABIC_PUSH_TITLES.NEW_ORDER_COURIER,
          isExternal
            ? `طلب خارجي (${order.id}) من ${order.merchantName} إلى ${order.customerName} — المطلوب تحصيله ${order.total.toLocaleString('en-US')} د.ع. افتح بوابة المندوب لقبول الطلب.`
            : `طلب (${order.id}) جاهز للاستلام من ${order.merchantName} لصالح ${order.customerName}. افتح بوابة المندوب لقبول الطلب.`,
          { total: order.total, is_external: isExternal }
        );
      }
    }

    // 3. Confirm receipt to Customer (for in-app customer orders)
    if (!isExternal) {
      const customerMeta = getOrderStatusNotificationMeta(order, 'status_change');
      pushRow(
        customerUserId,
        'customer',
        'order_status_changed_for_customer',
        customerMeta.title,
        customerMeta.message
      );
    }

    return rows;
  }

  if (trigger === 'merchant_confirmed' || trigger === 'quote_priced') {
    const meta = getOrderStatusNotificationMeta(order, 'merchant_confirmed');
    pushRow(
      customerUserId,
      'customer',
      'order_status_changed_for_customer',
      meta.title,
      meta.message,
      { total: order.total }
    );
    return rows;
  }

  if (trigger === 'quote_approved') {
    // Customer approved the quote -> notify Merchant and available Couriers
    pushRow(
      order.merchantId,
      'merchant',
      'new_order_for_merchant',
      `تمت الموافقة على التسعيرة (${order.id})`,
      `وافق الزبون ${order.customerName} على تسعيرة الطلب (${order.total.toLocaleString('en-US')} د.ع). يرجى تجهيز الطلب للمندوب.`,
      { total: order.total }
    );

    for (const courierId of getEligibleCourierIds(couriers)) {
      pushRow(
        courierId,
        'courier',
        'order_available_for_courier',
        ARABIC_PUSH_TITLES.NEW_ORDER_COURIER,
        `طلب (${order.id}) من ${order.merchantName} جاهز للتوصيل إلى ${order.customerName}.`,
        { total: order.total }
      );
    }

    const customerMeta = getOrderStatusNotificationMeta(order, 'prescription_approved');
    pushRow(
      customerUserId,
      'customer',
      'order_status_changed_for_customer',
      customerMeta.title,
      customerMeta.message
    );
    return rows;
  }

  if (trigger === 'courier_assigned') {
    const customerMeta = getOrderStatusNotificationMeta(order, 'status_change');
    pushRow(
      customerUserId,
      'customer',
      'order_status_changed_for_customer',
      customerMeta.title,
      customerMeta.message,
      { courier_id: order.courierId }
    );

    pushRow(
      order.merchantId,
      'merchant',
      'order_assigned_to_courier',
      `تم تعيين مندوب للطلب ${order.id}`,
      `توجّه المندوب لاستلام الطلب ${order.id} من متجرك وتوصيله للزبون ${order.customerName}.`,
      { courier_id: order.courierId }
    );

    if (assignedByAdmin && order.courierId) {
      pushRow(
        order.courierId,
        'courier',
        'order_assigned_to_courier',
        `تم إسناد الطلب ${order.id} إليك`,
        `أسندت الإدارة لك توصيل الطلب ${order.id} من ${order.merchantName} إلى ${order.customerName}.`,
        { assigned_by_admin: true }
      );
    }
    return rows;
  }

  if (trigger === 'status_changed') {
    const meta = getOrderStatusNotificationMeta(order, 'status_change');
    pushRow(
      customerUserId,
      'customer',
      'order_status_changed_for_customer',
      meta.title,
      meta.message,
      { courier_id: order.courierId }
    );

    if (order.status === 'delivered') {
      pushRow(
        order.merchantId,
        'merchant',
        'order_status_changed_for_customer',
        ARABIC_PUSH_TITLES.ORDER_DELIVERED,
        `أكمل المندوب توصيل الطلب ${order.id} من متجرك بنجاح وتم قيد المستحقات في محفظتك.`,
        { total: order.total }
      );
    }
    return rows;
  }

  if (trigger === 'order_cancelled') {
    const reasonText = order.cancellationReason?.trim()
      ? ` السبب: ${order.cancellationReason.trim()}`
      : '';
    const cancelEvent: OrderNotificationEvent =
      isQuoteOrderType(order.orderType) && !order.cancellationReason
        ? 'prescription_rejected'
        : 'status_change';
    const customerMeta = getOrderStatusNotificationMeta(
      { ...order, status: 'cancelled' as OrderTrackingStep },
      cancelEvent
    );

    pushRow(
      customerUserId,
      'customer',
      'order_cancelled',
      customerMeta.title,
      `${customerMeta.message}${reasonText}`,
      { reason: order.cancellationReason ?? null }
    );

    pushRow(
      order.merchantId,
      'merchant',
      'order_cancelled',
      `تم إلغاء الطلب ${order.id}`,
      `تم إلغاء طلب ${order.customerName} (${order.id}).${reasonText}`,
      { reason: order.cancellationReason ?? null }
    );

    if (order.courierId) {
      pushRow(
        order.courierId,
        'courier',
        'order_cancelled',
        `تنبيه: تم إلغاء الطلب ${order.id}`,
        `تم إلغاء الطلب ${order.id} (${order.merchantName}) وإزالته من قائمة التوصيل النشطة.${reasonText}`,
        { reason: order.cancellationReason ?? null }
      );
    }
    return rows;
  }

  return rows;
}

/**
 * Inserts notification rows directly into Supabase `notifications` table so the database webhook
 * triggers OneSignal Web Push alerts in production.
 */
export async function insertSupabaseNotifications(
  rows: SupabaseNotificationRow[],
  customClient?: SupabaseNotificationsTableClient | null
): Promise<{ inserted: boolean; count: number; error?: string }> {
  if (rows.length === 0) {
    return { inserted: false, count: 0 };
  }

  const client: SupabaseNotificationsTableClient | null =
    customClient !== undefined ? customClient : getSupabaseClient();

  if (!client) {
    return {
      inserted: false,
      count: rows.length,
      error: 'إعدادات Supabase غير مهيأة في متغيرات البيئة.',
    };
  }

  try {
    const { error } = await client.from('notifications').insert(rows);
    if (error) {
      return { inserted: false, count: rows.length, error: error.message };
    }
    return { inserted: true, count: rows.length };
  } catch (err) {
    return {
      inserted: false,
      count: rows.length,
      error: err instanceof Error ? err.message : 'Supabase notification insert failed',
    };
  }
}

function resolveRowToneAndLabel(
  row: SupabaseNotificationRow,
  status: OrderTrackingStep
): { tone: NotificationTone; statusLabel: string } {
  if (row.event_type === 'order_cancelled' || status === 'cancelled') {
    return { tone: 'danger', statusLabel: 'ملغي' };
  }
  if (status === 'delivered' || row.title === ARABIC_PUSH_TITLES.ORDER_DELIVERED) {
    return { tone: 'success', statusLabel: 'تم التسليم' };
  }
  if (status === 'on_the_way') {
    return { tone: 'active', statusLabel: 'جاري التوصيل' };
  }
  if (row.event_type === 'new_order_for_merchant') {
    return { tone: 'active', statusLabel: 'طلبية جديدة' };
  }
  if (row.event_type === 'merchant_auto_approved') {
    return { tone: 'success', statusLabel: 'قبول تلقائي' };
  }
  if (row.event_type === 'new_onboarding_application') {
    return { tone: 'active', statusLabel: 'طلب انضمام' };
  }
  if (row.event_type === 'order_available_for_courier') {
    return { tone: 'active', statusLabel: 'طلب توصيل متاح' };
  }
  return { tone: 'info', statusLabel: 'تحديث الطلب' };
}

/**
 * Converts dispatched Supabase/OneSignal notification rows into in-app Bell Tray entries
 * so every Merchant, Rider, and Customer receives native alerts even if Web Push is disabled or on iOS browser.
 */
export function convertNotificationRowsToInAppEntries(
  rows: SupabaseNotificationRow[],
  options: {
    channel: PushNotificationChannel;
    prevStatus?: OrderTrackingStep;
    nowMs?: number;
  }
): PushNotificationEntry[] {
  const baseNow = options.nowMs ?? Date.now();
  return rows.map((row, idx) => {
    const status = ((row.data?.status as OrderTrackingStep | undefined) ?? 'pending_courier');
    const merchantName = String(row.data?.merchant_name ?? 'شوملي مول');
    const { tone, statusLabel } = resolveRowToneAndLabel(row, status);
    return {
      id: `notif-${row.recipient_role}-${row.user_id}-${row.order_id}-${row.event_type}-${baseNow}-${idx}`,
      orderId: row.order_id,
      merchantName,
      prevStatus: options.prevStatus ?? status,
      nextStatus: status,
      statusLabel,
      title: row.title,
      message: row.body,
      tone,
      createdAt: baseNow,
      isRead: false,
      channel: options.channel,
      recipientRole: row.recipient_role,
      recipientUserId: row.user_id,
    };
  });
}
