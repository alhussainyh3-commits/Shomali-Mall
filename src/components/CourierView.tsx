import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bike,
  Landmark,
  CheckCircle2,
  LogOut,
  AlertTriangle,
  Star,
  Wallet,
  X,
  KeyRound,
  Home,
  FileText,
  ClipboardList,
  XCircle,
  Eye,
  EyeOff,
  Copy,
  Check,
  Navigation,
  Clock,
  BellRing,
  Loader2,
  MapPin,
  Phone,
  SkipForward,
  Store,
} from 'lucide-react';
import type {
  AppState,
  GeoCoordinates,
  OrderTrackingStep,
  WithdrawalPayoutMethod,
} from '../types/marketplace';
import { formatIQD } from '../utils/marketplace';
import {
  EXTERNAL_DELIVERY_BADGE_LABEL,
  getExternalOrderNotes,
  isExternalDeliveryOrder,
} from '../utils/externalDelivery';
import {
  ORDER_ALREADY_CLAIMED_MESSAGE,
  TARGETED_NEAREST_BADGE_LABEL,
  formatDistanceToStoreAr,
  getCourierVisibleDispatchOrders,
} from '../utils/courierDispatch';
import {
  calculateDistanceKm,
  resolveShomaliLocation,
  watchBrowserGeolocation,
} from '../utils/geolocation';
import { formatCancellationTime } from '../utils/orderCancellation';
import {
  WITHDRAWAL_METHOD_LABELS,
  computeCourierCashAccountsSummary,
  computeCourierWalletSummary,
} from '../utils/courierWallet';
import { getCourierSettlementBlockStatus } from '../utils/deliveryPricing';
import {
  formatCourierDisplayAddress,
  getCourierAssignedCancelledAlerts,
  getCourierCancelledHistoryOrders,
  loadDismissedCancelledOrderIds,
  maskCourierAccessCode,
  saveDismissedCancelledOrderIds,
} from '../utils/courierDashboard';
import type { ThemeMode } from '../utils/theme';
import { ResilientImage } from './ResilientImage';
import { ThemeToggleButton } from './ThemeToggleButton';
import { FullScreenModal } from './FullScreenModal';
import { CourierActiveOrderCard } from './CourierActiveOrderCard';
import { CourierPreviousOrdersHistory } from './CourierPreviousOrdersHistory';
import { CourierWalletSettlementTab } from './CourierWalletSettlementTab';
import { SupportWhatsAppCard } from './SupportWhatsAppCard';
import { PushNotificationPromptButton } from './PushNotificationPromptButton';
import { NotificationsBellTray } from './NotificationsBellTray';

interface CourierViewProps {
  state: AppState;
  selectedCourierId: string;
  theme: ThemeMode;
  notifications?: AppState['pushNotifications'];
  onMarkNotificationRead?: (notificationId: string) => void;
  onMarkAllNotificationsRead?: () => void;
  onToggleTheme: () => void;
  onAcceptOrder: (
    orderId: string,
    courierId: string
  ) => Promise<{ ok: boolean; alreadyTaken?: boolean; message?: string }> | void;
  onRejectOrderOffer?: (
    orderId: string,
    courierId: string
  ) => Promise<{ ok: boolean; message?: string }> | void;
  onCancelOrder: (
    orderId: string,
    courierId: string,
    reason: string
  ) => { ok: boolean; error?: string };
  onUpdateOrderStep: (
    orderId: string,
    nextStep: Extract<OrderTrackingStep, 'at_store' | 'on_the_way' | 'delivered'>
  ) => void;
  onUpdateCourierLocation?: (courierId: string, zone: string, coords: GeoCoordinates) => void;
  onToggleAvailability: (courierId: string, isAvailable: boolean) => void;
  onRequestWithdrawal: (
    courierId: string,
    payload: {
      amount: number;
      method: WithdrawalPayoutMethod;
      destinationNote?: string;
    }
  ) => { ok: boolean; message?: string; error?: string };
  onLogoutAuth: () => void;
  onSwitchRole: () => void;
}

function playTargetedOfferChime(): void {
  if (typeof window === 'undefined') return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const notes = [880, 1174.66];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.14);
      gain.gain.setValueAtTime(0.08, now + idx * 0.14);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.14 + 0.22);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.14);
      osc.stop(now + idx * 0.14 + 0.24);
    });
  } catch {
    // Ignore autoplay/audio context blocks gracefully
  }
}

export function CourierView({
  state,
  selectedCourierId,
  theme,
  notifications = [],
  onMarkNotificationRead,
  onMarkAllNotificationsRead,
  onToggleTheme,
  onAcceptOrder,
  onRejectOrderOffer,
  onCancelOrder,
  onUpdateOrderStep,
  onUpdateCourierLocation,
  onToggleAvailability,
  onRequestWithdrawal,
  onLogoutAuth,
  onSwitchRole,
}: CourierViewProps) {
  const courier =
    state.couriers.find((c) => c.id === selectedCourierId) ?? state.couriers[0];

  const isAvailable = courier.isAvailable !== false;
  const [dispatchNowMs, setDispatchNowMs] = useState<number>(() => Date.now());
  const [claimingOrderId, setClaimingOrderId] = useState<string | null>(null);
  const [rejectingOrderId, setRejectingOrderId] = useState<string | null>(null);
  const [dispatchFeedback, setDispatchFeedback] = useState<{
    tone: 'warning' | 'info' | 'success';
    message: string;
  } | null>(null);
  const [targetedOfferAlert, setTargetedOfferAlert] = useState<{
    orderId: string;
    merchantName: string;
    distanceLabel: string;
  } | null>(null);
  const alertedOfferIdsRef = useRef<Set<string>>(new Set());
  const lastGpsSyncRef = useRef<{ at: number; coords?: GeoCoordinates }>({ at: 0 });
  const feedbackTimerRef = useRef<number | null>(null);

  const hasPendingOrders = useMemo(
    () => state.orders.some((o) => o.status === 'pending_courier' && !o.courierId),
    [state.orders]
  );

  const dispatchResult = useMemo(
    () =>
      getCourierVisibleDispatchOrders({
        courier,
        couriers: state.couriers,
        orders: state.orders,
        merchants: state.merchants,
        debtLimitIqd: state.settings.courierDebtLimitIqd,
        nowMs: dispatchNowMs,
      }),
    [
      courier,
      state.couriers,
      state.orders,
      state.merchants,
      state.settings.courierDebtLimitIqd,
      dispatchNowMs,
    ]
  );

  const availableOrderItems = dispatchResult.items;
  const myActiveOrders = state.orders.filter(
    (o) =>
      o.courierId === courier.id &&
      (o.status === 'at_store' || o.status === 'on_the_way')
  );
  const myCompletedOrders = state.orders.filter(
    (o) => o.courierId === courier.id && o.status === 'delivered'
  );
  const myCancelledHistoryOrders = useMemo(
    () => getCourierCancelledHistoryOrders(state.orders, courier.id),
    [state.orders, courier.id]
  );

  // Persisted list of cancelled order IDs already acknowledged by this courier
  const [dismissedCancelledIds, setDismissedCancelledIds] = useState<string[]>(() =>
    loadDismissedCancelledOrderIds(courier.id)
  );

  useEffect(() => {
    setDismissedCancelledIds(loadDismissedCancelledOrderIds(courier.id));
  }, [courier.id]);

  // Keep 1-second timer running when courier is busy and pending orders exist so 60s countdowns & escalations stay real-time
  useEffect(() => {
    if (!hasPendingOrders || dispatchResult.courierState !== 'busy') return;
    setDispatchNowMs(Date.now());
    const interval = window.setInterval(() => {
      setDispatchNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(interval);
  }, [hasPendingOrders, dispatchResult.courierState]);

  // Keep live GPS coordinates synced to Supabase while online so nearest-courier distance is accurate
  useEffect(() => {
    if (!isAvailable || !onUpdateCourierLocation) return;
    const stopWatch = watchBrowserGeolocation((coords) => {
      const now = Date.now();
      const prev = lastGpsSyncRef.current;
      const movedEnough =
        !prev.coords ||
        calculateDistanceKm([prev.coords.lat, prev.coords.lng], [coords.lat, coords.lng]) >= 0.04;
      if (!movedEnough && now - prev.at < 15_000) return;
      lastGpsSyncRef.current = { at: now, coords };
      const resolved = resolveShomaliLocation(coords);
      onUpdateCourierLocation(courier.id, resolved.nearestNeighborhood, coords);
    });
    return () => stopWatch();
  }, [isAvailable, courier.id, onUpdateCourierLocation]);

  // Trigger a prominent alert & soft chime whenever a busy-mode nearest-courier offer is routed to this courier
  useEffect(() => {
    const targetedItems = availableOrderItems.filter((item) => item.isTargetedNearest);
    if (targetedItems.length === 0) {
      setTargetedOfferAlert(null);
      return;
    }
    const newestTargeted = targetedItems[0];
    if (!alertedOfferIdsRef.current.has(newestTargeted.order.id)) {
      alertedOfferIdsRef.current.add(newestTargeted.order.id);
      const distanceLabel = formatDistanceToStoreAr(newestTargeted.distanceToStoreKm);
      setTargetedOfferAlert({
        orderId: newestTargeted.order.id,
        merchantName: newestTargeted.order.merchantName,
        distanceLabel,
      });
      playTargetedOfferChime();
      if (
        typeof Notification !== 'undefined' &&
        Notification.permission === 'granted'
      ) {
        try {
          new Notification(TARGETED_NEAREST_BADGE_LABEL, {
            body: `طلب جديد من ${newestTargeted.order.merchantName} (${distanceLabel}) — لديك 60 ثانية للقبول`,
            tag: `targeted-offer-${newestTargeted.order.id}`,
          });
        } catch {
          // Ignore notification constructor restrictions in iframes
        }
      }
    }
  }, [availableOrderItems]);

  useEffect(() => {
    return () => {
      if (feedbackTimerRef.current !== null) {
        window.clearTimeout(feedbackTimerRef.current);
      }
    };
  }, []);

  const showDispatchFeedback = (tone: 'warning' | 'info' | 'success', message: string) => {
    setDispatchFeedback({ tone, message });
    if (feedbackTimerRef.current !== null) {
      window.clearTimeout(feedbackTimerRef.current);
    }
    feedbackTimerRef.current = window.setTimeout(() => {
      setDispatchFeedback(null);
    }, 5500);
  };

  const handleAcceptOrderClick = async (orderId: string) => {
    if (isAcceptBlocked || claimingOrderId) return;
    setClaimingOrderId(orderId);
    try {
      const result = await onAcceptOrder(orderId, courier.id);
      if (result && !result.ok) {
        showDispatchFeedback(
          'warning',
          result.message ||
            (result.alreadyTaken ? ORDER_ALREADY_CLAIMED_MESSAGE : 'تعذر قبول الطلب حالياً.')
        );
      } else {
        setTargetedOfferAlert((prev) => (prev?.orderId === orderId ? null : prev));
      }
    } finally {
      setClaimingOrderId(null);
    }
  };

  const handleRejectOrderOfferClick = async (orderId: string) => {
    if (!onRejectOrderOffer || rejectingOrderId) return;
    setRejectingOrderId(orderId);
    try {
      const result = await onRejectOrderOffer(orderId, courier.id);
      setTargetedOfferAlert((prev) => (prev?.orderId === orderId ? null : prev));
      if (result?.message) {
        showDispatchFeedback(result.ok ? 'info' : 'warning', result.message);
      }
    } finally {
      setRejectingOrderId(null);
    }
  };

  // One-time top alert ONLY for orders that were actually assigned to this courier and got cancelled
  const activeCancelledAlerts = useMemo(
    () => getCourierAssignedCancelledAlerts(state.orders, courier.id, dismissedCancelledIds),
    [state.orders, courier.id, dismissedCancelledIds]
  );

  const handleDismissCancelledAlert = (orderId: string) => {
    setDismissedCancelledIds((prev) => {
      if (prev.includes(orderId)) return prev;
      const next = [...prev, orderId];
      saveDismissedCancelledOrderIds(courier.id, next);
      return next;
    });
  };

  const handleDismissAllCancelledAlerts = () => {
    setDismissedCancelledIds((prev) => {
      const next = Array.from(new Set([...prev, ...activeCancelledAlerts.map((o) => o.id)]));
      saveDismissedCancelledOrderIds(courier.id, next);
      return next;
    });
  };

  // Two primary tabs only: "الطلبات" & "المحفظة والتصفية"
  const [activeTab, setActiveTab] = useState<'orders' | 'wallet'>('orders');

  // Access code privacy toggle & copy feedback
  const [showAccessCode, setShowAccessCode] = useState(false);
  const [accessCodeCopied, setAccessCodeCopied] = useState(false);

  // Track which accepted orders have confirmed arrival at the store (Step 1 -> Step 2)
  const [arrivedAtStoreIds, setArrivedAtStoreIds] = useState<Record<string, boolean>>({});

  // Withdrawal modal state
  const [isWithdrawalModalOpen, setIsWithdrawalModalOpen] = useState(false);
  const [withdrawalAmount, setWithdrawalAmount] = useState('');
  const [withdrawalNote, setWithdrawalNote] = useState('');
  const [withdrawalFormError, setWithdrawalFormError] = useState('');
  const [walletFeedback, setWalletFeedback] = useState<string | null>(null);

  const realAccessCode = courier.accessCode || '';

  const walletSummary = useMemo(
    () => computeCourierWalletSummary(state, courier.id),
    [state, courier.id]
  );
  const cashAccounts = useMemo(
    () => computeCourierCashAccountsSummary(state, courier.id),
    [state, courier.id]
  );
  const debtLimitStatus = useMemo(
    () =>
      getCourierSettlementBlockStatus(
        {
          ...courier,
          cashDueToAdmin: Math.max(courier.cashDueToAdmin ?? 0, cashAccounts.cashDueToAdmin),
        },
        state.settings.courierDebtLimitIqd
      ),
    [courier, cashAccounts.cashDueToAdmin, state.settings.courierDebtLimitIqd]
  );
  const isAcceptBlocked = Boolean(courier.isBlocked || debtLimitStatus.isBlockedByDebtLimit);
  const myWithdrawalRequests = useMemo(
    () =>
      (state.courierWithdrawalRequests ?? []).filter((r) => r.courierId === courier.id),
    [state.courierWithdrawalRequests, courier.id]
  );
  const myReceivedSettlements = useMemo(
    () =>
      (state.settlementHistory ?? []).filter(
        (s) => s.accountType === 'courier' && s.accountId === courier.id
      ),
    [state.settlementHistory, courier.id]
  );

  const handleCopyAccessCode = () => {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(realAccessCode).catch(() => {
        // Ignore clipboard permission denials in restricted iframes
      });
    }
    setAccessCodeCopied(true);
    window.setTimeout(() => setAccessCodeCopied(false), 2000);
  };

  const handleAdvanceActiveOrderStep = (
    orderId: string,
    nextStep: Extract<OrderTrackingStep, 'at_store' | 'on_the_way' | 'delivered'>
  ) => {
    if (nextStep === 'at_store') {
      setArrivedAtStoreIds((prev) => ({ ...prev, [orderId]: true }));
    } else if (nextStep === 'delivered') {
      setArrivedAtStoreIds((prev) => {
        const next = { ...prev };
        delete next[orderId];
        return next;
      });
    }
    onUpdateOrderStep(orderId, nextStep);
  };

  const openWithdrawalModal = () => {
    setWithdrawalFormError('');
    setWithdrawalAmount(
      walletSummary.availableToWithdraw > 0 ? String(walletSummary.availableToWithdraw) : ''
    );
    setIsWithdrawalModalOpen(true);
  };

  const handleSubmitWithdrawal = (e: React.FormEvent) => {
    e.preventDefault();
    setWithdrawalFormError('');
    const result = onRequestWithdrawal(courier.id, {
      amount: Number(withdrawalAmount),
      method: 'cash_office',
      destinationNote: withdrawalNote,
    });
    if (!result.ok) {
      setWithdrawalFormError(result.error ?? 'تعذر إرسال طلب السحب');
      return;
    }
    setIsWithdrawalModalOpen(false);
    setWithdrawalNote('');
    setWalletFeedback(result.message ?? 'تم إرسال طلب سحب الأرباح بنجاح');
    window.setTimeout(() => setWalletFeedback(null), 5000);
  };

  if (state.settings.isAppPaused) {
    return (
      <div className="min-h-screen bg-[#F0F2F5] dark:bg-[#0B1120] flex items-center justify-center p-6 text-center">
        <div className="bg-white dark:bg-[#11192C] rounded-3xl border border-slate-200 dark:border-slate-800 max-w-md w-full p-8 space-y-4">
          <AlertTriangle className="w-12 h-12 text-[#C99535] mx-auto" aria-hidden="true" />
          <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white">
            التطبيق متوقف مؤقتاً
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-300">
            تم إيقاف استقبال الطلبات مؤقتاً من قبل الإدارة.
          </p>
          <button
            type="button"
            onClick={onSwitchRole}
            className="w-full h-11 rounded-xl bg-gradient-to-r from-[#2B7AE4] to-[#083B9C] text-white font-extrabold cursor-pointer"
          >
            الرجوع لصفحة البداية
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F0F2F5] dark:bg-[#0B1120] pb-12 transition-colors">
      {/* Clean Single-Row Top Bar (No text clipping on mobile) */}
      <header className="bg-white/95 dark:bg-[#11192C]/95 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 sticky top-0 z-30 transition-colors">
        <div className="max-w-6xl mx-auto px-3.5 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#3A84E3] to-[#033DA0] text-white flex items-center justify-center shrink-0">
              <Bike className="w-4.5 h-4.5" aria-hidden="true" />
            </div>
            <h1 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white whitespace-nowrap shrink-0">
              <span>بوابة المندوب</span>
              <span className="hidden sm:inline text-slate-400 dark:text-slate-500 font-semibold">
                {' '}· شوملي مول
              </span>
            </h1>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <NotificationsBellTray
              audience="courier"
              activeUserId={courier.id}
              notifications={notifications}
              onMarkRead={(id) => onMarkNotificationRead?.(id)}
              onMarkAllRead={() => onMarkAllNotificationsRead?.()}
              onSelectOrder={() => setActiveTab('orders')}
            />
            <ThemeToggleButton theme={theme} onToggle={onToggleTheme} />

            <button
              type="button"
              onClick={onSwitchRole}
              aria-label="الرجوع للبداية"
              className="min-w-[40px] min-h-[40px] h-10 px-2.5 sm:px-3 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors"
            >
              <Home className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span className="hidden sm:inline">البداية</span>
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-3.5 sm:px-6 pt-4 sm:pt-5 space-y-4 sm:space-y-5">
        {courier.isBlocked && (
          <div
            role="alert"
            className="bg-red-50 dark:bg-red-950/50 border border-red-300 dark:border-red-800 rounded-2xl p-4 text-red-900 dark:text-red-200 font-bold text-sm"
          >
            تم حظر حسابك مؤقتاً من قبل إدارة شوملي مول. لا يمكنك قبول طلبات جديدة حالياً.
          </div>
        )}

        <PushNotificationPromptButton audience="courier" activeUserId={courier.id} />

        {/* Compact Top Driver Strip: Profile + Online/Offline Switch + Masked Access Code */}
        <section
          aria-label="ملف المندوب وحالة التواجد"
          className="bg-white dark:bg-[#11192C] rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs p-4 sm:p-5 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            {/* Driver Identity */}
            <div className="flex items-center gap-3 min-w-0 flex-1">
              <ResilientImage
                src={courier.image}
                alt={courier.name}
                className="w-13 h-13 sm:w-14 sm:h-14 rounded-2xl object-cover border-2 border-[#C99535] shrink-0"
              />
              <div className="min-w-0 space-y-0.5">
                <div className="flex items-center gap-1.5 min-w-0">
                  <h2 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white truncate">
                    {courier.name}
                  </h2>
                  {courier.nationalIdFrontImage &&
                    courier.nationalIdBackImage &&
                    courier.residenceCardImage &&
                    courier.residenceCardBackImage && (
                      <CheckCircle2
                        className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0"
                        aria-label="المستمسكات موثقة"
                      />
                    )}
                </div>

                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400 font-semibold">
                  <span className="inline-flex items-center gap-0.5 text-amber-700 dark:text-[#F5D076] font-extrabold font-mono-num">
                    <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-500" aria-hidden="true" />
                    {courier.rating.toFixed(1)}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono-num">{courier.deliveriesCount} توصيلة</span>
                  {courier.vehicleInfo && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>{courier.vehicleInfo}</span>
                    </>
                  )}
                  {courier.plateNumber && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono-num">{courier.plateNumber}</span>
                    </>
                  )}
                </div>
              </div>
            </div>

            {/* Compact Online / Offline Toggle Switch + Smart Dispatch State Pill */}
            <div
              data-testid="courier-availability-card"
              className="flex items-center gap-2.5 shrink-0"
            >
              <div className="flex flex-col items-end">
                <span
                  className={`text-xs font-extrabold whitespace-nowrap ${
                    isAvailable
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {isAvailable ? 'متاح الآن' : 'غير متاح'}
                </span>
                {isAvailable && !isAcceptBlocked && (
                  <span
                    data-testid="courier-dispatch-status-badge"
                    className={`text-[10px] font-extrabold whitespace-nowrap ${
                      dispatchResult.courierState === 'free'
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-amber-600 dark:text-amber-400'
                    }`}
                  >
                    {dispatchResult.courierState === 'free'
                      ? 'متفرغ للطلبات'
                      : `مشغول بتوصيل (${myActiveOrders.length})`}
                  </span>
                )}
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={isAvailable}
                aria-label={isAvailable ? 'إيقاف استقبال الطلبات' : 'تفعيل استقبال الطلبات'}
                data-testid="courier-dashboard-availability-toggle"
                onClick={() => onToggleAvailability(courier.id, !isAvailable)}
                className={`relative inline-flex h-8 w-14 shrink-0 cursor-pointer items-center rounded-full p-1 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1D63D8] ${
                  isAvailable
                    ? 'bg-emerald-600'
                    : 'bg-slate-300 dark:bg-slate-700'
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`pointer-events-none inline-block h-6 w-6 rounded-full bg-white shadow-sm transform transition-transform duration-200 ${
                    isAvailable ? '-translate-x-6' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>
          </div>

          {/* Subtle Secondary Row: Phone/Residence + Masked Account Access Code with Eye & Copy */}
          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2.5 text-xs">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-slate-600 dark:text-slate-300 font-semibold min-w-0">
              <span className="font-mono-num" dir="ltr">{courier.phone}</span>
              {(courier.residenceAddress || courier.zone) && (
                <>
                  <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">·</span>
                  <span className="truncate">
                    {formatCourierDisplayAddress(courier.residenceAddress ?? courier.zone)}
                  </span>
                </>
              )}
            </div>

            <div className="inline-flex items-center gap-1.5 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700/80 rounded-xl px-2.5 py-1">
              <KeyRound className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 shrink-0" aria-hidden="true" />
              <span className="text-slate-500 dark:text-slate-400 font-bold">الرمز:</span>
              <span
                data-testid="courier-access-code-badge"
                className="font-mono-num font-extrabold text-slate-900 dark:text-white tracking-wider select-all"
                dir="ltr"
              >
                {maskCourierAccessCode(realAccessCode, showAccessCode)}
              </span>

              <button
                type="button"
                data-testid="toggle-courier-access-code"
                onClick={() => setShowAccessCode((prev) => !prev)}
                aria-label={showAccessCode ? 'إخفاء الرمز الخاص' : 'إظهار الرمز الخاص'}
                title={showAccessCode ? 'إخفاء الرمز' : 'إظهار الرمز'}
                className="w-7 h-7 rounded-lg hover:bg-slate-200/80 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center cursor-pointer transition-colors"
              >
                {showAccessCode ? (
                  <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
                ) : (
                  <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                )}
              </button>

              <button
                type="button"
                data-testid="copy-courier-access-code"
                onClick={handleCopyAccessCode}
                aria-label="نسخ الرمز الخاص"
                title="نسخ الرمز"
                className="w-7 h-7 rounded-lg hover:bg-slate-200/80 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center cursor-pointer transition-colors"
              >
                {accessCodeCopied ? (
                  <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                ) : (
                  <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                )}
              </button>
            </div>
          </div>

          {/* 2-Column Compact Stats Strip (أرباحي + المتبقي للإدارة only) */}
          <div
            data-testid="courier-compact-stats"
            className="grid grid-cols-2 gap-3"
          >
            <button
              type="button"
              data-testid="courier-header-earnings"
              onClick={() => setActiveTab('wallet')}
              className="rounded-2xl bg-gradient-to-br from-[#2B7AE4] via-[#1D63D8] to-[#033DA0] text-white px-4 py-3.5 text-right cursor-pointer hover:brightness-105 active:scale-[0.99] transition-all min-w-0"
            >
              <div className="flex items-center justify-between gap-1 text-blue-100 mb-1">
                <span className="text-xs font-bold whitespace-nowrap">أرباحي</span>
                <Wallet className="w-4 h-4 text-[#F5D076] shrink-0" aria-hidden="true" />
              </div>
              <p className="text-lg sm:text-xl font-extrabold font-mono-num tabular-nums truncate">
                {formatIQD(courier.walletBalance)}
              </p>
            </button>

            <button
              type="button"
              data-testid="courier-header-cash-due"
              onClick={() => setActiveTab('wallet')}
              className={`rounded-2xl border px-4 py-3.5 text-right cursor-pointer hover:brightness-95 active:scale-[0.99] transition-all min-w-0 ${
                debtLimitStatus.isBlockedByDebtLimit
                  ? 'bg-red-50 dark:bg-red-950/45 border-red-300 dark:border-red-800/80'
                  : 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800/70'
              }`}
            >
              <div
                className={`flex items-center justify-between gap-1 mb-1 ${
                  debtLimitStatus.isBlockedByDebtLimit
                    ? 'text-red-700 dark:text-red-300'
                    : 'text-emerald-800 dark:text-emerald-300'
                }`}
              >
                <span className="text-xs font-bold whitespace-nowrap">المتبقي للإدارة</span>
                <Landmark className="w-4 h-4 shrink-0" aria-hidden="true" />
              </div>
              <p
                className={`text-lg sm:text-xl font-extrabold font-mono-num tabular-nums truncate ${
                  debtLimitStatus.isBlockedByDebtLimit
                    ? 'text-red-700 dark:text-red-200'
                    : 'text-emerald-900 dark:text-white'
                }`}
              >
                {formatIQD(cashAccounts.cashDueToAdmin)}
              </p>
            </button>
          </div>

          {debtLimitStatus.isBlockedByDebtLimit && (
            <div
              role="alert"
              data-testid="courier-debt-limit-warning-banner"
              className="rounded-2xl bg-red-50 dark:bg-red-950/45 border border-red-300 dark:border-red-800/80 p-3.5 flex items-start gap-3 text-red-800 dark:text-red-200"
            >
              <AlertTriangle className="w-5 h-5 text-red-600 dark:text-red-400 shrink-0 mt-0.5" aria-hidden="true" />
              <div className="space-y-1 text-xs leading-relaxed">
                <p className="font-extrabold">
                  تم إيقاف قبول الطلبات الجديدة مؤقتاً (السقف 150,000 د.ع)
                </p>
                <p className="font-semibold">
                  {debtLimitStatus.warningMessage}
                </p>
              </div>
            </div>
          )}
        </section>

        {/* Clean 2-Tab Segmented Navigation: "الطلبات" & "المحفظة والتصفية" */}
        <nav
          aria-label="تبويبات المندوب"
          data-testid="courier-tabs-nav"
          className="bg-slate-200/75 dark:bg-slate-900/90 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-1 grid grid-cols-2 gap-1"
        >
          <button
            type="button"
            data-testid="courier-tab-orders"
            aria-current={activeTab === 'orders' ? 'page' : undefined}
            onClick={() => setActiveTab('orders')}
            className={`min-h-[44px] h-11 px-3 rounded-xl font-extrabold text-xs sm:text-sm flex items-center justify-center gap-2 cursor-pointer transition-all min-w-0 whitespace-nowrap ${
              activeTab === 'orders'
                ? 'bg-white dark:bg-[#11192C] text-[#1D63D8] dark:text-[#60A5FA] shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <Bike className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>الطلبات</span>
          </button>

          <button
            type="button"
            data-testid="courier-tab-wallet"
            aria-current={activeTab === 'wallet' ? 'page' : undefined}
            onClick={() => setActiveTab('wallet')}
            className={`min-h-[44px] h-11 px-3 rounded-xl font-extrabold text-xs sm:text-sm flex items-center justify-center gap-2 cursor-pointer transition-all min-w-0 whitespace-nowrap ${
              activeTab === 'wallet'
                ? 'bg-white dark:bg-[#11192C] text-[#1D63D8] dark:text-[#60A5FA] shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <Wallet className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>المحفظة والتصفية</span>
          </button>
        </nav>

        {activeTab === 'wallet' ? (
          <CourierWalletSettlementTab
            walletSummary={walletSummary}
            cashAccounts={cashAccounts}
            completedOrders={myCompletedOrders}
            withdrawalRequests={myWithdrawalRequests}
            receivedSettlements={myReceivedSettlements}
            walletFeedback={walletFeedback}
            debtLimitIqd={debtLimitStatus.limitIqd}
            courierSharePercent={Math.max(0, Math.min(100, 100 - (state.settings.deliveryAppSharePercent ?? 20)))}
            onOpenWithdrawalModal={openWithdrawalModal}
          />
        ) : (
          <div className="space-y-5">
            {/* Active Accepted Orders — Focal Anchor with Single Dynamic Step-by-Step CTA */}
            {myActiveOrders.length > 0 && (
              <section className="space-y-3" aria-label="الطلبات النشطة قيد التوصيل">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white">
                    الطلب النشط قيد التوصيل ({myActiveOrders.length})
                  </h3>
                </div>
                <div className="space-y-4">
                  {myActiveOrders.map((order) => {
                    const orderMerchant = state.merchants.find((m) => m.id === order.merchantId);
                    return (
                      <CourierActiveOrderCard
                        key={order.id}
                        order={order}
                        courierId={courier.id}
                        storeAddress={orderMerchant?.address}
                        storeCoords={orderMerchant?.coords}
                        courierCoords={courier.currentCoords}
                        hasConfirmedArrivalAtStore={Boolean(arrivedAtStoreIds[order.id])}
                        onAdvanceStep={handleAdvanceActiveOrderStep}
                        onCancelOrder={(orderId, reason) =>
                          onCancelOrder(orderId, courier.id, reason)
                        }
                      />
                    );
                  })}
                </div>
              </section>
            )}

            {/* One-Time Dismissible Alert ONLY when an assigned/in-progress order is cancelled */}
            {activeCancelledAlerts.length > 0 && (
              <section
                role="alert"
                data-testid="courier-cancelled-alert-banner"
                className="bg-red-50/90 dark:bg-red-950/35 rounded-2xl border border-red-200 dark:border-red-900/70 p-4 space-y-2.5 shadow-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-extrabold text-red-700 dark:text-red-300 flex items-center gap-2">
                    <XCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>
                      تنبيه إلغاء طلب قيد التوصيل ({activeCancelledAlerts.length})
                    </span>
                  </h3>
                  {activeCancelledAlerts.length > 1 && (
                    <button
                      type="button"
                      data-testid="dismiss-all-courier-cancelled-btn"
                      onClick={handleDismissAllCancelledAlerts}
                      className="min-h-[36px] px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-300 hover:bg-red-100/70 dark:hover:bg-red-900/40 text-xs font-extrabold cursor-pointer transition-colors"
                    >
                      تم الاطلاع على الكل / إخفاء
                    </button>
                  )}
                </div>

                <div className="space-y-2">
                  {activeCancelledAlerts.map((order) => (
                    <div
                      key={order.id}
                      data-testid={`courier-cancelled-alert-card-${order.id}`}
                      className="rounded-xl bg-white dark:bg-[#11192C] border border-red-200/90 dark:border-red-900/70 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                    >
                      <div className="space-y-0.5 min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5 text-xs">
                          <span className="font-mono-num font-extrabold text-slate-900 dark:text-white">
                            {order.id}
                          </span>
                          <span aria-hidden="true" className="text-slate-400">·</span>
                          <span className="font-bold text-slate-700 dark:text-slate-200">
                            {order.merchantName}
                          </span>
                          {order.cancelledAt && (
                            <span className="text-slate-400 font-mono-num">
                              ({formatCancellationTime(order.cancelledAt)})
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-600 dark:text-slate-300">
                          الزبون: {order.customerName}
                          {order.cancellationReason ? ` · ${order.cancellationReason}` : ''}
                        </p>
                        <p className="text-[11px] font-bold text-red-600 dark:text-red-400">
                          لا تقم بالاستلام أو التوصيل — تم حفظ الطلب في سجل الطلبات السابقة بالأسفل.
                        </p>
                      </div>
                      <button
                        type="button"
                        data-testid={`dismiss-courier-cancelled-btn-${order.id}`}
                        onClick={() => handleDismissCancelledAlert(order.id)}
                        className="min-h-[40px] px-3.5 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-extrabold whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                      >
                        تم الاطلاع / إخفاء
                      </button>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* Targeted Nearest-Courier Alert Banner (when all couriers are busy) */}
            {targetedOfferAlert && (
              <div
                role="alert"
                data-testid="courier-targeted-offer-alert"
                className="rounded-2xl bg-amber-50 dark:bg-amber-950/45 border border-amber-300 dark:border-amber-700/80 p-3.5 flex items-start justify-between gap-3 shadow-xs"
              >
                <div className="flex items-start gap-2.5 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-amber-500 text-white flex items-center justify-center shrink-0">
                    <BellRing className="w-4.5 h-4.5" aria-hidden="true" />
                  </div>
                  <div className="space-y-0.5 min-w-0">
                    <p className="text-xs sm:text-sm font-extrabold text-amber-950 dark:text-amber-200">
                      {TARGETED_NEAREST_BADGE_LABEL}
                    </p>
                    <p className="text-xs font-semibold text-amber-800 dark:text-amber-300 leading-relaxed">
                      طلب جديد من {targetedOfferAlert.merchantName} ({targetedOfferAlert.distanceLabel}) — لديك 60 ثانية للقبول قبل انتقاله للمندوب التالي.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  aria-label="إغلاق التنبيه"
                  onClick={() => setTargetedOfferAlert(null)}
                  className="w-8 h-8 rounded-lg hover:bg-amber-200/70 dark:hover:bg-amber-900/60 text-amber-800 dark:text-amber-300 flex items-center justify-center shrink-0 cursor-pointer transition-colors"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            )}

            {/* Friendly Conflict / Dispatch Feedback Banner (e.g. "سبقك مندوب آخر بقبول هذا الطلب") */}
            {dispatchFeedback && (
              <div
                role="status"
                aria-live="polite"
                data-testid="courier-dispatch-feedback-banner"
                className={`rounded-2xl border p-3.5 flex items-center justify-between gap-3 text-xs sm:text-sm font-extrabold ${
                  dispatchFeedback.tone === 'warning'
                    ? 'bg-amber-50 dark:bg-amber-950/45 border-amber-300 dark:border-amber-800 text-amber-900 dark:text-amber-200'
                    : 'bg-blue-50 dark:bg-blue-950/45 border-blue-200 dark:border-blue-800 text-[#083B9C] dark:text-[#93C5FD]'
                }`}
              >
                <span>{dispatchFeedback.message}</span>
                <button
                  type="button"
                  aria-label="إغلاق الإشعار"
                  onClick={() => setDispatchFeedback(null)}
                  className="w-7 h-7 rounded-lg hover:bg-black/5 dark:hover:bg-white/10 flex items-center justify-center shrink-0 cursor-pointer"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            )}

            {/* Available Orders for Delivery */}
            <section
              data-testid="courier-available-orders-section"
              className="bg-white dark:bg-[#11192C] rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs p-4 sm:p-5 space-y-3.5"
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white">
                  الطلبات المتوفرة للتوصيل ({availableOrderItems.length})
                </h3>
                <span className="text-xs font-bold text-[#1D63D8] dark:text-[#60A5FA]">
                  أجرتك 80% من التوصيل
                </span>
              </div>

              {availableOrderItems.length === 0 ? (
                <p
                  data-testid="courier-available-orders-empty"
                  className="text-sm text-slate-500 dark:text-slate-400 py-6 text-center"
                >
                  {!isAvailable
                    ? 'أنت في وضع غير متاح حالياً — فعّل مفتاح التواجد في الأعلى لاستقبال الطلبات.'
                    : debtLimitStatus.isBlockedByDebtLimit
                      ? 'تم إيقاف عرض الطلبات الجديدة مؤقتاً حتى تسوية المبلغ المستحق للإدارة.'
                      : dispatchResult.courierState === 'busy' && dispatchResult.freeCouriersCount > 0
                        ? 'أنت مشغول بتوصيل حالي — الطلبات الجديدة تُعرض الآن على المندوبين المتفرغين أولاً.'
                        : dispatchResult.courierState === 'busy'
                          ? 'جميع المندوبين مشغولون حالياً — سيتم توجيه أي طلب قريب من موقعك تلقائياً.'
                          : 'لا توجد طلبات جديدة بانتظار مندوب حالياً.'}
                </p>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                  {availableOrderItems.map((item) => {
                    const { order, isTargetedNearest, distanceToStoreKm, offerRemainingSeconds } = item;
                    const orderMerchant = state.merchants.find((m) => m.id === order.merchantId);
                    const isExternal = isExternalDeliveryOrder(order);
                    const externalNotes = getExternalOrderNotes(order);
                    const cleanAddress = formatCourierDisplayAddress(order.customerAddress);
                    const isClaimingThis = claimingOrderId === order.id;
                    const isRejectingThis = rejectingOrderId === order.id;

                    return (
                      <article
                        key={order.id}
                        data-testid={`courier-available-order-card-${order.id}`}
                        data-targeted={isTargetedNearest ? 'true' : 'false'}
                        data-external={isExternal ? 'true' : 'false'}
                        className={`rounded-2xl border p-4 flex flex-col justify-between gap-3.5 transition-all ${
                          isTargetedNearest
                            ? 'border-amber-300 dark:border-amber-600/70 bg-amber-50/55 dark:bg-amber-950/25 ring-1 ring-amber-200/70 dark:ring-amber-600/20'
                            : isExternal
                              ? 'border-amber-300/90 dark:border-amber-700/70 bg-amber-50/35 dark:bg-amber-950/15'
                              : 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60'
                        }`}
                      >
                        <div className="space-y-2">
                          {/* Targeted Nearest-Courier Header Strip (Case 2: All couriers busy) */}
                          {isTargetedNearest && (
                            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-amber-200/80 dark:border-amber-800/60">
                              <span
                                data-testid={`courier-targeted-nearest-badge-${order.id}`}
                                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-amber-500 text-white text-[11px] font-extrabold shadow-xs"
                              >
                                <Navigation className="w-3 h-3 shrink-0" aria-hidden="true" />
                                <span>{TARGETED_NEAREST_BADGE_LABEL}</span>
                              </span>

                              <div className="flex items-center gap-1.5 text-[11px] font-extrabold">
                                <span
                                  data-testid={`courier-store-distance-${order.id}`}
                                  className="px-2 py-0.5 rounded-lg bg-white/90 dark:bg-slate-900/80 border border-amber-200 dark:border-amber-800/70 text-amber-900 dark:text-amber-300 font-mono-num"
                                >
                                  {formatDistanceToStoreAr(distanceToStoreKm)}
                                </span>
                                {typeof offerRemainingSeconds === 'number' && (
                                  <span
                                    data-testid={`courier-offer-timer-${order.id}`}
                                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-amber-100 dark:bg-amber-900/70 text-amber-950 dark:text-amber-200 font-mono-num tabular-nums"
                                  >
                                    <Clock className="w-3 h-3 shrink-0" aria-hidden="true" />
                                    <span>{offerRemainingSeconds} ث</span>
                                  </span>
                                )}
                              </div>
                            </div>
                          )}

                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-mono-num font-extrabold text-slate-900 dark:text-white">
                                {order.id}
                              </span>
                              {isExternal && (
                                <span
                                  data-testid={`courier-external-badge-${order.id}`}
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-100 dark:bg-amber-950/80 border border-amber-300/90 dark:border-amber-700 text-amber-900 dark:text-amber-300 text-[11px] font-extrabold"
                                >
                                  <Bike className="w-3 h-3 shrink-0" aria-hidden="true" />
                                  <span>{EXTERNAL_DELIVERY_BADGE_LABEL}</span>
                                </span>
                              )}
                              {order.orderType === 'prescription' && (
                                <span
                                  data-testid={`courier-prescription-badge-${order.id}`}
                                  className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-extrabold"
                                >
                                  <span aria-hidden="true">·</span>
                                  <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                                  <span>وصفة طبية</span>
                                </span>
                              )}
                              {order.orderType === 'grocery_list' && (
                                <span
                                  data-testid={`courier-grocery-list-badge-${order.id}`}
                                  className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-extrabold"
                                >
                                  <span aria-hidden="true">·</span>
                                  <ClipboardList className="w-3.5 h-3.5" aria-hidden="true" />
                                  <span>قائمة مسواك</span>
                                </span>
                              )}
                              {order.orderType === 'market_list' && (
                                <span
                                  data-testid={`courier-market-list-badge-${order.id}`}
                                  className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-extrabold"
                                >
                                  <span aria-hidden="true">·</span>
                                  <ClipboardList className="w-3.5 h-3.5" aria-hidden="true" />
                                  <span>قائمة مشتريات</span>
                                </span>
                              )}
                            </div>
                            <span
                              data-testid={`courier-order-profit-${order.id}`}
                              className="font-extrabold text-emerald-700 dark:text-emerald-400 font-mono-num shrink-0"
                            >
                              أرباحك (80%): +{formatIQD(order.courierShare)}
                            </span>
                          </div>

                          <div className="space-y-1">
                            <h4 className="font-extrabold text-sm sm:text-base text-slate-900 dark:text-white flex items-center gap-1.5">
                              <Store className="w-3.5 h-3.5 text-[#C99535] shrink-0" aria-hidden="true" />
                              <span className="truncate">من: {order.merchantName}</span>
                            </h4>
                            {orderMerchant?.address && (
                              <p className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                                <MapPin className="w-3 h-3 text-slate-400 shrink-0" aria-hidden="true" />
                                <span className="truncate">موقع المتجر: {orderMerchant.address}</span>
                              </p>
                            )}
                          </div>

                          <div className="space-y-1">
                            <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-300 font-semibold">
                              إلى: {order.customerName} · {cleanAddress}
                            </p>
                            {isExternal && order.customerPhone && (
                              <p className="text-xs font-mono-num text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
                                <Phone className="w-3 h-3 text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />
                                <span>هاتف الزبون:</span>
                                <span dir="ltr" className="font-bold">
                                  {order.customerPhone}
                                </span>
                              </p>
                            )}
                          </div>

                          {isExternal ? (
                            <div className="rounded-xl bg-white/85 dark:bg-slate-900/75 border border-amber-200/80 dark:border-amber-800/50 px-3 py-2 space-y-1 text-xs">
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-bold text-slate-600 dark:text-slate-300">
                                  المبلغ المطلوب تحصيله:
                                </span>
                                <strong
                                  data-testid={`courier-external-collect-${order.id}`}
                                  className="font-mono-num font-extrabold text-slate-900 dark:text-white"
                                >
                                  {formatIQD(order.total)}
                                </strong>
                              </div>
                              {order.isPrepaidToMerchant && (
                                <p className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400">
                                  مدفوع للتاجر مسبقاً — تحصيل أجرة التوصيل فقط
                                </p>
                              )}
                              {externalNotes && (
                                <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                                  ملاحظات: {externalNotes}
                                </p>
                              )}
                            </div>
                          ) : (
                            <>
                              <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-1">
                                {order.items.map((i) => i.name).join('، ')}
                                {order.orderType === 'prescription' ||
                                order.orderType === 'grocery_list' ||
                                order.orderType === 'market_list'
                                  ? ` · الإجمالي: ${formatIQD(order.total)}`
                                  : ''}
                              </p>
                              {(order.orderType === 'grocery_list' || order.orderType === 'market_list') &&
                                order.groceryListText && (
                                  <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2 whitespace-pre-line">
                                    القائمة: {order.groceryListText}
                                  </p>
                                )}
                            </>
                          )}
                        </div>

                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            data-testid={`courier-accept-order-btn-${order.id}`}
                            disabled={isAcceptBlocked || Boolean(claimingOrderId) || isRejectingThis}
                            onClick={() => {
                              void handleAcceptOrderClick(order.id);
                            }}
                            className="flex-1 min-h-[44px] h-11 px-3 rounded-xl bg-gradient-to-r from-[#2B7AE4] to-[#083B9C] hover:brightness-110 disabled:from-slate-300 disabled:to-slate-300 dark:disabled:from-slate-700 dark:disabled:to-slate-700 disabled:text-slate-500 dark:disabled:text-slate-400 disabled:cursor-not-allowed text-white font-extrabold text-sm whitespace-nowrap cursor-pointer inline-flex items-center justify-center gap-1.5 transition-all"
                          >
                            {isClaimingThis ? (
                              <>
                                <Loader2 className="w-4 h-4 animate-spin shrink-0" aria-hidden="true" />
                                <span>جاري القبول...</span>
                              </>
                            ) : debtLimitStatus.isBlockedByDebtLimit ? (
                              <span>متوقف حتى التصفية</span>
                            ) : (
                              <span>اقبل الطلب</span>
                            )}
                          </button>

                          {isTargetedNearest && onRejectOrderOffer && (
                            <button
                              type="button"
                              data-testid={`courier-reject-order-btn-${order.id}`}
                              disabled={Boolean(claimingOrderId) || isRejectingThis}
                              onClick={() => {
                                void handleRejectOrderOfferClick(order.id);
                              }}
                              aria-label={`رفض وتجاوز الطلب ${order.id}`}
                              className="min-h-[44px] h-11 px-3.5 rounded-xl bg-white hover:bg-red-50 text-slate-700 hover:text-red-600 border border-slate-300 hover:border-red-300 dark:bg-slate-900 dark:hover:bg-red-950/40 dark:text-slate-200 dark:hover:text-red-300 dark:border-slate-700 text-xs font-extrabold whitespace-nowrap cursor-pointer inline-flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50"
                            >
                              <SkipForward className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                              <span>{isRejectingThis ? 'جاري التحويل...' : 'تجاوز'}</span>
                            </button>
                          )}
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Previous Orders History with Completed ("مكتملة") & Cancelled ("ملغاة") Sub-tabs */}
            <CourierPreviousOrdersHistory
              completedOrders={myCompletedOrders}
              cancelledOrders={myCancelledHistoryOrders}
            />
          </div>
        )}

        {/* Dedicated Partner WhatsApp Support (Support 1 Only) */}
        <SupportWhatsAppCard audience="partner" settings={state.settings} />

        {/* Full-Width Bottom Logout Action */}
        <div className="pt-1 pb-2">
          <button
            type="button"
            data-testid="courier-logout-btn"
            onClick={onLogoutAuth}
            aria-label="تسجيل الخروج"
            className="w-full min-h-[48px] h-12 rounded-2xl bg-red-50 hover:bg-red-100 active:scale-[0.99] border border-red-200/90 text-red-700 dark:bg-red-950/45 dark:hover:bg-red-950/70 dark:border-red-800/75 dark:text-red-300 font-extrabold text-sm flex items-center justify-center gap-2 cursor-pointer transition-all shadow-2xs"
          >
            <LogOut className="w-4.5 h-4.5 shrink-0" aria-hidden="true" />
            <span>تسجيل الخروج</span>
          </button>
        </div>
      </main>

      {/* Withdrawal Request Modal ("طلب سحب الأرباح") */}
      {isWithdrawalModalOpen && (
        <FullScreenModal
          onClose={() => setIsWithdrawalModalOpen(false)}
          ariaLabelledBy="withdrawal-modal-title"
          testId="withdrawal-request-modal"
          maxWidthClass="sm:max-w-md"
        >
          {({ requestClose }) => (
            <>
              <div className="sticky top-0 z-20 shrink-0 bg-gradient-to-r from-[#2B7AE4] via-[#1D63D8] to-[#083B9C] text-white px-4 py-4 sm:px-5 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <Wallet className="w-5 h-5 text-[#F5D076] shrink-0" aria-hidden="true" />
                  <h2 id="withdrawal-modal-title" className="text-base font-extrabold leading-snug break-words">
                    طلب سحب الأرباح
                  </h2>
                </div>
                <button
                  type="button"
                  aria-label="إغلاق نافذة طلب السحب"
                  onClick={requestClose}
                  className="min-w-[44px] min-h-[44px] w-11 h-11 rounded-xl bg-white/15 hover:bg-white/25 flex items-center justify-center cursor-pointer shrink-0 transition-colors"
                >
                  <X className="w-5 h-5" aria-hidden="true" />
                </button>
              </div>

              <form onSubmit={handleSubmitWithdrawal} className="flex-1 min-h-0 flex flex-col">
                <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 sm:p-5 space-y-4">
                  <div className="rounded-2xl bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800/70 p-3.5 flex items-center justify-between">
                    <span className="text-xs font-bold text-[#083B9C] dark:text-[#60A5FA]">
                      الرصيد المتاح للسحب الآن
                    </span>
                    <strong
                      data-testid="withdrawal-available-amount"
                      className="text-base font-extrabold text-slate-900 dark:text-white font-mono-num"
                    >
                      {formatIQD(walletSummary.availableToWithdraw)}
                    </strong>
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="withdrawal-amount"
                      className="block text-xs font-extrabold text-slate-700 dark:text-slate-200"
                    >
                      مبلغ السحب المطلوب (د.ع)
                    </label>
                    <input
                      id="withdrawal-amount"
                      type="number"
                      min={250}
                      step={250}
                      max={walletSummary.availableToWithdraw}
                      value={withdrawalAmount}
                      onChange={(e) => {
                        setWithdrawalAmount(e.target.value);
                        setWithdrawalFormError('');
                      }}
                      placeholder="أدخل المبلغ بالدينار العراقي"
                      className="w-full h-11 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 text-sm font-extrabold font-mono-num text-slate-900 dark:text-white focus:outline-none focus:border-[#1D63D8]"
                    />
                    <div className="flex flex-wrap gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => setWithdrawalAmount(String(walletSummary.availableToWithdraw))}
                        className="px-2.5 py-1 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-[#C99535]/60 text-[#8A5E10] dark:text-[#F5D076] shomali-badge font-extrabold cursor-pointer"
                      >
                        كامل الرصيد ({formatIQD(walletSummary.availableToWithdraw)})
                      </button>
                      {[10000, 5000]
                        .filter((amt) => amt < walletSummary.availableToWithdraw)
                        .map((amt) => (
                          <button
                            key={amt}
                            type="button"
                            onClick={() => setWithdrawalAmount(String(amt))}
                            className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 shomali-badge font-bold cursor-pointer"
                          >
                            {formatIQD(amt)}
                          </button>
                        ))}
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <span className="block text-xs font-extrabold text-slate-700 dark:text-slate-200">
                      طريقة استلام الأرباح
                    </span>
                    <div className="w-full h-11 rounded-xl border border-emerald-200 dark:border-emerald-800/80 bg-emerald-50/70 dark:bg-emerald-950/30 px-3.5 text-xs sm:text-sm font-extrabold text-emerald-800 dark:text-emerald-200 flex items-center justify-between">
                      <span>{WITHDRAWAL_METHOD_LABELS.cash_office}</span>
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="withdrawal-note"
                      className="block text-xs font-extrabold text-slate-700 dark:text-slate-200"
                    >
                      ملاحظة للإدارة (اختياري)
                    </label>
                    <input
                      id="withdrawal-note"
                      type="text"
                      value={withdrawalNote}
                      onChange={(e) => {
                        setWithdrawalNote(e.target.value);
                        setWithdrawalFormError('');
                      }}
                      placeholder="مثال: الاستلام اليوم عصراً"
                      className="w-full h-11 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 text-xs sm:text-sm font-semibold text-slate-900 dark:text-white focus:outline-none focus:border-[#1D63D8]"
                    />
                  </div>

                  {withdrawalFormError && (
                    <p
                      role="alert"
                      className="rounded-xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 px-3 py-2 text-xs font-bold text-red-700 dark:text-red-300"
                    >
                      {withdrawalFormError}
                    </p>
                  )}
                </div>

                <div className="shrink-0 px-4 py-3.5 sm:px-5 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-[#11192C] pb-[calc(0.875rem+env(safe-area-inset-bottom,0px))] flex items-center gap-2.5">
                  <button
                    type="submit"
                    data-testid="withdrawal-submit-btn"
                    className="flex-1 min-h-[44px] h-11 rounded-xl bg-gradient-to-r from-[#2B7AE4] to-[#083B9C] hover:brightness-110 text-white font-extrabold text-sm cursor-pointer transition-all"
                  >
                    إرسال طلب السحب
                  </button>
                  <button
                    type="button"
                    onClick={requestClose}
                    className="min-h-[44px] h-11 px-4 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold text-sm cursor-pointer"
                  >
                    إلغاء
                  </button>
                </div>
              </form>
            </>
          )}
        </FullScreenModal>
      )}
    </div>
  );
}
