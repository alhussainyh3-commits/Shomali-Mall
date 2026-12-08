import type { SupabaseClient } from '@supabase/supabase-js';
import type { AppState, Courier, Merchant } from '../types/marketplace';
import { normalizeDigits } from './cards';
import { getCourierStatus } from './courierAuth';
import { getSupabaseClient } from './supabaseNotifications';

export const DUPLICATE_PHONE_ERROR_MESSAGE =
  'عذرًا، رقم الهاتف هذا مستخدم مسبقًا في حساب آخر. لا يمكن استخدام نفس الرقم مرتين، يرجى إدخال رقم هاتف جديد أو تسجيل الدخول بحسابك.';

export type PhoneOwnerRole = 'customer' | 'merchant' | 'courier';

export interface DuplicatePhoneCheckOptions {
  excludeCustomerId?: string;
  excludeMerchantId?: string;
  excludeCourierId?: string;
}

export interface DuplicatePhoneCheckResult {
  isDuplicate: boolean;
  existingRole?: PhoneOwnerRole;
  existingId?: string;
  status?: string;
  error?: string;
}

export function isValidIraqiMobileDigits(digits: string): boolean {
  return /^07\d{9}$/.test(digits);
}

/**
 * Rejected merchant applications release their phone number so the user can
 * re-apply or create another account without being permanently blocked.
 * Approved, pending, and blocked merchants hold the phone number.
 */
export function isPhoneActiveOnMerchant(merchant: Pick<Merchant, 'status'>): boolean {
  return merchant.status !== 'rejected';
}

/**
 * Rejected courier applications release their phone number.
 * Approved, pending, and blocked couriers hold the phone number.
 */
export function isPhoneActiveOnCourier(courier: Pick<Courier, 'status' | 'isBlocked'>): boolean {
  return getCourierStatus(courier) !== 'rejected';
}

/**
 * Checks across ALL active/pending account collections (customers, merchants, couriers)
 * whether a phone number is already in use.
 * Deleted accounts (already removed from arrays) and rejected applications do NOT block reuse.
 */
export function checkPhoneDuplicateInState(
  state: Pick<AppState, 'customers' | 'merchants' | 'couriers'>,
  rawPhone: string,
  options?: DuplicatePhoneCheckOptions
): DuplicatePhoneCheckResult {
  const digits = normalizeDigits(rawPhone);
  if (!isValidIraqiMobileDigits(digits)) {
    return { isDuplicate: false };
  }

  const matchedCustomer = (state.customers ?? []).find(
    (c) =>
      c.id !== options?.excludeCustomerId &&
      normalizeDigits(c.phone) === digits
  );
  if (matchedCustomer) {
    return {
      isDuplicate: true,
      existingRole: 'customer',
      existingId: matchedCustomer.id,
      status: 'active',
      error: DUPLICATE_PHONE_ERROR_MESSAGE,
    };
  }

  const matchedMerchant = (state.merchants ?? []).find(
    (m) =>
      m.id !== options?.excludeMerchantId &&
      isPhoneActiveOnMerchant(m) &&
      normalizeDigits(m.phone) === digits
  );
  if (matchedMerchant) {
    return {
      isDuplicate: true,
      existingRole: 'merchant',
      existingId: matchedMerchant.id,
      status: matchedMerchant.status,
      error: DUPLICATE_PHONE_ERROR_MESSAGE,
    };
  }

  const matchedCourier = (state.couriers ?? []).find(
    (c) =>
      c.id !== options?.excludeCourierId &&
      isPhoneActiveOnCourier(c) &&
      normalizeDigits(c.phone) === digits
  );
  if (matchedCourier) {
    return {
      isDuplicate: true,
      existingRole: 'courier',
      existingId: matchedCourier.id,
      status: getCourierStatus(matchedCourier),
      error: DUPLICATE_PHONE_ERROR_MESSAGE,
    };
  }

  return { isDuplicate: false };
}

/**
 * Verifies cross-table phone uniqueness directly against Supabase (customers,
 * non-rejected merchants, and non-rejected couriers) using parameterized queries.
 */
export async function checkPhoneDuplicateInSupabase(
  rawPhone: string,
  customClient?: SupabaseClient | null
): Promise<DuplicatePhoneCheckResult> {
  const digits = normalizeDigits(rawPhone);
  if (!isValidIraqiMobileDigits(digits)) {
    return { isDuplicate: false };
  }

  const client = customClient !== undefined ? customClient : getSupabaseClient();
  if (!client) {
    return { isDuplicate: false };
  }

  try {
    const [customersRes, merchantsRes, couriersRes] = await Promise.all([
      client.from('customers').select('id').eq('phone', digits).limit(1),
      client
        .from('merchants')
        .select('id, status')
        .eq('phone', digits)
        .neq('status', 'rejected')
        .limit(1),
      client
        .from('couriers')
        .select('id, status')
        .eq('phone', digits)
        .neq('status', 'rejected')
        .limit(1),
    ]);

    if (!customersRes.error && Array.isArray(customersRes.data) && customersRes.data.length > 0) {
      const row = customersRes.data[0] as { id?: string };
      return {
        isDuplicate: true,
        existingRole: 'customer',
        existingId: String(row.id ?? ''),
        status: 'active',
        error: DUPLICATE_PHONE_ERROR_MESSAGE,
      };
    }

    if (!merchantsRes.error && Array.isArray(merchantsRes.data) && merchantsRes.data.length > 0) {
      const row = merchantsRes.data[0] as { id?: string; status?: string };
      return {
        isDuplicate: true,
        existingRole: 'merchant',
        existingId: String(row.id ?? ''),
        status: String(row.status ?? 'pending'),
        error: DUPLICATE_PHONE_ERROR_MESSAGE,
      };
    }

    if (!couriersRes.error && Array.isArray(couriersRes.data) && couriersRes.data.length > 0) {
      const row = couriersRes.data[0] as { id?: string; status?: string };
      return {
        isDuplicate: true,
        existingRole: 'courier',
        existingId: String(row.id ?? ''),
        status: String(row.status ?? 'pending'),
        error: DUPLICATE_PHONE_ERROR_MESSAGE,
      };
    }

    return { isDuplicate: false };
  } catch {
    return { isDuplicate: false };
  }
}

/**
 * Removes any stale rejected merchant/courier records matching a phone number
 * from local state when that freed phone number is registered anew.
 */
export function releaseRejectedPhoneAccountsInState(state: AppState, rawPhone: string): AppState {
  const digits = normalizeDigits(rawPhone);
  if (!isValidIraqiMobileDigits(digits)) return state;

  const nextMerchants = state.merchants.filter(
    (m) => !(m.status === 'rejected' && normalizeDigits(m.phone) === digits)
  );
  const nextCouriers = state.couriers.filter(
    (c) => !(getCourierStatus(c) === 'rejected' && normalizeDigits(c.phone) === digits)
  );

  if (
    nextMerchants.length === state.merchants.length &&
    nextCouriers.length === state.couriers.length
  ) {
    return state;
  }

  return {
    ...state,
    merchants: nextMerchants,
    couriers: nextCouriers,
  };
}

/**
 * Cleans up any stale rejected merchant/courier rows for a phone number in Supabase
 * before inserting a fresh registration, guaranteeing the phone is cleanly freed.
 */
export async function deleteRejectedPhoneAccountsInSupabase(
  rawPhone: string,
  customClient?: SupabaseClient | null
): Promise<{ synced: boolean }> {
  const digits = normalizeDigits(rawPhone);
  if (!isValidIraqiMobileDigits(digits)) return { synced: false };

  const client = customClient !== undefined ? customClient : getSupabaseClient();
  if (!client) return { synced: false };

  try {
    await Promise.all([
      client.from('merchants').delete().eq('phone', digits).eq('status', 'rejected'),
      client.from('couriers').delete().eq('phone', digits).eq('status', 'rejected'),
    ]);
    return { synced: true };
  } catch {
    return { synced: false };
  }
}
