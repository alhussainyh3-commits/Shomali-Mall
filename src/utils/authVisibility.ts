import type { UserRole } from '../types/marketplace';

export const MERCHANT_AUTH_STORAGE_KEY = 'shomali_merchant_session_id_v1';
export const COURIER_AUTH_STORAGE_KEY = 'shomali_courier_session_id_v1';
export const ACTIVE_ROLE_STORAGE_KEY = 'shomali_active_role_v1';

export interface AuthSessionSnapshot {
  isCustomerAuthenticated: boolean;
  authenticatedMerchantId?: string | null;
  authenticatedCourierId?: string | null;
}

export function isAnyUserSignedIn(session: AuthSessionSnapshot): boolean {
  return Boolean(
    session.isCustomerAuthenticated ||
      (session.authenticatedMerchantId && session.authenticatedMerchantId.trim()) ||
      (session.authenticatedCourierId && session.authenticatedCourierId.trim())
  );
}

/**
 * Once a user is signed in (as Customer, Merchant, or Courier),
 * all sign-in buttons, role selection login menus, and guest login prompts
 * must stay hidden until the user explicitly logs out.
 */
export function shouldShowSignInMenus(session: AuthSessionSnapshot): boolean {
  return !isAnyUserSignedIn(session);
}

export function loadSavedMerchantAuthId(): string | null {
  try {
    const raw = window.localStorage.getItem(MERCHANT_AUTH_STORAGE_KEY);
    return raw && raw.trim() ? raw.trim() : null;
  } catch {
    return null;
  }
}

export function saveMerchantAuthId(merchantId: string | null): void {
  try {
    if (!merchantId || !merchantId.trim()) {
      window.localStorage.removeItem(MERCHANT_AUTH_STORAGE_KEY);
      return;
    }
    window.localStorage.setItem(MERCHANT_AUTH_STORAGE_KEY, merchantId.trim());
  } catch {
    // Ignore storage errors
  }
}

export function loadSavedCourierAuthId(): string | null {
  try {
    const raw = window.localStorage.getItem(COURIER_AUTH_STORAGE_KEY);
    return raw && raw.trim() ? raw.trim() : null;
  } catch {
    return null;
  }
}

export function saveCourierAuthId(courierId: string | null): void {
  try {
    if (!courierId || !courierId.trim()) {
      window.localStorage.removeItem(COURIER_AUTH_STORAGE_KEY);
      return;
    }
    window.localStorage.setItem(COURIER_AUTH_STORAGE_KEY, courierId.trim());
  } catch {
    // Ignore storage errors
  }
}

export function loadSavedActiveRole(): Exclude<UserRole, 'start' | 'admin'> | null {
  try {
    const raw = window.localStorage.getItem(ACTIVE_ROLE_STORAGE_KEY);
    if (raw === 'customer' || raw === 'merchant' || raw === 'courier') {
      return raw;
    }
    return null;
  } catch {
    return null;
  }
}

export function saveActiveRole(role: UserRole | null): void {
  try {
    if (role === 'customer' || role === 'merchant' || role === 'courier') {
      window.localStorage.setItem(ACTIVE_ROLE_STORAGE_KEY, role);
      return;
    }
    window.localStorage.removeItem(ACTIVE_ROLE_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function resolveInitialActiveRole(options: {
  savedRole: Exclude<UserRole, 'start' | 'admin'> | null;
  hasApprovedMerchant: boolean;
  hasApprovedCourier: boolean;
}): UserRole {
  if (options.savedRole === 'merchant' && options.hasApprovedMerchant) {
    return 'merchant';
  }
  if (options.savedRole === 'courier' && options.hasApprovedCourier) {
    return 'courier';
  }
  return 'customer';
}

export type AccountIconTarget =
  | 'merchant_dashboard'
  | 'courier_dashboard'
  | 'customer_account';

/**
 * Determines which dashboard opens directly when tapping the "حسابي" icon:
 * - Signed-in Merchant -> opens Merchant dashboard directly
 * - Signed-in Courier  -> opens Courier dashboard directly
 * - Signed-in Customer or Guest -> opens Customer account dashboard / sign-in
 */
export function resolveAccountIconTarget(
  session: AuthSessionSnapshot
): AccountIconTarget {
  if (session.isCustomerAuthenticated) {
    return 'customer_account';
  }
  if (session.authenticatedMerchantId && session.authenticatedMerchantId.trim()) {
    return 'merchant_dashboard';
  }
  if (session.authenticatedCourierId && session.authenticatedCourierId.trim()) {
    return 'courier_dashboard';
  }
  return 'customer_account';
}

/**
 * The notifications bell in the customer app header is shown ONLY on the
 * "السوق" (market) tab when a customer is signed in.
 * It must never appear on the "حسابي" (account) tab or for unauthenticated guests.
 */
export function shouldShowCustomerHeaderNotificationsBell(options: {
  activeTab: 'market' | 'reels' | 'cart' | 'account';
  isCustomerAuthenticated: boolean;
}): boolean {
  return Boolean(options.isCustomerAuthenticated) && options.activeTab === 'market';
}

