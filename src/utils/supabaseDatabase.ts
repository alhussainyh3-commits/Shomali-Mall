import type { RealtimeChannel, SupabaseClient } from '@supabase/supabase-js';
import type {
  AdminCredentials,
  AdminSettings,
  AppState,
  CategoryId,
  Courier,
  CourierWithdrawalRequest,
  CustomerProfile,
  CustomerSavedAddress,
  GeoCoordinates,
  Merchant,
  Order,
  OrderItem,
  OrderTrackingStep,
  PrescriptionApprovalStatus,
  Product,
  ProductLike,
  ProductReel,
  ProductReview,
  ReelLike,
  SettlementRecord,
  StoreWorkingHours,
} from '../types/marketplace';
import { createEmptyAppState } from '../data/seedData';
import {
  authenticateCourierWithCode,
  authenticateCustomerWithCode,
  authenticateMerchantWithCode,
  normalizeAccessCode,
} from './accountCode';
import {
  authenticateAdminLogin,
  hashAdminPassword,
  isAdminConfigured,
  resolveAdminCredentials,
} from './adminAuth';
import {
  CURRENT_PRICING_SCHEMA_VERSION,
  isLegacySettingsSnapshot,
  resolveSystemSettings,
} from './adminDashboard';
import { normalizeDigits } from './cards';
import { parseClothingSubCategory } from './clothingSubCategories';
import { getCourierStatus } from './courierAuth';
import { DEFAULT_WORKING_HOURS } from './marketplace';
import {
  mapSupabaseCourierRowToCourier,
  mapSupabaseMerchantRowToMerchant,
} from './onboardingReview';
import { COURIER_SETTLEMENT_CYCLE, normalizeSettlementCycle } from './settlement';
import { getSupabaseClient, getSupabaseConfig } from './supabaseNotifications';
import {
  normalizeMerchantBillingPlan,
  resolveActualOrderCommissions,
} from './merchantBillingPlan';

export const SUPABASE_MEDIA_BUCKET = 'shomali-media';
export const SUPABASE_SETTINGS_ROW_ID = 'global';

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

const VALID_ORDER_STATUSES = new Set<OrderTrackingStep>([
  'pending_courier',
  'at_store',
  'on_the_way',
  'delivered',
  'cancelled',
]);

export function isSupabaseProductionReady(): boolean {
  return getSupabaseConfig() !== null;
}

export type SupabaseErrorContext =
  | 'merchant_register'
  | 'courier_register'
  | 'customer_register'
  | 'admin_write'
  | 'sync';

export function formatSupabaseOperationError(
  rawError: string | undefined,
  context: SupabaseErrorContext = 'sync'
): string {
  const detail = String(rawError ?? '').trim();
  const lower = detail.toLowerCase();

  if (
    lower.includes('23505') ||
    lower.includes('duplicate key') ||
    lower.includes('unique constraint') ||
    lower.includes('active_phone_unique_idx')
  ) {
    return 'عذرًا، رقم الهاتف هذا مستخدم مسبقًا في حساب آخر. لا يمكن استخدام نفس الرقم مرتين، يرجى إدخال رقم هاتف جديد أو تسجيل الدخول بحسابك.';
  }

  if (
    lower.includes('42703') ||
    lower.includes('pgrst204') ||
    lower.includes('could not find the') && lower.includes('column')
  ) {
    const suffix = detail ? ` (${detail})` : '';
    return `تعذر الحفظ لأن أحد الأعمدة المطلوبة غير موجود في جدول Supabase. يرجى تشغيل ملف production_schema.sql في Supabase SQL Editor لتحديث الجداول.${suffix}`;
  }

  if (
    lower.includes('22007') ||
    lower.includes('22p02') ||
    lower.includes('invalid input syntax')
  ) {
    const suffix = detail ? ` (${detail})` : '';
    return `تعذر الحفظ بسبب عدم تطابق نوع البيانات في Supabase.${suffix}`;
  }

  if (
    lower.includes('لم يتم تحديث أي سجل') ||
    lower.includes('لم يتم العثور على السجل')
  ) {
    return detail;
  }

  if (
    lower.includes('pgrst116') ||
    lower.includes('0 rows') ||
    lower.includes('cannot coerce the result to a single json object')
  ) {
    return 'لم يتم تحديث أي سجل في قاعدة بيانات Supabase — تحقق من صلاحيات الأمان (RLS) لسياسات UPDATE أو وجود السجل.';
  }

  if (
    lower.includes('42501') ||
    lower.includes('row-level security') ||
    lower.includes('permission denied') ||
    lower.includes('rls')
  ) {
    const suffix = detail ? ` (${detail})` : '';
    return `تعذر الحفظ في قاعدة البيانات بسبب صلاحيات الأمان (RLS) في Supabase. يرجى التحقق من سياسات الجداول وتنفيذ ملف production_schema.sql.${suffix}`;
  }

  if (
    lower.includes('pgrst205') ||
    lower.includes('42p01') ||
    lower.includes('could not find the table') ||
    lower.includes('does not exist') ||
    lower.includes('schema cache')
  ) {
    const suffix = detail ? ` (${detail})` : '';
    return `تعذر الوصول إلى جدول قاعدة البيانات في Supabase لأن الجداول غير مُنشأة بعد. يرجى تنفيذ ملف production_schema.sql في Supabase SQL Editor.${suffix}`;
  }

  if (
    lower.includes('supabase غير مهيأ') ||
    lower.includes('غير مهيأة') ||
    lower.includes('vite_supabase')
  ) {
    return 'تعذر الاتصال بقاعدة البيانات: متغيرات بيئة Supabase غير مهيأة (VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY).';
  }

  if (
    lower.includes('failed to fetch') ||
    lower.includes('networkerror') ||
    lower.includes('fetch failed') ||
    lower.includes('network')
  ) {
    return 'تعذر الاتصال بخادم قاعدة البيانات Supabase. تحقق من اتصالك بالإنترنت وحاول مرة أخرى.';
  }

  const actionLabel: Record<SupabaseErrorContext, string> = {
    merchant_register: 'تعذر إرسال وحفظ طلب فتح المتجر في Supabase',
    courier_register: 'تعذر إرسال وحفظ طلب تسجيل المندوب في Supabase',
    customer_register: 'تعذر إنشاء وحفظ حساب الزبون في Supabase',
    admin_write: 'تعذر حفظ التغيير في قاعدة بيانات Supabase',
    sync: 'تعذر جلب البيانات الحية من قاعدة بيانات Supabase',
  };

  return detail ? `${actionLabel[context]}: ${detail}` : `${actionLabel[context]}. يرجى المحاولة مجدداً.`;
}

export function mergeRealtimeMerchantEvent(
  prev: AppState,
  eventType: 'INSERT' | 'UPDATE' | 'DELETE',
  row: Record<string, unknown>
): AppState {
  const rowId = String(row.id ?? '').trim();
  if (!rowId) return prev;
  if (eventType === 'DELETE') {
    return {
      ...prev,
      merchants: prev.merchants.filter((m) => m.id !== rowId),
      products: prev.products.filter((p) => p.merchantId !== rowId),
      productReels: (prev.productReels ?? []).filter((r) => r.merchantId !== rowId),
    };
  }
  const existing = prev.merchants.find((m) => m.id === rowId);
  const mapped = mapFullSupabaseMerchantRow(row, existing);
  if (!mapped) return prev;
  return {
    ...prev,
    merchants: existing
      ? prev.merchants.map((m) => (m.id === rowId ? mapped : m))
      : [mapped, ...prev.merchants],
  };
}

export function mergeRealtimeCourierEvent(
  prev: AppState,
  eventType: 'INSERT' | 'UPDATE' | 'DELETE',
  row: Record<string, unknown>
): AppState {
  const rowId = String(row.id ?? '').trim();
  if (!rowId) return prev;
  if (eventType === 'DELETE') {
    return {
      ...prev,
      couriers: prev.couriers.filter((c) => c.id !== rowId),
    };
  }
  const existing = prev.couriers.find((c) => c.id === rowId);
  const mapped = mapFullSupabaseCourierRow(row, existing);
  if (!mapped) return prev;
  return {
    ...prev,
    couriers: existing
      ? prev.couriers.map((c) => (c.id === rowId ? mapped : c))
      : [mapped, ...prev.couriers],
  };
}

export function mergeRealtimeCustomerEvent(
  prev: AppState,
  eventType: 'INSERT' | 'UPDATE' | 'DELETE',
  row: Record<string, unknown>
): AppState {
  const rowId = String(row.id ?? '').trim();
  if (!rowId) return prev;
  if (eventType === 'DELETE') {
    return {
      ...prev,
      customers: prev.customers.filter((c) => c.id !== rowId),
    };
  }
  const mapped = mapSupabaseCustomerRow(row);
  if (!mapped) return prev;
  const exists = prev.customers.some((c) => c.id === rowId);
  return {
    ...prev,
    customers: exists
      ? prev.customers.map((c) => (c.id === rowId ? mapped : c))
      : [mapped, ...prev.customers],
  };
}

function parseTimestamp(raw: unknown, fallback: number = Date.now()): number {
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  if (typeof raw === 'string' && raw.trim()) {
    const asNum = Number(raw);
    if (Number.isFinite(asNum) && asNum > 1_000_000_000) return asNum;
    const parsed = Date.parse(raw);
    if (Number.isFinite(parsed)) return parsed;
  }
  return fallback;
}

function parseCoords(raw: unknown): GeoCoordinates | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const obj = raw as Record<string, unknown>;
  const lat = Number(obj.lat);
  const lng = Number(obj.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return undefined;
  const accuracy = Number(obj.accuracyMeters ?? obj.accuracy_meters);
  return {
    lat,
    lng,
    ...(Number.isFinite(accuracy) ? { accuracyMeters: accuracy } : {}),
  };
}

function parseCategory(raw: unknown): Exclude<CategoryId, 'all'> {
  const cleaned = String(raw ?? 'supermarket').trim();
  const mapped =
    cleaned === 'electronics' ||
    cleaned === 'موبايلات' ||
    cleaned === 'الموبايلات' ||
    cleaned === 'الإلكترونيات' ||
    cleaned === 'إلكترونيات' ||
    cleaned === 'الكترونيات'
      ? 'mobiles'
      : cleaned;
  return VALID_CATEGORIES.has(mapped as Exclude<CategoryId, 'all'>)
    ? (mapped as Exclude<CategoryId, 'all'>)
    : 'supermarket';
}

function parseOrderStatus(raw: unknown): OrderTrackingStep {
  const val = String(raw ?? 'pending_courier') as OrderTrackingStep;
  return VALID_ORDER_STATUSES.has(val) ? val : 'pending_courier';
}

function parseWorkingHours(raw: unknown): StoreWorkingHours {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_WORKING_HOURS };
  const obj = raw as Record<string, unknown>;
  return {
    openTime: String(obj.openTime ?? obj.open_time ?? DEFAULT_WORKING_HOURS.openTime),
    closeTime: String(obj.closeTime ?? obj.close_time ?? DEFAULT_WORKING_HOURS.closeTime),
    autoSchedule: Boolean(obj.autoSchedule ?? obj.auto_schedule ?? false),
  };
}

// ============================================================================
// Row Mappers (Supabase snake_case <-> App camelCase)
// ============================================================================

export function mapSupabaseCustomerRow(row: Record<string, unknown>): CustomerProfile | null {
  const id = String(row.id ?? '').trim();
  const phone = normalizeDigits(String(row.phone ?? ''));
  const name = String(row.name ?? '').trim();
  if (!id || !phone) return null;

  const savedAddresses = Array.isArray(row.saved_addresses)
    ? (row.saved_addresses as CustomerSavedAddress[])
    : undefined;

  return {
    id,
    name: name || 'زبون شوملي مول',
    phone,
    accessCode: String(row.access_code ?? '').trim() || undefined,
    address: String(row.address ?? '').trim(),
    streetName: String(row.street_name ?? '').trim() || undefined,
    landmark: String(row.landmark ?? '').trim() || undefined,
    backupPhone: normalizeDigits(String(row.backup_phone ?? '')) || undefined,
    coords: parseCoords(row.coords),
    bio: String(row.bio ?? '').trim() || undefined,
    savedAddresses,
    activeAddressId: String(row.active_address_id ?? '').trim() || undefined,
  };
}

export function mapMerchantToSupabaseRow(merchant: Merchant): Record<string, unknown> {
  return {
    id: merchant.id,
    store_name: merchant.storeName,
    owner_name: merchant.ownerName,
    phone: normalizeDigits(merchant.phone),
    access_code: merchant.accessCode ? normalizeAccessCode(merchant.accessCode) : null,
    store_type: merchant.storeType ?? null,
    category: merchant.category,
    image: merchant.image,
    status: merchant.status,
    rating: merchant.rating,
    rating_count: merchant.ratingCount,
    wallet_balance: merchant.walletBalance,
    today_sales: merchant.todaySales,
    address: merchant.address,
    coords: merchant.coords ?? null,
    bio: merchant.bio ?? null,
    is_open: merchant.isOpen !== false,
    working_hours: merchant.workingHours ?? DEFAULT_WORKING_HOURS,
    settlement_cycle: normalizeSettlementCycle(merchant.settlementCycle),
    last_settled_at: merchant.lastSettledAt
      ? new Date(merchant.lastSettledAt).toISOString()
      : null,
    is_verified: Boolean(merchant.isVerified),
    commission_rate_percent:
      typeof merchant.commissionRatePercent === 'number' ? merchant.commissionRatePercent : null,
    billing_plan: normalizeMerchantBillingPlan(merchant.billingPlan),
    subscription_started_at: merchant.subscriptionStartedAt
      ? new Date(merchant.subscriptionStartedAt).toISOString()
      : null,
    subscription_expires_at: merchant.subscriptionExpiresAt
      ? new Date(merchant.subscriptionExpiresAt).toISOString()
      : null,
    submitted_at: new Date(merchant.submittedAt ?? Date.now()).toISOString(),
    reviewed_at: merchant.reviewedAt ? new Date(merchant.reviewedAt).toISOString() : null,
    rejection_reason: merchant.rejectionReason ?? null,
    store_photos: merchant.storePhotos ?? [],
  };
}

export function mapFullSupabaseMerchantRow(
  row: Record<string, unknown>,
  existing?: Merchant
): Merchant | null {
  const base = mapSupabaseMerchantRowToMerchant(row, existing);
  if (!base) return null;
  const rating = Number(row.rating);
  const ratingCount = Number(row.rating_count);
  const walletBalance = Number(row.wallet_balance);
  const todaySales = Number(row.today_sales);
  const hasCommissionField = 'commission_rate_percent' in row;
  const commissionRatePercent = hasCommissionField
    ? row.commission_rate_percent !== null && row.commission_rate_percent !== undefined
      ? Number(row.commission_rate_percent)
      : undefined
    : existing?.commissionRatePercent;

  const hasSubStartField = 'subscription_started_at' in row;
  const subscriptionStartedAt = hasSubStartField
    ? row.subscription_started_at
      ? parseTimestamp(row.subscription_started_at)
      : undefined
    : base.subscriptionStartedAt;

  const hasSubEndField = 'subscription_expires_at' in row;
  const subscriptionExpiresAt = hasSubEndField
    ? row.subscription_expires_at
      ? parseTimestamp(row.subscription_expires_at)
      : undefined
    : base.subscriptionExpiresAt;

  return {
    ...base,
    rating: Number.isFinite(rating) ? rating : base.rating,
    ratingCount: Number.isFinite(ratingCount) ? ratingCount : base.ratingCount,
    walletBalance: Number.isFinite(walletBalance) ? walletBalance : base.walletBalance,
    todaySales: Number.isFinite(todaySales) ? todaySales : base.todaySales,
    coords: parseCoords(row.coords) ?? base.coords,
    isOpen: typeof row.is_open === 'boolean' ? row.is_open : base.isOpen ?? true,
    workingHours: row.working_hours ? parseWorkingHours(row.working_hours) : base.workingHours,
    lastSettledAt: row.last_settled_at
      ? parseTimestamp(row.last_settled_at)
      : base.lastSettledAt,
    isVerified:
      typeof row.is_verified === 'boolean' ? row.is_verified : Boolean(base.isVerified),
    commissionRatePercent:
      typeof commissionRatePercent === 'number' && Number.isFinite(commissionRatePercent)
        ? commissionRatePercent
        : undefined,
    billingPlan: row.billing_plan
      ? normalizeMerchantBillingPlan(row.billing_plan)
      : base.billingPlan ?? 'commission',
    subscriptionStartedAt,
    subscriptionExpiresAt,
    storePhotos: Array.isArray(row.store_photos)
      ? (row.store_photos as string[])
      : base.storePhotos,
  };
}

export function mapCourierToSupabaseRow(courier: Courier): Record<string, unknown> {
  const status = getCourierStatus(courier);
  return {
    id: courier.id,
    name: courier.name,
    phone: normalizeDigits(courier.phone),
    access_code: courier.accessCode ? normalizeAccessCode(courier.accessCode) : null,
    image: courier.image,
    vehicle_info: courier.vehicleInfo ?? null,
    plate_number: courier.plateNumber ?? null,
    residence_address: courier.residenceAddress ?? null,
    national_id_front_image: courier.nationalIdFrontImage ?? null,
    national_id_back_image: courier.nationalIdBackImage ?? null,
    residence_card_image: courier.residenceCardImage ?? null,
    residence_card_back_image: courier.residenceCardBackImage ?? null,
    zone: courier.zone ?? null,
    is_available: courier.isAvailable !== false,
    current_coords: courier.currentCoords ?? null,
    rating: courier.rating,
    rating_count: courier.ratingCount,
    deliveries_count: courier.deliveriesCount,
    wallet_balance: courier.walletBalance,
    collected_cash_total: courier.collectedCashTotal ?? 0,
    delivery_wages_taken: courier.deliveryWagesTaken ?? 0,
    cash_due_to_admin: courier.cashDueToAdmin ?? 0,
    status,
    is_blocked: status === 'blocked',
    settlement_cycle: COURIER_SETTLEMENT_CYCLE,
    last_settled_at: courier.lastSettledAt
      ? new Date(courier.lastSettledAt).toISOString()
      : null,
    submitted_at: new Date(courier.submittedAt ?? Date.now()).toISOString(),
    reviewed_at: courier.reviewedAt ? new Date(courier.reviewedAt).toISOString() : null,
    rejection_reason: courier.rejectionReason ?? null,
  };
}

export function mapFullSupabaseCourierRow(
  row: Record<string, unknown>,
  existing?: Courier
): Courier | null {
  const base = mapSupabaseCourierRowToCourier(row, existing);
  if (!base) return null;
  const rating = Number(row.rating);
  const ratingCount = Number(row.rating_count);
  const deliveriesCount = Number(row.deliveries_count);
  const walletBalance = Number(row.wallet_balance);
  const collectedCashTotal = Number(row.collected_cash_total);
  const deliveryWagesTaken = Number(row.delivery_wages_taken);
  const cashDueToAdmin = Number(row.cash_due_to_admin);

  return {
    ...base,
    image: String(row.image ?? existing?.image ?? base.image),
    isAvailable:
      typeof row.is_available === 'boolean' ? row.is_available : base.isAvailable ?? true,
    currentCoords: parseCoords(row.current_coords) ?? base.currentCoords,
    rating: Number.isFinite(rating) ? rating : base.rating,
    ratingCount: Number.isFinite(ratingCount) ? ratingCount : base.ratingCount,
    deliveriesCount: Number.isFinite(deliveriesCount) ? deliveriesCount : base.deliveriesCount,
    walletBalance: Number.isFinite(walletBalance) ? walletBalance : base.walletBalance,
    collectedCashTotal: Number.isFinite(collectedCashTotal)
      ? collectedCashTotal
      : base.collectedCashTotal ?? 0,
    deliveryWagesTaken: Number.isFinite(deliveryWagesTaken)
      ? deliveryWagesTaken
      : base.deliveryWagesTaken ?? 0,
    cashDueToAdmin: Number.isFinite(cashDueToAdmin) ? cashDueToAdmin : base.cashDueToAdmin ?? 0,
    lastSettledAt: row.last_settled_at
      ? parseTimestamp(row.last_settled_at)
      : base.lastSettledAt,
  };
}

export function mapSupabaseProductRow(row: Record<string, unknown>): Product | null {
  const id = String(row.id ?? '').trim();
  const merchantId = String(row.merchant_id ?? row.merchantId ?? '').trim();
  const name = String(row.name ?? '').trim();
  const price = Number(row.price);
  if (!id || !merchantId || !name || !Number.isFinite(price)) return null;

  const images = Array.isArray(row.images)
    ? (row.images as unknown[]).map((u) => String(u)).filter(Boolean)
    : undefined;
  const image = String(row.image ?? '').trim() || images?.[0] || '';

  const category = parseCategory(row.category);
  const subCategory =
    category === 'clothing'
      ? parseClothingSubCategory(row.sub_category ?? row.subCategory)
      : undefined;

  return {
    id,
    merchantId,
    name,
    price,
    category,
    subCategory,
    image,
    images: images && images.length > 0 ? images : image ? [image] : undefined,
    videoUrl: String(row.video_url ?? '').trim() || undefined,
    videoDurationSec:
      row.video_duration_sec !== null && row.video_duration_sec !== undefined
        ? Number(row.video_duration_sec)
        : undefined,
    description: String(row.description ?? '').trim() || undefined,
    isAvailable: typeof row.is_available === 'boolean' ? row.is_available : true,
    isPinned: Boolean(row.is_pinned ?? row.isPinned ?? false),
    createdAt: parseTimestamp(row.created_at),
  };
}

export function mapProductToSupabaseRow(product: Product): Record<string, unknown> {
  const normalizedPrice = Number.isFinite(Number(product.price))
    ? Math.max(0, Math.round(Number(product.price)))
    : 0;
  return {
    id: product.id,
    merchant_id: product.merchantId,
    name: product.name,
    price: normalizedPrice,
    category: product.category,
    sub_category:
      product.category === 'clothing'
        ? (parseClothingSubCategory(product.subCategory) ?? null)
        : null,
    image: product.image,
    images: product.images ?? [product.image],
    video_url: product.videoUrl ?? null,
    video_duration_sec: product.videoDurationSec ?? null,
    description: product.description ?? null,
    is_available: product.isAvailable !== false,
    is_pinned: Boolean(product.isPinned),
    created_at: new Date(product.createdAt ?? Date.now()).toISOString(),
  };
}

export function mapSupabaseOrderRow(row: Record<string, unknown>): Order | null {
  const id = String(row.id ?? '').trim();
  const merchantId = String(row.merchant_id ?? row.merchantId ?? '').trim();
  if (!id || !merchantId) return null;

  const items = Array.isArray(row.items) ? (row.items as OrderItem[]) : [];

  return {
    id,
    customerName: String(row.customer_name ?? '').trim() || 'زبون',
    customerPhone: normalizeDigits(String(row.customer_phone ?? '')),
    customerAddress: String(row.customer_address ?? '').trim(),
    customerCoords: parseCoords(row.customer_coords),
    buyerMerchantId: String(row.buyer_merchant_id ?? '').trim() || undefined,
    buyerCourierId: String(row.buyer_courier_id ?? '').trim() || undefined,
    merchantId,
    merchantName: String(row.merchant_name ?? '').trim() || 'متجر الشوملي',
    courierId:
      row.courier_id || row.driver_id
        ? String(row.courier_id ?? row.driver_id).trim() || null
        : null,
    courierName: String(row.courier_name ?? '').trim() || undefined,
    items,
    subtotal: Number(row.subtotal) || 0,
    deliveryFee: Number(row.delivery_fee) || 0,
    courierShare: Number(row.courier_share) || 0,
    appCommission: Number(row.app_commission) || 0,
    deliveryAppCommission:
      row.delivery_app_commission !== null && row.delivery_app_commission !== undefined
        ? Number(row.delivery_app_commission) || 0
        : undefined,
    distanceKm:
      row.distance_km !== null && row.distance_km !== undefined
        ? Number(row.distance_km)
        : undefined,
    merchantBillingPlan: row.merchant_billing_plan
      ? normalizeMerchantBillingPlan(row.merchant_billing_plan)
      : undefined,
    total: Number(row.total) || 0,
    paymentMethod: 'cash',
    status: parseOrderStatus(row.status),
    createdAt: parseTimestamp(row.created_at),
    dateKey: String(row.date_key ?? '').trim() || new Date().toISOString().slice(0, 10),
    merchantConfirmed: Boolean(row.merchant_confirmed),
    merchantRated:
      row.merchant_rated !== null && row.merchant_rated !== undefined
        ? Number(row.merchant_rated)
        : undefined,
    courierRated:
      row.courier_rated !== null && row.courier_rated !== undefined
        ? Number(row.courier_rated)
        : undefined,
    settled: Boolean(row.settled),
    courierAdminSettled: Boolean(row.courier_admin_settled),
    orderType:
      (row.order_type as Order['orderType']) || (row.is_external ? 'external' : 'standard'),
    isExternal: Boolean(row.is_external) || row.order_type === 'external',
    isPrepaidToMerchant:
      Boolean(row.is_prepaid_to_merchant) ||
      ((Boolean(row.is_external) || row.order_type === 'external') &&
        (Number(row.subtotal) || 0) === 0),
    externalNotes:
      Boolean(row.is_external) || row.order_type === 'external'
        ? String(row.external_notes ?? row.prescription_notes ?? '').trim() || undefined
        : undefined,
    prescriptionImage: String(row.prescription_image ?? '').trim() || undefined,
    prescriptionNotes: String(row.prescription_notes ?? '').trim() || undefined,
    groceryListText: String(row.grocery_list_text ?? '').trim() || undefined,
    prescriptionApprovalStatus:
      (row.prescription_approval_status as PrescriptionApprovalStatus | null) ?? undefined,
    cancellationReason: String(row.cancellation_reason ?? '').trim() || undefined,
    cancelledAt: row.cancelled_at ? parseTimestamp(row.cancelled_at) : undefined,
    cancelledBy: (row.cancelled_by as Order['cancelledBy']) || undefined,
    rejectedCourierIds: Array.isArray(row.rejected_courier_ids)
      ? (row.rejected_courier_ids as unknown[])
          .map((id) => String(id).trim())
          .filter(Boolean)
      : undefined,
    dispatchTargetCourierId: row.dispatch_target_courier_id
      ? String(row.dispatch_target_courier_id).trim()
      : null,
    dispatchOfferStartedAt: row.dispatch_offer_started_at
      ? parseTimestamp(row.dispatch_offer_started_at)
      : undefined,
  };
}

export function mapOrderToSupabaseRow(order: Order): Record<string, unknown> {
  return {
    id: order.id,
    customer_name: order.customerName,
    customer_phone: normalizeDigits(order.customerPhone),
    customer_address: order.customerAddress,
    customer_coords: order.customerCoords ?? null,
    buyer_merchant_id: order.buyerMerchantId ?? null,
    buyer_courier_id: order.buyerCourierId ?? null,
    merchant_id: order.merchantId,
    merchant_name: order.merchantName,
    courier_id: order.courierId ?? null,
    courier_name: order.courierName ?? null,
    items: order.items,
    subtotal: order.subtotal,
    delivery_fee: order.deliveryFee,
    courier_share: order.courierShare,
    app_commission: order.appCommission,
    delivery_app_commission: order.deliveryAppCommission ?? 0,
    distance_km: typeof order.distanceKm === 'number' ? order.distanceKm : null,
    merchant_billing_plan: order.merchantBillingPlan ?? null,
    total: order.total,
    payment_method: 'cash',
    status: order.status,
    created_at: new Date(order.createdAt).toISOString(),
    date_key: order.dateKey,
    merchant_confirmed: Boolean(order.merchantConfirmed),
    merchant_rated: order.merchantRated ?? null,
    courier_rated: order.courierRated ?? null,
    settled: Boolean(order.settled),
    courier_admin_settled: Boolean(order.courierAdminSettled),
    order_type: order.isExternal ? 'external' : (order.orderType ?? 'standard'),
    is_external: Boolean(order.isExternal || order.orderType === 'external'),
    is_prepaid_to_merchant: Boolean(order.isPrepaidToMerchant),
    prescription_image: order.prescriptionImage ?? null,
    prescription_notes: order.prescriptionNotes ?? order.externalNotes ?? null,
    grocery_list_text: order.groceryListText ?? null,
    prescription_approval_status: order.prescriptionApprovalStatus ?? null,
    cancellation_reason: order.cancellationReason ?? null,
    cancelled_at: order.cancelledAt ? new Date(order.cancelledAt).toISOString() : null,
    cancelled_by: order.cancelledBy ?? null,
    rejected_courier_ids: order.rejectedCourierIds ?? [],
    dispatch_target_courier_id: order.dispatchTargetCourierId ?? null,
    dispatch_offer_started_at: order.dispatchOfferStartedAt
      ? new Date(order.dispatchOfferStartedAt).toISOString()
      : null,
  };
}

export function mapSupabaseReviewRow(row: Record<string, unknown>): ProductReview | null {
  const id = String(row.id ?? '').trim();
  const productId = String(row.product_id ?? '').trim();
  const merchantId = String(row.merchant_id ?? '').trim();
  const orderId = String(row.order_id ?? '').trim();
  if (!id || !productId || !merchantId) return null;

  return {
    id,
    productId,
    merchantId,
    orderId,
    customerName: String(row.customer_name ?? '').trim() || 'زبون',
    rating: Math.min(5, Math.max(1, Number(row.rating) || 5)),
    comment: String(row.comment ?? '').trim(),
    createdAt: parseTimestamp(row.created_at),
  };
}

export function mapSupabaseReelRow(row: Record<string, unknown>): ProductReel | null {
  const id = String(row.id ?? '').trim();
  const merchantId = String(row.merchant_id ?? '').trim();
  const productId = String(row.product_id ?? '').trim() || null;
  const videoUrl = String(row.video_url ?? '').trim();
  if (!id || !merchantId || !videoUrl) return null;

  return {
    id,
    merchantId,
    productId,
    videoUrl,
    posterUrl: String(row.poster_url ?? '').trim() || undefined,
    caption: String(row.caption ?? '').trim(),
    durationSeconds: Number(row.duration_seconds) || 10,
    createdAt: parseTimestamp(row.created_at),
  };
}

export function mapSupabaseReelLikeRow(row: Record<string, unknown>): ReelLike | null {
  const id = String(row.id ?? '').trim();
  const reelId = String(row.reel_id ?? '').trim();
  const userId = String(row.user_id ?? '').trim();
  if (!id || !reelId || !userId) return null;
  return {
    id,
    reelId,
    userId,
    createdAt: parseTimestamp(row.created_at),
  };
}

export function mapSupabaseProductLikeRow(row: Record<string, unknown>): ProductLike | null {
  const id = String(row.id ?? '').trim();
  const productId = String(row.product_id ?? '').trim();
  const userId = String(row.user_id ?? '').trim();
  if (!id || !productId || !userId) return null;
  return {
    id,
    productId,
    userId,
    createdAt: parseTimestamp(row.created_at),
  };
}

export function mapSupabaseSettlementRow(row: Record<string, unknown>): SettlementRecord | null {
  const id = String(row.id ?? '').trim();
  const accountId = String(row.account_id ?? '').trim();
  const accountType = row.account_type === 'courier' ? 'courier' : 'merchant';
  if (!id || !accountId) return null;

  return {
    id,
    accountType,
    accountId,
    accountName: String(row.account_name ?? '').trim() || accountId,
    cycle: normalizeSettlementCycle(row.cycle as 'daily' | 'weekly' | undefined),
    amount: Number(row.amount) || 0,
    remainingBalance:
      row.remaining_balance !== null && row.remaining_balance !== undefined
        ? Math.max(0, Math.round(Number(row.remaining_balance) || 0))
        : undefined,
    cashCollectedAmount:
      row.cash_collected_amount !== null && row.cash_collected_amount !== undefined
        ? Number(row.cash_collected_amount)
        : undefined,
    deliveryWagesDeducted:
      row.delivery_wages_deducted !== null && row.delivery_wages_deducted !== undefined
        ? Number(row.delivery_wages_deducted)
        : undefined,
    adminHandoverAmount:
      row.admin_handover_amount !== null && row.admin_handover_amount !== undefined
        ? Number(row.admin_handover_amount)
        : undefined,
    settledAt: parseTimestamp(row.settled_at),
    dateKey: String(row.date_key ?? '').trim() || new Date().toISOString().slice(0, 10),
  };
}

export function mapSupabaseWithdrawalRow(
  row: Record<string, unknown>
): CourierWithdrawalRequest | null {
  const id = String(row.id ?? '').trim();
  const courierId = String(row.courier_id ?? '').trim();
  if (!id || !courierId) return null;

  const status =
    row.status === 'approved' || row.status === 'rejected' ? row.status : 'pending';

  return {
    id,
    courierId,
    courierName: String(row.courier_name ?? '').trim() || 'مندوب',
    courierPhone: normalizeDigits(String(row.courier_phone ?? '')),
    amount: Number(row.amount) || 0,
    method: 'cash_office',
    destinationNote: String(row.destination_note ?? '').trim() || undefined,
    status,
    requestedAt: parseTimestamp(row.requested_at),
    processedAt: row.processed_at ? parseTimestamp(row.processed_at) : undefined,
    dateKey: String(row.date_key ?? '').trim() || new Date().toISOString().slice(0, 10),
  };
}

export function mapSupabaseSettingsRow(
  row: Record<string, unknown>,
  defaults: AdminSettings
): AdminSettings {
  const rawCreds =
    row.admin_credentials && typeof row.admin_credentials === 'object'
      ? (row.admin_credentials as Record<string, unknown>)
      : null;

  const adminCredentials: AdminCredentials | undefined = rawCreds
    ? {
        email: String(rawCreds.email ?? '').trim().toLowerCase(),
        phone: normalizeDigits(String(rawCreds.phone ?? '')),
        password: String(rawCreds.password ?? '').trim(),
      }
    : defaults.adminCredentials;

  const autoApproveMerchants =
    typeof row.auto_approve_merchants === 'boolean'
      ? row.auto_approve_merchants
      : rawCreds && typeof rawCreds.autoApproveMerchants === 'boolean'
        ? rawCreds.autoApproveMerchants
        : Boolean(defaults.autoApproveMerchants);

  const isLegacy = isLegacySettingsSnapshot(row);
  const resolvedDefaults = resolveSystemSettings(defaults);

  if (isLegacy) {
    return {
      deliveryFee: resolvedDefaults.deliveryFee,
      extraKmFee: resolvedDefaults.extraKmFee,
      maxDeliveryFee: resolvedDefaults.maxDeliveryFee,
      maxCoverageKm: resolvedDefaults.maxCoverageKm,
      deliveryAppSharePercent: resolvedDefaults.deliveryAppSharePercent,
      courierDebtLimitIqd: resolvedDefaults.courierDebtLimitIqd,
      pricingSchemaVersion: CURRENT_PRICING_SCHEMA_VERSION,
      supportPhone1: String(row.support_phone_1 ?? '').trim() || resolvedDefaults.supportPhone1,
      supportPhone2: String(row.support_phone_2 ?? '').trim() || resolvedDefaults.supportPhone2,
      isAppPaused: Boolean(row.is_app_paused),
      autoApproveMerchants,
      adminCredentials,
    };
  }

  return {
    deliveryFee:
      row.delivery_fee !== null && row.delivery_fee !== undefined && Number.isFinite(Number(row.delivery_fee))
        ? Math.max(0, Math.round(Number(row.delivery_fee)))
        : resolvedDefaults.deliveryFee,
    extraKmFee:
      row.extra_km_fee !== null && row.extra_km_fee !== undefined && Number.isFinite(Number(row.extra_km_fee))
        ? Math.max(0, Math.round(Number(row.extra_km_fee)))
        : resolvedDefaults.extraKmFee,
    maxDeliveryFee:
      row.max_delivery_fee !== null && row.max_delivery_fee !== undefined && Number.isFinite(Number(row.max_delivery_fee))
        ? Math.max(0, Math.round(Number(row.max_delivery_fee)))
        : resolvedDefaults.maxDeliveryFee,
    maxCoverageKm:
      row.max_coverage_km !== null && row.max_coverage_km !== undefined && Number.isFinite(Number(row.max_coverage_km))
        ? Math.max(1, Math.round(Number(row.max_coverage_km)))
        : resolvedDefaults.maxCoverageKm,
    deliveryAppSharePercent:
      row.delivery_app_share_percent !== null &&
      row.delivery_app_share_percent !== undefined &&
      Number.isFinite(Number(row.delivery_app_share_percent))
        ? Math.max(0, Math.min(100, Number(row.delivery_app_share_percent)))
        : resolvedDefaults.deliveryAppSharePercent,
    courierDebtLimitIqd:
      row.courier_debt_limit_iqd !== null &&
      row.courier_debt_limit_iqd !== undefined &&
      Number.isFinite(Number(row.courier_debt_limit_iqd))
        ? Math.max(1000, Math.round(Number(row.courier_debt_limit_iqd)))
        : resolvedDefaults.courierDebtLimitIqd,
    pricingSchemaVersion: CURRENT_PRICING_SCHEMA_VERSION,
    supportPhone1: String(row.support_phone_1 ?? '').trim() || resolvedDefaults.supportPhone1,
    supportPhone2: String(row.support_phone_2 ?? '').trim() || resolvedDefaults.supportPhone2,
    isAppPaused: Boolean(row.is_app_paused),
    autoApproveMerchants,
    adminCredentials,
  };
}

// ============================================================================
// Full Initial Hydration from Supabase (Zero Mock Data)
// ============================================================================

export async function fetchFullAppStateFromSupabase(
  customClient?: SupabaseClient | null
): Promise<{
  state: AppState;
  connected: boolean;
  errors: string[];
}> {
  const base = createEmptyAppState();
  const client = customClient !== undefined ? customClient : getSupabaseClient();
  if (!client) {
    return {
      state: base,
      connected: false,
      errors: ['متغيرات بيئة Supabase غير مهيأة (VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY).'],
    };
  }

  const errors: string[] = [];

  const safeSelect = async (table: string, orderBy?: string): Promise<Record<string, unknown>[]> => {
    try {
      const query = orderBy
        ? client.from(table).select('*').order(orderBy, { ascending: false })
        : client.from(table).select('*');
      const { data, error } = await query;
      if (error) {
        errors.push(`${table}: ${error.message}`);
        return [];
      }
      return Array.isArray(data) ? (data as Record<string, unknown>[]) : [];
    } catch (err) {
      errors.push(`${table}: ${err instanceof Error ? err.message : 'fetch failed'}`);
      return [];
    }
  };

  const [
    merchantRows,
    productRows,
    customerRows,
    courierRows,
    orderRows,
    reviewRows,
    reelRows,
    reelLikeRows,
    productLikeRows,
    settlementRows,
    withdrawalRows,
    settingsRows,
  ] = await Promise.all([
    safeSelect('merchants', 'submitted_at'),
    safeSelect('products', 'created_at'),
    safeSelect('customers'),
    safeSelect('couriers', 'submitted_at'),
    safeSelect('orders', 'created_at'),
    safeSelect('product_reviews', 'created_at'),
    safeSelect('product_reels', 'created_at'),
    safeSelect('reel_likes', 'created_at'),
    safeSelect('product_likes', 'created_at'),
    safeSelect('settlement_history', 'settled_at'),
    safeSelect('courier_withdrawal_requests', 'requested_at'),
    safeSelect('app_settings'),
  ]);

  const merchants = merchantRows
    .map((r) => mapFullSupabaseMerchantRow(r))
    .filter((item): item is Merchant => item !== null);
  const products = productRows
    .map(mapSupabaseProductRow)
    .filter((item): item is Product => item !== null);
  const customers = customerRows
    .map(mapSupabaseCustomerRow)
    .filter((item): item is CustomerProfile => item !== null);
  const couriers = courierRows
    .map((r) => mapFullSupabaseCourierRow(r))
    .filter((item): item is Courier => item !== null);
  const rawOrders = orderRows
    .map(mapSupabaseOrderRow)
    .filter((item): item is Order => item !== null);
  const productReviews = reviewRows
    .map(mapSupabaseReviewRow)
    .filter((item): item is ProductReview => item !== null);
  const productReels = reelRows
    .map(mapSupabaseReelRow)
    .filter((item): item is ProductReel => item !== null);
  const reelLikes = reelLikeRows
    .map(mapSupabaseReelLikeRow)
    .filter((item): item is ReelLike => item !== null);
  const productLikes = productLikeRows
    .map(mapSupabaseProductLikeRow)
    .filter((item): item is ProductLike => item !== null);
  const settlementHistory = settlementRows
    .map(mapSupabaseSettlementRow)
    .filter((item): item is SettlementRecord => item !== null);
  const courierWithdrawalRequests = withdrawalRows
    .map(mapSupabaseWithdrawalRow)
    .filter((item): item is CourierWithdrawalRequest => item !== null);

  const settingsRow =
    settingsRows.find((r) => String(r.id ?? '') === SUPABASE_SETTINGS_ROW_ID) ?? settingsRows[0];
  const settings = settingsRow
    ? mapSupabaseSettingsRow(settingsRow, base.settings)
    : base.settings;

  const merchantById = new Map(merchants.map((m) => [m.id, m]));
  const orders: Order[] = rawOrders.map((order) => {
    const resolved = resolveActualOrderCommissions(
      order,
      merchantById.get(order.merchantId),
      settings
    );
    return {
      ...order,
      appCommission: resolved.productCommission,
      deliveryAppCommission: resolved.deliveryAppCommission,
      merchantBillingPlan: resolved.appliedPlan,
    };
  });

  const adminWalletBalance = orders
    .filter((o) => o.status === 'delivered')
    .reduce(
      (sum, o) => sum + Math.max(0, o.appCommission || 0) + Math.max(0, o.deliveryAppCommission || 0),
      0
    );

  const dailyMap = new Map<string, { deliveries: number; earnings: number }>();
  for (const order of orders) {
    if (order.status !== 'delivered') continue;
    const prev = dailyMap.get(order.dateKey) ?? { deliveries: 0, earnings: 0 };
    dailyMap.set(order.dateKey, {
      deliveries: prev.deliveries + 1,
      earnings:
        prev.earnings +
        Math.max(0, order.appCommission || 0) +
        Math.max(0, order.deliveryAppCommission || 0),
    });
  }
  const dailyCommissionLog = Array.from(dailyMap.entries())
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([dateKey, stats]) => ({
      dateKey,
      label: dateKey,
      deliveries: stats.deliveries,
      earnings: stats.earnings,
    }));

  return {
    connected: true,
    errors,
    state: {
      ...base,
      customers,
      merchants,
      products,
      couriers,
      orders,
      adminWalletBalance,
      dailyCommissionLog,
      productReviews,
      productReels,
      reelLikes,
      productLikes,
      settlementHistory,
      courierWithdrawalRequests,
      settings,
    },
  };
}

// ============================================================================
// Direct Supabase Authentication Queries (Zero Mock / Zero Demo Bypass)
// ============================================================================

export async function authenticateCustomerInSupabase(
  phone: string,
  accessCode: string,
  customClient?: SupabaseClient | null
): Promise<{ ok: true; customer: CustomerProfile } | { ok: false; error: string }> {
  const cleanPhone = normalizeDigits(phone);
  const cleanCode = normalizeAccessCode(accessCode);
  if (!/^07\d{9}$/.test(cleanPhone)) {
    return { ok: false, error: 'رقم غير صحيح — يجب أن يبدأ بـ 07 ويكون 11 رقماً' };
  }

  const client = customClient !== undefined ? customClient : getSupabaseClient();
  if (!client) {
    return { ok: false, error: 'تعذر الاتصال بقاعدة البيانات (Supabase غير مهيأ).' };
  }

  try {
    const { data, error } = await client
      .from('customers')
      .select('*')
      .eq('phone', cleanPhone)
      .limit(1);

    if (error) {
      return { ok: false, error: 'تعذر التحقق من الحساب في قاعدة البيانات، يرجى المحاولة لاحقاً.' };
    }
    const mapped = (Array.isArray(data) ? data : [])
      .map((r) => mapSupabaseCustomerRow(r as Record<string, unknown>))
      .filter((c): c is CustomerProfile => c !== null);

    return authenticateCustomerWithCode(mapped, cleanPhone, cleanCode);
  } catch {
    return { ok: false, error: 'تعذر الاتصال بالخادم، يرجى المحاولة مرة أخرى.' };
  }
}

export async function authenticateMerchantInSupabase(
  phone: string,
  accessCode: string,
  customClient?: SupabaseClient | null
): Promise<
  | {
      ok: true;
      status: 'approved' | 'pending' | 'rejected';
      merchant: Merchant;
      message?: string;
      rejectionReason?: string;
    }
  | { ok: false; error: string }
> {
  const cleanPhone = normalizeDigits(phone);
  const cleanCode = normalizeAccessCode(accessCode);
  if (!/^07\d{9}$/.test(cleanPhone)) {
    return { ok: false, error: 'رقم غير صحيح — يجب أن يبدأ بـ 07 ويكون 11 رقماً' };
  }

  const client = customClient !== undefined ? customClient : getSupabaseClient();
  if (!client) {
    return { ok: false, error: 'تعذر الاتصال بقاعدة البيانات (Supabase غير مهيأ).' };
  }

  try {
    const { data, error } = await client
      .from('merchants')
      .select('*')
      .eq('phone', cleanPhone)
      .limit(1);

    if (error) {
      return { ok: false, error: 'تعذر التحقق من حساب المتجر في قاعدة البيانات، يرجى المحاولة لاحقاً.' };
    }
    const mapped = (Array.isArray(data) ? data : [])
      .map((r) => mapFullSupabaseMerchantRow(r as Record<string, unknown>))
      .filter((m): m is Merchant => m !== null);

    return authenticateMerchantWithCode(mapped, cleanPhone, cleanCode);
  } catch {
    return { ok: false, error: 'تعذر الاتصال بالخادم، يرجى المحاولة مرة أخرى.' };
  }
}

export async function authenticateCourierInSupabase(
  phone: string,
  accessCode: string,
  customClient?: SupabaseClient | null
): Promise<
  | {
      ok: true;
      status: 'approved' | 'pending' | 'rejected';
      courier: Courier;
      message?: string;
      rejectionReason?: string;
    }
  | { ok: false; error: string }
> {
  const cleanPhone = normalizeDigits(phone);
  const cleanCode = normalizeAccessCode(accessCode);
  if (!/^07\d{9}$/.test(cleanPhone)) {
    return { ok: false, error: 'رقم غير صحيح — يجب أن يبدأ بـ 07 ويكون 11 رقماً' };
  }

  const client = customClient !== undefined ? customClient : getSupabaseClient();
  if (!client) {
    return { ok: false, error: 'تعذر الاتصال بقاعدة البيانات (Supabase غير مهيأ).' };
  }

  try {
    const { data, error } = await client
      .from('couriers')
      .select('*')
      .eq('phone', cleanPhone)
      .limit(1);

    if (error) {
      return { ok: false, error: 'تعذر التحقق من حساب المندوب في قاعدة البيانات، يرجى المحاولة لاحقاً.' };
    }
    const mapped = (Array.isArray(data) ? data : [])
      .map((r) => mapFullSupabaseCourierRow(r as Record<string, unknown>))
      .filter((c): c is Courier => c !== null);

    return authenticateCourierWithCode(mapped, cleanPhone, cleanCode);
  } catch {
    return { ok: false, error: 'تعذر الاتصال بالخادم، يرجى المحاولة مرة أخرى.' };
  }
}

export async function fetchAdminCredentialsFromSupabase(
  fallbackSettings: AdminSettings,
  customClient?: SupabaseClient | null
): Promise<{
  ok: boolean;
  configured: boolean;
  credentials: AdminCredentials;
  settings: AdminSettings;
  error?: string;
}> {
  const client = customClient !== undefined ? customClient : getSupabaseClient();
  if (!client) {
    const resolved = resolveAdminCredentials(fallbackSettings);
    return {
      ok: false,
      configured: isAdminConfigured(resolved),
      credentials: resolved,
      settings: fallbackSettings,
      error: 'قاعدة البيانات Supabase غير مهيأة في متغيرات البيئة.',
    };
  }

  try {
    const { data, error } = await client
      .from('app_settings')
      .select('*')
      .eq('id', SUPABASE_SETTINGS_ROW_ID)
      .limit(1);

    if (error) {
      const resolved = resolveAdminCredentials(fallbackSettings);
      return {
        ok: false,
        configured: isAdminConfigured(resolved),
        credentials: resolved,
        settings: fallbackSettings,
        error: error.message,
      };
    }

    const row = Array.isArray(data) ? (data[0] as Record<string, unknown> | undefined) : undefined;
    const settings = row ? mapSupabaseSettingsRow(row, fallbackSettings) : fallbackSettings;
    const credentials = resolveAdminCredentials(settings);
    return {
      ok: true,
      configured: isAdminConfigured(credentials),
      credentials,
      settings,
    };
  } catch (err) {
    const resolved = resolveAdminCredentials(fallbackSettings);
    return {
      ok: false,
      configured: isAdminConfigured(resolved),
      credentials: resolved,
      settings: fallbackSettings,
      error: err instanceof Error ? err.message : 'تعذر قراءة إعدادات الإدارة من قاعدة البيانات.',
    };
  }
}

export async function verifyAdminLoginInSupabase(
  input: { identifier: string; password: string },
  currentSettings: AdminSettings,
  customClient?: SupabaseClient | null
): Promise<{ ok: boolean; error?: string; settings?: AdminSettings }> {
  const remote = await fetchAdminCredentialsFromSupabase(currentSettings, customClient);
  if (!remote.configured) {
    return {
      ok: false,
      error: 'لم يتم إنشاء حساب الإدارة في Supabase بعد. أكمل إعداد حساب الإدارة أولاً.',
    };
  }
  const res = await authenticateAdminLogin(input, remote.credentials);
  if (!res.ok) return res;
  return { ok: true, settings: remote.settings };
}

// ============================================================================
// Direct Supabase Table Mutations
// ============================================================================

export async function upsertCustomerInSupabase(
  customer: CustomerProfile,
  customClient?: SupabaseClient | null
): Promise<{ synced: boolean; error?: string }> {
  const client = customClient !== undefined ? customClient : getSupabaseClient();
  if (!client) return { synced: false, error: 'Supabase غير مهيأ' };
  try {
    const { error } = await client.from('customers').upsert(
      {
        id: customer.id,
        name: customer.name,
        phone: normalizeDigits(customer.phone),
        access_code: customer.accessCode ? normalizeAccessCode(customer.accessCode) : null,
        address: customer.address,
        street_name: customer.streetName ?? null,
        landmark: customer.landmark ?? null,
        backup_phone: customer.backupPhone ?? null,
        coords: customer.coords ?? null,
        bio: customer.bio ?? null,
        saved_addresses: customer.savedAddresses ?? [],
        active_address_id: customer.activeAddressId ?? null,
      },
      { onConflict: 'id' }
    );
    if (error) return { synced: false, error: error.message };
    return { synced: true };
  } catch (err) {
    return { synced: false, error: err instanceof Error ? err.message : 'customer upsert failed' };
  }
}

export async function upsertMerchantInSupabase(
  merchant: Merchant,
  customClient?: SupabaseClient | null
): Promise<{ synced: boolean; error?: string }> {
  const client = customClient !== undefined ? customClient : getSupabaseClient();
  if (!client) return { synced: false, error: 'Supabase غير مهيأ' };
  try {
    const { error } = await client
      .from('merchants')
      .upsert(mapMerchantToSupabaseRow(merchant), { onConflict: 'id' });
    if (error) return { synced: false, error: error.message };
    return { synced: true };
  } catch (err) {
    return { synced: false, error: err instanceof Error ? err.message : 'merchant upsert failed' };
  }
}

const SUPABASE_TIMESTAMPTZ_COLUMNS = new Set([
  'subscription_started_at',
  'subscription_expires_at',
  'reviewed_at',
  'last_settled_at',
  'submitted_at',
  'cancelled_at',
  'created_at',
  'settled_at',
]);

export function sanitizeSupabaseUpdateFields(
  fields: Record<string, unknown>
): Record<string, unknown> {
  const sanitized: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(fields)) {
    if (value === undefined) continue;
    if (SUPABASE_TIMESTAMPTZ_COLUMNS.has(key)) {
      if (value === null || value === '') {
        sanitized[key] = null;
      } else if (typeof value === 'number') {
        sanitized[key] = Number.isFinite(value) ? new Date(value).toISOString() : null;
      } else if (value instanceof Date) {
        sanitized[key] = Number.isFinite(value.getTime()) ? value.toISOString() : null;
      } else {
        sanitized[key] = String(value);
      }
    } else {
      sanitized[key] = value;
    }
  }
  return sanitized;
}

async function executeVerifiedSupabaseUpdate(
  client: SupabaseClient,
  table: string,
  id: string,
  fields: Record<string, unknown>
): Promise<{
  synced: boolean;
  row?: Record<string, unknown>;
  error?: string;
}> {
  const sanitized = sanitizeSupabaseUpdateFields(fields);
  const eqQuery = client.from(table).update(sanitized).eq('id', id) as unknown as {
    select?: () => {
      maybeSingle: () => PromiseLike<{
        data: Record<string, unknown> | null;
        error: { message: string; code?: string } | null;
      }>;
    };
    then?: PromiseLike<{
      data?: Record<string, unknown> | null;
      error: { message: string; code?: string } | null;
    }>['then'];
  };

  if (typeof eqQuery.select === 'function') {
    const { data, error } = await eqQuery.select().maybeSingle();
    if (error) {
      const msg = error.code && !error.message.includes(error.code)
        ? `[${error.code}] ${error.message}`
        : error.message;
      return { synced: false, error: msg };
    }
    if (!data) {
      return {
        synced: false,
        error: `تعذر حفظ التعديل في Supabase (لم يتم تحديث أي سجل في جدول ${table} — تحقق من صلاحيات RLS أو وجود السجل ${id}).`,
      };
    }
    return { synced: true, row: data };
  }

  const { error } = await (eqQuery as PromiseLike<{ error: { message: string; code?: string } | null }>);
  if (error) {
    const msg = error.code && !error.message.includes(error.code)
      ? `[${error.code}] ${error.message}`
      : error.message;
    return { synced: false, error: msg };
  }
  return { synced: true };
}

export async function updateMerchantFieldsInSupabase(
  merchantId: string,
  fields: Record<string, unknown>,
  customClient?: SupabaseClient | null
): Promise<{ synced: boolean; merchant?: Merchant; row?: Record<string, unknown>; error?: string }> {
  const client = customClient !== undefined ? customClient : getSupabaseClient();
  if (!client) return { synced: false, error: 'Supabase غير مهيأ' };
  try {
    const res = await executeVerifiedSupabaseUpdate(client, 'merchants', merchantId, fields);
    if (!res.synced) return { synced: false, error: res.error };
    return {
      synced: true,
      row: res.row,
      merchant: res.row ? (mapFullSupabaseMerchantRow(res.row) ?? undefined) : undefined,
    };
  } catch (err) {
    return { synced: false, error: err instanceof Error ? err.message : 'merchant update failed' };
  }
}

export async function upsertCourierInSupabase(
  courier: Courier,
  customClient?: SupabaseClient | null
): Promise<{ synced: boolean; error?: string }> {
  const client = customClient !== undefined ? customClient : getSupabaseClient();
  if (!client) return { synced: false, error: 'Supabase غير مهيأ' };
  try {
    const { error } = await client
      .from('couriers')
      .upsert(mapCourierToSupabaseRow(courier), { onConflict: 'id' });
    if (error) return { synced: false, error: error.message };
    return { synced: true };
  } catch (err) {
    return { synced: false, error: err instanceof Error ? err.message : 'courier upsert failed' };
  }
}

export async function updateCourierFieldsInSupabase(
  courierId: string,
  fields: Record<string, unknown>,
  customClient?: SupabaseClient | null
): Promise<{ synced: boolean; courier?: Courier; row?: Record<string, unknown>; error?: string }> {
  const client = customClient !== undefined ? customClient : getSupabaseClient();
  if (!client) return { synced: false, error: 'Supabase غير مهيأ' };
  try {
    const res = await executeVerifiedSupabaseUpdate(client, 'couriers', courierId, fields);
    if (!res.synced) return { synced: false, error: res.error };
    return {
      synced: true,
      row: res.row,
      courier: res.row ? (mapFullSupabaseCourierRow(res.row) ?? undefined) : undefined,
    };
  } catch (err) {
    return { synced: false, error: err instanceof Error ? err.message : 'courier update failed' };
  }
}

const OPTIONAL_PRODUCT_COLUMNS = [
  'sub_category',
  'is_pinned',
  'video_url',
  'video_duration_sec',
] as const;

export function formatSupabaseErrorDetails(
  error:
    | {
        message?: string;
        code?: string;
        details?: string | null;
        hint?: string | null;
        statusCode?: string | number;
      }
    | null
    | undefined,
  fallback: string
): string {
  if (!error) return fallback;
  const code =
    error.code !== undefined && String(error.code).trim()
      ? String(error.code).trim()
      : error.statusCode !== undefined && String(error.statusCode).trim()
        ? String(error.statusCode).trim()
        : '';
  const message = String(error.message ?? '').trim() || fallback;
  const details = String(error.details ?? '').trim();
  const hint = String(error.hint ?? '').trim();

  const parts: string[] = [];
  parts.push(code ? `[${code}] ${message}` : message);
  if (details && !message.includes(details)) {
    parts.push(`التفاصيل: ${details}`);
  }
  if (hint && !message.includes(hint)) {
    parts.push(`التلميح: ${hint}`);
  }
  return parts.join(' — ');
}

export function extractMissingOptionalProductColumn(
  errorMessage: string,
  payload: Record<string, unknown>
): string | null {
  const msg = (errorMessage ?? '').toLowerCase();
  const isMissingColumnError =
    msg.includes('schema cache') ||
    msg.includes('does not exist') ||
    msg.includes('could not find') ||
    msg.includes('column');
  if (!isMissingColumnError) return null;

  for (const col of OPTIONAL_PRODUCT_COLUMNS) {
    if (col in payload && msg.includes(col)) {
      return col;
    }
  }
  return null;
}

export async function ensureProductImagesUploadedToStorage(
  images: string[],
  merchantId: string,
  customClient?: SupabaseClient | null
): Promise<{ ok: true; images: string[] } | { ok: false; error: string }> {
  const cleaned = images.map((img) => img.trim()).filter(Boolean);
  if (cleaned.length === 0) {
    return { ok: false, error: 'يرجى إضافة صورة واحدة على الأقل للمنتج.' };
  }

  const uploadedUrls: string[] = [];
  for (let i = 0; i < cleaned.length; i += 1) {
    const img = cleaned[i];
    if (img.startsWith('data:')) {
      const up = await uploadMediaToSupabaseStorage(
        'products',
        img,
        `${merchantId}-img${i + 1}`,
        customClient
      );
      if (!up.ok) {
        return { ok: false, error: up.error };
      }
      uploadedUrls.push(up.publicUrl);
    } else {
      uploadedUrls.push(img);
    }
  }

  return { ok: true, images: uploadedUrls };
}

export async function upsertProductInSupabase(
  product: Product,
  customClient?: SupabaseClient | null
): Promise<{ synced: boolean; product?: Product; error?: string }> {
  const client = customClient !== undefined ? customClient : getSupabaseClient();
  if (!client) {
    return { synced: false, error: 'تعذر حفظ المنتج: إعدادات الاتصال بـ Supabase غير مهيأة.' };
  }

  try {
    // 1. Guarantee all product images are stored as public Storage URLs (never raw base64)
    const rawImages =
      product.images && product.images.length > 0
        ? product.images
        : product.image
          ? [product.image]
          : [];
    const mediaCheck = await ensureProductImagesUploadedToStorage(
      rawImages,
      product.merchantId,
      client
    );
    if (!mediaCheck.ok) {
      return { synced: false, error: mediaCheck.error };
    }

    const sanitizedProduct: Product = {
      ...product,
      price: Math.max(0, Math.round(Number(product.price))),
      image: mediaCheck.images[0],
      images: mediaCheck.images,
    };

    // 2. Upsert into public.products with iterative retry if optional columns are missing
    let currentPayload: Record<string, unknown> = mapProductToSupabaseRow(sanitizedProduct);
    const maxAttempts = OPTIONAL_PRODUCT_COLUMNS.length + 1;

    for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
      const attemptPayload = { ...currentPayload };
      const upsertQuery = client
        .from('products')
        .upsert(attemptPayload, { onConflict: 'id' }) as unknown as
        | {
            select?: (cols: string) => Promise<{
              data?: Record<string, unknown>[] | null;
              error?: {
                message?: string;
                code?: string;
                details?: string | null;
                hint?: string | null;
              } | null;
            }>;
          }
        | Promise<{
            data?: Record<string, unknown>[] | null;
            error?: {
              message?: string;
              code?: string;
              details?: string | null;
              hint?: string | null;
            } | null;
          }>;

      const supportsSelect =
        upsertQuery !== null &&
        typeof upsertQuery === 'object' &&
        typeof (upsertQuery as { select?: unknown }).select === 'function';

      const result = supportsSelect
        ? await (
            upsertQuery as {
              select: (cols: string) => Promise<{
                data?: Record<string, unknown>[] | null;
                error?: {
                  message?: string;
                  code?: string;
                  details?: string | null;
                  hint?: string | null;
                } | null;
              }>;
            }
          ).select('*')
        : await (upsertQuery as Promise<{
            data?: Record<string, unknown>[] | null;
            error?: {
              message?: string;
              code?: string;
              details?: string | null;
              hint?: string | null;
            } | null;
          }>);

      const error = result?.error ?? null;
      if (!error) {
        if (supportsSelect && Array.isArray(result?.data) && result.data.length === 0) {
          return {
            synced: false,
            error:
              'لم يتم تأكيد حفظ المنتج في جدول products بـ Supabase (قد تمنع سياسة الصلاحيات RLS الإدراج).',
          };
        }
        const persistedRow =
          Array.isArray(result?.data) && result.data.length > 0
            ? mapSupabaseProductRow(result.data[0])
            : null;
        return { synced: true, product: persistedRow ?? sanitizedProduct };
      }

      const missingCol = extractMissingOptionalProductColumn(
        error.message ?? '',
        currentPayload
      );
      if (missingCol) {
        const nextPayload = { ...currentPayload };
        delete nextPayload[missingCol];
        currentPayload = nextPayload;
        continue;
      }

      return {
        synced: false,
        error: `فشل حفظ المنتج في Supabase: ${formatSupabaseErrorDetails(error, 'خطأ غير معروف في جدول products')}`,
      };
    }

    return {
      synced: false,
      error: 'فشل حفظ المنتج في Supabase بعد محاولة مطابقة أعمدة جدول products.',
    };
  } catch (err) {
    return {
      synced: false,
      error: `فشل حفظ المنتج في Supabase: ${err instanceof Error ? err.message : 'product upsert failed'}`,
    };
  }
}

export async function deleteProductInSupabase(
  productId: string,
  customClient?: SupabaseClient | null
): Promise<{ synced: boolean; error?: string }> {
  const client = customClient !== undefined ? customClient : getSupabaseClient();
  if (!client) return { synced: false, error: 'Supabase غير مهيأ' };
  try {
    await client.from('product_reels').delete().eq('product_id', productId);
    const { error } = await client.from('products').delete().eq('id', productId);
    if (error) return { synced: false, error: error.message };
    return { synced: true };
  } catch (err) {
    return { synced: false, error: err instanceof Error ? err.message : 'product delete failed' };
  }
}

const OPTIONAL_ORDER_COLUMNS = [
  'is_external',
  'is_prepaid_to_merchant',
  'rejected_courier_ids',
  'dispatch_target_courier_id',
  'dispatch_offer_started_at',
] as const;

function extractMissingOptionalOrderColumn(
  errorMessage: string,
  payload: Record<string, unknown>
): string | null {
  const msg = (errorMessage ?? '').toLowerCase();
  const isMissingColumnError =
    msg.includes('schema cache') ||
    msg.includes('does not exist') ||
    msg.includes('could not find') ||
    msg.includes('column');
  if (!isMissingColumnError) return null;

  for (const col of OPTIONAL_ORDER_COLUMNS) {
    if (col in payload && msg.includes(col)) {
      return col;
    }
  }
  return null;
}

export async function upsertOrderInSupabase(
  order: Order,
  customClient?: SupabaseClient | null
): Promise<{ synced: boolean; order?: Order; error?: string }> {
  const client = customClient !== undefined ? customClient : getSupabaseClient();
  if (!client) return { synced: false, error: 'تعذر حفظ الطلب: إعدادات الاتصال بـ Supabase غير مهيأة.' };
  try {
    let currentPayload: Record<string, unknown> = mapOrderToSupabaseRow(order);
    const maxAttempts = OPTIONAL_ORDER_COLUMNS.length + 2;

    for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
      const attemptPayload = { ...currentPayload };
      const upsertQuery = client
        .from('orders')
        .upsert(attemptPayload, { onConflict: 'id' }) as unknown as
        | {
            select?: (cols: string) => Promise<{
              data?: Record<string, unknown>[] | null;
              error?: {
                message?: string;
                code?: string;
                details?: string | null;
                hint?: string | null;
              } | null;
            }>;
          }
        | Promise<{
            data?: Record<string, unknown>[] | null;
            error?: {
              message?: string;
              code?: string;
              details?: string | null;
              hint?: string | null;
            } | null;
          }>;

      const supportsSelect =
        upsertQuery !== null &&
        typeof upsertQuery === 'object' &&
        typeof (upsertQuery as { select?: unknown }).select === 'function';

      const result = supportsSelect
        ? await (
            upsertQuery as {
              select: (cols: string) => Promise<{
                data?: Record<string, unknown>[] | null;
                error?: {
                  message?: string;
                  code?: string;
                  details?: string | null;
                  hint?: string | null;
                } | null;
              }>;
            }
          ).select('*')
        : await (upsertQuery as Promise<{
            data?: Record<string, unknown>[] | null;
            error?: {
              message?: string;
              code?: string;
              details?: string | null;
              hint?: string | null;
            } | null;
          }>);

      const error = result?.error ?? null;
      if (!error) {
        if (supportsSelect && Array.isArray(result?.data) && result.data.length === 0) {
          return {
            synced: false,
            error:
              'لم يتم تأكيد حفظ الطلب في جدول orders بـ Supabase (قد تمنع سياسة الصلاحيات RLS الإدراج).',
          };
        }
        const persistedRow =
          Array.isArray(result?.data) && result.data.length > 0
            ? mapSupabaseOrderRow(result.data[0])
            : null;
        return { synced: true, order: persistedRow ?? order };
      }

      const missingCol = extractMissingOptionalOrderColumn(error.message ?? '', currentPayload);
      if (missingCol) {
        const nextPayload = { ...currentPayload };
        delete nextPayload[missingCol];
        currentPayload = nextPayload;
        continue;
      }

      if (isMissingDispatchColumnError(error.message)) {
        const nextPayload = { ...currentPayload };
        let removedAny = false;
        for (const dispatchCol of [
          'rejected_courier_ids',
          'dispatch_target_courier_id',
          'dispatch_offer_started_at',
        ]) {
          if (dispatchCol in nextPayload) {
            delete nextPayload[dispatchCol];
            removedAny = true;
          }
        }
        if (removedAny) {
          currentPayload = nextPayload;
          continue;
        }
      }

      return {
        synced: false,
        error: `فشل حفظ الطلب في Supabase: ${formatSupabaseErrorDetails(error, 'خطأ غير معروف في جدول orders')}`,
      };
    }

    return {
      synced: false,
      error: 'فشل حفظ الطلب في Supabase بعد محاولة مطابقة أعمدة جدول orders.',
    };
  } catch (err) {
    return {
      synced: false,
      error: `فشل حفظ الطلب في Supabase: ${err instanceof Error ? err.message : 'order upsert failed'}`,
    };
  }
}

export async function updateOrderFieldsInSupabase(
  orderId: string,
  fields: Record<string, unknown>,
  customClient?: SupabaseClient | null
): Promise<{ synced: boolean; order?: Order; row?: Record<string, unknown>; error?: string }> {
  const client = customClient !== undefined ? customClient : getSupabaseClient();
  if (!client) return { synced: false, error: 'Supabase غير مهيأ' };
  try {
    const res = await executeVerifiedSupabaseUpdate(client, 'orders', orderId, fields);
    if (!res.synced) return { synced: false, error: res.error };
    return {
      synced: true,
      row: res.row,
      order: res.row ? (mapSupabaseOrderRow(res.row) ?? undefined) : undefined,
    };
  } catch (err) {
    return { synced: false, error: err instanceof Error ? err.message : 'order update failed' };
  }
}

function isMissingDispatchColumnError(message?: string | null): boolean {
  const lower = (message ?? '').toLowerCase();
  return (
    lower.includes('dispatch_target_courier_id') ||
    lower.includes('dispatch_offer_started_at') ||
    lower.includes('rejected_courier_ids')
  );
}

/**
 * Atomically claims a pending order in Supabase using a conditional WHERE clause:
 * `WHERE id = orderId AND courier_id IS NULL AND status = 'pending_courier'`.
 * Guarantees at most one courier wins even when two couriers tap "Accept" at the exact same millisecond.
 */
export async function claimOrderConditionallyInSupabase(
  params: {
    orderId: string;
    courierId: string;
    courierName?: string;
  },
  customClient?: SupabaseClient | null
): Promise<{
  claimed: boolean;
  alreadyTaken: boolean;
  order?: Order;
  error?: string;
}> {
  const client = customClient !== undefined ? customClient : getSupabaseClient();
  if (!client) {
    return { claimed: true, alreadyTaken: false };
  }

  const runClaim = async (includeDispatchClear: boolean) => {
    const payload: Record<string, unknown> = includeDispatchClear
      ? {
          courier_id: params.courierId,
          courier_name: params.courierName ?? null,
          status: 'at_store',
          dispatch_target_courier_id: null,
          dispatch_offer_started_at: null,
        }
      : {
          courier_id: params.courierId,
          courier_name: params.courierName ?? null,
          status: 'at_store',
        };

    return client
      .from('orders')
      .update(payload)
      .eq('id', params.orderId)
      .is('courier_id', null)
      .eq('status', 'pending_courier')
      .select()
      .maybeSingle();
  };

  try {
    let { data, error } = await runClaim(true);
    if (error && isMissingDispatchColumnError(error.message)) {
      const retry = await runClaim(false);
      data = retry.data;
      error = retry.error;
    }

    if (error) {
      return { claimed: false, alreadyTaken: false, error: error.message };
    }

    if (data && typeof data === 'object') {
      return {
        claimed: true,
        alreadyTaken: false,
        order: mapSupabaseOrderRow(data as Record<string, unknown>) ?? undefined,
      };
    }

    // 0 rows matched `courier_id IS NULL AND status = 'pending_courier'` -> another courier won or order changed
    const latestRes = await client
      .from('orders')
      .select('*')
      .eq('id', params.orderId)
      .maybeSingle();

    const latestOrder =
      latestRes.data && typeof latestRes.data === 'object'
        ? (mapSupabaseOrderRow(latestRes.data as Record<string, unknown>) ?? undefined)
        : undefined;

    return {
      claimed: false,
      alreadyTaken: true,
      order: latestOrder,
    };
  } catch (err) {
    return {
      claimed: false,
      alreadyTaken: false,
      error: err instanceof Error ? err.message : 'conditional order claim failed',
    };
  }
}

/**
 * Persists a courier's rejection of a busy-mode targeted offer and advances the dispatch target
 * to the next closest courier with a fresh 60-second timer.
 */
export async function rejectOrderOfferInSupabase(
  params: {
    orderId: string;
    rejectedCourierIds: string[];
    dispatchTargetCourierId: string | null;
    dispatchOfferStartedAt: number;
  },
  customClient?: SupabaseClient | null
): Promise<{ synced: boolean; order?: Order; error?: string }> {
  const client = customClient !== undefined ? customClient : getSupabaseClient();
  if (!client) return { synced: false, error: 'Supabase غير مهيأ' };
  try {
    const { data, error } = await client
      .from('orders')
      .update({
        rejected_courier_ids: params.rejectedCourierIds,
        dispatch_target_courier_id: params.dispatchTargetCourierId,
        dispatch_offer_started_at: new Date(params.dispatchOfferStartedAt).toISOString(),
      })
      .eq('id', params.orderId)
      .is('courier_id', null)
      .eq('status', 'pending_courier')
      .select()
      .maybeSingle();

    if (error) {
      return { synced: false, error: error.message };
    }
    return {
      synced: true,
      order:
        data && typeof data === 'object'
          ? (mapSupabaseOrderRow(data as Record<string, unknown>) ?? undefined)
          : undefined,
    };
  } catch (err) {
    return {
      synced: false,
      error: err instanceof Error ? err.message : 'reject order offer failed',
    };
  }
}

export async function insertProductReviewInSupabase(
  review: ProductReview,
  customClient?: SupabaseClient | null
): Promise<{ synced: boolean; error?: string }> {
  const client = customClient !== undefined ? customClient : getSupabaseClient();
  if (!client) return { synced: false, error: 'Supabase غير مهيأ' };
  try {
    const { error } = await client.from('product_reviews').upsert(
      {
        id: review.id,
        product_id: review.productId,
        merchant_id: review.merchantId,
        order_id: review.orderId,
        customer_name: review.customerName,
        rating: review.rating,
        comment: review.comment,
        created_at: new Date(review.createdAt).toISOString(),
      },
      { onConflict: 'id' }
    );
    if (error) return { synced: false, error: error.message };
    return { synced: true };
  } catch (err) {
    return { synced: false, error: err instanceof Error ? err.message : 'review upsert failed' };
  }
}

export interface ProductReelSupabaseRow {
  id: string;
  merchant_id: string;
  product_id: string | null;
  video_url: string;
  poster_url: string | null;
  caption: string;
  duration_seconds: number;
  created_at: string;
}

export function buildProductReelSupabaseRow(reel: ProductReel): ProductReelSupabaseRow {
  const normalizedProductId =
    typeof reel.productId === 'string' && reel.productId.trim().length > 0
      ? reel.productId.trim()
      : null;
  const normalizedPosterUrl =
    typeof reel.posterUrl === 'string' && reel.posterUrl.trim().length > 0
      ? reel.posterUrl.trim()
      : null;
  const normalizedDuration = Number.isFinite(reel.durationSeconds)
    ? Math.min(45, Math.max(1, Math.round(reel.durationSeconds)))
    : 10;

  return {
    id: reel.id.trim(),
    merchant_id: reel.merchantId.trim(),
    product_id: normalizedProductId,
    video_url: reel.videoUrl.trim(),
    poster_url: normalizedPosterUrl,
    caption: (reel.caption ?? '').trim(),
    duration_seconds: normalizedDuration,
    created_at: new Date(reel.createdAt || Date.now()).toISOString(),
  };
}

export function formatSupabaseReelWriteError(
  error: {
    message?: string | null;
    details?: string | null;
    hint?: string | null;
    code?: string | null;
  } | string
): string {
  const rawMessage = typeof error === 'string' ? error : String(error?.message ?? '').trim();
  const rawDetails = typeof error === 'string' ? '' : String(error?.details ?? '').trim();
  const rawHint = typeof error === 'string' ? '' : String(error?.hint ?? '').trim();
  const rawCode = typeof error === 'string' ? '' : String(error?.code ?? '').trim();
  const combined = `${rawCode} ${rawMessage} ${rawDetails} ${rawHint}`.toLowerCase();

  const detailParts = [
    rawCode ? `كود: ${rawCode}` : '',
    rawMessage,
    rawDetails && !rawMessage.includes(rawDetails) ? rawDetails : '',
    rawHint && !rawMessage.includes(rawHint) ? rawHint : '',
  ].filter(Boolean);
  const technicalSuffix = detailParts.length > 0 ? ` (${detailParts.join(' — ')})` : '';

  // Specific actionable diagnosis when product_id NOT NULL constraint still exists in live DB
  if (
    (rawCode === '23502' || combined.includes('not-null') || combined.includes('not null')) &&
    combined.includes('product_id')
  ) {
    return `تعذر حفظ الريلز في Supabase لأن العمود product_id في جدول product_reels لا يزال يرفض القيمة الفارغة (NOT NULL). يرجى تنفيذ الأمر: ALTER TABLE public.product_reels ALTER COLUMN product_id DROP NOT NULL; في Supabase SQL Editor.${technicalSuffix}`;
  }

  if (rawCode === '23502' || combined.includes('not-null') || combined.includes('not null')) {
    return `تعذر حفظ الريلز في Supabase بسبب قيمة فارغة في عمود إجباري.${technicalSuffix}`;
  }

  if (
    rawCode === '42703' ||
    rawCode === 'PGRST204' ||
    combined.includes('column') && (combined.includes('does not exist') || combined.includes('schema cache'))
  ) {
    return `تعذر حفظ الريلز في Supabase لعدم تطابق اسم أحد الأعمدة في جدول product_reels.${technicalSuffix}`;
  }

  if (rawCode === '23503' || combined.includes('foreign key')) {
    return `تعذر حفظ الريلز في Supabase بسبب قيد الربط المرجعي (Foreign Key) لحقل المتجر أو المنتج.${technicalSuffix}`;
  }

  if (rawCode === '23514' || combined.includes('check constraint')) {
    return `تعذر حفظ الريلز في Supabase لأن إحدى القيم تخالف قيود الجدول (مثل مدة الفيديو duration_seconds).${technicalSuffix}`;
  }

  if (rawCode === '42501' || combined.includes('row-level security') || combined.includes('permission denied')) {
    return `تعذر حفظ الريلز في Supabase بسبب صلاحيات الأمان (RLS) على جدول product_reels.${technicalSuffix}`;
  }

  if (rawCode === '42P01' || rawCode === 'PGRST205' || combined.includes('could not find the table')) {
    return `تعذر حفظ الريلز لأن جدول product_reels غير موجود في قاعدة بيانات Supabase.${technicalSuffix}`;
  }

  return `تعذر حفظ الريلز في قاعدة بيانات Supabase.${technicalSuffix}`;
}

export async function insertProductReelInSupabase(
  reel: ProductReel,
  customClient?: SupabaseClient | null
): Promise<{ synced: boolean; reel?: ProductReel; error?: string }> {
  const client = customClient !== undefined ? customClient : getSupabaseClient();
  if (!client) {
    return {
      synced: false,
      error: 'تعذر حفظ الريلز: إعدادات الاتصال بقاعدة بيانات Supabase غير مهيأة.',
    };
  }

  const row = buildProductReelSupabaseRow(reel);

  try {
    const query = client.from('product_reels').insert(row) as unknown as {
      select?: (columns?: string) => {
        maybeSingle?: () => Promise<{ data?: Record<string, unknown> | null; error: { message?: string; details?: string | null; hint?: string | null; code?: string | null } | null }>;
      } & PromiseLike<{ data?: Record<string, unknown>[] | null; error: { message?: string; details?: string | null; hint?: string | null; code?: string | null } | null }>;
    } & PromiseLike<{ data?: Record<string, unknown> | Record<string, unknown>[] | null; error: { message?: string; details?: string | null; hint?: string | null; code?: string | null } | null }>;

    let result: {
      data?: Record<string, unknown> | Record<string, unknown>[] | null;
      error: { message?: string; details?: string | null; hint?: string | null; code?: string | null } | null;
    };

    const usedSelect = typeof query.select === 'function';
    if (usedSelect && query.select) {
      const selected = query.select('*');
      result =
        typeof selected.maybeSingle === 'function'
          ? await selected.maybeSingle()
          : await selected;
    } else {
      result = await query;
    }

    if (result.error) {
      return { synced: false, error: formatSupabaseReelWriteError(result.error) };
    }

    const returnedRow = Array.isArray(result.data) ? result.data[0] : result.data;
    const mapped = returnedRow ? mapSupabaseReelRow(returnedRow) : null;
    if (usedSelect && !mapped) {
      return {
        synced: false,
        error:
          'لم يؤكد Supabase حفظ الريلز في جدول product_reels (لم يتم إرجاع الصف المدرج — تحقق من سياسات الأمان RLS للجدول).',
      };
    }
    return { synced: true, reel: mapped ?? reel };
  } catch (err) {
    return {
      synced: false,
      error: formatSupabaseReelWriteError(
        err instanceof Error ? err.message : 'فشل الإدراج في جدول product_reels'
      ),
    };
  }
}

export async function upsertProductReelInSupabase(
  reel: ProductReel,
  customClient?: SupabaseClient | null
): Promise<{ synced: boolean; reel?: ProductReel; error?: string }> {
  const client = customClient !== undefined ? customClient : getSupabaseClient();
  if (!client) return { synced: false, error: 'Supabase غير مهيأ' };
  const row = buildProductReelSupabaseRow(reel);

  try {
    const query = client.from('product_reels').upsert(row, { onConflict: 'id' }) as unknown as {
      select?: (columns?: string) => {
        maybeSingle?: () => Promise<{ data?: Record<string, unknown> | null; error: { message?: string; details?: string | null; hint?: string | null; code?: string | null } | null }>;
      } & PromiseLike<{ data?: Record<string, unknown>[] | null; error: { message?: string; details?: string | null; hint?: string | null; code?: string | null } | null }>;
    } & PromiseLike<{ data?: Record<string, unknown> | Record<string, unknown>[] | null; error: { message?: string; details?: string | null; hint?: string | null; code?: string | null } | null }>;

    let result: {
      data?: Record<string, unknown> | Record<string, unknown>[] | null;
      error: { message?: string; details?: string | null; hint?: string | null; code?: string | null } | null;
    };

    if (typeof query.select === 'function') {
      const selected = query.select('*');
      result =
        typeof selected.maybeSingle === 'function'
          ? await selected.maybeSingle()
          : await selected;
    } else {
      result = await query;
    }

    if (result.error) {
      return { synced: false, error: formatSupabaseReelWriteError(result.error) };
    }
    const returnedRow = Array.isArray(result.data) ? result.data[0] : result.data;
    const mapped = returnedRow ? mapSupabaseReelRow(returnedRow) : null;
    return { synced: true, reel: mapped ?? reel };
  } catch (err) {
    return {
      synced: false,
      error: formatSupabaseReelWriteError(
        err instanceof Error ? err.message : 'reel upsert failed'
      ),
    };
  }
}

export async function deleteProductReelInSupabase(
  reelId: string,
  customClient?: SupabaseClient | null
): Promise<{ synced: boolean; error?: string }> {
  const client = customClient !== undefined ? customClient : getSupabaseClient();
  if (!client) return { synced: false, error: 'Supabase غير مهيأ' };
  try {
    const { error } = await client.from('product_reels').delete().eq('id', reelId);
    if (error) return { synced: false, error: error.message };
    return { synced: true };
  } catch (err) {
    return { synced: false, error: err instanceof Error ? err.message : 'reel delete failed' };
  }
}

export async function syncReelLikeInSupabase(
  reelId: string,
  userId: string,
  liked: boolean,
  customClient?: SupabaseClient | null
): Promise<{ synced: boolean; error?: string }> {
  const client = customClient !== undefined ? customClient : getSupabaseClient();
  if (!client) return { synced: false, error: 'Supabase غير مهيأ' };
  const id = `${reelId}::${userId}`;
  try {
    if (liked) {
      const { error } = await client
        .from('reel_likes')
        .upsert(
          { id, reel_id: reelId, user_id: userId, created_at: new Date().toISOString() },
          { onConflict: 'id' }
        );
      if (error) return { synced: false, error: error.message };
    } else {
      const { error } = await client.from('reel_likes').delete().eq('id', id);
      if (error) return { synced: false, error: error.message };
    }
    return { synced: true };
  } catch (err) {
    return { synced: false, error: err instanceof Error ? err.message : 'reel like sync failed' };
  }
}

export async function syncProductLikeInSupabase(
  productId: string,
  userId: string,
  liked: boolean,
  customClient?: SupabaseClient | null
): Promise<{ synced: boolean; error?: string }> {
  const client = customClient !== undefined ? customClient : getSupabaseClient();
  if (!client) return { synced: false, error: 'Supabase غير مهيأ' };
  const id = `${productId}::${userId}`;
  try {
    if (liked) {
      const { error } = await client
        .from('product_likes')
        .upsert(
          { id, product_id: productId, user_id: userId, created_at: new Date().toISOString() },
          { onConflict: 'id' }
        );
      if (error) return { synced: false, error: error.message };
    } else {
      const { error } = await client.from('product_likes').delete().eq('id', id);
      if (error) return { synced: false, error: error.message };
    }
    return { synced: true };
  } catch (err) {
    return {
      synced: false,
      error: err instanceof Error ? err.message : 'product like sync failed',
    };
  }
}

export async function insertSettlementRecordInSupabase(
  record: SettlementRecord,
  customClient?: SupabaseClient | null
): Promise<{ synced: boolean; error?: string }> {
  const client = customClient !== undefined ? customClient : getSupabaseClient();
  if (!client) return { synced: false, error: 'Supabase غير مهيأ' };
  const basePayload = {
    id: record.id,
    account_type: record.accountType,
    account_id: record.accountId,
    account_name: record.accountName,
    cycle: record.cycle,
    amount: record.amount,
    cash_collected_amount: record.cashCollectedAmount ?? null,
    delivery_wages_deducted: record.deliveryWagesDeducted ?? null,
    admin_handover_amount: record.adminHandoverAmount ?? null,
    settled_at: new Date(record.settledAt).toISOString(),
    date_key: record.dateKey,
  };
  try {
    const payloadWithRemaining =
      record.remainingBalance !== undefined
        ? { ...basePayload, remaining_balance: Math.max(0, Math.round(record.remainingBalance)) }
        : basePayload;

    const { error } = await client
      .from('settlement_history')
      .upsert(payloadWithRemaining, { onConflict: 'id' });

    if (error) {
      const missingRemainingCol =
        record.remainingBalance !== undefined &&
        (error.code === 'PGRST204' ||
          error.code === '42703' ||
          /remaining_balance/i.test(error.message ?? ''));
      if (missingRemainingCol) {
        const retry = await client
          .from('settlement_history')
          .upsert(basePayload, { onConflict: 'id' });
        if (retry.error) return { synced: false, error: retry.error.message };
        return { synced: true };
      }
      return { synced: false, error: error.message };
    }
    return { synced: true };
  } catch (err) {
    return {
      synced: false,
      error: err instanceof Error ? err.message : 'settlement insert failed',
    };
  }
}

export async function upsertCourierWithdrawalInSupabase(
  req: CourierWithdrawalRequest,
  customClient?: SupabaseClient | null
): Promise<{ synced: boolean; error?: string }> {
  const client = customClient !== undefined ? customClient : getSupabaseClient();
  if (!client) return { synced: false, error: 'Supabase غير مهيأ' };
  try {
    const { error } = await client.from('courier_withdrawal_requests').upsert(
      {
        id: req.id,
        courier_id: req.courierId,
        courier_name: req.courierName,
        courier_phone: req.courierPhone,
        amount: req.amount,
        method: req.method,
        destination_note: req.destinationNote ?? null,
        status: req.status,
        requested_at: new Date(req.requestedAt).toISOString(),
        processed_at: req.processedAt ? new Date(req.processedAt).toISOString() : null,
        date_key: req.dateKey,
      },
      { onConflict: 'id' }
    );
    if (error) return { synced: false, error: error.message };
    return { synced: true };
  } catch (err) {
    return {
      synced: false,
      error: err instanceof Error ? err.message : 'withdrawal upsert failed',
    };
  }
}

export async function upsertAppSettingsInSupabase(
  settings: AdminSettings,
  customClient?: SupabaseClient | null
): Promise<{ synced: boolean; settings: AdminSettings; error?: string }> {
  let preparedSettings: AdminSettings = settings;
  if (settings.adminCredentials?.password) {
    const hashedPassword = await hashAdminPassword(settings.adminCredentials.password);
    preparedSettings = {
      ...settings,
      adminCredentials: {
        ...settings.adminCredentials,
        password: hashedPassword,
      },
    };
  }

  const client = customClient !== undefined ? customClient : getSupabaseClient();
  if (!client) return { synced: false, settings: preparedSettings, error: 'Supabase غير مهيأ' };

  const resolved = resolveSystemSettings(preparedSettings);
  const v2Payload = {
    id: SUPABASE_SETTINGS_ROW_ID,
    delivery_fee: resolved.deliveryFee,
    extra_km_fee: resolved.extraKmFee,
    max_delivery_fee: resolved.maxDeliveryFee,
    max_coverage_km: resolved.maxCoverageKm,
    delivery_app_share_percent: resolved.deliveryAppSharePercent,
    courier_debt_limit_iqd: resolved.courierDebtLimitIqd,
    pricing_schema_version: CURRENT_PRICING_SCHEMA_VERSION,
    support_phone_1: resolved.supportPhone1,
    support_phone_2: resolved.supportPhone2,
    is_app_paused: resolved.isAppPaused,
    auto_approve_merchants: resolved.autoApproveMerchants,
    admin_credentials: preparedSettings.adminCredentials ?? null,
    updated_at: new Date().toISOString(),
  };

  try {
    const { error } = await client.from('app_settings').upsert(v2Payload, { onConflict: 'id' });
    if (error) {
      const msg = `${error.code ?? ''} ${error.message ?? ''}`.toLowerCase();
      if (msg.includes('column') || msg.includes('42703') || msg.includes('pgrst204')) {
        const fallbackCredentials = preparedSettings.adminCredentials
          ? {
              ...preparedSettings.adminCredentials,
              autoApproveMerchants: resolved.autoApproveMerchants,
            }
          : {
              email: '',
              phone: '',
              password: '',
              autoApproveMerchants: resolved.autoApproveMerchants,
            };
        const fallbackRes = await client.from('app_settings').upsert(
          {
            id: SUPABASE_SETTINGS_ROW_ID,
            delivery_fee: resolved.deliveryFee,
            extra_km_fee: resolved.extraKmFee,
            max_coverage_km: resolved.maxCoverageKm,
            support_phone_1: resolved.supportPhone1,
            support_phone_2: resolved.supportPhone2,
            is_app_paused: resolved.isAppPaused,
            admin_credentials: fallbackCredentials,
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'id' }
        );
        if (fallbackRes.error) {
          return { synced: false, settings: preparedSettings, error: fallbackRes.error.message };
        }
        return {
          synced: true,
          settings: { ...resolved, adminCredentials: preparedSettings.adminCredentials },
        };
      }
      return { synced: false, settings: preparedSettings, error: error.message };
    }
    return {
      synced: true,
      settings: { ...resolved, adminCredentials: preparedSettings.adminCredentials },
    };
  } catch (err) {
    return {
      synced: false,
      settings: preparedSettings,
      error: err instanceof Error ? err.message : 'settings upsert failed',
    };
  }
}

/**
 * Fetches the authoritative `auto_approve_merchants` setting from Supabase `app_settings`
 * right before finalizing a new merchant registration so all devices stay strictly in sync.
 */
export async function fetchAutoApproveMerchantsFromSupabase(
  fallbackValue: boolean = false,
  customClient?: SupabaseClient | null
): Promise<boolean> {
  const client = customClient !== undefined ? customClient : getSupabaseClient();
  if (!client) return Boolean(fallbackValue);

  try {
    const { data, error } = await client
      .from('app_settings')
      .select('*')
      .eq('id', SUPABASE_SETTINGS_ROW_ID)
      .maybeSingle();

    if (error || !data || typeof data !== 'object') {
      return Boolean(fallbackValue);
    }

    const row = data as Record<string, unknown>;
    if (typeof row.auto_approve_merchants === 'boolean') {
      return row.auto_approve_merchants;
    }
    if (row.admin_credentials && typeof row.admin_credentials === 'object') {
      const creds = row.admin_credentials as Record<string, unknown>;
      if (typeof creds.autoApproveMerchants === 'boolean') {
        return creds.autoApproveMerchants;
      }
    }
    return Boolean(fallbackValue);
  } catch {
    return Boolean(fallbackValue);
  }
}

/**
 * Loads recent admin-scoped notifications (such as auto-approved merchants and new onboarding alerts)
 * from Supabase `notifications` so the Admin notification log remains consistent across reloads.
 */
export async function fetchAdminNotificationsFromSupabase(
  limit: number = 30,
  customClient?: SupabaseClient | null
): Promise<
  Array<{
    id: string;
    orderId: string;
    eventType: string;
    title: string;
    body: string;
    merchantName: string;
    isRead: boolean;
    createdAt: number;
  }>
> {
  const client = customClient !== undefined ? customClient : getSupabaseClient();
  if (!client) return [];

  try {
    const { data, error } = await client
      .from('notifications')
      .select('*')
      .eq('recipient_role', 'admin')
      .order('created_at', { ascending: false })
      .limit(limit);

    if (error || !Array.isArray(data)) {
      return [];
    }

    return data
      .filter((row): row is Record<string, unknown> => Boolean(row && typeof row === 'object'))
      .map((row) => {
        const meta =
          row.data && typeof row.data === 'object' ? (row.data as Record<string, unknown>) : {};
        return {
          id: String(row.id ?? '').trim() || `admin-notif-${Date.now()}`,
          orderId: String(row.order_id ?? 'admin').trim() || 'admin',
          eventType: String(row.event_type ?? 'new_onboarding_application').trim(),
          title: String(row.title ?? 'إشعار إداري').trim(),
          body: String(row.body ?? '').trim(),
          merchantName: String(meta.merchant_name ?? meta.account_name ?? 'شوملي مول').trim(),
          isRead: Boolean(row.is_read),
          createdAt: parseTimestamp(row.created_at),
        };
      });
  } catch {
    return [];
  }
}

// ============================================================================
// Supabase Storage Media Uploads (Products, Logos, KYC Docs, Prescriptions, Reels)
// ============================================================================

function inferExtensionFromMime(mimeType: string, fallbackExt: string): string {
  const clean = mimeType.toLowerCase();
  if (clean.includes('png')) return 'png';
  if (clean.includes('webp')) return 'webp';
  if (clean.includes('jpeg') || clean.includes('jpg')) return 'jpg';
  if (clean.includes('webm')) return 'webm';
  if (clean.includes('quicktime') || clean.includes('mov')) return 'mov';
  if (clean.includes('mp4')) return 'mp4';
  return fallbackExt;
}

function dataUrlToBlob(dataUrl: string): { blob: Blob; contentType: string } | null {
  const match = dataUrl.match(/^data:([^;]+);base64,(.+)$/);
  if (!match) return null;
  const contentType = match[1];
  const base64 = match[2];
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return { blob: new Blob([bytes], { type: contentType }), contentType };
}

export async function uploadMediaToSupabaseStorage(
  folder: 'products' | 'stores' | 'reels' | 'kyc' | 'prescriptions',
  media: Blob | File | string,
  filePrefix: string,
  customClient?: SupabaseClient | null
): Promise<{ ok: true; publicUrl: string; path: string } | { ok: false; error: string }> {
  if (typeof media === 'string' && /^https?:\/\//i.test(media)) {
    return { ok: true, publicUrl: media, path: '' };
  }

  const client = customClient !== undefined ? customClient : getSupabaseClient();
  if (!client) {
    return { ok: false, error: 'تعذر رفع الملف: إعدادات Supabase Storage غير مهيأة.' };
  }

  let uploadBlob: Blob;
  let contentType: string;

  if (typeof media === 'string') {
    const parsed = dataUrlToBlob(media);
    if (!parsed) {
      return { ok: false, error: 'صيغة الملف غير مدعومة للرفع.' };
    }
    uploadBlob = parsed.blob;
    contentType = parsed.contentType;
  } else {
    uploadBlob = media;
    contentType = media.type || (folder === 'reels' ? 'video/mp4' : 'image/jpeg');
  }

  const ext = inferExtensionFromMime(contentType, folder === 'reels' ? 'mp4' : 'jpg');
  const safePrefix = filePrefix.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 40) || 'file';
  const uniqueSuffix = Math.random().toString(36).slice(2, 8);
  const filePath = `${folder}/${safePrefix}-${Date.now()}-${uniqueSuffix}.${ext}`;

  try {
    const { error } = await client.storage
      .from(SUPABASE_MEDIA_BUCKET)
      .upload(filePath, uploadBlob, {
        contentType,
        upsert: true,
      });

    if (error) {
      const formatted = formatSupabaseErrorDetails(
        error as {
          message?: string;
          code?: string;
          statusCode?: string | number;
        },
        'خطأ غير معروف في التخزين'
      );
      return {
        ok: false,
        error: `تعذر رفع الملف إلى Supabase Storage (${SUPABASE_MEDIA_BUCKET}): ${formatted}`,
      };
    }

    const { data: urlData } = client.storage.from(SUPABASE_MEDIA_BUCKET).getPublicUrl(filePath);
    if (!urlData?.publicUrl) {
      return { ok: false, error: 'تم رفع الملف لكن تعذر الحصول على الرابط العام من Supabase Storage.' };
    }

    return { ok: true, publicUrl: urlData.publicUrl, path: filePath };
  } catch (err) {
    return {
      ok: false,
      error: `فشل رفع الملف إلى Supabase Storage: ${err instanceof Error ? err.message : 'خطأ غير معروف'}`,
    };
  }
}

export async function deleteMediaFromSupabaseStorage(
  publicUrlOrPath: string,
  customClient?: SupabaseClient | null
): Promise<boolean> {
  const clean = publicUrlOrPath.trim();
  if (!clean) return false;
  const client = customClient !== undefined ? customClient : getSupabaseClient();
  if (!client) return false;

  const marker = `/storage/v1/object/public/${SUPABASE_MEDIA_BUCKET}/`;
  const idx = clean.indexOf(marker);
  const path = idx >= 0 ? clean.slice(idx + marker.length) : clean;
  if (!path || path.startsWith('http://') || path.startsWith('https://')) {
    return false;
  }

  try {
    const { error } = await client.storage.from(SUPABASE_MEDIA_BUCKET).remove([path]);
    return !error;
  } catch {
    return false;
  }
}

// ============================================================================
// Live Supabase Realtime Subscription (All Core Shared Tables)
// ============================================================================

export function subscribeToMarketplaceRealtime(
  handlers: {
    onMerchantChange: (event: 'INSERT' | 'UPDATE' | 'DELETE', row: Record<string, unknown>) => void;
    onCourierChange: (event: 'INSERT' | 'UPDATE' | 'DELETE', row: Record<string, unknown>) => void;
    onCustomerChange?: (event: 'INSERT' | 'UPDATE' | 'DELETE', row: Record<string, unknown>) => void;
    onProductChange: (event: 'INSERT' | 'UPDATE' | 'DELETE', row: Record<string, unknown>) => void;
    onOrderChange: (event: 'INSERT' | 'UPDATE' | 'DELETE', row: Record<string, unknown>) => void;
    onReelChange: (event: 'INSERT' | 'UPDATE' | 'DELETE', row: Record<string, unknown>) => void;
    onSettlementChange?: (event: 'INSERT' | 'UPDATE' | 'DELETE', row: Record<string, unknown>) => void;
    onWithdrawalChange?: (event: 'INSERT' | 'UPDATE' | 'DELETE', row: Record<string, unknown>) => void;
    onSettingsChange: (row: Record<string, unknown>) => void;
    onStatusChange?: (status: string) => void;
  },
  customClient?: SupabaseClient | null
): () => void {
  const client = customClient !== undefined ? customClient : getSupabaseClient();
  if (!client) {
    handlers.onStatusChange?.('UNCONFIGURED');
    return () => {};
  }

  const dispatch = (
    cb: ((event: 'INSERT' | 'UPDATE' | 'DELETE', row: Record<string, unknown>) => void) | undefined,
    payload: { eventType: string; new: unknown; old: unknown }
  ) => {
    if (!cb) return;
    const evt = payload.eventType;
    if (evt === 'DELETE' && payload.old && typeof payload.old === 'object') {
      cb('DELETE', payload.old as Record<string, unknown>);
    } else if (
      (evt === 'INSERT' || evt === 'UPDATE') &&
      payload.new &&
      typeof payload.new === 'object'
    ) {
      cb(evt, payload.new as Record<string, unknown>);
    }
  };

  let channel: RealtimeChannel | null = null;
  try {
    const channelName = `shomali-production-realtime-${Date.now()}-${Math.random()
      .toString(36)
      .slice(2, 7)}`;
    channel = client
      .channel(channelName)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'merchants' }, (p) =>
        dispatch(handlers.onMerchantChange, p)
      )
      .on('postgres_changes', { event: '*', schema: 'public', table: 'couriers' }, (p) =>
        dispatch(handlers.onCourierChange, p)
      )
      .on('postgres_changes', { event: '*', schema: 'public', table: 'customers' }, (p) =>
        dispatch(handlers.onCustomerChange, p)
      )
      .on('postgres_changes', { event: '*', schema: 'public', table: 'products' }, (p) =>
        dispatch(handlers.onProductChange, p)
      )
      .on('postgres_changes', { event: '*', schema: 'public', table: 'orders' }, (p) =>
        dispatch(handlers.onOrderChange, p)
      )
      .on('postgres_changes', { event: '*', schema: 'public', table: 'product_reels' }, (p) =>
        dispatch(handlers.onReelChange, p)
      )
      .on('postgres_changes', { event: '*', schema: 'public', table: 'settlement_history' }, (p) =>
        dispatch(handlers.onSettlementChange, p)
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'courier_withdrawal_requests' },
        (p) => dispatch(handlers.onWithdrawalChange, p)
      )
      .on('postgres_changes', { event: '*', schema: 'public', table: 'app_settings' }, (p) => {
        if (p.new && typeof p.new === 'object') {
          handlers.onSettingsChange(p.new as Record<string, unknown>);
        }
      })
      .subscribe((status) => {
        handlers.onStatusChange?.(status);
      });
  } catch {
    handlers.onStatusChange?.('CHANNEL_ERROR');
    return () => {};
  }

  return () => {
    if (channel) {
      void client.removeChannel(channel);
    }
  };
}
