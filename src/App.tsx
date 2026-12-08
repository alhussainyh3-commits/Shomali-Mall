/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, X } from 'lucide-react';
import type {
  AdminSettings,
  AppState,
  CartItem,
  CategoryId,
  Courier,
  CourierStatus,
  CustomerProfile,
  CustomerTab,
  GeoCoordinates,
  Merchant,
  MerchantBillingPlanType,
  MerchantStatus,
  Order,
  OrderTrackingStep,
  PaymentMethod,
  Product,
  PushNotificationEntry,
  SettlementCycle,
  StoreWorkingHours,
  UserRole,
  WithdrawalPayoutMethod,
} from './types/marketplace';
import { createEmptyAppState, IMAGES } from './data/seedData';
import {
  DEFAULT_WORKING_HOURS,
  applyOrderDeliverySettlement,
  canPlaceOrder,
  generateUniqueOrderId,
  getTodayDateKey,
} from './utils/marketplace';
import {
  activateOrRenewMerchantSubscription,
  calculateMerchantProductCommission,
  switchMerchantBillingPlan,
} from './utils/merchantBillingPlan';
import {
  evaluateOrderDeliveryQuote,
  getCourierSettlementBlockStatus,
} from './utils/deliveryPricing';
import { purgeLegacyPricingLocalStorageCache } from './utils/adminDashboard';
import { addProductReviewToState } from './utils/productReviews';
import {
  cancelCourierOrderInState,
  cancelCustomerOrderInState,
} from './utils/orderCancellation';
import { resolveSupportAudienceForContext } from './utils/supportContact';
import { toggleProductLikeInState } from './utils/instagramFeed';
import { SupportWhatsAppFooterLinks } from './components/SupportWhatsAppCard';
import { normalizeDigits } from './utils/cards';
import { parseClothingSubCategory } from './utils/clothingSubCategories';
import {
  formatFullCustomerAddress,
  loadSavedCustomerAuthPhone,
  saveCustomerAuthPhone,
} from './utils/customerAuth';
import {
  COURIER_PENDING_REVIEW_MESSAGE,
  getCourierStatus,
} from './utils/courierAuth';
import {
  MERCHANT_PENDING_REVIEW_MESSAGE,
  buildDefaultStoreLogoDataUrl,
  isDuplicateStoreName,
} from './utils/merchantAuth';
import {
  DUPLICATE_PHONE_ERROR_MESSAGE,
  checkPhoneDuplicateInState,
  deleteRejectedPhoneAccountsInSupabase,
  releaseRejectedPhoneAccountsInState,
} from './utils/phoneUniqueness';
import {
  COURIER_SETTLEMENT_CYCLE,
  SETTLEMENT_CYCLE_LABELS,
  normalizeSettlementCycle,
  settleCourierAccountInState,
  settleMerchantAccountInState,
  updateMerchantSettlementCycleInState,
} from './utils/settlement';
import {
  WITHDRAWAL_METHOD_LABELS,
  computeCourierCashAccountsSummary,
  createCourierWithdrawalRequestInState,
  processCourierWithdrawalRequestInState,
} from './utils/courierWallet';
import {
  authenticateCourierWithCode,
  authenticateCustomerWithCode,
  authenticateMerchantWithCode,
  normalizeAccessCode,
} from './utils/accountCode';
import {
  generateUniqueMerchantAccessCode,
  updateMerchantAccessCodeInState,
  updateMerchantAccessCodeInSupabase,
  validateAdminMerchantAccessCode,
} from './utils/merchantCredentials';
import {
  resolveActivePortalScreenKey,
  scrollViewportToTop,
} from './utils/scrollTop';
import {
  clearAdminSession,
  createAdminSessionRecord,
  isAdminSessionValid,
  loadSavedAdminSession,
  resolveAdminCredentials,
  saveAdminSession,
  type AdminSessionRecord,
} from './utils/adminAuth';
import {
  appendPushNotifications,
  buildOrderStatusSnapshot,
  createPushNotificationEntry,
  dispatchBrowserPushNotification,
  filterNotificationsForAudience,
  getBrowserPushPermissionStatus,
  loadStoredPushNotifications,
  markNotificationAsRead,
  saveLastSeenOrderStatuses,
  saveStoredPushNotifications,
  type OrderNotificationEvent,
} from './utils/orderNotifications';
import {
  ONESIGNAL_DEFAULT_CITY,
  getEffectivePushPermissionState,
  initOneSignal,
  loginOneSignalUser,
  logoutOneSignalUser,
  resolveAuthenticatedUserId,
} from './utils/oneSignalPush';
import {
  buildOrderNotificationRows,
  convertNotificationRowsToInAppEntries,
  insertSupabaseNotifications,
  type OrderLifecycleNotificationTrigger,
} from './utils/supabaseNotifications';
import {
  THEME_STORAGE_KEY,
  getThemeMetaColor,
  resolveInitialTheme,
  toggleThemeMode,
  type ThemeMode,
} from './utils/theme';
import { PhoneAuthScreen } from './components/PhoneAuthScreen';
import { CustomerView } from './components/CustomerView';
import { MerchantView } from './components/MerchantView';
import { CourierView } from './components/CourierView';
import { AdminDashboard } from './components/AdminDashboard';
import { OrderStatusToast } from './components/OrderStatusToast';
import { PushNotificationsCenter } from './components/PushNotificationsCenter';
import { PrivacyPolicyPage } from './components/PrivacyPolicyPage';
import { PRIVACY_POLICY_TITLE } from './utils/privacyPolicy';
import {
  approvePrescriptionQuoteInState,
  createPrescriptionOrderInState,
  preparePrescriptionOrderInState,
  rejectPrescriptionByPharmacyInState,
  rejectPrescriptionQuoteInState,
} from './utils/prescriptionOrder';
import type { PrescriptionDraftPayload } from './components/PrescriptionOrderModal';
import {
  createGroceryListOrderInState,
  createMarketListOrderInState,
  isSupermarketMerchant,
} from './utils/groceryListOrder';
import type { GroceryListDraftPayload } from './components/GroceryListOrderModal';
import {
  buildExternalDeliveryOrder,
  type ExternalDeliveryOrderInput,
} from './utils/externalDelivery';
import {
  isAnyUserSignedIn,
  loadSavedActiveRole,
  loadSavedCourierAuthId,
  loadSavedMerchantAuthId,
  resolveInitialActiveRole,
  saveActiveRole,
  saveCourierAuthId,
  saveMerchantAuthId,
} from './utils/authVisibility';
import {
  createProductReelInState,
  deleteProductReelInState,
  toggleReelLikeInState,
  updateProductReelInState,
} from './utils/reels';
import {
  deleteReelVideoFile,
  getOrCreateReelGuestUserId,
} from './utils/reelsStorage';
import {
  DELETED_ACCOUNTS_REGISTRY_KEY,
  deleteCourierAccountInState,
  deleteCourierInSupabase,
  deleteMerchantAccountInState,
  deleteMerchantInSupabase,
  detectDeletedSessionLogout,
  loadDeletedAccountMarkers,
  recordDeletedAccountMarker,
} from './utils/accountDeletion';
import {
  approveCourierApplicationInState,
  approveMerchantApplicationInState,
  broadcastOnboardingEvent,
  buildAutoApprovedMerchantAdminNotificationRow,
  buildNewApplicationAdminNotificationRow,
  loadPendingApplicantSession,
  rejectCourierApplicationInState,
  rejectMerchantApplicationInState,
  resolveNewMerchantOnboardingOutcome,
  savePendingApplicantSession,
  syncOnboardingDecisionInSupabase,
  type PendingApplicantSession,
} from './utils/onboardingReview';
import {
  authenticateCourierInSupabase,
  authenticateCustomerInSupabase,
  authenticateMerchantInSupabase,
  claimOrderConditionallyInSupabase,
  deleteProductInSupabase,
  deleteProductReelInSupabase,
  fetchAdminNotificationsFromSupabase,
  fetchAutoApproveMerchantsFromSupabase,
  fetchFullAppStateFromSupabase,
  formatSupabaseOperationError,
  insertProductReviewInSupabase,
  insertSettlementRecordInSupabase,
  isSupabaseProductionReady,
  mapSupabaseOrderRow,
  mapSupabaseProductRow,
  mapSupabaseReelRow,
  mapSupabaseSettingsRow,
  mapSupabaseSettlementRow,
  mapSupabaseWithdrawalRow,
  mergeRealtimeCourierEvent,
  mergeRealtimeCustomerEvent,
  mergeRealtimeMerchantEvent,
  rejectOrderOfferInSupabase,
  subscribeToMarketplaceRealtime,
  syncProductLikeInSupabase,
  syncReelLikeInSupabase,
  updateCourierFieldsInSupabase,
  updateMerchantFieldsInSupabase,
  updateOrderFieldsInSupabase,
  uploadMediaToSupabaseStorage,
  upsertAppSettingsInSupabase,
  upsertCourierInSupabase,
  upsertCourierWithdrawalInSupabase,
  upsertCustomerInSupabase,
  upsertMerchantInSupabase,
  upsertOrderInSupabase,
  upsertProductInSupabase,
  insertProductReelInSupabase,
  upsertProductReelInSupabase,
} from './utils/supabaseDatabase';
import {
  ORDER_ALREADY_CLAIMED_MESSAGE,
  buildNextRejectedOrderDispatchState,
} from './utils/courierDispatch';
import { ApplicantReviewStatusScreen } from './components/ApplicantReviewStatusScreen';
import { TermsAndConditionsPage } from './components/TermsAndConditionsPage';
import { TERMS_AND_CONDITIONS_TITLE } from './utils/termsAndConditions';
import { parseDeepLinkTarget, type DeepLinkTarget } from './utils/shareLinks';
import { migrateUserLikes, sanitizeCustomerBio } from './utils/customerAccount';

function loadInitialTheme(): ThemeMode {
  try {
    const stored = window.localStorage.getItem(THEME_STORAGE_KEY);
    return resolveInitialTheme(stored, false);
  } catch {
    return 'light';
  }
}

export default function App() {
  const [state, setState] = useState<AppState>(() => createEmptyAppState());
  const [isHydratedFromSupabase, setIsHydratedFromSupabase] = useState(false);
  const [isSyncingFromSupabase, setIsSyncingFromSupabase] = useState(false);
  const [supabaseSyncErrors, setSupabaseSyncErrors] = useState<string[]>([]);
  const [realtimeDegraded, setRealtimeDegraded] = useState(false);
  const hadRealtimeDisconnectRef = useRef(false);
  const syncVersionRef = useRef(0);
  const activeAdminWritesRef = useRef(0);
  const [theme, setTheme] = useState<ThemeMode>(() => loadInitialTheme());

  // Per-role authentication state (verified against real Supabase accounts on hydration)
  const [authCustomerPhone, setAuthCustomerPhone] = useState<string | null>(() =>
    loadSavedCustomerAuthPhone()
  );
  const [authMerchantId, setAuthMerchantId] = useState<string | null>(() =>
    loadSavedMerchantAuthId()
  );
  const [authCourierId, setAuthCourierId] = useState<string | null>(() =>
    loadSavedCourierAuthId()
  );
  const [adminSession, setAdminSession] = useState<AdminSessionRecord | null>(() =>
    loadSavedAdminSession(resolveAdminCredentials(createEmptyAppState().settings))
  );
  const [role, setRole] = useState<UserRole>('customer');
  const [cart, setCart] = useState<CartItem[]>([]);
  const [activeTrackingOrderId, setActiveTrackingOrderId] = useState<string | null>(null);
  const [authPromptRole, setAuthPromptRole] = useState<'customer' | 'merchant' | 'courier' | null>(null);
  const [pendingCheckoutAfterAuth, setPendingCheckoutAfterAuth] = useState(false);
  const [pendingPrescriptionDraft, setPendingPrescriptionDraft] =
    useState<PrescriptionDraftPayload | null>(null);
  const [pendingGroceryListDraft, setPendingGroceryListDraft] =
    useState<GroceryListDraftPayload | null>(null);
  const [requestedMarketTab, setRequestedMarketTab] = useState<{
    tab: CustomerTab;
    nonce: number;
    promptMessage?: string;
    showRoleOptions?: boolean;
  } | null>(null);
  const [customerActiveTab, setCustomerActiveTab] = useState<CustomerTab>('market');
  const [livePushToasts, setLivePushToasts] = useState<PushNotificationEntry[]>([]);
  const [pendingCustomerToasts, setPendingCustomerToasts] = useState<PushNotificationEntry[]>([]);
  const [inAppNotifications, setInAppNotifications] = useState<PushNotificationEntry[]>(() =>
    loadStoredPushNotifications()
  );
  const [isOrdersDrawerOpen, setIsOrdersDrawerOpen] = useState(false);
  const [showPrivacyPolicy, setShowPrivacyPolicy] = useState(false);
  const [showTermsAndConditions, setShowTermsAndConditions] = useState(false);
  const [pendingDeepLink, setPendingDeepLink] = useState<DeepLinkTarget | null>(() =>
    typeof window !== 'undefined' ? parseDeepLinkTarget(window.location.search) : null
  );
  const [deletedAccountNotice, setDeletedAccountNotice] = useState<string | null>(null);
  const [pendingApplicantSession, setPendingApplicantSession] =
    useState<PendingApplicantSession | null>(() => loadPendingApplicantSession());

  const updatePendingApplicantSession = useCallback(
    (next: PendingApplicantSession | null) => {
      savePendingApplicantSession(next);
      setPendingApplicantSession(next);
    },
    []
  );

  const roleRef = useRef<UserRole>(role);
  roleRef.current = role;
  const authMerchantIdRef = useRef<string | null>(authMerchantId);
  authMerchantIdRef.current = authMerchantId;
  const authCourierIdRef = useRef<string | null>(authCourierId);
  authCourierIdRef.current = authCourierId;
  const lastSeenStatusesRef = useRef<Record<string, OrderTrackingStep>>(
    buildOrderStatusSnapshot(state.orders)
  );

  useEffect(() => {
    saveStoredPushNotifications(inAppNotifications);
  }, [inAppNotifications]);

  const handleMarkNotificationRead = useCallback((notificationId: string) => {
    setInAppNotifications((prev) => markNotificationAsRead(prev, notificationId));
  }, []);

  const handleMarkAllNotificationsReadForAudience = useCallback(
    (audienceRole: 'customer' | 'merchant' | 'courier' | 'admin', userId?: string | null) => {
      const cleanUserId = userId?.trim() || null;
      setInAppNotifications((prev) =>
        prev.map((item) => {
          const itemRole = item.recipientRole ?? 'customer';
          if (itemRole !== audienceRole) return item;
          if (cleanUserId && item.recipientUserId && item.recipientUserId !== cleanUserId) {
            return item;
          }
          return item.isRead ? item : { ...item, isRead: true };
        })
      );
    },
    []
  );

  const emitPushForOrder = useCallback(
    (
      order: Pick<Order, 'id' | 'merchantName' | 'status'> & {
        orderType?: Order['orderType'];
        total?: number;
      },
      prevStatus: OrderTrackingStep,
      event: OrderNotificationEvent = 'status_change'
    ) => {
      const nowMs = Date.now();
      const pushGranted = getEffectivePushPermissionState() === 'granted';
      const channel = pushGranted ? 'browser_push' : 'in_app_fallback';
      const entry: PushNotificationEntry = {
        ...createPushNotificationEntry(order, prevStatus, nowMs, channel, event),
        recipientRole: 'customer',
      };
      if (pushGranted && getBrowserPushPermissionStatus() === 'granted') {
        dispatchBrowserPushNotification(entry);
      }
      if (roleRef.current === 'customer') {
        setLivePushToasts([entry]);
      } else {
        setPendingCustomerToasts([entry]);
      }
    },
    []
  );

  useEffect(() => {
    if (role !== 'customer' || !authCustomerPhone) {
      return;
    }
    if (pendingCustomerToasts.length === 0) return;
    setLivePushToasts([pendingCustomerToasts[0]]);
    setPendingCustomerToasts([]);
  }, [role, authCustomerPhone, pendingCustomerToasts]);

  const handleDismissLiveToast = useCallback((toastId: string) => {
    setLivePushToasts((prev) => prev.filter((item) => item.id !== toastId));
  }, []);

  const dispatchSupabaseOrderNotifications = useCallback(
    (
      trigger: OrderLifecycleNotificationTrigger,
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
        buyerMerchantId?: string;
        buyerCourierId?: string;
        cancellationReason?: string;
      },
      options?: { assignedByAdmin?: boolean }
    ) => {
      const nowMs = Date.now();
      const rows = buildOrderNotificationRows({
        trigger,
        order,
        customers: state.customers,
        couriers: state.couriers,
        assignedByAdmin: options?.assignedByAdmin,
        nowMs,
      });
      if (rows.length > 0) {
        void insertSupabaseNotifications(rows);

        const pushGranted = getEffectivePushPermissionState() === 'granted';
        const channel = pushGranted ? 'onesignal_push' : 'in_app_fallback';
        const inAppEntries = convertNotificationRowsToInAppEntries(rows, {
          channel,
          nowMs,
        });

        setInAppNotifications((prev) => appendPushNotifications(prev, inAppEntries, 100));

        // Native in-app toast fallback for the active role (Merchant, Courier, or Customer)
        const currentRole = roleRef.current;
        const activeRoleMatch = inAppEntries.find((entry) => {
          if (currentRole === 'merchant') {
            return (
              entry.recipientRole === 'merchant' &&
              (!authMerchantIdRef.current || entry.recipientUserId === authMerchantIdRef.current)
            );
          }
          if (currentRole === 'courier') {
            return (
              entry.recipientRole === 'courier' &&
              (!authCourierIdRef.current || entry.recipientUserId === authCourierIdRef.current)
            );
          }
          return false;
        });

        if (activeRoleMatch) {
          if (pushGranted && getBrowserPushPermissionStatus() === 'granted') {
            dispatchBrowserPushNotification(activeRoleMatch);
          }
          setLivePushToasts([activeRoleMatch]);
        }
      }
    },
    [state.customers, state.couriers]
  );

  useEffect(() => {
    initOneSignal();
  }, []);

  useEffect(() => {
    purgeLegacyPricingLocalStorageCache();
  }, []);

  // Helper that tracks in-flight admin writes and bumps syncVersionRef so stale
  // background syncFromSupabase() snapshots can never overwrite a confirmed admin mutation.
  const runTrackedAdminWrite = useCallback(
    async <T extends { ok: boolean }>(action: () => Promise<T>): Promise<T> => {
      activeAdminWritesRef.current += 1;
      syncVersionRef.current += 1;
      try {
        const result = await action();
        if (result.ok) {
          syncVersionRef.current += 1;
        }
        return result;
      } finally {
        activeAdminWritesRef.current = Math.max(0, activeAdminWritesRef.current - 1);
      }
    },
    []
  );

  // Authoritative sync from Supabase (zero localStorage/mock fallback for shared data)
  const syncFromSupabase = useCallback(async (opts?: { isInitial?: boolean; force?: boolean }) => {
    if (!opts?.isInitial && !opts?.force && activeAdminWritesRef.current > 0) {
      return;
    }
    const fetchVersion = ++syncVersionRef.current;
    setIsSyncingFromSupabase(true);
    try {
      const result = await fetchFullAppStateFromSupabase();

      // If an admin mutation started or finished while this background fetch was in flight,
      // discard this older snapshot so it cannot revert freshly confirmed database edits.
      if (!opts?.isInitial && syncVersionRef.current !== fetchVersion) {
        return;
      }

      if (!result.connected) {
        setSupabaseSyncErrors([
          formatSupabaseOperationError(result.errors[0] ?? 'Supabase غير مهيأ', 'sync'),
        ]);
      } else if (result.errors.length > 0) {
        setSupabaseSyncErrors([formatSupabaseOperationError(result.errors[0], 'sync')]);
      } else {
        setSupabaseSyncErrors([]);
      }

      const savedCustomerPhone = loadSavedCustomerAuthPhone();
      const savedMerchantId = loadSavedMerchantAuthId();
      const savedCourierId = loadSavedCourierAuthId();
      const savedRole = loadSavedActiveRole();

      const matchedCustomer = savedCustomerPhone
        ? result.state.customers.find(
            (c) => normalizeDigits(c.phone) === normalizeDigits(savedCustomerPhone)
          )
        : undefined;
      const matchedMerchant = savedMerchantId
        ? result.state.merchants.find((m) => m.id === savedMerchantId && m.status === 'approved')
        : undefined;
      const matchedCourier = savedCourierId
        ? result.state.couriers.find(
            (c) => c.id === savedCourierId && getCourierStatus(c) === 'approved'
          )
        : undefined;

      const isHealthyFetch = result.connected && result.errors.length === 0;

      if (opts?.isInitial && isHealthyFetch) {
        if (savedCustomerPhone && !matchedCustomer) {
          saveCustomerAuthPhone(null);
          setAuthCustomerPhone(null);
        }
        if (savedMerchantId && !matchedMerchant) {
          saveMerchantAuthId(null);
          setAuthMerchantId(null);
        }
        if (savedCourierId && !matchedCourier) {
          saveCourierAuthId(null);
          setAuthCourierId(null);
        }
      }

      if (isHealthyFetch || opts?.isInitial) {
        const nextState: AppState = matchedCustomer
          ? {
              ...result.state,
              customerName: matchedCustomer.name,
              customerPhone: matchedCustomer.phone,
              customerAddress: matchedCustomer.address,
              customerCoords: matchedCustomer.coords,
            }
          : result.state;

        setState(nextState);
        lastSeenStatusesRef.current = buildOrderStatusSnapshot(nextState.orders);
        saveLastSeenOrderStatuses(lastSeenStatusesRef.current);
      }

      if (opts?.isInitial) {
        const hasIncomingDeepLink =
          typeof window !== 'undefined' && Boolean(parseDeepLinkTarget(window.location.search));
        const resolvedRole = hasIncomingDeepLink
          ? 'customer'
          : resolveInitialActiveRole({
              savedRole,
              hasApprovedMerchant: Boolean(matchedMerchant),
              hasApprovedCourier: Boolean(matchedCourier),
            });
        setRole(resolvedRole);
        setIsHydratedFromSupabase(true);
      }
    } finally {
      setIsSyncingFromSupabase(false);
    }
  }, []);

  // Hydrate full live marketplace state from Supabase on mount
  useEffect(() => {
    void syncFromSupabase({ isInitial: true });
  }, [syncFromSupabase]);

  // Re-fetch live Supabase records whenever browser returns to foreground or reconnects online
  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        void syncFromSupabase();
      }
    };
    const handleOnline = () => {
      void syncFromSupabase();
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('online', handleOnline);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('online', handleOnline);
    };
  }, [syncFromSupabase]);

  useEffect(() => {
    const snapshot = buildOrderStatusSnapshot(state.orders);
    lastSeenStatusesRef.current = snapshot;
    saveLastSeenOrderStatuses(snapshot);
  }, [state.orders]);

  useEffect(() => {
    if (!isHydratedFromSupabase) return;
    const decision = detectDeletedSessionLogout({
      authMerchantId,
      authCourierId,
      merchants: state.merchants,
      couriers: state.couriers,
      deletedMarkers: loadDeletedAccountMarkers(),
    });
    if (!decision.logoutMerchant && !decision.logoutCourier) return;

    if (decision.logoutMerchant) {
      saveMerchantAuthId(null);
      setAuthMerchantId(null);
    }
    if (decision.logoutCourier) {
      saveCourierAuthId(null);
      setAuthCourierId(null);
    }
    logoutOneSignalUser();

    if (
      (decision.logoutMerchant && role === 'merchant') ||
      (decision.logoutCourier && role === 'courier')
    ) {
      saveActiveRole('customer');
      setRole('customer');
    }

    if (decision.noticeMessage && role !== 'admin') {
      setDeletedAccountNotice(decision.noticeMessage);
    }
  }, [isHydratedFromSupabase, authMerchantId, authCourierId, state.merchants, state.couriers, role]);

  useEffect(() => {
    const handleDeletedRegistrySync = (e: StorageEvent) => {
      if (e.key !== DELETED_ACCOUNTS_REGISTRY_KEY) return;
      const markers = loadDeletedAccountMarkers();
      const savedMId = loadSavedMerchantAuthId();
      const savedCId = loadSavedCourierAuthId();
      const matchedMerchant = savedMId
        ? markers.find((m) => m.accountType === 'merchant' && m.accountId === savedMId)
        : undefined;
      const matchedCourier = savedCId
        ? markers.find((m) => m.accountType === 'courier' && m.accountId === savedCId)
        : undefined;
      if (matchedMerchant) {
        saveMerchantAuthId(null);
        setAuthMerchantId(null);
      }
      if (matchedCourier) {
        saveCourierAuthId(null);
        setAuthCourierId(null);
      }
      if (matchedMerchant || matchedCourier) {
        logoutOneSignalUser();
        if (
          (matchedMerchant && roleRef.current === 'merchant') ||
          (matchedCourier && roleRef.current === 'courier')
        ) {
          saveActiveRole('customer');
          setRole('customer');
        }
        if (roleRef.current !== 'admin') {
          setDeletedAccountNotice(
            matchedMerchant
              ? `تم حذف حساب المتجر "${matchedMerchant.accountName}" من قبل الإدارة، وتم تسجيل خروجك تلقائياً.`
              : `تم حذف حساب المندوب "${matchedCourier!.accountName}" من قبل الإدارة، وتم تسجيل خروجك تلقائياً.`
          );
        }
      }
    };

    window.addEventListener('storage', handleDeletedRegistrySync);
    return () => window.removeEventListener('storage', handleDeletedRegistrySync);
  }, []);

  // Live Supabase Realtime subscription across all core shared tables
  useEffect(() => {
    const unsubscribeRealtime = subscribeToMarketplaceRealtime({
      onMerchantChange: (eventType, row) => {
        setState((prev) => mergeRealtimeMerchantEvent(prev, eventType, row));
      },
      onCourierChange: (eventType, row) => {
        setState((prev) => mergeRealtimeCourierEvent(prev, eventType, row));
      },
      onCustomerChange: (eventType, row) => {
        setState((prev) => mergeRealtimeCustomerEvent(prev, eventType, row));
      },
      onProductChange: (eventType, row) => {
        const rowId = String(row.id ?? '').trim();
        if (!rowId) return;
        setState((prev) => {
          if (eventType === 'DELETE') {
            return {
              ...prev,
              products: prev.products.filter((p) => p.id !== rowId),
            };
          }
          const mapped = mapSupabaseProductRow(row);
          if (!mapped) return prev;
          const exists = prev.products.some((p) => p.id === rowId);
          return {
            ...prev,
            products: exists
              ? prev.products.map((p) => (p.id === rowId ? mapped : p))
              : [mapped, ...prev.products],
          };
        });
      },
      onOrderChange: (eventType, row) => {
        const rowId = String(row.id ?? '').trim();
        if (!rowId) return;
        if (eventType === 'DELETE') {
          setState((prev) => ({
            ...prev,
            orders: prev.orders.filter((o) => o.id !== rowId),
          }));
          return;
        }
        const mapped = mapSupabaseOrderRow(row);
        if (!mapped) return;
        const prevStatus = lastSeenStatusesRef.current[rowId];
        if (prevStatus && prevStatus !== mapped.status) {
          emitPushForOrder(
            {
              id: mapped.id,
              merchantName: mapped.merchantName,
              status: mapped.status,
              orderType: mapped.orderType,
              total: mapped.total,
            },
            prevStatus
          );
        }
        setState((prev) => {
          const exists = prev.orders.some((o) => o.id === rowId);
          return {
            ...prev,
            orders: exists
              ? prev.orders.map((o) => (o.id === rowId ? mapped : o))
              : [mapped, ...prev.orders],
          };
        });
      },
      onReelChange: (eventType, row) => {
        const rowId = String(row.id ?? '').trim();
        if (!rowId) return;
        setState((prev) => {
          if (eventType === 'DELETE') {
            return {
              ...prev,
              productReels: (prev.productReels ?? []).filter((r) => r.id !== rowId),
            };
          }
          const mapped = mapSupabaseReelRow(row);
          if (!mapped) return prev;
          const list = prev.productReels ?? [];
          const exists = list.some((r) => r.id === rowId);
          return {
            ...prev,
            productReels: exists
              ? list.map((r) => (r.id === rowId ? mapped : r))
              : [mapped, ...list],
          };
        });
      },
      onSettlementChange: (eventType, row) => {
        const rowId = String(row.id ?? '').trim();
        if (!rowId) return;
        setState((prev) => {
          if (eventType === 'DELETE') {
            return {
              ...prev,
              settlementHistory: prev.settlementHistory.filter((s) => s.id !== rowId),
            };
          }
          const mapped = mapSupabaseSettlementRow(row);
          if (!mapped) return prev;
          const exists = prev.settlementHistory.some((s) => s.id === rowId);
          return {
            ...prev,
            settlementHistory: exists
              ? prev.settlementHistory.map((s) => (s.id === rowId ? mapped : s))
              : [mapped, ...prev.settlementHistory],
          };
        });
      },
      onWithdrawalChange: (eventType, row) => {
        const rowId = String(row.id ?? '').trim();
        if (!rowId) return;
        setState((prev) => {
          if (eventType === 'DELETE') {
            return {
              ...prev,
              courierWithdrawalRequests: prev.courierWithdrawalRequests.filter(
                (w) => w.id !== rowId
              ),
            };
          }
          const mapped = mapSupabaseWithdrawalRow(row);
          if (!mapped) return prev;
          const exists = prev.courierWithdrawalRequests.some((w) => w.id === rowId);
          return {
            ...prev,
            courierWithdrawalRequests: exists
              ? prev.courierWithdrawalRequests.map((w) => (w.id === rowId ? mapped : w))
              : [mapped, ...prev.courierWithdrawalRequests],
          };
        });
      },
      onSettingsChange: (row) => {
        setState((prev) => ({
          ...prev,
          settings: mapSupabaseSettingsRow(row, prev.settings),
        }));
      },
      onStatusChange: (status) => {
        if (status === 'SUBSCRIBED') {
          setRealtimeDegraded(false);
          if (hadRealtimeDisconnectRef.current) {
            hadRealtimeDisconnectRef.current = false;
            void syncFromSupabase();
          }
        } else if (
          status === 'CHANNEL_ERROR' ||
          status === 'TIMED_OUT' ||
          status === 'CLOSED'
        ) {
          hadRealtimeDisconnectRef.current = true;
          setRealtimeDegraded(true);
        }
      },
    });

    return () => {
      unsubscribeRealtime();
    };
  }, [emitPushForOrder, syncFromSupabase]);

  // Automatically invalidate any stale admin browser session if admin credentials change in Supabase
  const activeAdminCredentials = useMemo(
    () => resolveAdminCredentials(state.settings),
    [state.settings]
  );
  const isAdminAuthenticated = useMemo(
    () => isAdminSessionValid(adminSession, activeAdminCredentials),
    [adminSession, activeAdminCredentials]
  );

  useEffect(() => {
    if (adminSession && !isAdminSessionValid(adminSession, activeAdminCredentials)) {
      clearAdminSession();
      setAdminSession(null);
      if (roleRef.current === 'admin') {
        setRole('customer');
      }
    }
  }, [adminSession, activeAdminCredentials]);

  // Always fetch fresh shared records directly from Supabase whenever Admin Dashboard is opened
  useEffect(() => {
    if (role === 'admin' && isAdminAuthenticated) {
      void syncFromSupabase();
    }
  }, [role, isAdminAuthenticated, syncFromSupabase]);

  // If Realtime WebSocket is temporarily degraded while Admin Dashboard is open, reconcile cleanly
  useEffect(() => {
    if (!(role === 'admin' && isAdminAuthenticated && realtimeDegraded)) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void syncFromSupabase();
      }
    }, 12000);
    return () => window.clearInterval(timer);
  }, [role, isAdminAuthenticated, realtimeDegraded, syncFromSupabase]);

  const handleOpenAdminAfterLogin = useCallback(
    (authenticatedIdentifier?: string) => {
      const creds = resolveAdminCredentials(state.settings);
      const nextSession = createAdminSessionRecord(
        authenticatedIdentifier || creds.email || creds.phone,
        creds
      );
      saveAdminSession(nextSession);
      setAdminSession(nextSession);
      loginOneSignalUser('admin:shomali-mall', { role: 'admin', city: ONESIGNAL_DEFAULT_CITY });
      setRole('admin');
      scrollViewportToTop({ blurActiveInput: true });
    },
    [state.settings]
  );

  const handleReturnToAdmin = useCallback(() => {
    if (!isAdminSessionValid(adminSession, activeAdminCredentials)) {
      clearAdminSession();
      setAdminSession(null);
      return;
    }
    setRole('admin');
    scrollViewportToTop({ blurActiveInput: true });
  }, [adminSession, activeAdminCredentials]);

  const handleLogoutAdmin = useCallback(() => {
    clearAdminSession();
    setAdminSession(null);
    logoutOneSignalUser();
    setRole('customer');
    scrollViewportToTop({ blurActiveInput: true });
  }, []);

  // Automatically authenticate and open Merchant/Courier portal the instant Admin approves their pending request
  useEffect(() => {
    if (!isHydratedFromSupabase) return;
    if (!pendingApplicantSession) return;
    if (role === 'admin') return;

    if (pendingApplicantSession.role === 'merchant') {
      const target = state.merchants.find((m) => m.id === pendingApplicantSession.accountId);
      if (!target) {
        updatePendingApplicantSession(null);
        return;
      }
      if (target.status === 'approved') {
        const isViewingApplicantFlow =
          role === 'merchant' || authPromptRole === 'merchant';
        if (isViewingApplicantFlow) {
          saveMerchantAuthId(target.id);
          setAuthMerchantId(target.id);
          loginOneSignalUser(target.id, { role: 'merchant', city: ONESIGNAL_DEFAULT_CITY });
          updatePendingApplicantSession(null);
          setAuthPromptRole(null);
          setRole('merchant');
        }
      }
      return;
    }

    if (pendingApplicantSession.role === 'courier') {
      const target = state.couriers.find((c) => c.id === pendingApplicantSession.accountId);
      if (!target) {
        updatePendingApplicantSession(null);
        return;
      }
      if (getCourierStatus(target) === 'approved') {
        const isViewingApplicantFlow =
          role === 'courier' || authPromptRole === 'courier';
        if (isViewingApplicantFlow) {
          saveCourierAuthId(target.id);
          setAuthCourierId(target.id);
          loginOneSignalUser(target.id, { role: 'courier', city: ONESIGNAL_DEFAULT_CITY });
          updatePendingApplicantSession(null);
          setAuthPromptRole(null);
          setRole('courier');
        }
      }
    }
  }, [
    isHydratedFromSupabase,
    pendingApplicantSession,
    state.merchants,
    state.couriers,
    role,
    authPromptRole,
    updatePendingApplicantSession,
  ]);

  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('dark', theme === 'dark');
    root.style.colorScheme = theme;
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', getThemeMetaColor(theme));
    }
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // Ignore storage errors
    }
  }, [theme]);

  const handleToggleTheme = () => {
    setTheme((prev) => toggleThemeMode(prev));
  };

  useEffect(() => {
    saveActiveRole(role);
  }, [role]);

  const handleCustomerAuth = async (payload: {
    name: string;
    phone: string;
    accessCode: string;
    address: string;
    streetName: string;
    landmark: string;
    backupPhone?: string;
    coords?: GeoCoordinates;
  }): Promise<{ ok: boolean; error?: string }> => {
    const digits = normalizeDigits(payload.phone);
    const duplicateCheck = checkPhoneDuplicateInState(state, digits);
    if (duplicateCheck.isDuplicate) {
      return {
        ok: false,
        error: duplicateCheck.error ?? DUPLICATE_PHONE_ERROR_MESSAGE,
      };
    }

    const cleanCode = normalizeAccessCode(payload.accessCode);
    const fullAddress = formatFullCustomerAddress({
      address: payload.address,
      streetName: payload.streetName,
      landmark: payload.landmark,
    });
    const savedCustomer: CustomerProfile = {
      id: `cust-${Date.now()}`,
      name: payload.name,
      phone: digits,
      accessCode: cleanCode,
      address: fullAddress,
      streetName: payload.streetName,
      landmark: payload.landmark,
      backupPhone: payload.backupPhone,
      coords: payload.coords,
    };

    await deleteRejectedPhoneAccountsInSupabase(digits);
    const saveRes = await upsertCustomerInSupabase(savedCustomer);
    if (!saveRes.synced) {
      return {
        ok: false,
        error: formatSupabaseOperationError(saveRes.error, 'customer_register'),
      };
    }

    setState((prev) => {
      const cleaned = releaseRejectedPhoneAccountsInState(prev, digits);
      const exists = cleaned.customers.some((c) => c.id === savedCustomer.id);
      const updatedCustomers: CustomerProfile[] = exists
        ? cleaned.customers.map((c) => (c.id === savedCustomer.id ? savedCustomer : c))
        : [savedCustomer, ...cleaned.customers];
      const migratedLikes = migrateUserLikes({
        productLikes: cleaned.productLikes,
        reelLikes: cleaned.reelLikes,
        fromUserId: getOrCreateReelGuestUserId(),
        toUserId: `customer:${digits}`,
      });
      return {
        ...cleaned,
        customerName: payload.name,
        customerPhone: digits,
        customerAddress: fullAddress,
        customerCoords: payload.coords ?? cleaned.customerCoords,
        customers: updatedCustomers,
        productLikes: migratedLikes.productLikes,
        reelLikes: migratedLikes.reelLikes,
      };
    });
    saveCustomerAuthPhone(digits);
    setAuthCustomerPhone(digits);
    loginOneSignalUser(savedCustomer.id, { role: 'customer', city: ONESIGNAL_DEFAULT_CITY });
    setAuthPromptRole(null);
    setRole('customer');
    if (pendingCheckoutAfterAuth) {
      setPendingCheckoutAfterAuth(false);
      setRequestedMarketTab({ tab: 'cart', nonce: Date.now() });
    } else {
      setRequestedMarketTab({ tab: 'market', nonce: Date.now() });
    }
    return { ok: true };
  };

  const handleLoginCustomerWithCode = async (
    phone: string,
    accessCode: string
  ): Promise<{ ok: boolean; error?: string }> => {
    const res = isSupabaseProductionReady()
      ? await authenticateCustomerInSupabase(phone, accessCode)
      : authenticateCustomerWithCode(state.customers, phone, accessCode);
    if (!res.ok) {
      return { ok: false, error: res.error };
    }
    const customer = res.customer;
    const digits = normalizeDigits(customer.phone);
    setState((prev) => {
      const exists = prev.customers.some(
        (c) => c.id === customer.id || normalizeDigits(c.phone) === digits
      );
      const nextCustomers = exists
        ? prev.customers.map((c) =>
            c.id === customer.id || normalizeDigits(c.phone) === digits ? customer : c
          )
        : [customer, ...prev.customers];
      const migratedLikes = migrateUserLikes({
        productLikes: prev.productLikes,
        reelLikes: prev.reelLikes,
        fromUserId: getOrCreateReelGuestUserId(),
        toUserId: `customer:${digits}`,
      });
      return {
        ...prev,
        customerName: customer.name,
        customerPhone: digits,
        customerAddress: customer.address,
        customerCoords: customer.coords ?? prev.customerCoords,
        customers: nextCustomers,
        productLikes: migratedLikes.productLikes,
        reelLikes: migratedLikes.reelLikes,
      };
    });
    saveCustomerAuthPhone(digits);
    setAuthCustomerPhone(digits);
    loginOneSignalUser(customer.id || `customer:${digits}`, {
      role: 'customer',
      city: ONESIGNAL_DEFAULT_CITY,
    });
    setAuthPromptRole(null);
    setRole('customer');
    if (pendingCheckoutAfterAuth) {
      setPendingCheckoutAfterAuth(false);
      setRequestedMarketTab({ tab: 'cart', nonce: Date.now() });
    } else {
      setRequestedMarketTab({ tab: 'market', nonce: Date.now() });
    }
    return { ok: true };
  };

  const handleMerchantAuth = async (payload: {
    storeName: string;
    ownerName: string;
    phone: string;
    accessCode: string;
    storeType: string;
    category: Exclude<CategoryId, 'all'>;
    address: string;
    bio: string;
    image?: string;
    openTime: string;
    closeTime: string;
    isOpen: boolean;
    settlementCycle: SettlementCycle;
    billingPlan?: MerchantBillingPlanType;
    coords?: GeoCoordinates;
  }) => {
    const digits = normalizeDigits(payload.phone);
    const cleanCode = normalizeAccessCode(payload.accessCode);

    const duplicateCheck = checkPhoneDuplicateInState(state, digits);
    if (duplicateCheck.isDuplicate) {
      return {
        ok: false,
        error: duplicateCheck.error ?? DUPLICATE_PHONE_ERROR_MESSAGE,
      };
    }

    if (isDuplicateStoreName(payload.storeName, state.merchants, digits)) {
      return {
        ok: false,
        error: 'اسم المتجر مستخدم مسبقاً، يرجى اختيار اسم آخر غير مكرر',
      };
    }

    const resolvedLogo =
      payload.image && payload.image.trim()
        ? payload.image
        : buildDefaultStoreLogoDataUrl(payload.storeName);

    const nowMs = Date.now();
    const newId = `m-${nowMs}`;

    // Always check authoritative auto_approve_merchants setting from Supabase before persisting
    const autoApproveEnabled = isSupabaseProductionReady()
      ? await fetchAutoApproveMerchantsFromSupabase(Boolean(state.settings.autoApproveMerchants))
      : Boolean(state.settings.autoApproveMerchants);

    const onboardingOutcome = resolveNewMerchantOnboardingOutcome(
      autoApproveEnabled,
      nowMs,
      MERCHANT_PENDING_REVIEW_MESSAGE
    );

    let syncedMerchant: Merchant = {
      id: newId,
      storeName: payload.storeName,
      ownerName: payload.ownerName,
      phone: digits,
      accessCode: cleanCode,
      storeType: payload.storeType,
      category: payload.category,
      image: resolvedLogo,
      status: onboardingOutcome.status,
      submittedAt: nowMs,
      reviewedAt: onboardingOutcome.reviewedAt,
      rating: 5.0,
      ratingCount: 1,
      walletBalance: 0,
      todaySales: 0,
      address: payload.address,
      bio: payload.bio,
      coords: payload.coords,
      isOpen: payload.isOpen,
      workingHours: {
        openTime: payload.openTime,
        closeTime: payload.closeTime,
        autoSchedule: false,
      },
      settlementCycle: normalizeSettlementCycle(payload.settlementCycle),
      billingPlan: payload.billingPlan ?? 'commission',
    };

    await deleteRejectedPhoneAccountsInSupabase(digits);
    if (
      syncedMerchant.image.startsWith('data:image/') &&
      !syncedMerchant.image.startsWith('data:image/svg+xml')
    ) {
      const uploaded = await uploadMediaToSupabaseStorage('stores', syncedMerchant.image, newId);
      if (uploaded.ok) {
        syncedMerchant = { ...syncedMerchant, image: uploaded.publicUrl };
      }
    }

    // Strict Supabase-first write: never fake local success if DB rejects or fails
    const saveRes = await upsertMerchantInSupabase(syncedMerchant);
    if (!saveRes.synced) {
      return {
        ok: false,
        error: formatSupabaseOperationError(saveRes.error, 'merchant_register'),
      };
    }

    setState((prev) => {
      const cleaned = releaseRejectedPhoneAccountsInState(prev, digits);
      const exists = cleaned.merchants.some((m) => m.id === newId);
      return {
        ...cleaned,
        merchants: exists
          ? cleaned.merchants.map((m) => (m.id === newId ? syncedMerchant : m))
          : [syncedMerchant, ...cleaned.merchants],
      };
    });

    if (onboardingOutcome.autoApproved) {
      // Auto-approved merchant: clear any stale pending session, log notification for Admin, and return immediate access
      updatePendingApplicantSession(null);
      const adminAutoRow = buildAutoApprovedMerchantAdminNotificationRow({
        accountId: newId,
        accountName: payload.storeName,
        phone: digits,
        nowMs,
      });
      void insertSupabaseNotifications([adminAutoRow]);
      const adminInAppEntries = convertNotificationRowsToInAppEntries([adminAutoRow], {
        channel: 'in_app_fallback',
        nowMs,
      });
      setInAppNotifications((prev) => appendPushNotifications(prev, adminInAppEntries, 100));
      broadcastOnboardingEvent({
        type: 'application_decided',
        role: 'merchant',
        accountId: newId,
        accountName: payload.storeName,
        status: 'approved',
        timestamp: nowMs,
      });

      return {
        ok: true,
        status: 'approved' as const,
        autoApproved: true,
        merchantId: newId,
        accessCode: cleanCode,
        storeName: payload.storeName,
        message: onboardingOutcome.message,
      };
    }

    updatePendingApplicantSession({
      role: 'merchant',
      accountId: newId,
      phone: digits,
      submittedAt: nowMs,
    });
    const adminPendingRow = buildNewApplicationAdminNotificationRow({
      role: 'merchant',
      accountId: newId,
      accountName: payload.storeName,
      phone: digits,
      nowMs,
    });
    void insertSupabaseNotifications([adminPendingRow]);
    const adminPendingEntries = convertNotificationRowsToInAppEntries([adminPendingRow], {
      channel: 'in_app_fallback',
      nowMs,
    });
    setInAppNotifications((prev) => appendPushNotifications(prev, adminPendingEntries, 100));
    broadcastOnboardingEvent({
      type: 'application_submitted',
      role: 'merchant',
      accountId: newId,
      accountName: payload.storeName,
      status: 'pending',
      timestamp: nowMs,
    });

    return {
      ok: true,
      status: 'pending' as const,
      autoApproved: false,
      message: onboardingOutcome.message,
    };
  };

  const handleLoginMerchantWithCode = async (phone: string, accessCode: string) => {
    const res = isSupabaseProductionReady()
      ? await authenticateMerchantInSupabase(phone, accessCode)
      : authenticateMerchantWithCode(state.merchants, phone, accessCode);
    if (!res.ok) {
      return { ok: false, error: res.error };
    }
    setState((prev) => {
      const exists = prev.merchants.some((m) => m.id === res.merchant.id);
      return {
        ...prev,
        merchants: exists
          ? prev.merchants.map((m) => (m.id === res.merchant.id ? res.merchant : m))
          : [res.merchant, ...prev.merchants],
      };
    });
    if (res.status === 'pending' || res.status === 'rejected') {
      updatePendingApplicantSession({
        role: 'merchant',
        accountId: res.merchant.id,
        phone: res.merchant.phone,
        submittedAt: res.merchant.submittedAt ?? Date.now(),
      });
      return { ok: true, status: res.status, message: res.message };
    }
    saveMerchantAuthId(res.merchant.id);
    setAuthMerchantId(res.merchant.id);
    loginOneSignalUser(res.merchant.id, { role: 'merchant', city: ONESIGNAL_DEFAULT_CITY });
    updatePendingApplicantSession(null);
    setAuthPromptRole(null);
    if (pendingCheckoutAfterAuth) {
      setPendingCheckoutAfterAuth(false);
      setRole('customer');
      setRequestedMarketTab({ tab: 'cart', nonce: Date.now() });
    } else if (pendingPrescriptionDraft || pendingGroceryListDraft) {
      setRole('customer');
      setRequestedMarketTab({ tab: 'market', nonce: Date.now() });
    } else {
      setRole('merchant');
    }
    return { ok: true, status: 'approved' as const };
  };

  const handleCourierAuth = async (payload: {
    name: string;
    phone: string;
    accessCode: string;
    vehicleInfo: string;
    plateNumber: string;
    residenceAddress: string;
    nationalIdFrontImage: string;
    nationalIdBackImage: string;
    residenceCardImage: string;
    residenceCardBackImage: string;
    settlementCycle: SettlementCycle;
    coords?: GeoCoordinates;
  }) => {
    const digits = normalizeDigits(payload.phone);
    const cleanCode = normalizeAccessCode(payload.accessCode);

    const duplicateCheck = checkPhoneDuplicateInState(state, digits);
    if (duplicateCheck.isDuplicate) {
      return {
        ok: false,
        error: duplicateCheck.error ?? DUPLICATE_PHONE_ERROR_MESSAGE,
      };
    }

    const nowMs = Date.now();
    const newId = `d-${nowMs}`;
    const newCourier: Courier = {
      id: newId,
      name: payload.name,
      phone: digits,
      accessCode: cleanCode,
      image: IMAGES.courier,
      vehicleInfo: payload.vehicleInfo,
      plateNumber: payload.plateNumber,
      residenceAddress: payload.residenceAddress,
      zone: payload.residenceAddress,
      nationalIdFrontImage: payload.nationalIdFrontImage,
      nationalIdBackImage: payload.nationalIdBackImage,
      residenceCardImage: payload.residenceCardImage,
      residenceCardBackImage: payload.residenceCardBackImage,
      isAvailable: true,
      settlementCycle: COURIER_SETTLEMENT_CYCLE,
      currentCoords: payload.coords,
      rating: 5.0,
      ratingCount: 1,
      deliveriesCount: 0,
      walletBalance: 0,
      collectedCashTotal: 0,
      deliveryWagesTaken: 0,
      cashDueToAdmin: 0,
      status: 'pending',
      isBlocked: false,
      submittedAt: nowMs,
    };

    await deleteRejectedPhoneAccountsInSupabase(digits);
    const uploadIfData = async (value: string | undefined, suffix: string) => {
      if (!value || !value.startsWith('data:image/')) return value;
      const up = await uploadMediaToSupabaseStorage('kyc', value, `${newId}-${suffix}`);
      return up.ok ? up.publicUrl : value;
    };
    const [idFront, idBack, resFront, resBack] = await Promise.all([
      uploadIfData(newCourier.nationalIdFrontImage, 'id-front'),
      uploadIfData(newCourier.nationalIdBackImage, 'id-back'),
      uploadIfData(newCourier.residenceCardImage, 'res-front'),
      uploadIfData(newCourier.residenceCardBackImage, 'res-back'),
    ]);
    const finalCourier: Courier = {
      ...newCourier,
      nationalIdFrontImage: idFront,
      nationalIdBackImage: idBack,
      residenceCardImage: resFront,
      residenceCardBackImage: resBack,
    };

    // Strict Supabase-first write: never fake local success if DB rejects or fails
    const saveRes = await upsertCourierInSupabase(finalCourier);
    if (!saveRes.synced) {
      return {
        ok: false,
        error: formatSupabaseOperationError(saveRes.error, 'courier_register'),
      };
    }

    setState((prev) => {
      const cleaned = releaseRejectedPhoneAccountsInState(prev, digits);
      const exists = cleaned.couriers.some((c) => c.id === newId);
      return {
        ...cleaned,
        couriers: exists
          ? cleaned.couriers.map((c) => (c.id === newId ? finalCourier : c))
          : [finalCourier, ...cleaned.couriers],
      };
    });

    updatePendingApplicantSession({
      role: 'courier',
      accountId: newId,
      phone: digits,
      submittedAt: nowMs,
    });
    void insertSupabaseNotifications([
      buildNewApplicationAdminNotificationRow({
        role: 'courier',
        accountId: newId,
        accountName: payload.name,
        phone: digits,
        nowMs,
      }),
    ]);
    broadcastOnboardingEvent({
      type: 'application_submitted',
      role: 'courier',
      accountId: newId,
      accountName: payload.name,
      status: 'pending',
      timestamp: nowMs,
    });

    return {
      ok: true,
      status: 'pending' as const,
      message: COURIER_PENDING_REVIEW_MESSAGE,
    };
  };

  const handleLoginCourierWithCode = async (phone: string, accessCode: string) => {
    const res = isSupabaseProductionReady()
      ? await authenticateCourierInSupabase(phone, accessCode)
      : authenticateCourierWithCode(state.couriers, phone, accessCode);
    if (!res.ok) {
      return { ok: false, error: res.error };
    }
    setState((prev) => {
      const exists = prev.couriers.some((c) => c.id === res.courier.id);
      return {
        ...prev,
        couriers: exists
          ? prev.couriers.map((c) => (c.id === res.courier.id ? res.courier : c))
          : [res.courier, ...prev.couriers],
      };
    });
    if (res.status === 'pending' || res.status === 'rejected') {
      updatePendingApplicantSession({
        role: 'courier',
        accountId: res.courier.id,
        phone: res.courier.phone,
        submittedAt: res.courier.submittedAt ?? Date.now(),
      });
      return { ok: true, status: res.status, message: res.message };
    }
    saveCourierAuthId(res.courier.id);
    setAuthCourierId(res.courier.id);
    loginOneSignalUser(res.courier.id, { role: 'courier', city: ONESIGNAL_DEFAULT_CITY });
    updatePendingApplicantSession(null);
    setAuthPromptRole(null);
    if (pendingCheckoutAfterAuth) {
      setPendingCheckoutAfterAuth(false);
      setRole('customer');
      setRequestedMarketTab({ tab: 'cart', nonce: Date.now() });
    } else if (pendingPrescriptionDraft || pendingGroceryListDraft) {
      setRole('customer');
      setRequestedMarketTab({ tab: 'market', nonce: Date.now() });
    } else {
      setRole('courier');
    }
    return { ok: true, status: 'approved' as const };
  };

  const handleAddToCart = (item: Omit<CartItem, 'quantity'>) => {
    setCart((prev) => {
      const existing = prev.find((c) => c.id === item.id);
      if (existing) {
        return prev.map((c) => (c.id === item.id ? { ...c, quantity: c.quantity + 1 } : c));
      }
      return [...prev, { ...item, quantity: 1 }];
    });
  };

  const handleUpdateCartQty = (id: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((c) => (c.id === id ? { ...c, quantity: c.quantity + delta } : c))
        .filter((c) => c.quantity > 0)
    );
  };

  const handleRemoveFromCart = (id: string) => {
    setCart((prev) => prev.filter((c) => c.id !== id));
  };

  const handleClearCart = () => {
    setCart([]);
  };

  const handleUpdateCustomerLocation = (address: string, coords?: GeoCoordinates) => {
    const currentDigits = normalizeDigits(state.customerPhone);
    const existingCustomer = state.customers.find(
      (c) => normalizeDigits(c.phone) === currentDigits
    );
    setState((prev) => ({
      ...prev,
      customerAddress: address,
      customerCoords: coords,
      customers: prev.customers.map((c) =>
        normalizeDigits(c.phone) === normalizeDigits(prev.customerPhone)
          ? { ...c, address, coords }
          : c
      ),
    }));
    if (existingCustomer) {
      void upsertCustomerInSupabase({ ...existingCustomer, address, coords });
    }
  };

  const handleUpdateCustomerProfile = (payload: {
    name: string;
    phone: string;
    backupPhone?: string;
    bio?: string;
    address: string;
    savedAddresses: { id: string; label: string; address: string; coords?: GeoCoordinates }[];
    activeAddressId?: string;
  }) => {
    const nextDigits = normalizeDigits(payload.phone);
    const cleanBio = sanitizeCustomerBio(payload.bio);
    const prevDigits = normalizeDigits(state.customerPhone);
    const existingCustomer = state.customers.find((c) => normalizeDigits(c.phone) === prevDigits);
    if (nextDigits && nextDigits !== prevDigits) {
      const duplicateCheck = checkPhoneDuplicateInState(state, nextDigits, {
        excludeCustomerId: existingCustomer?.id,
      });
      if (duplicateCheck.isDuplicate) {
        return;
      }
    }
    const updatedCustomer: CustomerProfile = existingCustomer
      ? {
          ...existingCustomer,
          name: payload.name,
          phone: nextDigits,
          backupPhone: payload.backupPhone,
          bio: cleanBio,
          address: payload.address,
          savedAddresses: payload.savedAddresses,
          activeAddressId: payload.activeAddressId,
        }
      : {
          id: `cust-${Date.now()}`,
          name: payload.name,
          phone: nextDigits,
          address: payload.address,
          backupPhone: payload.backupPhone,
          bio: cleanBio,
          savedAddresses: payload.savedAddresses,
          activeAddressId: payload.activeAddressId,
        };

    setState((prev) => {
      const exists = prev.customers.some((c) => normalizeDigits(c.phone) === prevDigits);
      const updatedCustomers = exists
        ? prev.customers.map((c) =>
            normalizeDigits(c.phone) === prevDigits ? updatedCustomer : c
          )
        : [updatedCustomer, ...prev.customers];
      const migratedLikes =
        prevDigits && prevDigits !== nextDigits
          ? migrateUserLikes({
              productLikes: prev.productLikes,
              reelLikes: prev.reelLikes,
              fromUserId: `customer:${prevDigits}`,
              toUserId: `customer:${nextDigits}`,
            })
          : null;
      return {
        ...prev,
        customerName: payload.name,
        customerPhone: nextDigits,
        customerAddress: payload.address,
        customers: updatedCustomers,
        ...(migratedLikes
          ? {
              productLikes: migratedLikes.productLikes,
              reelLikes: migratedLikes.reelLikes,
            }
          : {}),
      };
    });
    void upsertCustomerInSupabase(updatedCustomer);
    if (authCustomerPhone && normalizeDigits(authCustomerPhone) !== nextDigits) {
      saveCustomerAuthPhone(nextDigits);
      setAuthCustomerPhone(nextDigits);
    }
  };

  const handleUpdateCourierLocation = (
    courierId: string,
    zone: string,
    coords?: GeoCoordinates
  ) => {
    setState((prev) => ({
      ...prev,
      couriers: prev.couriers.map((c) =>
        c.id === courierId ? { ...c, zone, currentCoords: coords } : c
      ),
    }));
    void updateCourierFieldsInSupabase(courierId, {
      zone,
      current_coords: coords ?? null,
    });
  };

  const handlePlaceOrder = (payload: {
    customerName: string;
    customerPhone: string;
    customerAddress: string;
    customerCoords?: GeoCoordinates;
    roadDistanceKmOverride?: number;
    buyerMerchantId?: string;
    buyerCourierId?: string;
    paymentMethod?: PaymentMethod;
  }): { ok: boolean; error?: string; orderId?: string } => {
    const check = canPlaceOrder(cart, state.merchants, new Date(), payload.buyerMerchantId);
    if (!check.ok) {
      return { ok: false, error: check.reason };
    }

    const cartSubtotal = cart.reduce((sum, item) => sum + item.price * item.quantity, 0);
    const merchantId = cart[0].merchantId;
    const merchant = state.merchants.find((m) => m.id === merchantId);
    const now = Date.now();
    const orderId = generateUniqueOrderId(state.orders, now);
    const isPartnerBuyer = Boolean(payload.buyerMerchantId || payload.buyerCourierId);
    const resolvedCustomerCoords =
      payload.customerCoords ?? (isPartnerBuyer ? undefined : state.customerCoords);

    const deliveryQuote = evaluateOrderDeliveryQuote({
      merchant,
      customerCoords: resolvedCustomerCoords,
      customerAddress: payload.customerAddress,
      settings: state.settings,
      roadDistanceKmOverride: payload.roadDistanceKmOverride,
    });
    if (!deliveryQuote.ok) {
      return {
        ok: false,
        error: deliveryQuote.error ?? 'عذرًا، موقعك خارج نطاق التوصيل الحالي',
      };
    }

    const productCommission = calculateMerchantProductCommission(cartSubtotal, merchant, now);

    const newOrder: Order = {
      id: orderId,
      customerName: payload.customerName,
      customerPhone: payload.customerPhone,
      customerAddress: payload.customerAddress,
      customerCoords: resolvedCustomerCoords,
      buyerMerchantId: payload.buyerMerchantId,
      buyerCourierId: payload.buyerCourierId,
      merchantId,
      merchantName: merchant?.storeName ?? 'متجر الشوملي',
      courierId: null,
      items: cart.map((c) => ({
        productId: c.sourceId,
        name: c.name,
        price: c.price,
        quantity: c.quantity,
        image: c.image,
      })),
      subtotal: cartSubtotal,
      deliveryFee: deliveryQuote.deliveryFee,
      courierShare: deliveryQuote.courierShare,
      deliveryAppCommission: deliveryQuote.appDeliveryCommission,
      distanceKm: deliveryQuote.distanceKm,
      appCommission: productCommission.commissionAmount,
      merchantBillingPlan: productCommission.appliedPlan,
      total: cartSubtotal + deliveryQuote.deliveryFee,
      paymentMethod: 'cash',
      status: 'pending_courier',
      createdAt: now,
      dateKey: getTodayDateKey(now),
      settled: false,
    };

    setState((prev) =>
      isPartnerBuyer
        ? {
            ...prev,
            orders: [newOrder, ...prev.orders],
          }
        : {
            ...prev,
            customerName: payload.customerName,
            customerPhone: payload.customerPhone,
            customerAddress: payload.customerAddress,
            customerCoords: payload.customerCoords ?? prev.customerCoords,
            orders: [newOrder, ...prev.orders],
          }
    );

    setCart([]);
    void upsertOrderInSupabase(newOrder);
    emitPushForOrder(newOrder, 'pending_courier');
    dispatchSupabaseOrderNotifications('order_created', newOrder);
    return { ok: true, orderId };
  };

  const handleCreateExternalDeliveryOrder = async (
    merchantId: string,
    input: ExternalDeliveryOrderInput
  ): Promise<{
    ok: boolean;
    error?: string;
    orderId?: string;
    message?: string;
  }> => {
    const merchant = state.merchants.find((m) => m.id === merchantId);
    if (!merchant || merchant.status !== 'approved') {
      return { ok: false, error: 'حساب المتجر غير معتمد لإرسال طلبات توصيل خارجية حالياً.' };
    }

    const built = buildExternalDeliveryOrder({
      merchant,
      input,
      existingOrders: state.orders,
      couriers: state.couriers,
      merchants: state.merchants,
      settings: state.settings,
      nowMs: Date.now(),
    });

    if (!built.ok) {
      return { ok: false, error: built.error };
    }

    // Persist directly in Supabase orders table (is_external = true) BEFORE updating local state
    const syncRes = await upsertOrderInSupabase(built.order);
    if (!syncRes.synced) {
      return {
        ok: false,
        error: syncRes.error ?? 'تعذر حفظ طلب التوصيل الخارجي في قاعدة البيانات Supabase.',
      };
    }

    const persistedOrder = syncRes.order ?? built.order;

    setState((prev) => ({
      ...prev,
      orders: [
        persistedOrder,
        ...prev.orders.filter((o) => o.id !== persistedOrder.id),
      ],
    }));

    dispatchSupabaseOrderNotifications('order_created', persistedOrder);

    const dispatchMsg =
      built.dispatchMode === 'busy_nearest_targeted' && built.targetedCourierName
        ? `تم إرسال طلب التوصيل الخارجي (${persistedOrder.id}) إلى أقرب مندوب متاح (${built.targetedCourierName}) بنجاح`
        : built.dispatchMode === 'free_broadcast'
          ? `تم إرسال طلب التوصيل الخارجي (${persistedOrder.id}) إلى المندوبين المتفرغين بنجاح`
          : `تم تسجيل طلب التوصيل الخارجي (${persistedOrder.id}) وحفظه في قاعدة البيانات بانتظار أول مندوب متاح`;

    return {
      ok: true,
      orderId: persistedOrder.id,
      message: dispatchMsg,
    };
  };

  const handlePlacePrescriptionOrder = (payload: {
    merchantId: string;
    prescriptionImage: string;
    prescriptionNotes: string;
    customerName: string;
    customerPhone: string;
    customerAddress: string;
    customerCoords?: GeoCoordinates;
    buyerMerchantId?: string;
    buyerCourierId?: string;
  }): { ok: boolean; error?: string; orderId?: string } => {
    const merchant = state.merchants.find((m) => m.id === payload.merchantId);
    if (!merchant) {
      return { ok: false, error: 'تعذر العثور على الصيدلية المختارة' };
    }

    const res = createPrescriptionOrderInState(
      state,
      {
        merchant,
        prescriptionImage: payload.prescriptionImage,
        prescriptionNotes: payload.prescriptionNotes,
        customerName: payload.customerName,
        customerPhone: payload.customerPhone,
        customerAddress: payload.customerAddress,
        customerCoords: payload.customerCoords,
        buyerMerchantId: payload.buyerMerchantId,
        buyerCourierId: payload.buyerCourierId,
      },
      Date.now()
    );
    if (!res.ok || !res.order) {
      return { ok: false, error: res.error ?? 'تعذر إرسال الوصفة الطبية' };
    }

    const createdOrder = res.order;
    setState(res.state);
    setPendingPrescriptionDraft(null);
    void (async () => {
      let syncedOrder = createdOrder;
      if (createdOrder.prescriptionImage?.startsWith('data:image/')) {
        const up = await uploadMediaToSupabaseStorage(
          'prescriptions',
          createdOrder.prescriptionImage,
          createdOrder.id
        );
        if (up.ok) {
          syncedOrder = { ...createdOrder, prescriptionImage: up.publicUrl };
          setState((prev) => ({
            ...prev,
            orders: prev.orders.map((o) =>
              o.id === createdOrder.id ? { ...o, prescriptionImage: up.publicUrl } : o
            ),
          }));
        }
      }
      await upsertOrderInSupabase(syncedOrder);
    })();
    emitPushForOrder(
      {
        id: createdOrder.id,
        merchantName: createdOrder.merchantName,
        status: createdOrder.status,
        orderType: createdOrder.orderType,
      },
      'pending_courier'
    );
    dispatchSupabaseOrderNotifications('order_created', createdOrder);
    return { ok: true, orderId: createdOrder.id };
  };

  const handlePlaceGroceryListOrder = (payload: {
    merchantId: string;
    groceryListText: string;
    notes: string;
    customerName: string;
    customerPhone: string;
    customerAddress: string;
    customerCoords?: GeoCoordinates;
    buyerMerchantId?: string;
    buyerCourierId?: string;
  }): { ok: boolean; error?: string; orderId?: string } => {
    const merchant = state.merchants.find((m) => m.id === payload.merchantId);
    if (!merchant) {
      return { ok: false, error: 'تعذر العثور على المتجر المختار' };
    }

    const isMarket = isSupermarketMerchant(merchant);
    const res = (isMarket ? createMarketListOrderInState : createGroceryListOrderInState)(
      state,
      {
        merchant,
        groceryListText: payload.groceryListText,
        notes: payload.notes,
        customerName: payload.customerName,
        customerPhone: payload.customerPhone,
        customerAddress: payload.customerAddress,
        customerCoords: payload.customerCoords,
        buyerMerchantId: payload.buyerMerchantId,
        buyerCourierId: payload.buyerCourierId,
      },
      Date.now()
    );
    if (!res.ok || !res.order) {
      return {
        ok: false,
        error: res.error ?? (isMarket ? 'تعذر إرسال قائمة المشتريات' : 'تعذر إرسال قائمة المسواك'),
      };
    }

    const createdOrder = res.order;
    setState(res.state);
    setPendingGroceryListDraft(null);
    void upsertOrderInSupabase(createdOrder);
    emitPushForOrder(
      {
        id: createdOrder.id,
        merchantName: createdOrder.merchantName,
        status: createdOrder.status,
        orderType: createdOrder.orderType,
      },
      'pending_courier'
    );
    dispatchSupabaseOrderNotifications('order_created', createdOrder);
    return { ok: true, orderId: createdOrder.id };
  };

  const handleRateOrder = (orderId: string, merchantRating: number, courierRating: number) => {
    const target = state.orders.find((o) => o.id === orderId);
    if (!target || target.merchantRated) return;

    const updatedOrder: Order = {
      ...target,
      merchantRated: merchantRating,
      courierRated: courierRating,
    };
    const targetMerchant = state.merchants.find((m) => m.id === target.merchantId);
    const nextMerchant = targetMerchant
      ? (() => {
          const count = targetMerchant.ratingCount + 1;
          const avg = (targetMerchant.rating * targetMerchant.ratingCount + merchantRating) / count;
          return { ...targetMerchant, rating: Number(avg.toFixed(2)), ratingCount: count };
        })()
      : null;
    const targetCourier = target.courierId
      ? state.couriers.find((c) => c.id === target.courierId)
      : undefined;
    const nextCourier = targetCourier
      ? (() => {
          const count = targetCourier.ratingCount + 1;
          const avg = (targetCourier.rating * targetCourier.ratingCount + courierRating) / count;
          return { ...targetCourier, rating: Number(avg.toFixed(2)), ratingCount: count };
        })()
      : null;

    setState((prev) => ({
      ...prev,
      orders: prev.orders.map((o) => (o.id === orderId ? updatedOrder : o)),
      merchants: nextMerchant
        ? prev.merchants.map((m) => (m.id === nextMerchant.id ? nextMerchant : m))
        : prev.merchants,
      couriers: nextCourier
        ? prev.couriers.map((c) => (c.id === nextCourier.id ? nextCourier : c))
        : prev.couriers,
    }));

    void upsertOrderInSupabase(updatedOrder);
    if (nextMerchant) {
      void updateMerchantFieldsInSupabase(nextMerchant.id, {
        rating: nextMerchant.rating,
        rating_count: nextMerchant.ratingCount,
      });
    }
    if (nextCourier) {
      void updateCourierFieldsInSupabase(nextCourier.id, {
        rating: nextCourier.rating,
        rating_count: nextCourier.ratingCount,
      });
    }
  };

  const handlePublishReel = async (payload: {
    id: string;
    merchantId: string;
    productId: string | null;
    videoUrl: string;
    posterUrl?: string;
    caption: string;
    durationSeconds: number;
  }): Promise<{ ok: boolean; error?: string }> => {
    const now = Date.now();
    const check = createProductReelInState(state, payload, now);
    if (!check.ok || !check.reel) {
      return { ok: false, error: check.error };
    }
    const candidateReel = check.reel;

    return runTrackedAdminWrite(async () => {
      const dbRes = await insertProductReelInSupabase(candidateReel);
      if (!dbRes.synced) {
        // Remove orphaned video from Storage since DB insert did not persist
        if (candidateReel.videoUrl) {
          void deleteReelVideoFile(candidateReel.videoUrl);
        }
        return {
          ok: false,
          error:
            dbRes.error ||
            'تعذر حفظ الريلز في قاعدة بيانات Supabase. لم يتم نشر الريلز.',
        };
      }

      const persistedReel = dbRes.reel ?? candidateReel;
      setState((prev) => {
        const existing = prev.productReels ?? [];
        const alreadyExists = existing.some((r) => r.id === persistedReel.id);
        return {
          ...prev,
          productReels: alreadyExists
            ? existing.map((r) => (r.id === persistedReel.id ? persistedReel : r))
            : [persistedReel, ...existing],
        };
      });
      return { ok: true };
    });
  };

  const handleDeleteReel = (reelId: string, merchantId: string) => {
    const targetReel = (state.productReels ?? []).find(
      (r) => r.id === reelId && (merchantId === '__admin__' || r.merchantId === merchantId)
    );
    setState((prev) => deleteProductReelInState(prev, reelId, merchantId));
    if (targetReel?.videoUrl) {
      void deleteReelVideoFile(targetReel.videoUrl);
    }
    void deleteProductReelInSupabase(reelId);
  };

  const handleUpdateReel = (payload: {
    reelId: string;
    merchantId: string;
    productId: string | null;
    caption: string;
  }): { ok: boolean; error?: string } => {
    const check = updateProductReelInState(state, payload);
    if (!check.ok || !check.reel) {
      return { ok: false, error: check.error };
    }
    setState((prev) => updateProductReelInState(prev, payload).state);
    void upsertProductReelInSupabase(check.reel);
    return { ok: true };
  };

  const handleToggleReelLike = (reelId: string, userId: string) => {
    const currentlyLiked = (state.reelLikes ?? []).some(
      (l) => l.reelId === reelId && l.userId === userId
    );
    setState((prev) => toggleReelLikeInState(prev, reelId, userId, Date.now()).state);
    void syncReelLikeInSupabase(reelId, userId, !currentlyLiked);
  };

  const handleToggleProductLike = (productId: string, userId: string) => {
    const currentlyLiked = (state.productLikes ?? []).some(
      (l) => l.productId === productId && l.userId === userId
    );
    setState((prev) => toggleProductLikeInState(prev, productId, userId, Date.now()));
    void syncProductLikeInSupabase(productId, userId, !currentlyLiked);
  };

  const handleRateProduct = (payload: {
    orderId: string;
    productId: string;
    rating: number;
    comment: string;
  }): { ok: boolean; error?: string } => {
    const check = addProductReviewToState(state, payload);
    if (!check.ok) {
      return { ok: false, error: check.error };
    }
    const createdReview = check.state.productReviews[0];
    setState((prev) => {
      const res = addProductReviewToState(prev, payload);
      return res.ok ? res.state : prev;
    });
    if (createdReview) {
      void insertProductReviewInSupabase(createdReview);
    }
    return { ok: true };
  };

  const handlePublishProduct = async (
    product: Omit<Product, 'id'>
  ): Promise<{ ok: boolean; error?: string; product?: Product }> => {
    const normalizedSubCategory =
      product.category === 'clothing'
        ? parseClothingSubCategory(product.subCategory)
        : undefined;
    const candidateProduct: Product = {
      ...product,
      price: Math.max(0, Math.round(Number(product.price))),
      subCategory: normalizedSubCategory,
      isAvailable: product.isAvailable !== false,
      isPinned: Boolean(product.isPinned),
      id: `p-${Date.now()}`,
      createdAt: product.createdAt ?? Date.now(),
    };

    const res = await upsertProductInSupabase(candidateProduct);
    if (!res.synced) {
      return {
        ok: false,
        error:
          res.error ||
          'تعذر حفظ المنتج في قاعدة البيانات (Supabase). يرجى المحاولة مرة أخرى.',
      };
    }

    const persistedProduct = res.product ?? candidateProduct;
    setState((prev) => ({
      ...prev,
      products: [
        persistedProduct,
        ...prev.products.filter((p) => p.id !== persistedProduct.id),
      ],
    }));
    return { ok: true, product: persistedProduct };
  };

  const handleUpdateProduct = async (
    productId: string,
    updates: Partial<Omit<Product, 'id' | 'merchantId'>>
  ): Promise<{ ok: boolean; error?: string; product?: Product }> => {
    const existing = state.products.find((p) => p.id === productId);
    if (!existing) {
      return { ok: false, error: 'تعذر العثور على المنتج المطلوب تحديثه.' };
    }

    const merged: Product = { ...existing, ...updates };
    const nextProduct: Product = {
      ...merged,
      price: Math.max(0, Math.round(Number(merged.price))),
      subCategory:
        merged.category === 'clothing'
          ? parseClothingSubCategory(merged.subCategory)
          : undefined,
    };

    const res = await upsertProductInSupabase(nextProduct);
    if (!res.synced) {
      return {
        ok: false,
        error:
          res.error ||
          'تعذر حفظ تعديلات المنتج في قاعدة البيانات (Supabase).',
      };
    }

    const persistedProduct = res.product ?? nextProduct;
    setState((prev) => ({
      ...prev,
      products: prev.products.map((p) =>
        p.id === productId ? persistedProduct : p
      ),
    }));
    return { ok: true, product: persistedProduct };
  };

  const handleDeleteProduct = (productId: string, merchantId: string) => {
    const relatedReels = (state.productReels ?? []).filter(
      (r) => r.productId === productId && r.merchantId === merchantId
    );
    setState((prev) => ({
      ...prev,
      products: prev.products.filter(
        (p) => !(p.id === productId && p.merchantId === merchantId)
      ),
      productReels: (prev.productReels ?? []).filter(
        (r) => !(r.productId === productId && r.merchantId === merchantId)
      ),
    }));
    setCart((prev) => prev.filter((item) => item.sourceId !== productId));
    for (const reel of relatedReels) {
      void deleteReelVideoFile(reel.videoUrl);
    }
    void deleteProductInSupabase(productId);
  };

  const handleAcceptOrder = async (
    orderId: string,
    courierId: string
  ): Promise<{ ok: boolean; alreadyTaken?: boolean; message?: string }> => {
    const targetOrder = state.orders.find((o) => o.id === orderId);
    if (!targetOrder || targetOrder.status !== 'pending_courier' || targetOrder.courierId) {
      return {
        ok: false,
        alreadyTaken: true,
        message: ORDER_ALREADY_CLAIMED_MESSAGE,
      };
    }
    const targetCourier = state.couriers.find((c) => c.id === courierId);
    if (!targetCourier || targetCourier.isBlocked) {
      return { ok: false, message: 'حسابك غير مؤهل لقبول الطلبات حالياً.' };
    }
    const cashAccounts = computeCourierCashAccountsSummary(state, courierId);
    const debtStatus = getCourierSettlementBlockStatus(
      {
        ...targetCourier,
        cashDueToAdmin: Math.max(targetCourier.cashDueToAdmin ?? 0, cashAccounts.cashDueToAdmin),
      },
      state.settings.courierDebtLimitIqd
    );
    if (debtStatus.isBlockedByDebtLimit) {
      return { ok: false, message: debtStatus.warningMessage };
    }

    // Atomic conditional update in Supabase: sets courier_id ONLY IF courier_id IS NULL
    const claimRes = await claimOrderConditionallyInSupabase({
      orderId,
      courierId,
      courierName: targetCourier.name,
    });

    if (!claimRes.claimed) {
      if (claimRes.order) {
        const authoritativeOrder = claimRes.order;
        setState((prev) => ({
          ...prev,
          orders: prev.orders.map((o) => (o.id === orderId ? authoritativeOrder : o)),
        }));
      } else if (claimRes.alreadyTaken) {
        setState((prev) => ({
          ...prev,
          orders: prev.orders.map((o) =>
            o.id === orderId && o.status === 'pending_courier'
              ? { ...o, status: 'at_store', courierId: o.courierId ?? 'claimed_by_other' }
              : o
          ),
        }));
      }
      return {
        ok: false,
        alreadyTaken: claimRes.alreadyTaken,
        message: claimRes.alreadyTaken
          ? ORDER_ALREADY_CLAIMED_MESSAGE
          : claimRes.error || 'تعذر قبول الطلب حالياً، حاول مرة أخرى.',
      };
    }

    const updatedOrder: Order = claimRes.order ?? {
      ...targetOrder,
      courierId,
      courierName: targetCourier.name,
      status: 'at_store',
      dispatchTargetCourierId: null,
      dispatchOfferStartedAt: undefined,
    };

    setState((prev) => ({
      ...prev,
      orders: prev.orders.map((o) =>
        o.id === orderId && o.status === 'pending_courier' ? updatedOrder : o
      ),
    }));

    emitPushForOrder(
      { id: updatedOrder.id, merchantName: updatedOrder.merchantName, status: 'at_store' },
      targetOrder.status
    );
    dispatchSupabaseOrderNotifications('courier_assigned', updatedOrder);
    return { ok: true };
  };

  const handleRejectOrderOffer = async (
    orderId: string,
    courierId: string
  ): Promise<{ ok: boolean; message?: string }> => {
    const targetOrder = state.orders.find((o) => o.id === orderId);
    if (!targetOrder || targetOrder.status !== 'pending_courier' || targetOrder.courierId) {
      return { ok: false, message: ORDER_ALREADY_CLAIMED_MESSAGE };
    }
    const nowMs = Date.now();
    const nextDispatch = buildNextRejectedOrderDispatchState({
      order: targetOrder,
      rejectingCourierId: courierId,
      couriers: state.couriers,
      orders: state.orders,
      merchants: state.merchants,
      debtLimitIqd: state.settings.courierDebtLimitIqd,
      nowMs,
    });

    setState((prev) => ({
      ...prev,
      orders: prev.orders.map((o) =>
        o.id === orderId && o.status === 'pending_courier' && !o.courierId
          ? {
              ...o,
              rejectedCourierIds: nextDispatch.rejectedCourierIds,
              dispatchTargetCourierId: nextDispatch.dispatchTargetCourierId,
              dispatchOfferStartedAt: nextDispatch.dispatchOfferStartedAt,
            }
          : o
      ),
    }));

    void rejectOrderOfferInSupabase({
      orderId,
      rejectedCourierIds: nextDispatch.rejectedCourierIds,
      dispatchTargetCourierId: nextDispatch.dispatchTargetCourierId,
      dispatchOfferStartedAt: nextDispatch.dispatchOfferStartedAt,
    });

    return {
      ok: true,
      message: nextDispatch.nextCourierName
        ? 'تم تحويل الطلب تلقائياً للمندوب التالي الأقرب للمتجر'
        : 'تم تجاوز الطلب وسيُعرض على أول مندوب متفرغ أو أقرب مندوب متاح',
    };
  };

  const handleConfirmMerchantOrder = (orderId: string) => {
    const targetOrder = state.orders.find((o) => o.id === orderId);
    if (!targetOrder || targetOrder.status === 'cancelled') return;
    const updatedOrder: Order = { ...targetOrder, merchantConfirmed: true };
    setState((prev) => ({
      ...prev,
      orders: prev.orders.map((o) =>
        o.id === orderId && o.status !== 'cancelled' ? updatedOrder : o
      ),
    }));
    void upsertOrderInSupabase(updatedOrder);
    if (!targetOrder.merchantConfirmed) {
      emitPushForOrder(targetOrder, targetOrder.status, 'merchant_confirmed');
      dispatchSupabaseOrderNotifications('merchant_confirmed', targetOrder);
    }
  };

  const handlePreparePrescriptionOrder = (
    orderId: string,
    medicineSubtotal: number
  ): { ok: boolean; error?: string } => {
    const res = preparePrescriptionOrderInState(state, orderId, medicineSubtotal);
    if (!res.ok || !res.order) {
      return { ok: false, error: res.error };
    }
    const preparedOrder = res.order;
    setState(res.state);
    void upsertOrderInSupabase(preparedOrder);
    emitPushForOrder(
      {
        id: preparedOrder.id,
        merchantName: preparedOrder.merchantName,
        status: preparedOrder.status,
        orderType: preparedOrder.orderType,
        total: preparedOrder.total,
      },
      preparedOrder.status,
      'merchant_confirmed'
    );
    dispatchSupabaseOrderNotifications('quote_priced', preparedOrder);
    return { ok: true };
  };

  const handleApprovePrescriptionQuote = (
    orderId: string
  ): { ok: boolean; error?: string } => {
    const res = approvePrescriptionQuoteInState(state, orderId);
    if (!res.ok || !res.order) {
      return { ok: false, error: res.error };
    }
    const approvedOrder = res.order;
    setState(res.state);
    void upsertOrderInSupabase(approvedOrder);
    emitPushForOrder(
      {
        id: approvedOrder.id,
        merchantName: approvedOrder.merchantName,
        status: approvedOrder.status,
        orderType: approvedOrder.orderType,
        total: approvedOrder.total,
      },
      approvedOrder.status,
      'prescription_approved'
    );
    dispatchSupabaseOrderNotifications('quote_approved', approvedOrder);
    return { ok: true };
  };

  const handleRejectPrescriptionQuote = (
    orderId: string
  ): { ok: boolean; error?: string } => {
    const res = rejectPrescriptionQuoteInState(state, orderId);
    if (!res.ok || !res.order) {
      return { ok: false, error: res.error };
    }
    const rejectedOrder = res.order;
    setState(res.state);
    void upsertOrderInSupabase(rejectedOrder);
    emitPushForOrder(
      {
        id: rejectedOrder.id,
        merchantName: rejectedOrder.merchantName,
        status: rejectedOrder.status,
        orderType: rejectedOrder.orderType,
      },
      'pending_courier',
      'prescription_rejected'
    );
    dispatchSupabaseOrderNotifications('order_cancelled', rejectedOrder);
    return { ok: true };
  };

  const handleRejectPrescriptionByPharmacy = async (
    orderId: string,
    reason?: string
  ): Promise<{ ok: boolean; message?: string; error?: string }> => {
    return runTrackedAdminWrite(async () => {
      const nowMs = Date.now();
      const check = rejectPrescriptionByPharmacyInState(state, orderId, reason, nowMs);
      if (!check.ok || !check.order) {
        return { ok: false, error: check.error };
      }
      const rejectedOrder = check.order;

      if (isSupabaseProductionReady()) {
        const syncRes = await updateOrderFieldsInSupabase(orderId, {
          status: 'cancelled',
          prescription_approval_status: 'rejected',
          merchant_confirmed: false,
          courier_id: null,
          cancelled_by: 'merchant',
          cancelled_at: new Date(nowMs).toISOString(),
          cancellation_reason: rejectedOrder.cancellationReason ?? null,
        });
        if (!syncRes.synced) {
          return {
            ok: false,
            error: formatSupabaseOperationError(syncRes.error, 'admin_write'),
          };
        }
      }

      setState((prev) => {
        const res = rejectPrescriptionByPharmacyInState(
          prev,
          orderId,
          rejectedOrder.cancellationReason,
          nowMs
        );
        return res.ok ? res.state : prev;
      });

      emitPushForOrder(
        {
          id: rejectedOrder.id,
          merchantName: rejectedOrder.merchantName,
          status: rejectedOrder.status,
          orderType: rejectedOrder.orderType,
        },
        'pending_courier',
        'prescription_rejected'
      );
      dispatchSupabaseOrderNotifications('order_cancelled', rejectedOrder);

      return {
        ok: true,
        message: `تم رفض طلب الوصفة ${rejectedOrder.id} وإبلاغ الزبون بعدم توفر الدواء`,
      };
    });
  };

  const handleUpdateOrderStep = (
    orderId: string,
    nextStep: Extract<OrderTrackingStep, 'at_store' | 'on_the_way' | 'delivered'>
  ) => {
    const targetOrder = state.orders.find((o) => o.id === orderId);
    if (!targetOrder || targetOrder.status === 'cancelled') return;
    if (nextStep === 'delivered') {
      const todayKey = getTodayDateKey();
      const settledState = applyOrderDeliverySettlement(state, orderId, todayKey);
      setState(settledState);
      const updatedOrder = settledState.orders.find((o) => o.id === orderId);
      if (updatedOrder) {
        void upsertOrderInSupabase(updatedOrder);
        const settledMerchant = settledState.merchants.find(
          (m) => m.id === updatedOrder.merchantId
        );
        if (settledMerchant) void upsertMerchantInSupabase(settledMerchant);
        if (updatedOrder.courierId) {
          const settledCourier = settledState.couriers.find(
            (c) => c.id === updatedOrder.courierId
          );
          if (settledCourier) void upsertCourierInSupabase(settledCourier);
        }
      }
    } else {
      const fallbackCourier =
        state.couriers.find((c) => getCourierStatus(c) === 'approved')?.id ??
        state.couriers[0]?.id ??
        null;
      const updatedOrder: Order = {
        ...targetOrder,
        status: nextStep,
        courierId: targetOrder.courierId ?? fallbackCourier,
      };
      setState((prev) => ({
        ...prev,
        orders: prev.orders.map((o) =>
          o.id === orderId && o.status !== 'cancelled' ? updatedOrder : o
        ),
      }));
      void upsertOrderInSupabase(updatedOrder);
    }
    if (targetOrder.status !== nextStep) {
      emitPushForOrder(
        { id: targetOrder.id, merchantName: targetOrder.merchantName, status: nextStep },
        targetOrder.status
      );
      dispatchSupabaseOrderNotifications('status_changed', {
        ...targetOrder,
        status: nextStep,
      });
    }
  };

  const handleUpdateMerchantStatus = async (
    merchantId: string,
    status: MerchantStatus
  ): Promise<{ ok: boolean; message?: string; error?: string }> => {
    return runTrackedAdminWrite(async () => {
      const target = state.merchants.find((m) => m.id === merchantId);
      if (!target) {
        return { ok: false, error: 'تعذر العثور على المتجر المطلوب.' };
      }
      const nowMs = Date.now();
      const syncRes = await updateMerchantFieldsInSupabase(merchantId, {
        status,
        reviewed_at: new Date(nowMs).toISOString(),
        rejection_reason: status === 'approved' ? null : (target.rejectionReason ?? null),
      });
      if (!syncRes.synced) {
        return {
          ok: false,
          error: formatSupabaseOperationError(syncRes.error, 'admin_write'),
        };
      }
      setState((prev) => ({
        ...prev,
        merchants: prev.merchants.map((m) => {
          if (m.id !== merchantId) return m;
          if (syncRes.merchant) {
            return { ...m, ...syncRes.merchant };
          }
          return {
            ...m,
            status,
            reviewedAt: nowMs,
            rejectionReason: status === 'approved' ? undefined : m.rejectionReason,
          };
        }),
      }));
      broadcastOnboardingEvent({
        type: 'application_decided',
        role: 'merchant',
        accountId: merchantId,
        accountName: target.storeName,
        status,
        timestamp: nowMs,
      });
      return {
        ok: true,
        message:
          status === 'approved'
            ? `تم تفعيل متجر "${target.storeName}" وحفظه في قاعدة البيانات بنجاح`
            : `تم إيقاف متجر "${target.storeName}" مؤقتاً وحفظه في قاعدة البيانات بنجاح`,
      };
    });
  };

  const handleApproveMerchantApplication = async (
    merchantId: string
  ): Promise<{ ok: boolean; message?: string; error?: string }> => {
    return runTrackedAdminWrite(async () => {
      const nowMs = Date.now();
      const res = approveMerchantApplicationInState(state, merchantId, nowMs);
      if (!res.ok) return { ok: false, error: res.error };
      const target = state.merchants.find((m) => m.id === merchantId);
      const syncRes = await syncOnboardingDecisionInSupabase('merchant', merchantId, 'approved');
      if (!syncRes.synced) {
        return {
          ok: false,
          error: formatSupabaseOperationError(syncRes.error, 'admin_write'),
        };
      }
      setState((prev) => approveMerchantApplicationInState(prev, merchantId, nowMs).state);
      if (res.notificationRow) {
        void insertSupabaseNotifications([res.notificationRow]);
      }
      if (target) {
        broadcastOnboardingEvent({
          type: 'application_decided',
          role: 'merchant',
          accountId: merchantId,
          accountName: target.storeName,
          status: 'approved',
          timestamp: nowMs,
        });
      }
      return {
        ok: true,
        message: `تم قبول وتفعيل متجر "${target?.storeName ?? ''}" وإرسال إشعار القبول فوراً`,
      };
    });
  };

  const handleRejectMerchantApplication = async (
    merchantId: string,
    reason: string
  ): Promise<{ ok: boolean; message?: string; error?: string }> => {
    return runTrackedAdminWrite(async () => {
      const nowMs = Date.now();
      const res = rejectMerchantApplicationInState(state, merchantId, reason, nowMs);
      if (!res.ok) return { ok: false, error: res.error };
      const target = state.merchants.find((m) => m.id === merchantId);
      const syncRes = await syncOnboardingDecisionInSupabase('merchant', merchantId, 'rejected', reason);
      if (!syncRes.synced) {
        return {
          ok: false,
          error: formatSupabaseOperationError(syncRes.error, 'admin_write'),
        };
      }
      setState((prev) => rejectMerchantApplicationInState(prev, merchantId, reason, nowMs).state);
      if (res.notificationRow) {
        void insertSupabaseNotifications([res.notificationRow]);
      }
      if (target) {
        broadcastOnboardingEvent({
          type: 'application_decided',
          role: 'merchant',
          accountId: merchantId,
          accountName: target.storeName,
          status: 'rejected',
          rejectionReason: reason.trim(),
          timestamp: nowMs,
        });
      }
      return {
        ok: true,
        message: `تم رفض طلب متجر "${target?.storeName ?? ''}" وإشعار المتقدم بالسبب`,
      };
    });
  };

  const handleToggleMerchantVerified = async (
    merchantId: string,
    isVerified: boolean
  ): Promise<{ ok: boolean; message?: string; error?: string }> => {
    return runTrackedAdminWrite(async () => {
      const syncRes = await updateMerchantFieldsInSupabase(merchantId, {
        is_verified: isVerified,
      });
      if (!syncRes.synced) {
        return {
          ok: false,
          error: formatSupabaseOperationError(syncRes.error, 'admin_write'),
        };
      }
      setState((prev) => ({
        ...prev,
        merchants: prev.merchants.map((m) =>
          m.id === merchantId
            ? syncRes.merchant
              ? { ...m, ...syncRes.merchant }
              : { ...m, isVerified }
            : m
        ),
      }));
      return {
        ok: true,
        message: isVerified
          ? 'تم منح شارة التوثيق للمتجر وحفظها بنجاح'
          : 'تم إلغاء شارة التوثيق من المتجر وحفظ التعديل بنجاح',
      };
    });
  };

  const handleUpdateMerchantCommission = async (
    merchantId: string,
    commissionRatePercent: number | undefined
  ): Promise<{ ok: boolean; message?: string; error?: string }> => {
    return runTrackedAdminWrite(async () => {
      const syncRes = await updateMerchantFieldsInSupabase(merchantId, {
        commission_rate_percent: commissionRatePercent ?? null,
      });
      if (!syncRes.synced) {
        return {
          ok: false,
          error: formatSupabaseOperationError(syncRes.error, 'admin_write'),
        };
      }
      setState((prev) => ({
        ...prev,
        merchants: prev.merchants.map((m) =>
          m.id === merchantId
            ? syncRes.merchant
              ? { ...m, ...syncRes.merchant }
              : { ...m, commissionRatePercent }
            : m
        ),
      }));
      return {
        ok: true,
        message:
          commissionRatePercent === undefined
            ? 'تمت إعادة المتجر إلى نسبة العمولة الافتراضية للقسم وحفظها بنجاح'
            : `تم تحديث نسبة عمولة التطبيق للمتجر إلى ${commissionRatePercent}% وحفظها بنجاح`,
      };
    });
  };

  const handleUpdateMerchantBillingPlan = async (
    merchantId: string,
    billingPlan: MerchantBillingPlanType
  ): Promise<{ ok: boolean; message?: string; error?: string }> => {
    return runTrackedAdminWrite(async () => {
      const nowMs = Date.now();
      const target = state.merchants.find((m) => m.id === merchantId);
      if (!target) {
        return { ok: false, error: 'تعذر العثور على المتجر المطلوب.' };
      }

      const updated = switchMerchantBillingPlan(target, billingPlan, nowMs);
      const startedIso = updated.subscriptionStartedAt
        ? new Date(updated.subscriptionStartedAt).toISOString()
        : null;
      const expiresIso = updated.subscriptionExpiresAt
        ? new Date(updated.subscriptionExpiresAt).toISOString()
        : null;

      const syncRes = await updateMerchantFieldsInSupabase(merchantId, {
        billing_plan: updated.billingPlan,
        subscription_started_at: startedIso,
        subscription_expires_at: expiresIso,
      });
      if (!syncRes.synced) {
        return {
          ok: false,
          error: formatSupabaseOperationError(syncRes.error, 'admin_write'),
        };
      }
      setState((prev) => ({
        ...prev,
        merchants: prev.merchants.map((m) =>
          m.id === merchantId
            ? syncRes.merchant
              ? { ...m, ...syncRes.merchant }
              : updated
            : m
        ),
      }));
      return {
        ok: true,
        message:
          billingPlan === 'subscription'
            ? 'تم تحويل المتجر إلى الاشتراك الشهري وتفعيل شهر جديد (30 يوماً) من الآن بنجاح'
            : 'تم تحويل المتجر إلى باقة العمولة وتصفير الاشتراك الشهري بنجاح',
      };
    });
  };

  const handleSaveMerchantBillingConfig = async (
    merchantId: string,
    config: {
      billingPlan: MerchantBillingPlanType;
      commissionRatePercent: number | undefined;
    }
  ): Promise<{ ok: boolean; message?: string; error?: string }> => {
    return runTrackedAdminWrite(async () => {
      const nowMs = Date.now();
      const target = state.merchants.find((m) => m.id === merchantId);
      if (!target) {
        return { ok: false, error: 'تعذر العثور على المتجر المطلوب.' };
      }

      const wasSubscription = target.billingPlan === 'subscription';
      const updated = switchMerchantBillingPlan(target, config.billingPlan, nowMs);
      const startedIso = updated.subscriptionStartedAt
        ? new Date(updated.subscriptionStartedAt).toISOString()
        : null;
      const expiresIso = updated.subscriptionExpiresAt
        ? new Date(updated.subscriptionExpiresAt).toISOString()
        : null;

      const syncRes = await updateMerchantFieldsInSupabase(merchantId, {
        billing_plan: updated.billingPlan,
        subscription_started_at: startedIso,
        subscription_expires_at: expiresIso,
        commission_rate_percent: config.commissionRatePercent ?? null,
      });
      if (!syncRes.synced) {
        return {
          ok: false,
          error: formatSupabaseOperationError(syncRes.error, 'admin_write'),
        };
      }
      setState((prev) => ({
        ...prev,
        merchants: prev.merchants.map((m) => {
          if (m.id !== merchantId) return m;
          if (syncRes.merchant) {
            return { ...m, ...syncRes.merchant };
          }
          return {
            ...updated,
            commissionRatePercent: config.commissionRatePercent,
          };
        }),
      }));
      return {
        ok: true,
        message:
          config.billingPlan === 'subscription'
            ? !wasSubscription
              ? 'تم تحويل المتجر إلى الاشتراك الشهري وتفعيل شهر جديد (30 يوماً) من الآن بنجاح'
              : 'تم حفظ الباقة المالية للمتجر (اشتراك شهري) في قاعدة البيانات بنجاح'
            : wasSubscription
              ? 'تم تحويل المتجر إلى باقة العمولة وتصفير الاشتراك الشهري بنجاح'
              : config.commissionRatePercent === undefined
                ? 'تم حفظ الباقة المالية للمتجر (عمولة القسم الافتراضية) في قاعدة البيانات بنجاح'
                : `تم حفظ الباقة المالية للمتجر (عمولة مخصصة ${config.commissionRatePercent}%) في قاعدة البيانات بنجاح`,
      };
    });
  };

  const handleActivateMerchantSubscription = async (
    merchantId: string
  ): Promise<{ ok: boolean; message?: string; error?: string }> => {
    return runTrackedAdminWrite(async () => {
      const nowMs = Date.now();
      const target = state.merchants.find((m) => m.id === merchantId);
      if (!target) {
        return { ok: false, error: 'تعذر العثور على المتجر المطلوب.' };
      }
      const updated = activateOrRenewMerchantSubscription(target, nowMs);
      const startedIso = updated.subscriptionStartedAt
        ? new Date(updated.subscriptionStartedAt).toISOString()
        : new Date(nowMs).toISOString();
      const expiresIso = updated.subscriptionExpiresAt
        ? new Date(updated.subscriptionExpiresAt).toISOString()
        : null;

      const syncRes = await updateMerchantFieldsInSupabase(merchantId, {
        billing_plan: 'subscription',
        subscription_started_at: startedIso,
        subscription_expires_at: expiresIso,
      });
      if (!syncRes.synced) {
        return {
          ok: false,
          error: formatSupabaseOperationError(syncRes.error, 'admin_write'),
        };
      }
      setState((prev) => ({
        ...prev,
        merchants: prev.merchants.map((m) =>
          m.id === merchantId
            ? syncRes.merchant
              ? { ...m, ...syncRes.merchant }
              : updated
            : m
        ),
      }));
      return {
        ok: true,
        message:
          'تم تفعيل / تجديد الاشتراك الشهري للمتجر لمدة 30 يوماً وحفظه في قاعدة البيانات بنجاح (عمولة 0% على الطلبات)',
      };
    });
  };

  const handleAdminAssignCourier = async (
    orderId: string,
    courierId: string
  ): Promise<{ ok: boolean; message?: string; error?: string }> => {
    return runTrackedAdminWrite(async () => {
      const targetOrder = state.orders.find((o) => o.id === orderId);
      if (!targetOrder || targetOrder.status === 'cancelled' || targetOrder.status === 'delivered') {
        return { ok: false, error: 'لا يمكن تعيين مندوب لهذا الطلب في حالته الحالية.' };
      }
      const nextStatus: OrderTrackingStep =
        targetOrder.status === 'pending_courier' ? 'at_store' : targetOrder.status;

      const syncRes = await updateOrderFieldsInSupabase(orderId, {
        courier_id: courierId,
        status: nextStatus,
      });
      if (!syncRes.synced) {
        return {
          ok: false,
          error: formatSupabaseOperationError(syncRes.error, 'admin_write'),
        };
      }

      const updatedOrder: Order = syncRes.order
        ? { ...targetOrder, ...syncRes.order }
        : { ...targetOrder, courierId, status: nextStatus };

      setState((prev) => ({
        ...prev,
        orders: prev.orders.map((o) =>
          o.id === orderId && o.status !== 'cancelled' && o.status !== 'delivered'
            ? updatedOrder
            : o
        ),
      }));
      if (targetOrder.status !== nextStatus) {
        emitPushForOrder(
          { id: targetOrder.id, merchantName: targetOrder.merchantName, status: nextStatus },
          targetOrder.status
        );
      }
      dispatchSupabaseOrderNotifications('courier_assigned', updatedOrder, {
        assignedByAdmin: true,
      });
      return {
        ok: true,
        message: `تم تعيين المندوب للطلب ${orderId} وحفظه في قاعدة البيانات بنجاح`,
      };
    });
  };

  const handleAdminChangeOrderStatus = async (
    orderId: string,
    nextStatus: Extract<OrderTrackingStep, 'pending_courier' | 'at_store' | 'on_the_way' | 'delivered'>
  ): Promise<{ ok: boolean; message?: string; error?: string }> => {
    return runTrackedAdminWrite(async () => {
      const targetOrder = state.orders.find((o) => o.id === orderId);
      if (!targetOrder || targetOrder.status === 'cancelled') {
        return { ok: false, error: 'لا يمكن تعديل حالة طلب ملغى أو غير موجود.' };
      }

      if (nextStatus === 'delivered') {
        const todayKey = getTodayDateKey();
        const settledState = applyOrderDeliverySettlement(state, orderId, todayKey);
        const updatedOrder = settledState.orders.find((o) => o.id === orderId);
        if (!updatedOrder) {
          return { ok: false, error: 'تعذر احتساب تسوية تسليم الطلب.' };
        }

        const orderSync = await updateOrderFieldsInSupabase(orderId, {
          status: 'delivered',
          settled: Boolean(updatedOrder.settled),
        });
        if (!orderSync.synced) {
          return {
            ok: false,
            error: formatSupabaseOperationError(orderSync.error, 'admin_write'),
          };
        }

        const settledMerchant = settledState.merchants.find(
          (m) => m.id === updatedOrder.merchantId
        );
        if (settledMerchant) {
          await updateMerchantFieldsInSupabase(settledMerchant.id, {
            wallet_balance: settledMerchant.walletBalance,
            today_sales: settledMerchant.todaySales,
          });
        }
        if (updatedOrder.courierId) {
          const settledCourier = settledState.couriers.find(
            (c) => c.id === updatedOrder.courierId
          );
          if (settledCourier) {
            await updateCourierFieldsInSupabase(settledCourier.id, {
              deliveries_count: settledCourier.deliveriesCount,
              wallet_balance: settledCourier.walletBalance,
              collected_cash_total: settledCourier.collectedCashTotal ?? 0,
              delivery_wages_taken: settledCourier.deliveryWagesTaken ?? 0,
              cash_due_to_admin: settledCourier.cashDueToAdmin ?? 0,
            });
          }
        }

        setState(settledState);
      } else {
        const nextCourierId = nextStatus === 'pending_courier' ? null : targetOrder.courierId;
        const orderSync = await updateOrderFieldsInSupabase(orderId, {
          status: nextStatus,
          courier_id: nextCourierId,
        });
        if (!orderSync.synced) {
          return {
            ok: false,
            error: formatSupabaseOperationError(orderSync.error, 'admin_write'),
          };
        }
        const updatedOrder: Order = orderSync.order
          ? { ...targetOrder, ...orderSync.order }
          : {
              ...targetOrder,
              status: nextStatus,
              courierId: nextCourierId,
            };
        setState((prev) => ({
          ...prev,
          orders: prev.orders.map((o) =>
            o.id === orderId && o.status !== 'cancelled' ? updatedOrder : o
          ),
        }));
      }

      if (targetOrder.status !== nextStatus) {
        emitPushForOrder(
          { id: targetOrder.id, merchantName: targetOrder.merchantName, status: nextStatus },
          targetOrder.status
        );
        dispatchSupabaseOrderNotifications('status_changed', {
          ...targetOrder,
          status: nextStatus,
        });
      }

      return {
        ok: true,
        message: `تم تحديث حالة الطلب ${orderId} وحفظها في قاعدة البيانات بنجاح`,
      };
    });
  };

  const handleUpdateMerchantProfile = (
    merchantId: string,
    updates: {
      isOpen?: boolean;
      workingHours?: StoreWorkingHours;
      bio?: string;
      category?: Exclude<CategoryId, 'all'>;
      billingPlan?: MerchantBillingPlanType;
      address?: string;
      coords?: GeoCoordinates;
    }
  ) => {
    setState((prev) => ({
      ...prev,
      merchants: prev.merchants.map((m) =>
        m.id === merchantId
          ? {
              ...m,
              ...(updates.isOpen !== undefined ? { isOpen: updates.isOpen } : {}),
              ...(updates.workingHours ? { workingHours: updates.workingHours } : {}),
              ...(updates.bio !== undefined ? { bio: updates.bio } : {}),
              ...(updates.category !== undefined ? { category: updates.category } : {}),
              ...(updates.billingPlan !== undefined ? { billingPlan: updates.billingPlan } : {}),
              ...(updates.address !== undefined ? { address: updates.address } : {}),
              ...(updates.coords !== undefined ? { coords: updates.coords } : {}),
            }
          : m
      ),
    }));
    const dbFields: Record<string, unknown> = {};
    if (updates.isOpen !== undefined) dbFields.is_open = updates.isOpen;
    if (updates.workingHours) dbFields.working_hours = updates.workingHours;
    if (updates.bio !== undefined) dbFields.bio = updates.bio;
    if (updates.category !== undefined) dbFields.category = updates.category;
    if (updates.billingPlan !== undefined) dbFields.billing_plan = updates.billingPlan;
    if (updates.address !== undefined) dbFields.address = updates.address;
    if (updates.coords !== undefined) dbFields.coords = updates.coords;
    if (Object.keys(dbFields).length > 0) {
      void updateMerchantFieldsInSupabase(merchantId, dbFields);
    }
  };

  const handleAddMerchant = async (
    merchant: Omit<Merchant, 'id' | 'rating' | 'ratingCount' | 'walletBalance' | 'todaySales'>
  ): Promise<{ ok: boolean; merchant?: Merchant; error?: string }> => {
    const cleanPhone = normalizeDigits(merchant.phone);
    if (!/^07\d{9}$/.test(cleanPhone)) {
      return {
        ok: false,
        error: 'رقم الهاتف غير صحيح — يجب أن يبدأ بـ 07 ويكون 11 رقماً',
      };
    }

    const duplicateCheck = checkPhoneDuplicateInState(state, cleanPhone);
    if (duplicateCheck.isDuplicate) {
      return {
        ok: false,
        error: duplicateCheck.error ?? DUPLICATE_PHONE_ERROR_MESSAGE,
      };
    }

    const rawCode = merchant.accessCode?.trim()
      ? merchant.accessCode
      : generateUniqueMerchantAccessCode(state.merchants);
    const codeValidation = validateAdminMerchantAccessCode(rawCode);
    if (!codeValidation.ok) {
      return {
        ok: false,
        error: codeValidation.error ?? 'الرمز السري للدخول غير صالح',
      };
    }

    const nowMs = Date.now();
    const created: Merchant = {
      ...merchant,
      id: `m-${nowMs}`,
      phone: cleanPhone,
      accessCode: codeValidation.normalizedCode,
      rating: 5.0,
      ratingCount: 1,
      walletBalance: 0,
      todaySales: 0,
      isOpen: merchant.isOpen ?? true,
      submittedAt: merchant.submittedAt ?? nowMs,
      reviewedAt: nowMs,
      workingHours: merchant.workingHours ?? { ...DEFAULT_WORKING_HOURS },
    };

    await deleteRejectedPhoneAccountsInSupabase(cleanPhone);
    const saveRes = await upsertMerchantInSupabase(created);
    if (!saveRes.synced) {
      return {
        ok: false,
        error: formatSupabaseOperationError(saveRes.error, 'admin_write'),
      };
    }

    setState((prev) => {
      const cleaned = releaseRejectedPhoneAccountsInState(prev, cleanPhone);
      const exists = cleaned.merchants.some((m) => m.id === created.id);
      return {
        ...cleaned,
        merchants: exists
          ? cleaned.merchants.map((m) => (m.id === created.id ? created : m))
          : [created, ...cleaned.merchants],
      };
    });

    broadcastOnboardingEvent({
      type: 'application_decided',
      role: 'merchant',
      accountId: created.id,
      accountName: created.storeName,
      status: created.status,
      timestamp: nowMs,
    });

    return { ok: true, merchant: created };
  };

  const handleUpdateMerchantAccessCode = async (
    merchantId: string,
    newAccessCode: string
  ): Promise<{ ok: boolean; accessCode?: string; message?: string; error?: string }> => {
    return runTrackedAdminWrite(async () => {
      const check = updateMerchantAccessCodeInState(state, merchantId, newAccessCode);
      if (!check.ok || !check.merchant || !check.accessCode) {
        return { ok: false, error: check.error ?? 'تعذر تحديث الرمز السري للمتجر' };
      }

      const updatedMerchant = check.merchant;
      const normalizedCode = check.accessCode;

      const syncRes = await updateMerchantAccessCodeInSupabase(merchantId, normalizedCode);
      if (!syncRes.synced) {
        return {
          ok: false,
          error: formatSupabaseOperationError(syncRes.error, 'admin_write'),
        };
      }

      setState((prev) => updateMerchantAccessCodeInState(prev, merchantId, normalizedCode).state);
      broadcastOnboardingEvent({
        type: 'application_decided',
        role: 'merchant',
        accountId: merchantId,
        accountName: updatedMerchant.storeName,
        status: updatedMerchant.status,
        timestamp: Date.now(),
      });

      return {
        ok: true,
        accessCode: normalizedCode,
        message: `تم تحديث الرمز السري لمتجر «${updatedMerchant.storeName}» وحفظه بنجاح`,
      };
    });
  };

  const handleDeleteMerchant = async (
    merchantId: string
  ): Promise<{ ok: boolean; message?: string; error?: string }> => {
    return runTrackedAdminWrite(async () => {
      const reelsToDelete = (state.productReels ?? []).filter((r) => r.merchantId === merchantId);
      const check = deleteMerchantAccountInState(state, merchantId);
      if (!check.ok || !check.deletedMerchant) {
        return { ok: false, error: check.error ?? 'تعذر حذف حساب التاجر' };
      }

      const storeName = check.deletedMerchant.storeName;
      const delRes = await deleteMerchantInSupabase({ merchantId, storeName });
      if (!delRes.synced) {
        return {
          ok: false,
          error: formatSupabaseOperationError(delRes.errors[0], 'admin_write'),
        };
      }

      recordDeletedAccountMarker('merchant', merchantId, storeName);
      setState((prev) => deleteMerchantAccountInState(prev, merchantId).state);
      setCart((prev) => prev.filter((item) => item.merchantId !== merchantId));

      for (const reel of reelsToDelete) {
        if (reel.videoUrl) {
          void deleteReelVideoFile(reel.videoUrl);
        }
      }

      if (authMerchantId === merchantId) {
        logoutOneSignalUser();
        saveMerchantAuthId(null);
        setAuthMerchantId(null);
        if (role === 'merchant') {
          saveActiveRole('customer');
          setRole('customer');
          setDeletedAccountNotice(
            `تم حذف حساب المتجر "${storeName}" من قبل الإدارة، وتم تسجيل خروجك تلقائياً.`
          );
        }
      }

      return {
        ok: true,
        message: `تم حذف متجر "${storeName}" وجميع منتجاته (${check.deletedProductIds.length}) وفيديوهاته (${check.deletedReelIds.length}) مع حفظ الطلبات والفواتير السابقة`,
      };
    });
  };

  const handleUpdateCourierStatus = async (
    courierId: string,
    status: CourierStatus
  ): Promise<{ ok: boolean; message?: string; error?: string }> => {
    return runTrackedAdminWrite(async () => {
      const target = state.couriers.find((c) => c.id === courierId);
      if (!target) {
        return { ok: false, error: 'تعذر العثور على المندوب المطلوب.' };
      }
      const nowMs = Date.now();
      const syncRes = await syncOnboardingDecisionInSupabase('courier', courierId, status);
      if (!syncRes.synced) {
        return {
          ok: false,
          error: formatSupabaseOperationError(syncRes.error, 'admin_write'),
        };
      }
      setState((prev) => ({
        ...prev,
        couriers: prev.couriers.map((c) =>
          c.id === courierId
            ? {
                ...c,
                status,
                isBlocked: status === 'blocked',
                reviewedAt: nowMs,
                rejectionReason: status === 'approved' ? undefined : c.rejectionReason,
              }
            : c
        ),
      }));
      broadcastOnboardingEvent({
        type: 'application_decided',
        role: 'courier',
        accountId: courierId,
        accountName: target.name,
        status,
        timestamp: nowMs,
      });
      return {
        ok: true,
        message:
          status === 'approved'
            ? `تم توثيق وقبول حساب المندوب "${target.name}" وحفظه بنجاح`
            : `تم تحديث حالة المندوب "${target.name}" وحفظها في قاعدة البيانات`,
      };
    });
  };

  const handleApproveCourierApplication = async (
    courierId: string
  ): Promise<{ ok: boolean; message?: string; error?: string }> => {
    const nowMs = Date.now();
    const res = approveCourierApplicationInState(state, courierId, nowMs);
    if (!res.ok) return { ok: false, error: res.error };
    const target = state.couriers.find((c) => c.id === courierId);
    const syncRes = await syncOnboardingDecisionInSupabase('courier', courierId, 'approved');
    if (!syncRes.synced) {
      return {
        ok: false,
        error: formatSupabaseOperationError(syncRes.error, 'admin_write'),
      };
    }
    setState((prev) => approveCourierApplicationInState(prev, courierId, nowMs).state);
    if (res.notificationRow) {
      void insertSupabaseNotifications([res.notificationRow]);
    }
    if (target) {
      broadcastOnboardingEvent({
        type: 'application_decided',
        role: 'courier',
        accountId: courierId,
        accountName: target.name,
        status: 'approved',
        timestamp: nowMs,
      });
    }
    return {
      ok: true,
      message: `تم قبول وتفعيل حساب المندوب "${target?.name ?? ''}" وإرسال إشعار القبول فوراً`,
    };
  };

  const handleRejectCourierApplication = async (
    courierId: string,
    reason: string
  ): Promise<{ ok: boolean; message?: string; error?: string }> => {
    const nowMs = Date.now();
    const res = rejectCourierApplicationInState(state, courierId, reason, nowMs);
    if (!res.ok) return { ok: false, error: res.error };
    const target = state.couriers.find((c) => c.id === courierId);
    const syncRes = await syncOnboardingDecisionInSupabase('courier', courierId, 'rejected', reason);
    if (!syncRes.synced) {
      return {
        ok: false,
        error: formatSupabaseOperationError(syncRes.error, 'admin_write'),
      };
    }
    setState((prev) => rejectCourierApplicationInState(prev, courierId, reason, nowMs).state);
    if (res.notificationRow) {
      void insertSupabaseNotifications([res.notificationRow]);
    }
    if (target) {
      broadcastOnboardingEvent({
        type: 'application_decided',
        role: 'courier',
        accountId: courierId,
        accountName: target.name,
        status: 'rejected',
        rejectionReason: reason.trim(),
        timestamp: nowMs,
      });
    }
    return {
      ok: true,
      message: `تم رفض طلب المندوب "${target?.name ?? ''}" وإشعار المتقدم بالسبب`,
    };
  };

  const handleDeleteCourier = async (
    courierId: string
  ): Promise<{ ok: boolean; message?: string; error?: string }> => {
    const now = Date.now();
    const check = deleteCourierAccountInState(state, courierId, now);
    if (!check.ok || !check.deletedCourier) {
      return { ok: false, error: check.error ?? 'تعذر حذف حساب المندوب' };
    }

    const courierName = check.deletedCourier.name;
    const delRes = await deleteCourierInSupabase({ courierId, courierName });
    if (!delRes.synced) {
      return {
        ok: false,
        error: formatSupabaseOperationError(delRes.errors[0], 'admin_write'),
      };
    }

    recordDeletedAccountMarker('courier', courierId, courierName, now);
    setState((prev) => deleteCourierAccountInState(prev, courierId, now).state);

    if (authCourierId === courierId) {
      logoutOneSignalUser();
      saveCourierAuthId(null);
      setAuthCourierId(null);
      if (role === 'courier') {
        saveActiveRole('customer');
        setRole('customer');
        setDeletedAccountNotice(
          `تم حذف حساب المندوب "${courierName}" من قبل الإدارة، وتم تسجيل خروجك تلقائياً.`
        );
      }
    }

    return {
      ok: true,
      message: `تم حذف حساب المندوب "${courierName}" نهائياً مع الاحتفاظ بسجل توصيلاته السابقة في المحاسبة`,
    };
  };

  const handleToggleCourierAvailability = (courierId: string, isAvailable: boolean) => {
    setState((prev) => ({
      ...prev,
      couriers: prev.couriers.map((c) =>
        c.id === courierId ? { ...c, isAvailable } : c
      ),
    }));
    void updateCourierFieldsInSupabase(courierId, { is_available: isAvailable });
  };

  const handleUpdateMerchantSettlementCycle = async (
    merchantId: string,
    cycle: SettlementCycle
  ): Promise<{ ok: boolean; message?: string; error?: string }> => {
    return runTrackedAdminWrite(async () => {
      const normalized = normalizeSettlementCycle(cycle);
      const syncRes = await updateMerchantFieldsInSupabase(merchantId, {
        settlement_cycle: normalized,
      });
      if (!syncRes.synced) {
        return {
          ok: false,
          error: formatSupabaseOperationError(syncRes.error, 'admin_write'),
        };
      }
      setState((prev) => updateMerchantSettlementCycleInState(prev, merchantId, normalized));
      return {
        ok: true,
        message: 'تم تحديث نظام تصفية الحساب وحفظه في قاعدة البيانات بنجاح',
      };
    });
  };

  const handleSettleMerchantAccount = async (
    merchantId: string,
    cycle?: SettlementCycle,
    settledAmount?: number
  ): Promise<{ ok: boolean; message?: string; error?: string }> => {
    return runTrackedAdminWrite(async () => {
      const now = Date.now();
      const check = settleMerchantAccountInState(state, merchantId, cycle, now, settledAmount);
      if (!check.ok || !check.record) {
        return { ok: false, error: check.error };
      }
      const settledRecord = check.record;
      const remainingBalance = check.remainingBalance ?? settledRecord.remainingBalance ?? 0;

      if (isSupabaseProductionReady()) {
        const syncRes = await updateMerchantFieldsInSupabase(merchantId, {
          wallet_balance: remainingBalance,
          settlement_cycle: settledRecord.cycle,
          last_settled_at: new Date(now).toISOString(),
        });
        if (!syncRes.synced) {
          return {
            ok: false,
            error: formatSupabaseOperationError(syncRes.error, 'admin_write'),
          };
        }

        const historyRes = await insertSettlementRecordInSupabase(settledRecord);
        if (!historyRes.synced) {
          console.warn(
            '[Supabase] Merchant wallet settled, but settlement_history insert failed:',
            historyRes.error
          );
        }
      }

      setState((prev) => {
        const res = settleMerchantAccountInState(
          prev,
          merchantId,
          settledRecord.cycle,
          now,
          settledRecord.amount
        );
        return res.ok ? res.state : prev;
      });

      return {
        ok: true,
        message:
          remainingBalance > 0
            ? `تم تسليم ${settledRecord.amount.toLocaleString('en-US')} د.ع لمتجر "${settledRecord.accountName}" — الرصيد المتبقي المرحّل: ${remainingBalance.toLocaleString('en-US')} د.ع`
            : `تمت تصفية حساب "${settledRecord.accountName}" (${SETTLEMENT_CYCLE_LABELS[settledRecord.cycle]}) بالكامل بمبلغ ${settledRecord.amount.toLocaleString('en-US')} د.ع`,
      };
    });
  };

  const handleSettleCourierAccount = async (
    courierId: string,
    settledAmount?: number
  ): Promise<{ ok: boolean; message?: string; error?: string }> => {
    return runTrackedAdminWrite(async () => {
      const now = Date.now();
      const check = settleCourierAccountInState(state, courierId, now, settledAmount);
      if (!check.ok || !check.record) {
        return { ok: false, error: check.error };
      }
      const settledRecord = check.record;
      const remainingBalance = check.remainingBalance ?? settledRecord.remainingBalance ?? 0;
      const updatedCourier = check.state.couriers.find((c) => c.id === courierId);

      if (isSupabaseProductionReady() && updatedCourier) {
        const syncRes = await updateCourierFieldsInSupabase(courierId, {
          wallet_balance: updatedCourier.walletBalance,
          collected_cash_total: updatedCourier.collectedCashTotal ?? 0,
          delivery_wages_taken: updatedCourier.deliveryWagesTaken ?? 0,
          cash_due_to_admin: updatedCourier.cashDueToAdmin ?? 0,
          settlement_cycle: updatedCourier.settlementCycle ?? 'daily',
          last_settled_at: new Date(now).toISOString(),
        });
        if (!syncRes.synced) {
          return {
            ok: false,
            error: formatSupabaseOperationError(syncRes.error, 'admin_write'),
          };
        }

        const historyRes = await insertSettlementRecordInSupabase(settledRecord);
        if (!historyRes.synced) {
          console.warn(
            '[Supabase] Courier account settled, but settlement_history insert failed:',
            historyRes.error
          );
        }
      }

      setState((prev) => {
        const res = settleCourierAccountInState(prev, courierId, now, settledAmount);
        return res.ok ? res.state : prev;
      });

      const paidCash =
        settledRecord.adminHandoverAmount && settledRecord.adminHandoverAmount > 0
          ? settledRecord.adminHandoverAmount
          : settledRecord.amount;

      return {
        ok: true,
        message:
          remainingBalance > 0
            ? `تم استلام ${paidCash.toLocaleString('en-US')} د.ع من المندوب "${settledRecord.accountName}" — الرصيد المتبقي المرحّل: ${remainingBalance.toLocaleString('en-US')} د.ع`
            : `تمت تصفية حساب المندوب "${settledRecord.accountName}" بالكامل بمبلغ ${paidCash.toLocaleString('en-US')} د.ع`,
      };
    });
  };

  const handleRequestCourierWithdrawal = (
    courierId: string,
    payload: {
      amount: number;
      method: WithdrawalPayoutMethod;
      destinationNote?: string;
    }
  ): { ok: boolean; message?: string; error?: string } => {
    const now = Date.now();
    const check = createCourierWithdrawalRequestInState(
      state,
      { courierId, ...payload },
      now
    );
    if (!check.ok || !check.request) {
      return { ok: false, error: check.error };
    }
    setState(check.state);
    void upsertCourierWithdrawalInSupabase(check.request);
    return {
      ok: true,
      message: `تم إرسال طلب سحب بمبلغ ${check.request.amount.toLocaleString('en-US')} د.ع (${WITHDRAWAL_METHOD_LABELS[check.request.method]}) للإدارة.`,
    };
  };

  const handleProcessCourierWithdrawal = (
    requestId: string,
    decision: 'approved' | 'rejected'
  ): { ok: boolean; message?: string; error?: string } => {
    const now = Date.now();
    const check = processCourierWithdrawalRequestInState(state, requestId, decision, now);
    if (!check.ok || !check.request) {
      return { ok: false, error: check.error };
    }
    setState(check.state);
    void upsertCourierWithdrawalInSupabase(check.request);
    if (decision === 'approved') {
      const updatedCourier = check.state.couriers.find(
        (c) => c.id === check.request!.courierId
      );
      if (updatedCourier) {
        void upsertCourierInSupabase(updatedCourier);
      }
    }
    return {
      ok: true,
      message:
        decision === 'approved'
          ? `تم صرف أرباح المندوب "${check.request.courierName}" بمبلغ ${check.request.amount.toLocaleString('en-US')} د.ع وخصمها من الرصيد`
          : `تم رفض طلب سحب المندوب "${check.request.courierName}"`,
    };
  };

  const handleCancelOrder = async (
    orderId: string,
    reason?: string
  ): Promise<{ ok: boolean; message?: string; error?: string }> => {
    return runTrackedAdminWrite(async () => {
      const targetOrder = state.orders.find((o) => o.id === orderId);
      if (!targetOrder) {
        return { ok: false, error: 'تعذر العثور على الطلب المطلوب.' };
      }
      if (targetOrder.status === 'cancelled') {
        return { ok: false, error: 'هذا الطلب ملغى بالفعل.' };
      }
      const now = Date.now();
      const cleanReason = reason?.trim() || 'تم إلغاء الطلب من لوحة الإدارة';
      const syncRes = await updateOrderFieldsInSupabase(orderId, {
        status: 'cancelled',
        cancellation_reason: cleanReason,
        cancelled_at: new Date(now).toISOString(),
        cancelled_by: 'admin',
      });
      if (!syncRes.synced) {
        return {
          ok: false,
          error: formatSupabaseOperationError(syncRes.error, 'admin_write'),
        };
      }
      const cancelledOrder: Order = syncRes.order
        ? { ...targetOrder, ...syncRes.order }
        : {
            ...targetOrder,
            status: 'cancelled',
            cancellationReason: cleanReason,
            cancelledAt: now,
            cancelledBy: 'admin',
          };
      setState((prev) => ({
        ...prev,
        orders: prev.orders.map((o) => (o.id === orderId ? cancelledOrder : o)),
      }));
      emitPushForOrder(
        { id: targetOrder.id, merchantName: targetOrder.merchantName, status: 'cancelled' },
        targetOrder.status
      );
      dispatchSupabaseOrderNotifications('order_cancelled', cancelledOrder);
      return {
        ok: true,
        message: `تم إلغاء الطلب ${orderId} وحفظ الإلغاء مع السبب في قاعدة البيانات بنجاح`,
      };
    });
  };

  const handleCustomerCancelOrder = (
    orderId: string,
    reason?: string
  ): { ok: boolean; error?: string } => {
    const now = Date.now();
    const targetOrder = state.orders.find((o) => o.id === orderId);
    const res = cancelCustomerOrderInState(state, orderId, reason, now);
    if (!res.ok || !res.order) {
      return { ok: false, error: res.error ?? 'تعذر إلغاء الطلب' };
    }
    setState(res.state);
    void upsertOrderInSupabase(res.order);
    if (targetOrder) {
      emitPushForOrder(
        { id: targetOrder.id, merchantName: targetOrder.merchantName, status: 'cancelled' },
        targetOrder.status
      );
      dispatchSupabaseOrderNotifications('order_cancelled', res.order);
    }
    return { ok: true };
  };

  const handleCourierCancelOrder = (
    orderId: string,
    courierId: string,
    reason: string
  ): { ok: boolean; error?: string } => {
    const now = Date.now();
    const targetOrder = state.orders.find((o) => o.id === orderId);
    const res = cancelCourierOrderInState(state, orderId, courierId, reason, now);
    if (!res.ok || !res.order) {
      return { ok: false, error: res.error ?? 'تعذر إلغاء الطلب' };
    }
    setState(res.state);
    void upsertOrderInSupabase(res.order);
    if (targetOrder) {
      emitPushForOrder(
        { id: targetOrder.id, merchantName: targetOrder.merchantName, status: 'cancelled' },
        targetOrder.status
      );
      dispatchSupabaseOrderNotifications('order_cancelled', res.order);
    }
    return { ok: true };
  };

  const handleUpdateSettings = (settings: AdminSettings) => {
    setState((prev) => ({
      ...prev,
      settings,
    }));
    void upsertAppSettingsInSupabase(settings).then((res) => {
      setState((prev) => ({
        ...prev,
        settings: res.settings,
      }));
    });
  };

  const approvedMerchant = authMerchantId
    ? state.merchants.find((m) => m.id === authMerchantId && m.status === 'approved') ?? null
    : null;
  const approvedCourier = authCourierId
    ? state.couriers.find(
        (c) => c.id === authCourierId && getCourierStatus(c) === 'approved'
      ) ?? null
    : null;

  const authenticatedPushIdentity = resolveAuthenticatedUserId({
    role,
    authCustomerPhone,
    customers: state.customers,
    approvedMerchantId: approvedMerchant?.id ?? null,
    approvedCourierId: approvedCourier?.id ?? null,
  });

  useEffect(() => {
    if (!authenticatedPushIdentity) return;
    loginOneSignalUser(authenticatedPushIdentity.userId, {
      role: authenticatedPushIdentity.userRole,
      city: ONESIGNAL_DEFAULT_CITY,
    });
  }, [authenticatedPushIdentity?.userId, authenticatedPushIdentity?.userRole]);

  const customerRoleNotifications = authCustomerPhone
    ? filterNotificationsForAudience(inAppNotifications, {
        role: 'customer',
        userId:
          authenticatedPushIdentity?.userRole === 'customer'
            ? authenticatedPushIdentity.userId
            : authCustomerPhone,
      })
    : [];
  const merchantRoleNotifications = approvedMerchant
    ? filterNotificationsForAudience(inAppNotifications, {
        role: 'merchant',
        userId: approvedMerchant.id,
      })
    : [];
  const courierRoleNotifications = approvedCourier
    ? filterNotificationsForAudience(inAppNotifications, {
        role: 'courier',
        userId: approvedCourier.id,
      })
    : [];
  const adminRoleNotifications = filterNotificationsForAudience(inAppNotifications, {
    role: 'admin',
    userId: 'admin',
  });

  useEffect(() => {
    if (role !== 'admin' || !isAdminAuthenticated || !isSupabaseProductionReady()) return;
    let active = true;
    void fetchAdminNotificationsFromSupabase(30).then((rows) => {
      if (!active || rows.length === 0) return;
      const mappedEntries: PushNotificationEntry[] = rows.map((row) => ({
        id: `sb-admin-${row.id}`,
        orderId: row.orderId,
        merchantName: row.merchantName,
        prevStatus: 'pending_courier',
        nextStatus: 'pending_courier',
        statusLabel:
          row.eventType === 'merchant_auto_approved'
            ? 'قبول تلقائي'
            : row.eventType === 'new_onboarding_application'
              ? 'طلب انضمام'
              : 'إشعار إداري',
        title: row.title,
        message: row.body,
        tone: row.eventType === 'merchant_auto_approved' ? 'success' : 'active',
        createdAt: row.createdAt,
        isRead: row.isRead,
        channel: 'in_app_fallback',
        recipientRole: 'admin',
        recipientUserId: 'admin',
      }));
      setInAppNotifications((prev) => {
        const existingKeys = new Set(
          prev.map((p) => `${p.orderId}|${p.title}|${p.recipientRole ?? ''}`)
        );
        const fresh = mappedEntries.filter(
          (entry) => !existingKeys.has(`${entry.orderId}|${entry.title}|admin`)
        );
        return fresh.length > 0 ? appendPushNotifications(prev, fresh, 120) : prev;
      });
    });
    return () => {
      active = false;
    };
  }, [role, isAdminAuthenticated, state.merchants.length]);

  const activePortalScreenKey = resolveActivePortalScreenKey({
    role,
    isAdminAuthenticated,
    adminIdentifier: adminSession?.identifier ?? null,
    approvedMerchantId: approvedMerchant?.id ?? null,
    approvedCourierId: approvedCourier?.id ?? null,
    authCustomerPhone,
    authPromptRole,
    pendingApplicantRole: pendingApplicantSession?.role ?? null,
    pendingApplicantAccountId: pendingApplicantSession?.accountId ?? null,
  });

  useLayoutEffect(() => {
    return scrollViewportToTop({ blurActiveInput: true });
  }, [activePortalScreenKey]);

  const handleSelectRoleOption = (selected: Exclude<UserRole, 'start' | 'admin'>) => {
    if (selected === 'customer') {
      if (authCustomerPhone) {
        setAuthPromptRole(null);
        setRole('customer');
        if (pendingCheckoutAfterAuth) {
          setPendingCheckoutAfterAuth(false);
          setRequestedMarketTab({ tab: 'cart', nonce: Date.now() });
        } else {
          setRequestedMarketTab({ tab: 'market', nonce: Date.now() });
        }
      } else {
        setAuthPromptRole('customer');
      }
      return;
    }

    if (selected === 'merchant') {
      if (approvedMerchant) {
        setAuthPromptRole(null);
        if (pendingCheckoutAfterAuth) {
          setPendingCheckoutAfterAuth(false);
          setRole('customer');
          setRequestedMarketTab({ tab: 'cart', nonce: Date.now() });
        } else if (pendingPrescriptionDraft || pendingGroceryListDraft) {
          setRole('customer');
          setRequestedMarketTab({ tab: 'market', nonce: Date.now() });
        } else {
          setRole('merchant');
        }
      } else {
        setAuthPromptRole('merchant');
      }
      return;
    }

    if (approvedCourier) {
      setAuthPromptRole(null);
      if (pendingCheckoutAfterAuth) {
        setPendingCheckoutAfterAuth(false);
        setRole('customer');
        setRequestedMarketTab({ tab: 'cart', nonce: Date.now() });
      } else if (pendingPrescriptionDraft || pendingGroceryListDraft) {
        setRole('customer');
        setRequestedMarketTab({ tab: 'market', nonce: Date.now() });
      } else {
        setRole('courier');
      }
    } else {
      setAuthPromptRole('courier');
    }
  };

  const anyUserSignedIn = isAnyUserSignedIn({
    isCustomerAuthenticated: Boolean(authCustomerPhone),
    authenticatedMerchantId: approvedMerchant?.id,
    authenticatedCourierId: approvedCourier?.id,
  });

  const activeReelUserId = authCustomerPhone
    ? `customer:${normalizeDigits(authCustomerPhone)}`
    : approvedMerchant
      ? `merchant:${approvedMerchant.id}`
      : approvedCourier
        ? `courier:${approvedCourier.id}`
        : getOrCreateReelGuestUserId();

  const handleRequireMarketAuth = (reason: 'checkout' | 'add-product' | 'role-select') => {
    if (anyUserSignedIn) {
      setPendingCheckoutAfterAuth(false);
      setRequestedMarketTab({
        tab: 'account',
        nonce: Date.now(),
        showRoleOptions: false,
      });
      return;
    }

    if (reason === 'role-select' || reason === 'add-product') {
      setActiveTrackingOrderId(null);
      setPendingCheckoutAfterAuth(false);
      setPendingPrescriptionDraft(null);
      setPendingGroceryListDraft(null);
      setRequestedMarketTab({
        tab: 'account',
        nonce: Date.now(),
        showRoleOptions: true,
      });
      return;
    }

    setPendingPrescriptionDraft(null);
    setPendingGroceryListDraft(null);
    setPendingCheckoutAfterAuth(true);
    setRequestedMarketTab({
      tab: 'account',
      nonce: Date.now(),
      showRoleOptions: true,
      promptMessage: 'لإتمام طلبك، اختر نوع الحساب (زبون / تاجر / مندوب) وسجّل دخولك أولاً',
    });
  };

  const handleRequirePrescriptionAuth = (draft: PrescriptionDraftPayload) => {
    setPendingCheckoutAfterAuth(false);
    setPendingGroceryListDraft(null);
    setPendingPrescriptionDraft(draft);
    setRequestedMarketTab({
      tab: 'account',
      nonce: Date.now(),
      promptMessage: 'لإرسال الوصفة الطبية للصيدلية، اختر نوع الحساب وسجّل دخولك أولاً',
    });
  };

  const handleRequireGroceryListAuth = (draft: GroceryListDraftPayload) => {
    setPendingCheckoutAfterAuth(false);
    setPendingPrescriptionDraft(null);
    setPendingGroceryListDraft(draft);
    const targetStore = state.merchants.find((m) => m.id === draft.merchantId);
    const isMarket = isSupermarketMerchant(targetStore);
    setRequestedMarketTab({
      tab: 'account',
      nonce: Date.now(),
      promptMessage: isMarket
        ? 'لإرسال قائمة مشترياتك للماركت، اختر نوع الحساب وسجّل دخولك أولاً'
        : 'لإرسال قائمة مسواكك للمتجر، اختر نوع الحساب وسجّل دخولك أولاً',
    });
  };

  const returnToMarketHome = () => {
    setAuthPromptRole(null);
    setPendingCheckoutAfterAuth(false);
    setRequestedMarketTab({ tab: 'market', nonce: Date.now() });
    setRole('customer');
  };

  const renderApplicantReviewScreenIfTracked = (
    targetRole: 'merchant' | 'courier',
    onBackAction: () => void
  ): React.ReactNode | null => {
    if (!pendingApplicantSession || pendingApplicantSession.role !== targetRole) {
      return null;
    }

    if (targetRole === 'merchant') {
      const target = state.merchants.find((m) => m.id === pendingApplicantSession.accountId);
      if (!target || target.status === 'blocked') return null;
      return (
        <ApplicantReviewStatusScreen
          role="merchant"
          status={target.status}
          displayName={target.storeName}
          secondaryName={target.ownerName}
          phone={target.phone}
          submittedAt={target.submittedAt ?? pendingApplicantSession.submittedAt}
          rejectionReason={target.rejectionReason}
          settings={state.settings}
          theme={theme}
          onToggleTheme={handleToggleTheme}
          onBackHome={onBackAction}
          onEditAndResubmit={() => updatePendingApplicantSession(null)}
          onEnterApprovedPortal={
            target.status === 'approved'
              ? () => {
                  saveMerchantAuthId(target.id);
                  setAuthMerchantId(target.id);
                  loginOneSignalUser(target.id, {
                    role: 'merchant',
                    city: ONESIGNAL_DEFAULT_CITY,
                  });
                  updatePendingApplicantSession(null);
                  setAuthPromptRole(null);
                  setRole('merchant');
                }
              : undefined
          }
        />
      );
    }

    const target = state.couriers.find((c) => c.id === pendingApplicantSession.accountId);
    if (!target) return null;
    const status = getCourierStatus(target);
    if (status === 'blocked') return null;

    return (
      <ApplicantReviewStatusScreen
        role="courier"
        status={status}
        displayName={target.name}
        secondaryName={
          [target.vehicleInfo, target.plateNumber].filter(Boolean).join(' · ') || undefined
        }
        phone={target.phone}
        submittedAt={target.submittedAt ?? pendingApplicantSession.submittedAt}
        rejectionReason={target.rejectionReason}
        settings={state.settings}
        theme={theme}
        onToggleTheme={handleToggleTheme}
        onBackHome={onBackAction}
        onEditAndResubmit={() => updatePendingApplicantSession(null)}
        onEnterApprovedPortal={
          status === 'approved'
            ? () => {
                saveCourierAuthId(target.id);
                setAuthCourierId(target.id);
                loginOneSignalUser(target.id, {
                  role: 'courier',
                  city: ONESIGNAL_DEFAULT_CITY,
                });
                updatePendingApplicantSession(null);
                setAuthPromptRole(null);
                setRole('courier');
              }
            : undefined
        }
      />
    );
  };

  let content: React.ReactNode;

  if (role === 'admin' && isAdminAuthenticated) {
    content = (
      <AdminDashboard
        state={state}
        adminIdentifier={adminSession?.identifier ?? null}
        notifications={adminRoleNotifications}
        onMarkNotificationRead={handleMarkNotificationRead}
        onMarkAllNotificationsRead={() =>
          handleMarkAllNotificationsReadForAudience('admin', 'admin')
        }
        supabaseSyncErrors={supabaseSyncErrors}
        isSyncingFromSupabase={isSyncingFromSupabase}
        onRefreshFromSupabase={() => {
          void syncFromSupabase({ force: true });
        }}
        onExitAdmin={returnToMarketHome}
        onLogoutAdmin={handleLogoutAdmin}
        onUpdateMerchantStatus={handleUpdateMerchantStatus}
        onApproveMerchantApplication={handleApproveMerchantApplication}
        onRejectMerchantApplication={handleRejectMerchantApplication}
        onToggleMerchantVerified={handleToggleMerchantVerified}
        onUpdateMerchantCommission={handleUpdateMerchantCommission}
        onUpdateMerchantBillingPlan={handleUpdateMerchantBillingPlan}
        onSaveMerchantBillingConfig={handleSaveMerchantBillingConfig}
        onActivateMerchantSubscription={handleActivateMerchantSubscription}
        onAddMerchant={handleAddMerchant}
        onUpdateMerchantAccessCode={handleUpdateMerchantAccessCode}
        onDeleteMerchant={handleDeleteMerchant}
        onUpdateCourierStatus={handleUpdateCourierStatus}
        onApproveCourierApplication={handleApproveCourierApplication}
        onRejectCourierApplication={handleRejectCourierApplication}
        onDeleteCourier={handleDeleteCourier}
        onUpdateMerchantSettlementCycle={handleUpdateMerchantSettlementCycle}
        onSettleMerchantAccount={handleSettleMerchantAccount}
        onSettleCourierAccount={handleSettleCourierAccount}
        onProcessCourierWithdrawal={handleProcessCourierWithdrawal}
        onAssignCourierToOrder={handleAdminAssignCourier}
        onChangeOrderStatus={handleAdminChangeOrderStatus}
        onCancelOrderWithReason={handleCancelOrder}
        onDeleteReel={handleDeleteReel}
        onUpdateSettings={handleUpdateSettings}
      />
    );
  } else if (role === 'merchant') {
    if (!approvedMerchant) {
      content = renderApplicantReviewScreenIfTracked('merchant', returnToMarketHome) ?? (
        <PhoneAuthScreen
          role="merchant"
          state={state}
          theme={theme}
          onToggleTheme={handleToggleTheme}
          onBack={returnToMarketHome}
          onOpenPrivacyPolicy={() => setShowPrivacyPolicy(true)}
          onSubmitCustomer={handleCustomerAuth}
          onSubmitMerchant={handleMerchantAuth}
          onSubmitCourier={handleCourierAuth}
          onLoginCustomerWithCode={handleLoginCustomerWithCode}
          onLoginMerchantWithCode={handleLoginMerchantWithCode}
          onLoginCourierWithCode={handleLoginCourierWithCode}
        />
      );
    } else {
      content = (
        <MerchantView
          state={state}
          selectedMerchantId={approvedMerchant.id}
          theme={theme}
          currentReelUserId={activeReelUserId}
          notifications={merchantRoleNotifications}
          onMarkNotificationRead={handleMarkNotificationRead}
          onMarkAllNotificationsRead={() =>
            handleMarkAllNotificationsReadForAudience('merchant', approvedMerchant.id)
          }
          onToggleTheme={handleToggleTheme}
          onPublishProduct={handlePublishProduct}
          onUpdateProduct={handleUpdateProduct}
          onDeleteProduct={handleDeleteProduct}
          onPublishReel={handlePublishReel}
          onUpdateReel={handleUpdateReel}
          onDeleteReel={handleDeleteReel}
          onToggleReelLike={handleToggleReelLike}
          onUpdateMerchantProfile={handleUpdateMerchantProfile}
          onUpdateMerchantSettlementCycle={handleUpdateMerchantSettlementCycle}
          onConfirmOrder={handleConfirmMerchantOrder}
          onCreateExternalDeliveryOrder={handleCreateExternalDeliveryOrder}
          onPreparePrescriptionOrder={handlePreparePrescriptionOrder}
          onRejectPrescriptionByPharmacy={handleRejectPrescriptionByPharmacy}
          onLogoutAuth={() => {
            logoutOneSignalUser();
            saveMerchantAuthId(null);
            setAuthMerchantId(null);
            saveActiveRole('customer');
            returnToMarketHome();
          }}
          onSwitchRole={returnToMarketHome}
          onOpenPrivacyPolicy={() => setShowPrivacyPolicy(true)}
          onOpenTermsAndConditions={() => setShowTermsAndConditions(true)}
        />
      );
    }
  } else if (role === 'courier') {
    if (!approvedCourier) {
      content = renderApplicantReviewScreenIfTracked('courier', returnToMarketHome) ?? (
        <PhoneAuthScreen
          role="courier"
          state={state}
          theme={theme}
          onToggleTheme={handleToggleTheme}
          onBack={returnToMarketHome}
          onOpenPrivacyPolicy={() => setShowPrivacyPolicy(true)}
          onSubmitCustomer={handleCustomerAuth}
          onSubmitMerchant={handleMerchantAuth}
          onSubmitCourier={handleCourierAuth}
          onLoginCustomerWithCode={handleLoginCustomerWithCode}
          onLoginMerchantWithCode={handleLoginMerchantWithCode}
          onLoginCourierWithCode={handleLoginCourierWithCode}
        />
      );
    } else {
      content = (
        <CourierView
          state={state}
          selectedCourierId={approvedCourier.id}
          theme={theme}
          notifications={courierRoleNotifications}
          onMarkNotificationRead={handleMarkNotificationRead}
          onMarkAllNotificationsRead={() =>
            handleMarkAllNotificationsReadForAudience('courier', approvedCourier.id)
          }
          onToggleTheme={handleToggleTheme}
          onAcceptOrder={handleAcceptOrder}
          onRejectOrderOffer={handleRejectOrderOffer}
          onCancelOrder={handleCourierCancelOrder}
          onUpdateOrderStep={handleUpdateOrderStep}
          onUpdateCourierLocation={handleUpdateCourierLocation}
          onToggleAvailability={handleToggleCourierAvailability}
          onRequestWithdrawal={handleRequestCourierWithdrawal}
          onLogoutAuth={() => {
            logoutOneSignalUser();
            saveCourierAuthId(null);
            setAuthCourierId(null);
            saveActiveRole('customer');
            returnToMarketHome();
          }}
          onSwitchRole={returnToMarketHome}
        />
      );
    }
  } else if (authPromptRole) {
    const trackedReviewScreen =
      authPromptRole === 'merchant' || authPromptRole === 'courier'
        ? renderApplicantReviewScreenIfTracked(authPromptRole, () => setAuthPromptRole(null))
        : null;
    content = trackedReviewScreen ?? (
      <PhoneAuthScreen
        role={authPromptRole}
        state={state}
        theme={theme}
        onToggleTheme={handleToggleTheme}
        onBack={() => setAuthPromptRole(null)}
        onOpenPrivacyPolicy={() => setShowPrivacyPolicy(true)}
        onSubmitCustomer={handleCustomerAuth}
        onSubmitMerchant={handleMerchantAuth}
        onSubmitCourier={handleCourierAuth}
        onLoginCustomerWithCode={handleLoginCustomerWithCode}
        onLoginMerchantWithCode={handleLoginMerchantWithCode}
        onLoginCourierWithCode={handleLoginCourierWithCode}
      />
    );
  } else {
    content = (
      <CustomerView
        state={state}
        cart={cart}
        activeOrderId={activeTrackingOrderId}
        theme={theme}
        isCustomerAuthenticated={Boolean(authCustomerPhone)}
        authenticatedMerchant={approvedMerchant}
        authenticatedCourier={approvedCourier}
        activePushUserId={authenticatedPushIdentity?.userId ?? null}
        notifications={customerRoleNotifications}
        onMarkNotificationRead={handleMarkNotificationRead}
        onMarkAllNotificationsRead={() =>
          handleMarkAllNotificationsReadForAudience(
            'customer',
            authenticatedPushIdentity?.userRole === 'customer'
              ? authenticatedPushIdentity.userId
              : approvedMerchant?.id ?? approvedCourier?.id ?? null
          )
        }
        currentReelUserId={activeReelUserId}
        onToggleReelLike={handleToggleReelLike}
        onToggleProductLike={handleToggleProductLike}
        onPublishReel={handlePublishReel}
        onDeleteReel={handleDeleteReel}
        requestedTab={requestedMarketTab}
        pendingPrescriptionDraft={pendingPrescriptionDraft}
        onClearPendingPrescriptionDraft={() => setPendingPrescriptionDraft(null)}
        onRequirePrescriptionAuth={handleRequirePrescriptionAuth}
        onPlacePrescriptionOrder={handlePlacePrescriptionOrder}
        onApprovePrescriptionQuote={handleApprovePrescriptionQuote}
        onRejectPrescriptionQuote={handleRejectPrescriptionQuote}
        pendingGroceryListDraft={pendingGroceryListDraft}
        onClearPendingGroceryListDraft={() => setPendingGroceryListDraft(null)}
        onRequireGroceryListAuth={handleRequireGroceryListAuth}
        onPlaceGroceryListOrder={handlePlaceGroceryListOrder}
        onOpenNotifications={() => {
          setIsOrdersDrawerOpen(true);
        }}
        onToggleTheme={handleToggleTheme}
        onAddToCart={handleAddToCart}
        onUpdateCartQty={handleUpdateCartQty}
        onRemoveFromCart={handleRemoveFromCart}
        onPlaceOrder={handlePlaceOrder}
        onUpdateCustomerLocation={handleUpdateCustomerLocation}
        onUpdateCustomerProfile={handleUpdateCustomerProfile}
        onSelectTrackingOrder={setActiveTrackingOrderId}
        onUpdateOrderStep={handleUpdateOrderStep}
        onCancelOrder={handleCustomerCancelOrder}
        onRateOrder={handleRateOrder}
        onRateProduct={handleRateProduct}
        onLogoutAuth={() => {
          logoutOneSignalUser();
          saveCustomerAuthPhone(null);
          setAuthCustomerPhone(null);
          saveMerchantAuthId(null);
          setAuthMerchantId(null);
          saveCourierAuthId(null);
          setAuthCourierId(null);
          saveActiveRole('customer');
          setActiveTrackingOrderId(null);
          setPendingPrescriptionDraft(null);
          setPendingGroceryListDraft(null);
          setLivePushToasts([]);
          setPendingCustomerToasts([]);
          setIsOrdersDrawerOpen(false);
        }}
        onSelectRoleOption={handleSelectRoleOption}
        onRequireAuth={handleRequireMarketAuth}
        isAdminAuthenticated={isAdminAuthenticated}
        adminIdentifier={adminSession?.identifier ?? null}
        onOpenAdmin={handleOpenAdminAfterLogin}
        onReturnToAdmin={handleReturnToAdmin}
        onLogoutAdmin={handleLogoutAdmin}
        onUpdateSettings={handleUpdateSettings}
        onOpenPrivacyPolicy={() => setShowPrivacyPolicy(true)}
        pendingDeepLink={pendingDeepLink}
        onConsumeDeepLink={() => setPendingDeepLink(null)}
        onActiveTabChange={setCustomerActiveTab}
      />
    );
  }

  return (
    <>
      {content}
      {!(role === 'admin' && isAdminAuthenticated) &&
        !(role === 'merchant' && approvedMerchant && !authPromptRole) && (
        <footer
          data-testid="app-footer"
          className={`bg-white dark:bg-[#11192C] border-t border-slate-200 dark:border-slate-800 pt-2 px-2.5 text-center ${
            role === 'customer' && !authPromptRole ? 'pb-[70px] md:pb-2.5' : 'pb-2.5'
          }`}
        >
          <div className="max-w-6xl mx-auto flex flex-col items-center gap-1.5 text-[10px] sm:text-[11px] leading-tight">
            <div className="flex flex-wrap items-center justify-center gap-x-2 gap-y-1">
              <span className="font-bold text-slate-600 dark:text-slate-400">
                شوملي مول · سوق قضاء الشوملي المحلي
              </span>
              {!(role === 'customer' && !authPromptRole && customerActiveTab === 'account') && (
                <>
                  <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
                    |
                  </span>
                  <SupportWhatsAppFooterLinks
                    audience={resolveSupportAudienceForContext(role, authPromptRole)}
                    settings={state.settings}
                  />
                  <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
                    |
                  </span>
                  <button
                    type="button"
                    data-testid="footer-privacy-link"
                    aria-label={PRIVACY_POLICY_TITLE}
                    onClick={() => setShowPrivacyPolicy(true)}
                    className="font-bold text-[#1D63D8] dark:text-[#60A5FA] hover:text-[#083B9C] dark:hover:text-[#F5D076] underline cursor-pointer whitespace-nowrap"
                  >
                    سياسة الخصوصية
                  </button>
                  <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
                    |
                  </span>
                  <button
                    type="button"
                    data-testid="footer-terms-link"
                    aria-label={TERMS_AND_CONDITIONS_TITLE}
                    onClick={() => setShowTermsAndConditions(true)}
                    className="font-bold text-[#1D63D8] dark:text-[#60A5FA] hover:text-[#083B9C] dark:hover:text-[#F5D076] underline cursor-pointer whitespace-nowrap"
                  >
                    الشروط والأحكام
                  </button>
                </>
              )}
            </div>
          </div>
        </footer>
      )}
      {showPrivacyPolicy && (
        <div
          className="fixed inset-0 z-[70] w-full h-[100dvh] overflow-y-auto overscroll-contain bg-[#0B1120] animate-modal-sheet-in"
          role="dialog"
          aria-modal="true"
          aria-label={PRIVACY_POLICY_TITLE}
        >
          <PrivacyPolicyPage
            theme={theme}
            onToggleTheme={handleToggleTheme}
            onBack={() => setShowPrivacyPolicy(false)}
          />
        </div>
      )}
      {showTermsAndConditions && (
        <div
          className="fixed inset-0 z-[70] w-full h-[100dvh] overflow-y-auto overscroll-contain bg-[#0B1120] animate-modal-sheet-in"
          role="dialog"
          aria-modal="true"
          aria-label={TERMS_AND_CONDITIONS_TITLE}
        >
          <TermsAndConditionsPage
            onBack={() => setShowTermsAndConditions(false)}
          />
        </div>
      )}
      {deletedAccountNotice && (
        <div
          role="alert"
          data-testid="deleted-account-notice-banner"
          className="fixed top-4 inset-x-3 sm:inset-x-auto sm:left-1/2 sm:-translate-x-1/2 sm:w-[420px] max-w-[440px] mx-auto z-[75] rounded-2xl bg-white/95 dark:bg-[#131C31]/95 backdrop-blur-md border border-slate-200/80 dark:border-slate-700/80 shadow-xl shadow-slate-900/15 dark:shadow-black/50 px-4 py-3.5 flex items-center gap-3 animate-toast-slide-in"
        >
          <span className="w-10 h-10 rounded-full bg-red-50 text-red-600 dark:bg-red-500/15 dark:text-red-400 flex items-center justify-center shrink-0">
            <AlertTriangle className="w-5 h-5" aria-hidden="true" />
          </span>
          <p className="flex-1 min-w-0 text-xs sm:text-sm font-bold text-slate-900 dark:text-white leading-snug">
            {deletedAccountNotice}
          </p>
          <button
            type="button"
            data-testid="dismiss-deleted-account-notice-btn"
            aria-label="إغلاق إشعار حذف الحساب"
            onClick={() => setDeletedAccountNotice(null)}
            className="w-8 h-8 rounded-full flex items-center justify-center shrink-0 text-slate-400 hover:text-slate-700 hover:bg-slate-100 dark:hover:text-slate-200 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      )}
      <OrderStatusToast
        notifications={anyUserSignedIn ? livePushToasts : []}
        activeOrderId={activeTrackingOrderId}
        onDismiss={handleDismissLiveToast}
        onTrackOrder={
          role === 'customer' && anyUserSignedIn
            ? (orderId) => {
                setIsOrdersDrawerOpen(false);
                setActiveTrackingOrderId(orderId);
              }
            : undefined
        }
      />
      <PushNotificationsCenter
        isOpen={isOrdersDrawerOpen && role === 'customer' && !authPromptRole && anyUserSignedIn}
        onClose={() => setIsOrdersDrawerOpen(false)}
        onTrackOrder={
          role === 'customer' ? (orderId) => setActiveTrackingOrderId(orderId) : undefined
        }
        orders={state.orders}
        isCustomerAuthenticated={anyUserSignedIn}
        buyerMerchantId={!authCustomerPhone ? approvedMerchant?.id : undefined}
        buyerCourierId={!authCustomerPhone ? approvedCourier?.id : undefined}
        onRequireCustomerAuth={() => {
          setIsOrdersDrawerOpen(false);
          if (anyUserSignedIn) return;
          setPendingCheckoutAfterAuth(false);
          setRequestedMarketTab({
            tab: 'account',
            nonce: Date.now(),
            promptMessage: 'لعرض ومتابعة طلباتك، سجّل دخولك كـ زبون أولاً',
          });
        }}
        onApprovePrescriptionQuote={handleApprovePrescriptionQuote}
        onRejectPrescriptionQuote={handleRejectPrescriptionQuote}
      />
    </>
  );
}
