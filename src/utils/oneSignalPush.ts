import type { CustomerProfile, UserRole } from '../types/marketplace';
import { normalizeDigits } from './cards';

export type PushPermissionState = 'granted' | 'denied' | 'default' | 'unsupported';
export type NotificationDeliveryMode =
  | 'web_push'
  | 'ios_home_screen_fallback'
  | 'in_app_fallback';

export interface OneSignalSDKInstance {
  init: (options: Record<string, unknown>) => Promise<void> | void;
  login: (externalId: string) => Promise<void> | void;
  logout: () => Promise<void> | void;
  Notifications?: {
    permission?: boolean;
    permissionNative?: NotificationPermission;
    requestPermission?: () => Promise<void>;
    addEventListener?: (event: string, listener: (granted: boolean) => void) => void;
    removeEventListener?: (event: string, listener: (granted: boolean) => void) => void;
  };
  User?: {
    PushSubscription?: {
      optedIn?: boolean;
      optIn?: () => Promise<void> | void;
    };
    addTags?: (tags: Record<string, string>) => Promise<void> | void;
  };
}

type OneSignalDeferredTask = (oneSignal: OneSignalSDKInstance) => void | Promise<void>;

declare global {
  interface Window {
    OneSignalDeferred?: OneSignalDeferredTask[];
    OneSignal?: OneSignalSDKInstance;
    __SHOMALI_ONESIGNAL_INIT_QUEUED__?: boolean;
  }
}

export const DEFAULT_ONESIGNAL_APP_ID = 'dfb56285-bec6-455f-b74f-9593ca1fd188';
export const ONESIGNAL_ALLOWED_ORIGIN = 'https://shomali-mall-1.ai.studio';
export const ONESIGNAL_DEFAULT_CITY = 'الشوملي';
export const PUSH_PERMISSION_CHANGE_EVENT = 'shomali-push-permission-change';

const ONESIGNAL_PLACEHOLDER_VALUES = new Set([
  '',
  'MY_ONESIGNAL_APP_ID',
  'YOUR_ONESIGNAL_APP_ID',
]);

let oneSignalInitAttempted = false;
let oneSignalInitialized = false;
let lastLoggedInExternalId: string | null = null;
let lastAppliedTags: Record<string, string> | null = null;
let cachedOneSignalInstance: OneSignalSDKInstance | null = null;

export function getConfiguredOneSignalAppId(
  overrideAppId?: string | null
): string | null {
  if (overrideAppId !== undefined) {
    const trimmedOverride = String(overrideAppId ?? '').trim();
    if (!trimmedOverride || ONESIGNAL_PLACEHOLDER_VALUES.has(trimmedOverride)) {
      return null;
    }
    return trimmedOverride;
  }

  const envValue =
    typeof import.meta !== 'undefined'
      ? (import.meta as unknown as { env?: Record<string, string | undefined> }).env
          ?.VITE_ONESIGNAL_APP_ID
      : undefined;
  const trimmedEnv = String(envValue ?? '').trim();
  if (trimmedEnv && !ONESIGNAL_PLACEHOLDER_VALUES.has(trimmedEnv)) {
    return trimmedEnv;
  }
  return DEFAULT_ONESIGNAL_APP_ID;
}

export function isOneSignalOriginSupported(
  appId?: string | null,
  originOverride?: string
): boolean {
  const resolvedAppId = appId === undefined ? getConfiguredOneSignalAppId() : appId;
  if (!resolvedAppId) return false;

  const rawOrigin =
    originOverride !== undefined
      ? originOverride.trim()
      : typeof window !== 'undefined' && window.location?.origin
        ? window.location.origin
        : null;

  // In non-browser / mocked test environments without window.location, allow execution
  if (rawOrigin === null) {
    return true;
  }

  if (!rawOrigin || rawOrigin === 'null') {
    return false;
  }

  const normalizedOrigin = rawOrigin.replace(/\/+$/, '').toLowerCase();

  // The configured production App ID is locked in OneSignal to ONESIGNAL_ALLOWED_ORIGIN
  if (resolvedAppId === DEFAULT_ONESIGNAL_APP_ID) {
    return normalizedOrigin === ONESIGNAL_ALLOWED_ORIGIN;
  }

  try {
    const parsed = new URL(normalizedOrigin);
    const hostname = parsed.hostname.toLowerCase();
    if (
      hostname === 'localhost' ||
      hostname === '127.0.0.1' ||
      hostname === '0.0.0.0' ||
      hostname.endsWith('.local') ||
      hostname.endsWith('.run.app')
    ) {
      return false;
    }
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function buildOneSignalRoleTags(
  tags?: Record<string, string>
): Record<string, string> {
  const merged: Record<string, string> = {};
  if (tags) {
    for (const [key, value] of Object.entries(tags)) {
      const cleanVal = String(value ?? '').trim();
      if (key.trim() && cleanVal) {
        merged[key.trim()] = cleanVal;
      }
    }
  }
  if (!merged.city) {
    merged.city = ONESIGNAL_DEFAULT_CITY;
  }
  return merged;
}

function getOneSignalDeferredQueue(): OneSignalDeferredTask[] | null {
  if (typeof window === 'undefined') return null;
  window.OneSignalDeferred = window.OneSignalDeferred || [];
  return window.OneSignalDeferred;
}

function broadcastPermissionChange(nextState: PushPermissionState): void {
  if (typeof window === 'undefined') return;
  try {
    window.dispatchEvent(
      new CustomEvent<PushPermissionState>(PUSH_PERMISSION_CHANGE_EVENT, {
        detail: nextState,
      })
    );
  } catch {
    // Ignore CustomEvent dispatch errors in restricted environments
  }
}

export function isIosNonStandaloneBrowser(
  userAgent?: string,
  isStandalone?: boolean
): boolean {
  if (typeof window === 'undefined' && userAgent === undefined) return false;
  const ua =
    userAgent ??
    (typeof navigator !== 'undefined' ? navigator.userAgent || '' : '');
  const isIosDevice =
    /iPad|iPhone|iPod/i.test(ua) ||
    (typeof navigator !== 'undefined' &&
      navigator.platform === 'MacIntel' &&
      navigator.maxTouchPoints > 1);
  if (!isIosDevice) return false;

  if (isStandalone !== undefined) {
    return !isStandalone;
  }

  const navStandalone =
    typeof navigator !== 'undefined' &&
    Boolean((navigator as Navigator & { standalone?: boolean }).standalone);
  const mediaStandalone =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(display-mode: standalone)').matches;

  return !(navStandalone || mediaStandalone);
}

export function getNotificationDeliveryMode(
  permission: PushPermissionState = getEffectivePushPermissionState()
): NotificationDeliveryMode {
  if (isIosNonStandaloneBrowser()) {
    return 'ios_home_screen_fallback';
  }
  if (permission === 'granted') {
    return 'web_push';
  }
  return 'in_app_fallback';
}

/**
 * Resolves the canonical Supabase/database user ID for the currently signed-in account
 * to bind with OneSignal.login(userId).
 */
export function resolveAuthenticatedUserId(params: {
  role: UserRole;
  authCustomerPhone: string | null;
  customers: Pick<CustomerProfile, 'id' | 'phone'>[];
  approvedMerchantId?: string | null;
  approvedCourierId?: string | null;
}): { userId: string; userRole: 'merchant' | 'courier' | 'customer' } | null {
  const { role, authCustomerPhone, customers, approvedMerchantId, approvedCourierId } = params;

  if (role === 'merchant' && approvedMerchantId) {
    return { userId: approvedMerchantId, userRole: 'merchant' };
  }
  if (role === 'courier' && approvedCourierId) {
    return { userId: approvedCourierId, userRole: 'courier' };
  }

  if (authCustomerPhone) {
    const digits = normalizeDigits(authCustomerPhone);
    if (digits) {
      const matched = customers.find((c) => normalizeDigits(c.phone) === digits);
      return {
        userId: matched?.id || `customer:${digits}`,
        userRole: 'customer',
      };
    }
  }

  if (approvedMerchantId) {
    return { userId: approvedMerchantId, userRole: 'merchant' };
  }
  if (approvedCourierId) {
    return { userId: approvedCourierId, userRole: 'courier' };
  }

  return null;
}

export function initOneSignal(overrideAppId?: string | null): boolean {
  if (typeof window === 'undefined') return false;
  if (oneSignalInitAttempted) return oneSignalInitialized || Boolean(window.__SHOMALI_ONESIGNAL_INIT_QUEUED__);

  const appId = getConfiguredOneSignalAppId(overrideAppId);
  if (!appId || !isOneSignalOriginSupported(appId)) {
    return false;
  }

  const queue = getOneSignalDeferredQueue();
  if (!queue) return false;

  oneSignalInitAttempted = true;
  const alreadyQueuedInHtml = Boolean(
    window.__SHOMALI_ONESIGNAL_INIT_QUEUED__ && overrideAppId === undefined
  );

  queue.push(async (OneSignal) => {
    try {
      cachedOneSignalInstance = OneSignal;
      if (!alreadyQueuedInHtml) {
        await OneSignal.init({
          appId,
          serviceWorkerPath: '/OneSignalSDKWorker.js',
          serviceWorkerUpdaterPath: '/OneSignalSDKUpdaterWorker.js',
          serviceWorkerParam: { scope: '/' },
          allowLocalhostAsSecureOrigin: true,
          notifyButton: { enable: false },
        });
      }
      oneSignalInitialized = true;

      OneSignal.Notifications?.addEventListener?.('permissionChange', (granted) => {
        broadcastPermissionChange(granted ? 'granted' : getEffectivePushPermissionState());
      });

      if (lastLoggedInExternalId) {
        await OneSignal.login(lastLoggedInExternalId);
        if (lastAppliedTags && Object.keys(lastAppliedTags).length > 0) {
          await OneSignal.User?.addTags?.(lastAppliedTags);
        }
      }
      broadcastPermissionChange(getEffectivePushPermissionState());
    } catch {
      // OneSignal initialization failed (e.g. offline, blocked CDN, or domain mismatch)
    }
  });

  return true;
}

export function loginOneSignalUser(
  userId: string,
  tags?: Record<string, string>,
  overrideAppId?: string | null
): boolean {
  const cleanUserId = userId.trim();
  if (!cleanUserId) return false;

  const appId = getConfiguredOneSignalAppId(overrideAppId);
  const mergedTags = buildOneSignalRoleTags(tags);
  const tagsSignature = JSON.stringify(mergedTags);
  const prevTagsSignature = lastAppliedTags ? JSON.stringify(lastAppliedTags) : '';

  if (lastLoggedInExternalId === cleanUserId && prevTagsSignature === tagsSignature) {
    return Boolean(appId);
  }
  lastLoggedInExternalId = cleanUserId;
  lastAppliedTags = mergedTags;

  if (!appId || typeof window === 'undefined' || !isOneSignalOriginSupported(appId)) {
    return false;
  }

  initOneSignal(overrideAppId);
  const queue = getOneSignalDeferredQueue();
  if (!queue) return false;

  queue.push(async (OneSignal) => {
    try {
      cachedOneSignalInstance = OneSignal;
      await OneSignal.login(cleanUserId);
      await OneSignal.User?.addTags?.(mergedTags);
    } catch {
      // Gracefully ignore SDK errors if offline or unconfigured
    }
  });

  return true;
}

export function logoutOneSignalUser(overrideAppId?: string | null): boolean {
  lastLoggedInExternalId = null;
  lastAppliedTags = null;

  const appId = getConfiguredOneSignalAppId(overrideAppId);
  if (!appId || typeof window === 'undefined' || !isOneSignalOriginSupported(appId)) {
    return false;
  }

  const queue = getOneSignalDeferredQueue();
  if (!queue) return false;

  queue.push(async (OneSignal) => {
    try {
      cachedOneSignalInstance = OneSignal;
      await OneSignal.logout();
    } catch {
      // Gracefully ignore SDK logout errors
    }
  });

  return true;
}

export function getEffectivePushPermissionState(): PushPermissionState {
  if (typeof window === 'undefined') return 'unsupported';

  const sdk = isOneSignalOriginSupported() ? (cachedOneSignalInstance ?? window.OneSignal) : undefined;
  if (sdk?.Notifications) {
    if (sdk.Notifications.permission === true || sdk.User?.PushSubscription?.optedIn === true) {
      return 'granted';
    }
    if (sdk.Notifications.permissionNative === 'granted') {
      return 'granted';
    }
    if (sdk.Notifications.permissionNative === 'denied') {
      return 'denied';
    }
  }

  if (!('Notification' in window)) {
    return 'unsupported';
  }
  return window.Notification.permission;
}

export function shouldShowEnableNotificationsButton(state: PushPermissionState): boolean {
  return state !== 'granted' && state !== 'unsupported';
}

export async function requestPhoneNotificationsPermission(
  activeUserId?: string | null,
  overrideAppId?: string | null,
  tags?: Record<string, string>
): Promise<PushPermissionState> {
  if (typeof window === 'undefined') return 'unsupported';

  const appId = getConfiguredOneSignalAppId(overrideAppId);
  const originSupported = Boolean(appId && isOneSignalOriginSupported(appId));
  const sdk = originSupported ? (cachedOneSignalInstance ?? window.OneSignal) : undefined;
  const mergedTags = tags ? buildOneSignalRoleTags(tags) : lastAppliedTags ?? buildOneSignalRoleTags();

  if (originSupported && sdk?.Notifications?.requestPermission) {
    try {
      await sdk.Notifications.requestPermission();
      await sdk.User?.PushSubscription?.optIn?.();
      if (activeUserId && activeUserId.trim()) {
        await sdk.login(activeUserId.trim());
      }
      await sdk.User?.addTags?.(mergedTags);
      const next = getEffectivePushPermissionState();
      broadcastPermissionChange(next);
      return next;
    } catch {
      // Fallback to native browser Notification permission prompt below
    }
  }

  if (!('Notification' in window)) {
    broadcastPermissionChange('unsupported');
    return 'unsupported';
  }

  try {
    const result = await window.Notification.requestPermission();
    const nextState: PushPermissionState =
      result === 'granted' ? 'granted' : result === 'denied' ? 'denied' : 'default';

    if (nextState === 'granted' && activeUserId && activeUserId.trim()) {
      loginOneSignalUser(activeUserId.trim(), mergedTags, overrideAppId);
    }

    broadcastPermissionChange(nextState);
    return nextState;
  } catch {
    broadcastPermissionChange('denied');
    return 'denied';
  }
}

export function subscribePushPermissionChanges(
  listener: (state: PushPermissionState) => void
): () => void {
  if (typeof window === 'undefined') return () => {};

  const handleCustom = (event: Event) => {
    const custom = event as CustomEvent<PushPermissionState>;
    listener(custom.detail ?? getEffectivePushPermissionState());
  };

  const handleVisibility = () => {
    listener(getEffectivePushPermissionState());
  };

  window.addEventListener(PUSH_PERMISSION_CHANGE_EVENT, handleCustom);
  window.addEventListener('focus', handleVisibility);
  document.addEventListener('visibilitychange', handleVisibility);

  let permissionStatus: PermissionStatus | null = null;
  let cancelled = false;

  if (typeof navigator !== 'undefined' && navigator.permissions?.query) {
    navigator.permissions
      .query({ name: 'notifications' as PermissionName })
      .then((status) => {
        if (cancelled) return;
        permissionStatus = status;
        status.onchange = () => {
          listener(getEffectivePushPermissionState());
        };
      })
      .catch(() => {
        // Ignore Permissions API unsupported errors
      });
  }

  return () => {
    cancelled = true;
    window.removeEventListener(PUSH_PERMISSION_CHANGE_EVENT, handleCustom);
    window.removeEventListener('focus', handleVisibility);
    document.removeEventListener('visibilitychange', handleVisibility);
    if (permissionStatus) {
      permissionStatus.onchange = null;
    }
  };
}

export function getLastLoggedInOneSignalUserId(): string | null {
  return lastLoggedInExternalId;
}

export function getLastAppliedOneSignalTags(): Record<string, string> | null {
  return lastAppliedTags ? { ...lastAppliedTags } : null;
}

export function resetOneSignalTestState(): void {
  oneSignalInitAttempted = false;
  oneSignalInitialized = false;
  lastLoggedInExternalId = null;
  lastAppliedTags = null;
  cachedOneSignalInstance = null;
}
