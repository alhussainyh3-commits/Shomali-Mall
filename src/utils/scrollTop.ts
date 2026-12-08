import type { UserRole } from '../types/marketplace';

export interface ActivePortalScreenKeyParams {
  role: UserRole;
  isAdminAuthenticated: boolean;
  adminIdentifier?: string | null;
  approvedMerchantId?: string | null;
  approvedCourierId?: string | null;
  authCustomerPhone?: string | null;
  authPromptRole?: Exclude<UserRole, 'start' | 'admin'> | null;
  pendingApplicantRole?: 'merchant' | 'courier' | null;
  pendingApplicantAccountId?: string | null;
}

/**
 * Produces a deterministic screen key representing the active user portal or
 * authentication screen. Whenever this key changes (for example after logging
 * into a Customer, Merchant, Courier, or Admin account, entering an approved
 * portal, switching roles, or signing out), the viewport must reset cleanly
 * to the very top of the new interface.
 */
export function resolveActivePortalScreenKey(
  params: ActivePortalScreenKeyParams
): string {
  const {
    role,
    isAdminAuthenticated,
    adminIdentifier,
    approvedMerchantId,
    approvedCourierId,
    authCustomerPhone,
    authPromptRole,
    pendingApplicantRole,
    pendingApplicantAccountId,
  } = params;

  if (role === 'admin' && isAdminAuthenticated) {
    return `admin:${adminIdentifier?.trim() || 'root'}`;
  }

  if (role === 'merchant') {
    if (approvedMerchantId) {
      return `merchant:${approvedMerchantId}`;
    }
    const pendingKey =
      pendingApplicantRole === 'merchant' && pendingApplicantAccountId
        ? `pending:${pendingApplicantAccountId}`
        : 'login';
    return `merchant-auth:${pendingKey}`;
  }

  if (role === 'courier') {
    if (approvedCourierId) {
      return `courier:${approvedCourierId}`;
    }
    const pendingKey =
      pendingApplicantRole === 'courier' && pendingApplicantAccountId
        ? `pending:${pendingApplicantAccountId}`
        : 'login';
    return `courier-auth:${pendingKey}`;
  }

  if (authPromptRole) {
    const pendingKey =
      (authPromptRole === 'merchant' || authPromptRole === 'courier') &&
      pendingApplicantRole === authPromptRole &&
      pendingApplicantAccountId
        ? `pending:${pendingApplicantAccountId}`
        : 'login';
    return `auth-prompt:${authPromptRole}:${pendingKey}`;
  }

  const normalizedPhone = authCustomerPhone?.trim();
  if (normalizedPhone) {
    return `customer:${normalizedPhone}`;
  }
  if (approvedMerchantId) {
    return `customer:merchant:${approvedMerchantId}`;
  }
  if (approvedCourierId) {
    return `customer:courier:${approvedCourierId}`;
  }
  return 'customer:guest';
}

export interface ScrollViewportToTopOptions {
  /**
   * Blur any currently focused form field (`INPUT`, `TEXTAREA`, `SELECT`) so
   * mobile browsers and embedded WebViews do not scroll the page back down
   * while dismissing the virtual keyboard. Defaults to `true`.
   */
  blurActiveInput?: boolean;
}

function applyScrollTopNow(): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return;
  }

  try {
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' as ScrollBehavior });
  } catch {
    window.scrollTo(0, 0);
  }

  if (document.documentElement) {
    document.documentElement.scrollTop = 0;
  }
  if (document.body) {
    document.body.scrollTop = 0;
  }
  if (document.scrollingElement) {
    document.scrollingElement.scrollTop = 0;
  }
}

/**
 * Resets the browser viewport scroll position cleanly to the very top (y = 0).
 * Re-applies on the next two animation frames and after a short timeout so
 * mobile virtual-keyboard dismissal or deferred layout paints cannot leave the
 * newly opened account screen scrolled partway down.
 *
 * Returns a cleanup callback suitable for direct return from React
 * `useLayoutEffect` / `useEffect`.
 */
export function scrollViewportToTop(
  options: ScrollViewportToTopOptions = {}
): () => void {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return () => {};
  }

  const { blurActiveInput = true } = options;

  if (blurActiveInput && document.activeElement instanceof HTMLElement) {
    const tag = document.activeElement.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') {
      document.activeElement.blur();
    }
  }

  applyScrollTopNow();

  let raf1: number | null = null;
  let raf2: number | null = null;
  let timerId: number | null = null;

  if (typeof window.requestAnimationFrame === 'function') {
    raf1 = window.requestAnimationFrame(() => {
      applyScrollTopNow();
      raf2 = window.requestAnimationFrame(() => {
        applyScrollTopNow();
      });
    });
  }

  timerId = window.setTimeout(() => {
    applyScrollTopNow();
  }, 120);

  return () => {
    if (raf1 !== null && typeof window.cancelAnimationFrame === 'function') {
      window.cancelAnimationFrame(raf1);
    }
    if (raf2 !== null && typeof window.cancelAnimationFrame === 'function') {
      window.cancelAnimationFrame(raf2);
    }
    if (timerId !== null) {
      window.clearTimeout(timerId);
    }
  };
}
