import type { RealtimeChannel } from '@supabase/supabase-js';
import type {
  AppState,
  CategoryId,
  Courier,
  CourierStatus,
  Merchant,
  MerchantStatus,
} from '../types/marketplace';
import { getCourierStatus } from './courierAuth';
import { normalizeDigits } from './cards';
import {
  getSupabaseClient,
  type SupabaseNotificationRow,
} from './supabaseNotifications';
import { buildDefaultStoreLogoDataUrl } from './merchantAuth';
import { COURIER_SETTLEMENT_CYCLE, normalizeSettlementCycle } from './settlement';
import { normalizeMerchantBillingPlan } from './merchantBillingPlan';

export type OnboardingApplicantRole = 'merchant' | 'courier';
export type OnboardingFilterRole = 'all' | OnboardingApplicantRole;

export type PendingOnboardingApplication =
  | {
      kind: 'merchant';
      id: string;
      submittedAt: number;
      merchant: Merchant;
    }
  | {
      kind: 'courier';
      id: string;
      submittedAt: number;
      courier: Courier;
    };

export interface PendingOnboardingCounts {
  merchants: number;
  couriers: number;
  total: number;
}

export interface OnboardingDecisionResult {
  ok: boolean;
  state: AppState;
  error?: string;
  notificationRow?: SupabaseNotificationRow;
}

export interface PendingApplicantSession {
  role: OnboardingApplicantRole;
  accountId: string;
  phone: string;
  submittedAt: number;
}

export interface OnboardingRealtimeBroadcastEvent {
  type: 'application_submitted' | 'application_decided';
  role: OnboardingApplicantRole;
  accountId: string;
  accountName: string;
  status: MerchantStatus | CourierStatus;
  rejectionReason?: string;
  timestamp: number;
}

export const PENDING_APPLICANT_STORAGE_KEY = 'shomali_pending_applicant_v1';
export const ONBOARDING_BROADCAST_CHANNEL_NAME = 'shomali_onboarding_realtime_v1';

export const REJECTION_REASON_PRESETS_MERCHANT: readonly string[] = [
  'بيانات المتجر أو العنوان غير مكتملة',
  'صورة واجهة المتجر أو الشعار غير واضحة',
  'رقم الهاتف غير متاح للتواصل والتحقق',
  'نشاط المتجر خارج نطاق الخدمة حالياً',
];

export const REJECTION_REASON_PRESETS_COURIER: readonly string[] = [
  'المستمسك غير واضح، يرجى إعادة التصوير بإضاءة جيدة',
  'بطاقة السكن غير مكتملة أو غير مطابقة',
  'رقم الهاتف غير متاح للتواصل والتحقق',
  'بيانات المركبة أو العنوان بحاجة لتوضيح إضافي',
];

export function countPendingOnboardingApplications(state: AppState): PendingOnboardingCounts {
  const merchants = state.merchants.filter((m) => m.status === 'pending').length;
  const couriers = state.couriers.filter((c) => getCourierStatus(c) === 'pending').length;
  return {
    merchants,
    couriers,
    total: merchants + couriers,
  };
}

function resolveApplicantTimestamp(
  submittedAt: number | undefined,
  id: string,
  fallbackBase: number
): number {
  if (typeof submittedAt === 'number' && Number.isFinite(submittedAt) && submittedAt > 0) {
    return submittedAt;
  }
  const match = id.match(/(\d{12,13})/);
  if (match) {
    const parsed = Number(match[1]);
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }
  return fallbackBase;
}

export function buildPendingApplicationsList(
  state: AppState,
  roleFilter: OnboardingFilterRole = 'all',
  searchQuery: string = ''
): PendingOnboardingApplication[] {
  const q = searchQuery.trim().toLowerCase();
  const qDigits = normalizeDigits(searchQuery);
  const items: PendingOnboardingApplication[] = [];

  if (roleFilter === 'all' || roleFilter === 'merchant') {
    state.merchants.forEach((merchant, index) => {
      if (merchant.status !== 'pending') return;
      if (q) {
        const hay = [
          merchant.storeName,
          merchant.ownerName,
          merchant.phone,
          merchant.address,
          merchant.storeType ?? '',
        ]
          .join(' ')
          .toLowerCase();
        const phoneMatch = qDigits.length >= 3 && normalizeDigits(merchant.phone).includes(qDigits);
        if (!hay.includes(q) && !phoneMatch) return;
      }
      items.push({
        kind: 'merchant',
        id: merchant.id,
        submittedAt: resolveApplicantTimestamp(
          merchant.submittedAt,
          merchant.id,
          1_700_000_000_000 - index * 1000
        ),
        merchant,
      });
    });
  }

  if (roleFilter === 'all' || roleFilter === 'courier') {
    state.couriers.forEach((courier, index) => {
      if (getCourierStatus(courier) !== 'pending') return;
      if (q) {
        const hay = [
          courier.name,
          courier.phone,
          courier.vehicleInfo ?? '',
          courier.plateNumber ?? '',
          courier.residenceAddress ?? '',
        ]
          .join(' ')
          .toLowerCase();
        const phoneMatch = qDigits.length >= 3 && normalizeDigits(courier.phone).includes(qDigits);
        if (!hay.includes(q) && !phoneMatch) return;
      }
      items.push({
        kind: 'courier',
        id: courier.id,
        submittedAt: resolveApplicantTimestamp(
          courier.submittedAt,
          courier.id,
          1_700_000_000_000 - index * 1000
        ),
        courier,
      });
    });
  }

  // Newest first
  return items.sort((a, b) => b.submittedAt - a.submittedAt);
}

export function formatOnboardingSubmittedTime(
  submittedAt: number | undefined,
  nowMs: number = Date.now()
): string {
  if (!submittedAt || !Number.isFinite(submittedAt)) {
    return 'اليوم';
  }
  const diffMs = Math.max(0, nowMs - submittedAt);
  const diffMins = Math.floor(diffMs / 60_000);
  if (diffMins < 1) return 'الآن';
  if (diffMins === 1) return 'قبل دقيقة';
  if (diffMins === 2) return 'قبل دقيقتين';
  if (diffMins <= 10) return `قبل ${diffMins} دقائق`;
  if (diffMins < 60) return `قبل ${diffMins} دقيقة`;

  const diffHours = Math.floor(diffMins / 60);
  if (diffHours === 1) return 'قبل ساعة';
  if (diffHours === 2) return 'قبل ساعتين';
  if (diffHours <= 10) return `قبل ${diffHours} ساعات`;
  if (diffHours < 24) return `قبل ${diffHours} ساعة`;

  try {
    return new Intl.DateTimeFormat('ar-IQ', {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(submittedAt));
  } catch {
    return new Date(submittedAt).toLocaleDateString('ar-IQ');
  }
}

export function buildOnboardingDecisionNotificationRow(input: {
  role: OnboardingApplicantRole;
  accountId: string;
  accountName: string;
  decision: 'approved' | 'rejected';
  rejectionReason?: string;
  nowMs?: number;
}): SupabaseNotificationRow {
  const { role, accountId, accountName, decision, rejectionReason, nowMs = Date.now() } = input;
  const isMerchant = role === 'merchant';
  const cleanReason = rejectionReason?.trim();

  if (decision === 'approved') {
    return {
      user_id: accountId,
      recipient_role: role,
      order_id: `onboarding:${accountId}`,
      event_type: 'account_approved',
      title: isMerchant
        ? `تمت الموافقة وتفعيل متجر "${accountName}"`
        : 'تمت الموافقة وتفعيل حساب المندوب',
      body: isMerchant
        ? 'أهلاً بك في شوملي مول! يمكنك الآن الدخول إلى لوحة التاجر وإضافة منتجاتك واستقبال الطلبات.'
        : 'مبارك! تم توثيق مستمسكاتك وتفعيل حسابك، يمكنك الآن الدخول لبوابة المندوب وبدء استلام الطلبات.',
      data: {
        account_id: accountId,
        account_name: accountName,
        role,
        decision: 'approved',
      },
      is_read: false,
      created_at: new Date(nowMs).toISOString(),
    };
  }

  return {
    user_id: accountId,
    recipient_role: role,
    order_id: `onboarding:${accountId}`,
    event_type: 'account_rejected',
    title: isMerchant
      ? `تم رفض طلب تسجيل متجر "${accountName}"`
      : 'تم رفض طلب تسجيل المندوب',
    body: cleanReason
      ? `سبب الرفض: ${cleanReason}. يمكنك تعديل البيانات وإعادة التقديم.`
      : 'لم تتم الموافقة على الطلب حالياً. يرجى مراجعة البيانات وإعادة التقديم.',
    data: {
      account_id: accountId,
      account_name: accountName,
      role,
      decision: 'rejected',
      rejection_reason: cleanReason ?? null,
    },
    is_read: false,
    created_at: new Date(nowMs).toISOString(),
  };
}

export function buildNewApplicationAdminNotificationRow(input: {
  role: OnboardingApplicantRole;
  accountId: string;
  accountName: string;
  phone: string;
  nowMs?: number;
}): SupabaseNotificationRow {
  const { role, accountId, accountName, phone, nowMs = Date.now() } = input;
  const isMerchant = role === 'merchant';
  return {
    user_id: 'admin',
    recipient_role: 'admin',
    order_id: `onboarding:${accountId}`,
    event_type: 'new_onboarding_application',
    title: isMerchant
      ? `طلب انضمام تاجر جديد: ${accountName}`
      : `طلب انضمام مندوب جديد: ${accountName}`,
    body: isMerchant
      ? `تقدم متجر "${accountName}" (${phone}) بطلب انضمام جديد وبانتظار مراجعة الإدارة.`
      : `تقدم المندوب "${accountName}" (${phone}) بطلب توثيق جديد وبانتظار مراجعة المستمسكات.`,
    data: {
      account_id: accountId,
      account_name: accountName,
      phone,
      role,
    },
    is_read: false,
    created_at: new Date(nowMs).toISOString(),
  };
}

export const MERCHANT_AUTO_APPROVED_SUCCESS_MESSAGE =
  'تم قبول وتفعيل متجرك تلقائيًا! يمكنك الدخول الآن إلى لوحة متجرك';

export interface NewMerchantOnboardingOutcome {
  status: 'approved' | 'pending';
  reviewedAt?: number;
  autoApproved: boolean;
  message: string;
}

/**
 * Pure policy resolver deciding whether a newly registered merchant is immediately
 * activated (when admin enabled `auto_approve_merchants`) or queued for manual review.
 */
export function resolveNewMerchantOnboardingOutcome(
  autoApproveMerchants: boolean | undefined,
  nowMs: number = Date.now(),
  pendingMessage: string = 'تم استلام طلبك، حسابك قيد المراجعة، راح نتصل بيك خلال 24 ساعة'
): NewMerchantOnboardingOutcome {
  if (autoApproveMerchants === true) {
    return {
      status: 'approved',
      reviewedAt: nowMs,
      autoApproved: true,
      message: MERCHANT_AUTO_APPROVED_SUCCESS_MESSAGE,
    };
  }
  return {
    status: 'pending',
    reviewedAt: undefined,
    autoApproved: false,
    message: pendingMessage,
  };
}

/**
 * Builds the admin log / notification row recorded whenever a store joins automatically
 * under the auto-approve merchants policy.
 */
export function buildAutoApprovedMerchantAdminNotificationRow(input: {
  accountId: string;
  accountName: string;
  phone: string;
  nowMs?: number;
}): SupabaseNotificationRow {
  const { accountId, accountName, phone, nowMs = Date.now() } = input;
  return {
    user_id: 'admin',
    recipient_role: 'admin',
    order_id: `onboarding:${accountId}`,
    event_type: 'merchant_auto_approved',
    title: `انضمام متجر بالقبول التلقائي: ${accountName}`,
    body: `انضم متجر "${accountName}" (${phone}) وتم قبول وتفعيل حسابه بالقبول التلقائي فور التسجيل.`,
    data: {
      account_id: accountId,
      account_name: accountName,
      merchant_name: accountName,
      phone,
      role: 'merchant',
      auto_approved: true,
    },
    is_read: false,
    created_at: new Date(nowMs).toISOString(),
  };
}

export function approveMerchantApplicationInState(
  state: AppState,
  merchantId: string,
  nowMs: number = Date.now()
): OnboardingDecisionResult {
  const target = state.merchants.find((m) => m.id === merchantId);
  if (!target) {
    return { ok: false, state, error: 'تعذر العثور على طلب التاجر المطلوب' };
  }

  const nextState: AppState = {
    ...state,
    merchants: state.merchants.map((m) =>
      m.id === merchantId
        ? {
            ...m,
            status: 'approved',
            reviewedAt: nowMs,
            rejectionReason: undefined,
          }
        : m
    ),
  };

  return {
    ok: true,
    state: nextState,
    notificationRow: buildOnboardingDecisionNotificationRow({
      role: 'merchant',
      accountId: target.id,
      accountName: target.storeName,
      decision: 'approved',
      nowMs,
    }),
  };
}

export function rejectMerchantApplicationInState(
  state: AppState,
  merchantId: string,
  reason: string,
  nowMs: number = Date.now()
): OnboardingDecisionResult {
  const cleanReason = reason.trim();
  if (cleanReason.length < 3) {
    return { ok: false, state, error: 'يرجى كتابة سبب واضح للرفض (3 أحرف على الأقل)' };
  }
  const target = state.merchants.find((m) => m.id === merchantId);
  if (!target) {
    return { ok: false, state, error: 'تعذر العثور على طلب التاجر المطلوب' };
  }

  const nextState: AppState = {
    ...state,
    merchants: state.merchants.map((m) =>
      m.id === merchantId
        ? {
            ...m,
            status: 'rejected',
            reviewedAt: nowMs,
            rejectionReason: cleanReason,
          }
        : m
    ),
  };

  return {
    ok: true,
    state: nextState,
    notificationRow: buildOnboardingDecisionNotificationRow({
      role: 'merchant',
      accountId: target.id,
      accountName: target.storeName,
      decision: 'rejected',
      rejectionReason: cleanReason,
      nowMs,
    }),
  };
}

export function approveCourierApplicationInState(
  state: AppState,
  courierId: string,
  nowMs: number = Date.now()
): OnboardingDecisionResult {
  const target = state.couriers.find((c) => c.id === courierId);
  if (!target) {
    return { ok: false, state, error: 'تعذر العثور على طلب المندوب المطلوب' };
  }

  const nextState: AppState = {
    ...state,
    couriers: state.couriers.map((c) =>
      c.id === courierId
        ? {
            ...c,
            status: 'approved',
            isBlocked: false,
            reviewedAt: nowMs,
            rejectionReason: undefined,
          }
        : c
    ),
  };

  return {
    ok: true,
    state: nextState,
    notificationRow: buildOnboardingDecisionNotificationRow({
      role: 'courier',
      accountId: target.id,
      accountName: target.name,
      decision: 'approved',
      nowMs,
    }),
  };
}

export function rejectCourierApplicationInState(
  state: AppState,
  courierId: string,
  reason: string,
  nowMs: number = Date.now()
): OnboardingDecisionResult {
  const cleanReason = reason.trim();
  if (cleanReason.length < 3) {
    return { ok: false, state, error: 'يرجى كتابة سبب واضح للرفض (3 أحرف على الأقل)' };
  }
  const target = state.couriers.find((c) => c.id === courierId);
  if (!target) {
    return { ok: false, state, error: 'تعذر العثور على طلب المندوب المطلوب' };
  }

  const nextState: AppState = {
    ...state,
    couriers: state.couriers.map((c) =>
      c.id === courierId
        ? {
            ...c,
            status: 'rejected',
            isBlocked: false,
            reviewedAt: nowMs,
            rejectionReason: cleanReason,
          }
        : c
    ),
  };

  return {
    ok: true,
    state: nextState,
    notificationRow: buildOnboardingDecisionNotificationRow({
      role: 'courier',
      accountId: target.id,
      accountName: target.name,
      decision: 'rejected',
      rejectionReason: cleanReason,
      nowMs,
    }),
  };
}

export function savePendingApplicantSession(session: PendingApplicantSession | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (!session) {
      window.localStorage.removeItem(PENDING_APPLICANT_STORAGE_KEY);
    } else {
      window.localStorage.setItem(PENDING_APPLICANT_STORAGE_KEY, JSON.stringify(session));
    }
  } catch {
    // Ignore storage errors
  }
}

export function loadPendingApplicantSession(): PendingApplicantSession | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(PENDING_APPLICANT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PendingApplicantSession>;
    if (
      (parsed.role === 'merchant' || parsed.role === 'courier') &&
      typeof parsed.accountId === 'string' &&
      parsed.accountId.trim().length > 0 &&
      typeof parsed.phone === 'string'
    ) {
      return {
        role: parsed.role,
        accountId: parsed.accountId,
        phone: parsed.phone,
        submittedAt: typeof parsed.submittedAt === 'number' ? parsed.submittedAt : Date.now(),
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function broadcastOnboardingEvent(event: OnboardingRealtimeBroadcastEvent): void {
  if (typeof window === 'undefined') return;
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      const ch = new BroadcastChannel(ONBOARDING_BROADCAST_CHANNEL_NAME);
      ch.postMessage(event);
      ch.close();
    }
  } catch {
    // Ignore restricted broadcast environments
  }
}

export function playGentleOnboardingAlertTone(): void {
  if (typeof window === 'undefined') return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const playNote = (freq: number, startOffset: number, duration: number, peakGain: number) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + startOffset);
      gain.gain.setValueAtTime(0.0001, now + startOffset);
      gain.gain.exponentialRampToValueAtTime(peakGain, now + startOffset + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + startOffset + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + startOffset);
      osc.stop(now + startOffset + duration + 0.02);
    };

    // Soft two-note chime (C6 -> E6)
    playNote(1046.5, 0, 0.22, 0.06);
    playNote(1318.5, 0.14, 0.28, 0.055);

    window.setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 650);
  } catch {
    // Browser autoplay policies or headless environments may block Web Audio — fail silently
  }
}

export interface SupabaseOnboardingMutationClient {
  from: (table: string) => {
    upsert: (
      row: Record<string, unknown>,
      options?: { onConflict?: string }
    ) => PromiseLike<{ error: { message: string } | null }>;
    update: (values: Record<string, unknown>) => {
      eq: (column: string, value: string) => PromiseLike<{ error: { message: string } | null }>;
    };
  };
}

export async function upsertMerchantApplicationInSupabase(
  merchant: Merchant,
  customClient?: SupabaseOnboardingMutationClient | null
): Promise<{ synced: boolean; error?: string }> {
  const client =
    customClient !== undefined
      ? customClient
      : (getSupabaseClient() as unknown as SupabaseOnboardingMutationClient | null);
  if (!client) return { synced: false };

  try {
    const { error } = await client.from('merchants').upsert(
      {
        id: merchant.id,
        store_name: merchant.storeName,
        owner_name: merchant.ownerName,
        phone: merchant.phone,
        access_code: merchant.accessCode ?? null,
        store_type: merchant.storeType ?? null,
        category: merchant.category,
        image: merchant.image,
        address: merchant.address,
        bio: merchant.bio ?? null,
        status: merchant.status,
        rejection_reason: merchant.rejectionReason ?? null,
        submitted_at: new Date(merchant.submittedAt ?? Date.now()).toISOString(),
        settlement_cycle: normalizeSettlementCycle(merchant.settlementCycle),
        billing_plan: normalizeMerchantBillingPlan(merchant.billingPlan),
        subscription_started_at: merchant.subscriptionStartedAt
          ? new Date(merchant.subscriptionStartedAt).toISOString()
          : null,
        subscription_expires_at: merchant.subscriptionExpiresAt
          ? new Date(merchant.subscriptionExpiresAt).toISOString()
          : null,
      },
      { onConflict: 'id' }
    );
    if (error) return { synced: false, error: error.message };
    return { synced: true };
  } catch (err) {
    return {
      synced: false,
      error: err instanceof Error ? err.message : 'Supabase merchant upsert failed',
    };
  }
}

export async function upsertCourierApplicationInSupabase(
  courier: Courier,
  customClient?: SupabaseOnboardingMutationClient | null
): Promise<{ synced: boolean; error?: string }> {
  const client =
    customClient !== undefined
      ? customClient
      : (getSupabaseClient() as unknown as SupabaseOnboardingMutationClient | null);
  if (!client) return { synced: false };

  try {
    const { error } = await client.from('couriers').upsert(
      {
        id: courier.id,
        name: courier.name,
        phone: courier.phone,
        access_code: courier.accessCode ?? null,
        vehicle_info: courier.vehicleInfo ?? null,
        plate_number: courier.plateNumber ?? null,
        residence_address: courier.residenceAddress ?? null,
        national_id_front_image: courier.nationalIdFrontImage ?? null,
        national_id_back_image: courier.nationalIdBackImage ?? null,
        residence_card_image: courier.residenceCardImage ?? null,
        residence_card_back_image: courier.residenceCardBackImage ?? null,
        status: getCourierStatus(courier),
        is_blocked: Boolean(courier.isBlocked),
        rejection_reason: courier.rejectionReason ?? null,
        submitted_at: new Date(courier.submittedAt ?? Date.now()).toISOString(),
        settlement_cycle: COURIER_SETTLEMENT_CYCLE,
      },
      { onConflict: 'id' }
    );
    if (error) return { synced: false, error: error.message };
    return { synced: true };
  } catch (err) {
    return {
      synced: false,
      error: err instanceof Error ? err.message : 'Supabase courier upsert failed',
    };
  }
}

export async function syncOnboardingDecisionInSupabase(
  role: OnboardingApplicantRole,
  accountId: string,
  status: MerchantStatus | CourierStatus,
  rejectionReason?: string,
  customClient?: SupabaseOnboardingMutationClient | null
): Promise<{ synced: boolean; error?: string }> {
  const client =
    customClient !== undefined
      ? customClient
      : (getSupabaseClient() as unknown as SupabaseOnboardingMutationClient | null);
  if (!client) return { synced: false };

  const table = role === 'merchant' ? 'merchants' : 'couriers';
  const payload: Record<string, unknown> = {
    status,
    rejection_reason: status === 'rejected' ? (rejectionReason?.trim() || null) : null,
    reviewed_at: new Date().toISOString(),
  };
  if (role === 'courier') {
    payload.is_blocked = status === 'blocked';
  }

  try {
    const eqQuery = client.from(table).update(payload).eq('id', accountId) as unknown as {
      select?: () => {
        maybeSingle: () => PromiseLike<{
          data: Record<string, unknown> | null;
          error: { message: string } | null;
        }>;
      };
      then?: PromiseLike<{ error: { message: string } | null }>['then'];
    };

    if (typeof eqQuery.select === 'function') {
      const { data, error } = await eqQuery.select().maybeSingle();
      if (error) return { synced: false, error: error.message };
      if (!data) {
        return {
          synced: false,
          error: `تعذر حفظ التعديل في Supabase (لم يتم تحديث أي سجل في جدول ${table} — تحقق من صلاحيات RLS أو وجود الحساب).`,
        };
      }
      return { synced: true };
    }

    const { error } = await (eqQuery as PromiseLike<{ error: { message: string } | null }>);
    if (error) return { synced: false, error: error.message };
    return { synced: true };
  } catch (err) {
    return {
      synced: false,
      error: err instanceof Error ? err.message : `Supabase ${table} update failed`,
    };
  }
}

const VALID_CATEGORIES = new Set<Exclude<CategoryId, 'all'>>([
  'restaurants',
  'homemade',
  'supermarket',
  'pharmacy',
  'sweets',
  'produce',
  'cosmetics',
  'clothing',
  'mobiles',
]);

function parseStatusValue(raw: unknown): MerchantStatus {
  if (raw === 'approved' || raw === 'pending' || raw === 'rejected' || raw === 'blocked') {
    return raw;
  }
  return 'pending';
}

function parseIsoOrTimestamp(raw: unknown): number {
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  if (typeof raw === 'string' && raw.trim()) {
    const ms = Date.parse(raw);
    if (Number.isFinite(ms)) return ms;
  }
  return Date.now();
}

export function mapSupabaseMerchantRowToMerchant(
  row: Record<string, unknown>,
  existing?: Merchant
): Merchant | null {
  const id = String(row.id ?? '').trim();
  if (!id) return null;
  const storeName = String(row.store_name ?? row.storeName ?? existing?.storeName ?? '').trim();
  const ownerName = String(row.owner_name ?? row.ownerName ?? existing?.ownerName ?? '').trim();
  const phone = normalizeDigits(String(row.phone ?? existing?.phone ?? ''));
  if (!storeName || !phone) return null;

  const normalizedRawCategory = String(row.category ?? existing?.category ?? 'supermarket').trim();
  const aliasMappedCategory =
    normalizedRawCategory === 'electronics' ||
    normalizedRawCategory === 'موبايلات' ||
    normalizedRawCategory === 'الموبايلات' ||
    normalizedRawCategory === 'الإلكترونيات' ||
    normalizedRawCategory === 'إلكترونيات' ||
    normalizedRawCategory === 'الكترونيات'
      ? 'mobiles'
      : normalizedRawCategory;
  const category: Exclude<CategoryId, 'all'> = VALID_CATEGORIES.has(
    aliasMappedCategory as Exclude<CategoryId, 'all'>
  )
    ? (aliasMappedCategory as Exclude<CategoryId, 'all'>)
    : 'supermarket';

  const status = parseStatusValue(row.status ?? existing?.status);
  const image =
    String(row.image ?? existing?.image ?? '').trim() || buildDefaultStoreLogoDataUrl(storeName);

  return {
    ...(existing ?? {
      rating: 5.0,
      ratingCount: 1,
      walletBalance: 0,
      todaySales: 0,
      isOpen: true,
    }),
    id,
    storeName,
    ownerName: ownerName || storeName,
    phone,
    accessCode: String(row.access_code ?? row.accessCode ?? existing?.accessCode ?? '') || undefined,
    storeType: String(row.store_type ?? row.storeType ?? existing?.storeType ?? '') || undefined,
    category,
    image,
    address: String(row.address ?? existing?.address ?? 'الشوملي').trim() || 'الشوملي',
    bio: String(row.bio ?? existing?.bio ?? '').trim() || undefined,
    status,
    submittedAt: parseIsoOrTimestamp(row.submitted_at ?? row.submittedAt ?? existing?.submittedAt),
    reviewedAt: row.reviewed_at ? parseIsoOrTimestamp(row.reviewed_at) : existing?.reviewedAt,
    rejectionReason:
      status === 'rejected'
        ? String(row.rejection_reason ?? row.rejectionReason ?? existing?.rejectionReason ?? '') ||
          undefined
        : undefined,
    settlementCycle: normalizeSettlementCycle(
      (row.settlement_cycle ?? row.settlementCycle ?? existing?.settlementCycle) as
        | 'daily'
        | 'weekly'
        | undefined
    ),
    billingPlan: row.billing_plan || row.billingPlan
      ? normalizeMerchantBillingPlan(row.billing_plan ?? row.billingPlan)
      : existing?.billingPlan ?? 'commission',
    subscriptionStartedAt:
      'subscription_started_at' in row || 'subscriptionStartedAt' in row
        ? (row.subscription_started_at ?? row.subscriptionStartedAt)
          ? parseIsoOrTimestamp(row.subscription_started_at ?? row.subscriptionStartedAt)
          : undefined
        : existing?.subscriptionStartedAt,
    subscriptionExpiresAt:
      'subscription_expires_at' in row || 'subscriptionExpiresAt' in row
        ? (row.subscription_expires_at ?? row.subscriptionExpiresAt)
          ? parseIsoOrTimestamp(row.subscription_expires_at ?? row.subscriptionExpiresAt)
          : undefined
        : existing?.subscriptionExpiresAt,
  };
}

export function mapSupabaseCourierRowToCourier(
  row: Record<string, unknown>,
  existing?: Courier
): Courier | null {
  const id = String(row.id ?? '').trim();
  if (!id) return null;
  const name = String(row.name ?? existing?.name ?? '').trim();
  const phone = normalizeDigits(String(row.phone ?? existing?.phone ?? ''));
  if (!name || !phone) return null;

  const status = parseStatusValue(row.status ?? existing?.status);

  return {
    ...(existing ?? {
      image: '/src/assets/images/avatar_courier_ali_1794694416048.jpg',
      rating: 5.0,
      ratingCount: 1,
      deliveriesCount: 0,
      walletBalance: 0,
      collectedCashTotal: 0,
      deliveryWagesTaken: 0,
      cashDueToAdmin: 0,
      isAvailable: true,
    }),
    id,
    name,
    phone,
    accessCode: String(row.access_code ?? row.accessCode ?? existing?.accessCode ?? '') || undefined,
    vehicleInfo:
      String(row.vehicle_info ?? row.vehicleInfo ?? existing?.vehicleInfo ?? '') || undefined,
    plateNumber:
      String(row.plate_number ?? row.plateNumber ?? existing?.plateNumber ?? '') || undefined,
    residenceAddress:
      String(row.residence_address ?? row.residenceAddress ?? existing?.residenceAddress ?? '') ||
      undefined,
    zone:
      String(row.residence_address ?? row.zone ?? existing?.zone ?? 'الشوملي').trim() || 'الشوملي',
    nationalIdFrontImage:
      String(
        row.national_id_front_image ??
          row.nationalIdFrontImage ??
          existing?.nationalIdFrontImage ??
          ''
      ) || undefined,
    nationalIdBackImage:
      String(
        row.national_id_back_image ??
          row.nationalIdBackImage ??
          existing?.nationalIdBackImage ??
          ''
      ) || undefined,
    residenceCardImage:
      String(
        row.residence_card_image ?? row.residenceCardImage ?? existing?.residenceCardImage ?? ''
      ) || undefined,
    residenceCardBackImage:
      String(
        row.residence_card_back_image ??
          row.residenceCardBackImage ??
          existing?.residenceCardBackImage ??
          ''
      ) || undefined,
    status,
    isBlocked: status === 'blocked',
    submittedAt: parseIsoOrTimestamp(row.submitted_at ?? row.submittedAt ?? existing?.submittedAt),
    reviewedAt: row.reviewed_at ? parseIsoOrTimestamp(row.reviewed_at) : existing?.reviewedAt,
    rejectionReason:
      status === 'rejected'
        ? String(row.rejection_reason ?? row.rejectionReason ?? existing?.rejectionReason ?? '') ||
          undefined
        : undefined,
    settlementCycle: COURIER_SETTLEMENT_CYCLE,
  };
}

export function subscribeToOnboardingRealtime(handlers: {
  onMerchantPayload: (eventType: 'INSERT' | 'UPDATE', row: Record<string, unknown>) => void;
  onCourierPayload: (eventType: 'INSERT' | 'UPDATE', row: Record<string, unknown>) => void;
}): () => void {
  const client = getSupabaseClient();
  if (!client) return () => {};

  let channel: RealtimeChannel | null = null;
  try {
    channel = client
      .channel('shomali-onboarding-realtime')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'merchants' },
        (payload) => {
          if (
            (payload.eventType === 'INSERT' || payload.eventType === 'UPDATE') &&
            payload.new &&
            typeof payload.new === 'object'
          ) {
            handlers.onMerchantPayload(
              payload.eventType,
              payload.new as Record<string, unknown>
            );
          }
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'couriers' },
        (payload) => {
          if (
            (payload.eventType === 'INSERT' || payload.eventType === 'UPDATE') &&
            payload.new &&
            typeof payload.new === 'object'
          ) {
            handlers.onCourierPayload(
              payload.eventType,
              payload.new as Record<string, unknown>
            );
          }
        }
      )
      .subscribe();
  } catch {
    return () => {};
  }

  return () => {
    if (channel) {
      void client.removeChannel(channel);
    }
  };
}

function escapeSvg(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Generates crisp offline-safe vector document previews for seeded pending courier KYC cards.
 */
export function buildSampleCourierDocDataUrl(
  docTitle: string,
  holderName: string,
  serialCode: string,
  accentHex: string = '#2563EB'
): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="400" viewBox="0 0 640 400" dir="rtl">
  <defs>
    <linearGradient id="cardBg" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#F8FAFC"/>
      <stop offset="100%" stop-color="#E2E8F0"/>
    </linearGradient>
  </defs>
  <rect width="640" height="400" rx="20" fill="url(#cardBg)"/>
  <rect x="14" y="14" width="612" height="372" rx="14" fill="none" stroke="${accentHex}" stroke-width="3" stroke-opacity="0.35"/>
  <rect x="14" y="14" width="612" height="72" rx="14" fill="${accentHex}"/>
  <text x="598" y="48" text-anchor="end" fill="#FFFFFF" font-family="Tahoma, Arial, sans-serif" font-size="22" font-weight="700">جمهورية العراق - مستمسك رسمي</text>
  <text x="598" y="72" text-anchor="end" fill="#E2E8F0" font-family="Tahoma, Arial, sans-serif" font-size="14" font-weight="600">${escapeSvg(docTitle)}</text>
  <rect x="44" y="114" width="132" height="164" rx="12" fill="#CBD5E1" stroke="#94A3B8" stroke-width="2"/>
  <circle cx="110" cy="170" r="30" fill="#64748B"/>
  <path d="M68 256c8-32 30-46 42-46s34 14 42 46" fill="#64748B"/>
  <text x="594" y="148" text-anchor="end" fill="#64748B" font-family="Tahoma, Arial, sans-serif" font-size="14">الاسم الكامل</text>
  <text x="594" y="180" text-anchor="end" fill="#0F172A" font-family="Tahoma, Arial, sans-serif" font-size="24" font-weight="700">${escapeSvg(holderName)}</text>
  <text x="594" y="226" text-anchor="end" fill="#64748B" font-family="Tahoma, Arial, sans-serif" font-size="14">المحافظة / القضاء</text>
  <text x="594" y="256" text-anchor="end" fill="#1E293B" font-family="Tahoma, Arial, sans-serif" font-size="20" font-weight="700">بابل — قضاء الشوملي</text>
  <line x1="44" y1="306" x2="594" y2="306" stroke="#CBD5E1" stroke-width="2"/>
  <text x="594" y="344" text-anchor="end" fill="#475569" font-family="monospace" font-size="17" font-weight="700">ID: ${escapeSvg(serialCode)}</text>
  <text x="44" y="344" text-anchor="start" fill="${accentHex}" font-family="Tahoma, Arial, sans-serif" font-size="14" font-weight="700">نسخة مرفقة للتحقق — شوملي مول</text>
</svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}
