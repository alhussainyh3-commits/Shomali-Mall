import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BellRing,
  Bike,
  CheckCircle2,
  Clapperboard,
  ClipboardList,
  LayoutDashboard,
  LogOut,
  Mail,
  Menu,
  RefreshCw,
  Store,
  UserCheck,
  Wallet,
  X,
} from 'lucide-react';
import type {
  AdminSettings,
  AppState,
  CourierStatus,
  Merchant,
  MerchantBillingPlanType,
  MerchantStatus,
  OrderTrackingStep,
  PushNotificationEntry,
  SettlementCycle,
} from '../types/marketplace';
import { formatIQD } from '../utils/marketplace';
import { getCourierStatus } from '../utils/courierAuth';
import {
  getDelayedOrders,
  type AdminDashboardSection,
} from '../utils/adminDashboard';
import { computeActualAdminCommissionsBreakdown } from '../utils/merchantBillingPlan';
import {
  countPendingOnboardingApplications,
  playGentleOnboardingAlertTone,
} from '../utils/onboardingReview';
import { scrollViewportToTop } from '../utils/scrollTop';
import { NotificationsBellTray } from './NotificationsBellTray';
import { AdminOverviewSection } from './admin/AdminOverviewSection';
import { AdminOnboardingReviewSection } from './admin/AdminOnboardingReviewSection';
import { AdminOrdersSection } from './admin/AdminOrdersSection';
import { AdminMerchantsSection } from './admin/AdminMerchantsSection';
import { AdminCouriersSection } from './admin/AdminCouriersSection';
import { AdminFinanceSection } from './admin/AdminFinanceSection';
import { AdminGmailSection } from './admin/AdminGmailSection';
import { AdminReelsAndSettingsSection } from './admin/AdminReelsAndSettingsSection';

type AdminActionResult = { ok: boolean; message?: string; error?: string };

interface AdminDashboardProps {
  state: AppState;
  adminIdentifier?: string | null;
  notifications?: PushNotificationEntry[];
  onMarkNotificationRead?: (notificationId: string) => void;
  onMarkAllNotificationsRead?: () => void;
  supabaseSyncErrors?: string[];
  isSyncingFromSupabase?: boolean;
  onRefreshFromSupabase?: () => void;
  onExitAdmin: () => void;
  onLogoutAdmin?: () => void;
  onUpdateMerchantStatus: (
    merchantId: string,
    status: MerchantStatus
  ) => AdminActionResult | Promise<AdminActionResult>;
  onApproveMerchantApplication: (
    merchantId: string
  ) => AdminActionResult | Promise<AdminActionResult>;
  onRejectMerchantApplication: (
    merchantId: string,
    reason: string
  ) => AdminActionResult | Promise<AdminActionResult>;
  onToggleMerchantVerified: (
    merchantId: string,
    isVerified: boolean
  ) => AdminActionResult | Promise<AdminActionResult>;
  onUpdateMerchantCommission: (
    merchantId: string,
    commissionRatePercent: number | undefined
  ) => AdminActionResult | Promise<AdminActionResult>;
  onUpdateMerchantBillingPlan: (
    merchantId: string,
    billingPlan: MerchantBillingPlanType
  ) => AdminActionResult | Promise<AdminActionResult>;
  onSaveMerchantBillingConfig: (
    merchantId: string,
    config: {
      billingPlan: MerchantBillingPlanType;
      commissionRatePercent: number | undefined;
    }
  ) => AdminActionResult | Promise<AdminActionResult>;
  onActivateMerchantSubscription: (
    merchantId: string
  ) => AdminActionResult | Promise<AdminActionResult>;
  onAddMerchant: (
    merchant: Omit<Merchant, 'id' | 'rating' | 'ratingCount' | 'walletBalance' | 'todaySales'>
  ) =>
    | { ok: boolean; merchant?: Merchant; error?: string }
    | Promise<{ ok: boolean; merchant?: Merchant; error?: string }>;
  onUpdateMerchantAccessCode: (
    merchantId: string,
    newAccessCode: string
  ) =>
    | { ok: boolean; accessCode?: string; message?: string; error?: string }
    | Promise<{ ok: boolean; accessCode?: string; message?: string; error?: string }>;
  onDeleteMerchant: (
    merchantId: string
  ) => AdminActionResult | Promise<AdminActionResult>;
  onUpdateCourierStatus: (
    courierId: string,
    status: CourierStatus
  ) => AdminActionResult | Promise<AdminActionResult>;
  onApproveCourierApplication: (
    courierId: string
  ) => AdminActionResult | Promise<AdminActionResult>;
  onRejectCourierApplication: (
    courierId: string,
    reason: string
  ) => AdminActionResult | Promise<AdminActionResult>;
  onDeleteCourier: (
    courierId: string
  ) => AdminActionResult | Promise<AdminActionResult>;
  onUpdateMerchantSettlementCycle: (
    merchantId: string,
    cycle: SettlementCycle
  ) => AdminActionResult | Promise<AdminActionResult>;
  onSettleMerchantAccount: (
    merchantId: string,
    cycle?: SettlementCycle,
    settledAmount?: number
  ) => AdminActionResult | Promise<AdminActionResult>;
  onSettleCourierAccount: (
    courierId: string,
    settledAmount?: number
  ) => AdminActionResult | Promise<AdminActionResult>;
  onProcessCourierWithdrawal: (
    requestId: string,
    decision: 'approved' | 'rejected'
  ) => AdminActionResult;
  onAssignCourierToOrder: (
    orderId: string,
    courierId: string
  ) => AdminActionResult | Promise<AdminActionResult>;
  onChangeOrderStatus: (
    orderId: string,
    nextStatus: Extract<OrderTrackingStep, 'pending_courier' | 'at_store' | 'on_the_way' | 'delivered'>
  ) => AdminActionResult | Promise<AdminActionResult>;
  onCancelOrderWithReason: (
    orderId: string,
    reason: string
  ) => AdminActionResult | Promise<AdminActionResult>;
  onDeleteReel: (reelId: string, merchantId: string) => void;
  onUpdateSettings: (settings: AdminSettings) => void;
}

const NAV_ITEMS: Array<{
  id: AdminDashboardSection;
  label: string;
  shortLabel: string;
  icon: typeof LayoutDashboard;
}> = [
  { id: 'overview', label: 'نظرة عامة', shortLabel: 'نظرة عامة', icon: LayoutDashboard },
  {
    id: 'approvals',
    label: 'طلبات بانتظار الموافقة',
    shortLabel: 'طلبات الموافقة',
    icon: UserCheck,
  },
  { id: 'orders', label: 'إدارة الطلبات الحية', shortLabel: 'إدارة الطلبات', icon: ClipboardList },
  { id: 'merchants', label: 'التجار والمتاجر', shortLabel: 'التجار والمتاجر', icon: Store },
  { id: 'couriers', label: 'المناديب والتوصيل', shortLabel: 'المناديب', icon: Bike },
  { id: 'finance', label: 'المحاسبة والتصفيات', shortLabel: 'المحاسبة', icon: Wallet },
  { id: 'gmail', label: 'البريد (Gmail)', shortLabel: 'البريد', icon: Mail },
  { id: 'reels_settings', label: 'الريلز والإعدادات', shortLabel: 'الريلز والإعدادات', icon: Clapperboard },
];

export function AdminDashboard({
  state,
  adminIdentifier,
  supabaseSyncErrors = [],
  isSyncingFromSupabase = false,
  onRefreshFromSupabase,
  onExitAdmin,
  onLogoutAdmin,
  onUpdateMerchantStatus,
  onApproveMerchantApplication,
  onRejectMerchantApplication,
  onToggleMerchantVerified,
  onUpdateMerchantCommission,
  onUpdateMerchantBillingPlan,
  onSaveMerchantBillingConfig,
  onActivateMerchantSubscription,
  onAddMerchant,
  onUpdateMerchantAccessCode,
  onDeleteMerchant,
  onUpdateCourierStatus,
  onApproveCourierApplication,
  onRejectCourierApplication,
  onDeleteCourier,
  onUpdateMerchantSettlementCycle,
  onSettleMerchantAccount,
  onSettleCourierAccount,
  onProcessCourierWithdrawal,
  onAssignCourierToOrder,
  onChangeOrderStatus,
  onCancelOrderWithReason,
  onDeleteReel,
  onUpdateSettings,
  notifications = [],
  onMarkNotificationRead,
  onMarkAllNotificationsRead,
}: AdminDashboardProps) {
  const [activeSection, setActiveSection] = useState<AdminDashboardSection>('overview');
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [ordersInitialQuery, setOrdersInitialQuery] = useState('');
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [realtimeApplicantToast, setRealtimeApplicantToast] = useState<{
    id: string;
    role: 'merchant' | 'courier';
    name: string;
    phone: string;
    autoApproved?: boolean;
  } | null>(null);

  const knownPendingIdsRef = useRef<Set<string> | null>(null);
  const knownAutoApprovedIdsRef = useRef<Set<string> | null>(null);

  const showFeedback = (type: 'success' | 'error', text: string) => {
    setFeedback({ type, text });
    window.setTimeout(
      () => {
        setFeedback((cur) => (cur?.text === text ? null : cur));
      },
      type === 'error' ? 7500 : 4500
    );
  };

  const handleToggleAutoApproveMerchants = (nextEnabled: boolean) => {
    onUpdateSettings({
      ...state.settings,
      autoApproveMerchants: nextEnabled,
    });
    showFeedback(
      'success',
      nextEnabled
        ? 'تم تفعيل القبول التلقائي لطلبات المتاجر وحفظه في قاعدة البيانات'
        : 'تم إيقاف القبول التلقائي — عادت طلبات المتاجر الجديدة للوضع اليدوي'
    );
  };

  const handleSelectSection = (section: AdminDashboardSection, focusOrderId?: string) => {
    if (section === 'orders') {
      setOrdersInitialQuery(focusOrderId ?? '');
    }
    setActiveSection(section);
    setMobileDrawerOpen(false);
    scrollViewportToTop({ blurActiveInput: false });
  };

  // Detect brand-new pending applications AND newly auto-approved stores arriving in real time
  useEffect(() => {
    const pendingMerchants = state.merchants.filter((m) => m.status === 'pending');
    const pendingCouriers = state.couriers.filter((c) => getCourierStatus(c) === 'pending');
    const autoApprovedMerchants = state.merchants.filter(
      (m) =>
        m.status === 'approved' &&
        typeof m.submittedAt === 'number' &&
        typeof m.reviewedAt === 'number' &&
        m.submittedAt === m.reviewedAt
    );

    const currentIds = new Set<string>([
      ...pendingMerchants.map((m) => `m:${m.id}`),
      ...pendingCouriers.map((c) => `c:${c.id}`),
    ]);
    const currentAutoIds = new Set<string>(autoApprovedMerchants.map((m) => m.id));

    if (knownPendingIdsRef.current === null || knownAutoApprovedIdsRef.current === null) {
      knownPendingIdsRef.current = currentIds;
      knownAutoApprovedIdsRef.current = currentAutoIds;
      return;
    }

    const prevIds = knownPendingIdsRef.current;
    const prevAutoIds = knownAutoApprovedIdsRef.current;
    const newlyArrivedMerchant = pendingMerchants.find((m) => !prevIds.has(`m:${m.id}`));
    const newlyArrivedCourier = pendingCouriers.find((c) => !prevIds.has(`c:${c.id}`));
    const newlyAutoApprovedMerchant = autoApprovedMerchants.find((m) => !prevAutoIds.has(m.id));
    knownPendingIdsRef.current = currentIds;
    knownAutoApprovedIdsRef.current = currentAutoIds;

    if (newlyAutoApprovedMerchant) {
      playGentleOnboardingAlertTone();
      setRealtimeApplicantToast({
        id: `auto:${newlyAutoApprovedMerchant.id}:${Date.now()}`,
        role: 'merchant',
        name: newlyAutoApprovedMerchant.storeName,
        phone: newlyAutoApprovedMerchant.phone,
        autoApproved: true,
      });
    } else if (newlyArrivedMerchant) {
      playGentleOnboardingAlertTone();
      const toastId = `m:${newlyArrivedMerchant.id}:${Date.now()}`;
      setRealtimeApplicantToast({
        id: toastId,
        role: 'merchant',
        name: newlyArrivedMerchant.storeName,
        phone: newlyArrivedMerchant.phone,
      });
    } else if (newlyArrivedCourier) {
      playGentleOnboardingAlertTone();
      const toastId = `c:${newlyArrivedCourier.id}:${Date.now()}`;
      setRealtimeApplicantToast({
        id: toastId,
        role: 'courier',
        name: newlyArrivedCourier.name,
        phone: newlyArrivedCourier.phone,
      });
    }
  }, [state.merchants, state.couriers]);

  useEffect(() => {
    if (!realtimeApplicantToast) return;
    const timer = window.setTimeout(() => {
      setRealtimeApplicantToast((cur) => (cur?.id === realtimeApplicantToast.id ? null : cur));
    }, 7000);
    return () => window.clearTimeout(timer);
  }, [realtimeApplicantToast]);

  const activeOrdersCount = state.orders.filter(
    (o) => o.status !== 'delivered' && o.status !== 'cancelled'
  ).length;
  const delayedOrdersCount = getDelayedOrders(state.orders, Date.now(), 10).length;
  const pendingCounts = countPendingOnboardingApplications(state);
  const pendingMerchantsCount = pendingCounts.merchants;
  const pendingCouriersCount = pendingCounts.couriers;
  const totalPendingApplications = pendingCounts.total;
  const actualCommissions = computeActualAdminCommissionsBreakdown(state);

  const getNavBadgeInfo = (
    id: AdminDashboardSection
  ): { count: number; isRedAlert: boolean; isUrgentOrder: boolean } => {
    if (id === 'approvals') {
      return { count: totalPendingApplications, isRedAlert: true, isUrgentOrder: false };
    }
    if (id === 'merchants') {
      return { count: pendingMerchantsCount, isRedAlert: true, isUrgentOrder: false };
    }
    if (id === 'couriers') {
      return { count: pendingCouriersCount, isRedAlert: true, isUrgentOrder: false };
    }
    if (id === 'orders') {
      return {
        count: delayedOrdersCount > 0 ? delayedOrdersCount : activeOrdersCount,
        isRedAlert: false,
        isUrgentOrder: delayedOrdersCount > 0,
      };
    }
    return { count: 0, isRedAlert: false, isUrgentOrder: false };
  };

  const currentNavItem = NAV_ITEMS.find((n) => n.id === activeSection) ?? NAV_ITEMS[0];

  const handleSettleMerchant = async (
    merchantId: string,
    cycle: SettlementCycle,
    settledAmount?: number
  ) => {
    const res = await onSettleMerchantAccount(merchantId, cycle, settledAmount);
    showFeedback(
      res.ok ? 'success' : 'error',
      res.ok ? (res.message ?? 'تمت التصفية المالية للمتجر بنجاح') : (res.error ?? 'تعذر تصفية الحساب')
    );
    return res;
  };

  const handleUpdateMerchantCycle = async (merchantId: string, cycle: SettlementCycle) => {
    const res = await onUpdateMerchantSettlementCycle(merchantId, cycle);
    showFeedback(
      res.ok ? 'success' : 'error',
      res.ok
        ? (res.message ?? 'تم تحديث نظام تصفية الحساب بنجاح')
        : (res.error ?? 'تعذر تحديث نظام التصفية في قاعدة البيانات')
    );
    return res;
  };

  const handleSettleCourier = async (courierId: string, settledAmount?: number) => {
    const res = await onSettleCourierAccount(courierId, settledAmount);
    showFeedback(
      res.ok ? 'success' : 'error',
      res.ok ? (res.message ?? 'تمت التصفية المالية للمندوب بنجاح') : (res.error ?? 'تعذر تصفية الحساب')
    );
    return res;
  };

  const handleWithdrawalDecision = (requestId: string, decision: 'approved' | 'rejected') => {
    const res = onProcessCourierWithdrawal(requestId, decision);
    showFeedback(
      res.ok ? 'success' : 'error',
      res.ok
        ? (res.message ?? 'تمت معالجة طلب السحب بنجاح')
        : (res.error ?? 'تعذر معالجة طلب السحب')
    );
  };

  const renderSidebarNav = (isMobileDrawer: boolean) => (
    <nav
      aria-label="أقسام لوحة الإدارة"
      className="flex-1 p-3 space-y-1 overflow-y-auto"
    >
      {NAV_ITEMS.map((item) => {
        const Icon = item.icon;
        const isActive = activeSection === item.id;
        const badge = getNavBadgeInfo(item.id);
        return (
          <button
            key={item.id}
            type="button"
            data-testid={isMobileDrawer ? `admin-drawer-nav-${item.id}` : `admin-nav-${item.id}`}
            aria-current={isActive ? 'page' : undefined}
            onClick={() => handleSelectSection(item.id)}
            className={`w-full h-11 px-3.5 rounded-xl flex items-center justify-between gap-2.5 text-sm font-bold whitespace-nowrap transition-colors cursor-pointer ${
              isActive
                ? 'bg-[#D4A243] text-black'
                : 'text-slate-300 hover:bg-slate-800/75 hover:text-white'
            }`}
          >
            <span className="flex items-center gap-3 min-w-0">
              <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span className="truncate">{item.label}</span>
            </span>
            {badge.count > 0 && (
              <span
                data-testid={
                  isMobileDrawer
                    ? `admin-drawer-badge-${item.id}`
                    : `admin-nav-badge-${item.id}`
                }
                className={
                  badge.isRedAlert
                    ? 'min-w-[22px] h-[22px] px-1.5 rounded-full bg-red-600 text-white text-[11px] font-extrabold font-mono-num inline-flex items-center justify-center shrink-0 shadow-xs'
                    : `text-xs font-extrabold font-mono-num shrink-0 ${
                        isActive
                          ? 'text-black/80'
                          : badge.isUrgentOrder
                            ? 'text-amber-400'
                            : 'text-slate-400'
                      }`
                }
              >
                {badge.count}
              </span>
            )}
          </button>
        );
      })}
    </nav>
  );

  return (
    <div
      dir="rtl"
      data-testid="admin-dashboard-shell"
      className="min-h-screen bg-[#0B0E14] text-slate-100 flex"
    >
      {/* Desktop Fixed/Sticky RTL Sidebar */}
      <aside className="hidden lg:flex lg:w-64 xl:w-72 shrink-0 bg-[#111520] border-l border-slate-800/90 flex-col sticky top-0 h-screen">
        <div className="h-16 px-5 border-b border-slate-800/90 flex items-center gap-3 shrink-0">
          <img
            src="/pwa-192x192.png"
            alt="شعار شوملي مول"
            data-testid="admin-dashboard-logo"
            className="w-9 h-9 rounded-xl object-contain shrink-0 border border-[#D4A243]/40 bg-[#0B0E14] p-0.5"
          />
          <div className="min-w-0">
            <h1 className="text-sm font-extrabold text-white truncate">شوملي مول</h1>
            <p className="text-[11px] text-[#F5D076] font-semibold truncate">لوحة تحكم الإدارة</p>
          </div>
        </div>

        {renderSidebarNav(false)}

        <div className="p-4 border-t border-slate-800/90 space-y-3 shrink-0">
          {adminIdentifier && (
            <div className="rounded-xl bg-[#0B0E14] border border-slate-800/90 px-3.5 py-2 text-[11px] text-slate-400 truncate" dir="ltr">
              {adminIdentifier}
            </div>
          )}

          <button
            type="button"
            data-testid="admin-exit-desktop-btn"
            onClick={onExitAdmin}
            className="w-full h-10 rounded-xl bg-slate-800/80 hover:bg-slate-800 border border-slate-700 text-slate-200 font-bold text-xs flex items-center justify-center gap-2 cursor-pointer transition-colors"
          >
            <ArrowRight className="w-4 h-4 text-[#F5D076]" aria-hidden="true" />
            <span>العودة لتصفح التطبيق</span>
          </button>

          {onLogoutAdmin && (
            <button
              type="button"
              data-testid="admin-logout-desktop-btn"
              onClick={onLogoutAdmin}
              className="w-full h-10 rounded-xl bg-red-950/40 hover:bg-red-950/70 border border-red-800/60 text-red-200 font-bold text-xs flex items-center justify-center gap-2 cursor-pointer transition-colors"
            >
              <LogOut className="w-4 h-4 text-red-400" aria-hidden="true" />
              <span>تسجيل الخروج من الإدارة</span>
            </button>
          )}
        </div>
      </aside>

      {/* Mobile Slide-Over Navigation Drawer */}
      {mobileDrawerOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden flex"
          role="dialog"
          aria-modal="true"
          aria-label="قائمة التنقل في لوحة الإدارة"
          data-testid="admin-mobile-drawer"
        >
          <button
            type="button"
            aria-label="إغلاق القائمة"
            onClick={() => setMobileDrawerOpen(false)}
            className="fixed inset-0 bg-black/70 backdrop-blur-xs cursor-pointer"
          />

          <aside className="relative z-10 w-72 max-w-[85vw] h-full bg-[#111520] border-l border-slate-800 flex flex-col shadow-2xl">
            <div className="h-16 px-4 border-b border-slate-800 flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <img
                  src="/pwa-192x192.png"
                  alt="شعار شوملي مول"
                  className="w-9 h-9 rounded-xl object-contain shrink-0 border border-[#D4A243]/40 bg-[#0B0E14] p-0.5"
                />
                <div className="min-w-0">
                  <span className="block text-sm font-extrabold text-white truncate">شوملي مول</span>
                  <span className="block text-[11px] text-[#F5D076] font-semibold">لوحة الإدارة</span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMobileDrawerOpen(false)}
                aria-label="إغلاق قائمة التنقل"
                className="w-10 h-10 rounded-xl bg-slate-800 text-slate-200 flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            {renderSidebarNav(true)}

            <div className="p-4 border-t border-slate-800 space-y-2.5">
              <button
                type="button"
                onClick={onExitAdmin}
                className="w-full h-10 rounded-xl bg-slate-800 text-slate-200 font-bold text-xs flex items-center justify-center gap-2 cursor-pointer"
              >
                <ArrowRight className="w-4 h-4 text-[#F5D076]" aria-hidden="true" />
                <span>العودة لتصفح التطبيق</span>
              </button>
              {onLogoutAdmin && (
                <button
                  type="button"
                  data-testid="admin-logout-mobile-btn"
                  onClick={onLogoutAdmin}
                  className="w-full h-10 rounded-xl bg-red-950/50 border border-red-800/60 text-red-200 font-bold text-xs flex items-center justify-center gap-2 cursor-pointer"
                >
                  <LogOut className="w-4 h-4 text-red-400" aria-hidden="true" />
                  <span>تسجيل الخروج من الإدارة</span>
                </button>
              )}
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Clean Contextual Top Header */}
        <header className="sticky top-0 z-30 h-14 sm:h-16 bg-[#111520]/95 backdrop-blur-md border-b border-slate-800/90 px-3 sm:px-6 lg:px-8 flex items-center justify-between gap-2 sm:gap-4">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <button
              type="button"
              data-testid="admin-mobile-menu-btn"
              onClick={() => setMobileDrawerOpen(true)}
              aria-label="فتح قائمة أقسام الإدارة"
              className="lg:hidden w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-slate-800/90 hover:bg-slate-700 text-slate-100 flex items-center justify-center shrink-0 cursor-pointer"
            >
              <Menu className="w-5 h-5" aria-hidden="true" />
            </button>

            <div className="flex items-center gap-2 text-xs sm:text-sm min-w-0">
              <span className="hidden sm:inline text-slate-400 whitespace-nowrap">شوملي مول</span>
              <span className="hidden sm:inline text-slate-600" aria-hidden="true">/</span>
              <span
                data-testid="admin-header-section-title"
                className="font-extrabold text-white whitespace-nowrap sm:truncate"
              >
                <span className="sm:hidden">{currentNavItem.shortLabel}</span>
                <span className="hidden sm:inline">{currentNavItem.label}</span>
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
            <div className="hidden sm:flex items-center gap-2 text-xs text-slate-400">
              <span>محفظة التطبيق:</span>
              <span
                data-testid="admin-header-commissions"
                className="font-mono-num font-extrabold text-[#F5D076]"
              >
                {formatIQD(actualCommissions.totalCommissions)}
              </span>
            </div>

            {onMarkNotificationRead && onMarkAllNotificationsRead && (
              <NotificationsBellTray
                audience="admin"
                activeUserId="admin"
                notifications={notifications}
                onMarkRead={onMarkNotificationRead}
                onMarkAllRead={onMarkAllNotificationsRead}
                buttonClassName="bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700/80"
              />
            )}

            {onRefreshFromSupabase && (
              <button
                type="button"
                data-testid="admin-refresh-supabase-btn"
                onClick={onRefreshFromSupabase}
                disabled={isSyncingFromSupabase}
                aria-label="تحديث البيانات من قاعدة البيانات"
                className="h-9 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-60 text-slate-200 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 text-[#F5D076] ${isSyncingFromSupabase ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                <span className="hidden sm:inline">تحديث</span>
              </button>
            )}

            <button
              type="button"
              onClick={onExitAdmin}
              className="lg:hidden h-9 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <ArrowRight className="w-3.5 h-3.5 text-[#F5D076]" aria-hidden="true" />
              <span>التطبيق</span>
            </button>
          </div>
        </header>

        {/* Main Viewport Container */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto space-y-5">
          {supabaseSyncErrors.length > 0 && (
            <div
              role="alert"
              data-testid="admin-supabase-error-banner"
              className="rounded-2xl bg-red-950/75 border border-red-500/50 px-4 py-3.5 flex flex-wrap items-center justify-between gap-3"
            >
              <div className="flex items-start gap-3 min-w-0 flex-1">
                <span className="w-9 h-9 rounded-xl bg-red-600/20 border border-red-500/40 text-red-300 flex items-center justify-center shrink-0 mt-0.5">
                  <AlertTriangle className="w-4 h-4" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <p className="text-xs sm:text-sm font-extrabold text-red-100">
                    تعذر مزامنة البيانات مع قاعدة بيانات Supabase
                  </p>
                  <p className="text-[11px] sm:text-xs text-red-200/90 mt-1 leading-relaxed break-words">
                    {supabaseSyncErrors[0]}
                  </p>
                </div>
              </div>
              {onRefreshFromSupabase && (
                <button
                  type="button"
                  onClick={onRefreshFromSupabase}
                  disabled={isSyncingFromSupabase}
                  className="h-9 px-3.5 rounded-xl bg-red-600 hover:bg-red-500 disabled:opacity-60 text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${isSyncingFromSupabase ? 'animate-spin' : ''}`}
                    aria-hidden="true"
                  />
                  <span>إعادة المحاولة</span>
                </button>
              )}
            </div>
          )}
          {realtimeApplicantToast && (
            <div
              role="alert"
              data-testid="admin-realtime-onboarding-toast"
              className={`rounded-2xl border shadow-xl px-4 py-3.5 flex flex-wrap items-center justify-between gap-3 ${
                realtimeApplicantToast.autoApproved
                  ? 'bg-[#0F1F1A] border-emerald-500/45'
                  : 'bg-[#1C1216] border-red-500/45'
              }`}
            >
              <div className="flex items-center gap-3 min-w-0">
                <div
                  className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${
                    realtimeApplicantToast.autoApproved
                      ? 'bg-emerald-600/20 border-emerald-500/40 text-emerald-400'
                      : 'bg-red-600/20 border-red-500/40 text-red-400'
                  }`}
                >
                  <BellRing className="w-5 h-5" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs sm:text-sm font-extrabold text-white truncate">
                    {realtimeApplicantToast.autoApproved
                      ? `انضم متجر جديد بالقبول التلقائي: ${realtimeApplicantToast.name}`
                      : realtimeApplicantToast.role === 'merchant'
                        ? `وصل طلب تسجيل تاجر جديد: ${realtimeApplicantToast.name}`
                        : `وصل طلب تسجيل مندوب جديد: ${realtimeApplicantToast.name}`}
                  </p>
                  <p className="text-[11px] text-slate-300 font-mono-num mt-0.5">
                    {realtimeApplicantToast.autoApproved
                      ? `${realtimeApplicantToast.phone} · تم تفعيل المتجر تلقائياً`
                      : `${realtimeApplicantToast.phone} · بانتظار المراجعة والموافقة`}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    const wasAuto = realtimeApplicantToast.autoApproved;
                    setRealtimeApplicantToast(null);
                    handleSelectSection(wasAuto ? 'merchants' : 'approvals');
                  }}
                  className={`h-9 px-3.5 rounded-xl text-white text-xs font-extrabold cursor-pointer whitespace-nowrap ${
                    realtimeApplicantToast.autoApproved
                      ? 'bg-emerald-600 hover:bg-emerald-500'
                      : 'bg-red-600 hover:bg-red-500'
                  }`}
                >
                  {realtimeApplicantToast.autoApproved ? 'عرض المتاجر' : 'مراجعة الطلب الآن'}
                </button>
                <button
                  type="button"
                  onClick={() => setRealtimeApplicantToast(null)}
                  aria-label="إغلاق إشعار الطلب الجديد"
                  className="w-9 h-9 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            </div>
          )}

          {feedback && (
            <div
              role={feedback.type === 'error' ? 'alert' : 'status'}
              data-testid="admin-feedback-banner"
              data-feedback-type={feedback.type}
              className={`rounded-xl border px-4 py-3 text-xs sm:text-sm font-bold flex items-center justify-between gap-3 ${
                feedback.type === 'success'
                  ? 'bg-emerald-950/60 border-emerald-700/60 text-emerald-300'
                  : 'bg-red-950/60 border-red-700/60 text-red-300'
              }`}
            >
              <span className="flex items-center gap-2">
                {feedback.type === 'success' ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                ) : (
                  <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
                )}
                <span>{feedback.text}</span>
              </span>
              <button
                type="button"
                onClick={() => setFeedback(null)}
                aria-label="إغلاق التنبيه"
                className="text-current opacity-70 hover:opacity-100 cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          )}

          {activeSection === 'overview' && (
            <AdminOverviewSection
              state={state}
              onNavigateSection={handleSelectSection}
              onAssignCourierToOrder={async (orderId, courierId) => {
                const res = await onAssignCourierToOrder(orderId, courierId);
                showFeedback(
                  res.ok ? 'success' : 'error',
                  res.ok
                    ? (res.message ?? `تم تعيين المندوب للطلب ${orderId} وتحويله إلى قيد التجهيز`)
                    : (res.error ?? 'تعذر تعيين المندوب في قاعدة البيانات')
                );
                return res;
              }}
            />
          )}

          {activeSection === 'approvals' && (
            <AdminOnboardingReviewSection
              state={state}
              adminNotifications={notifications}
              onToggleAutoApproveMerchants={handleToggleAutoApproveMerchants}
              onApproveMerchant={async (merchantId) => {
                const res = await onApproveMerchantApplication(merchantId);
                showFeedback(
                  res.ok ? 'success' : 'error',
                  res.ok
                    ? (res.message ?? 'تم قبول وتفعيل حساب التاجر وإرسال الإشعار بنجاح')
                    : (res.error ?? 'تعذر قبول طلب التاجر')
                );
              }}
              onRejectMerchant={async (merchantId, reason) => {
                const res = await onRejectMerchantApplication(merchantId, reason);
                if (res.ok) {
                  showFeedback(
                    'success',
                    res.message ?? 'تم رفض طلب التاجر وإرسال سبب الرفض للمتقدم'
                  );
                } else {
                  showFeedback('error', res.error ?? 'تعذر رفض طلب التاجر');
                }
                return res;
              }}
              onApproveCourier={async (courierId) => {
                const res = await onApproveCourierApplication(courierId);
                showFeedback(
                  res.ok ? 'success' : 'error',
                  res.ok
                    ? (res.message ?? 'تم قبول وتفعيل حساب المندوب وإرسال الإشعار بنجاح')
                    : (res.error ?? 'تعذر قبول طلب المندوب')
                );
              }}
              onRejectCourier={async (courierId, reason) => {
                const res = await onRejectCourierApplication(courierId, reason);
                if (res.ok) {
                  showFeedback(
                    'success',
                    res.message ?? 'تم رفض طلب المندوب وإرسال سبب الرفض للمتقدم'
                  );
                } else {
                  showFeedback('error', res.error ?? 'تعذر رفض طلب المندوب');
                }
                return res;
              }}
            />
          )}

          {activeSection === 'orders' && (
            <AdminOrdersSection
              state={state}
              initialQuery={ordersInitialQuery}
              onAssignCourier={async (orderId, courierId) => {
                const res = await onAssignCourierToOrder(orderId, courierId);
                showFeedback(
                  res.ok ? 'success' : 'error',
                  res.ok
                    ? (res.message ?? `تم تعيين المندوب للطلب ${orderId} بنجاح`)
                    : (res.error ?? 'تعذر تعيين المندوب في قاعدة البيانات')
                );
                return res;
              }}
              onChangeOrderStatus={async (orderId, nextStatus) => {
                const res = await onChangeOrderStatus(orderId, nextStatus);
                showFeedback(
                  res.ok ? 'success' : 'error',
                  res.ok
                    ? (res.message ?? `تم تحديث حالة الطلب ${orderId} بنجاح`)
                    : (res.error ?? 'تعذر تحديث حالة الطلب في قاعدة البيانات')
                );
                return res;
              }}
              onCancelOrderWithReason={async (orderId, reason) => {
                const res = await onCancelOrderWithReason(orderId, reason);
                showFeedback(
                  res.ok ? 'success' : 'error',
                  res.ok
                    ? (res.message ?? `تم إلغاء الطلب ${orderId} وتوثيق السبب في السجل`)
                    : (res.error ?? 'تعذر إلغاء الطلب في قاعدة البيانات')
                );
                return res;
              }}
            />
          )}

          {activeSection === 'merchants' && (
            <AdminMerchantsSection
              state={state}
              onUpdateMerchantStatus={async (merchantId, status) => {
                const res = await onUpdateMerchantStatus(merchantId, status);
                showFeedback(
                  res.ok ? 'success' : 'error',
                  res.ok
                    ? (res.message ??
                        (status === 'approved'
                          ? 'تم تفعيل المتجر بنجاح'
                          : 'تم إيقاف المتجر مؤقتاً بنجاح'))
                    : (res.error ?? 'تعذر تحديث حالة المتجر في قاعدة البيانات')
                );
                return res;
              }}
              onToggleMerchantVerified={async (merchantId, isVerified) => {
                const res = await onToggleMerchantVerified(merchantId, isVerified);
                showFeedback(
                  res.ok ? 'success' : 'error',
                  res.ok
                    ? (res.message ??
                        (isVerified
                          ? 'تم منح شارة التوثيق للمتجر بنجاح'
                          : 'تم إلغاء شارة التوثيق من المتجر'))
                    : (res.error ?? 'تعذر تحديث حالة التوثيق في قاعدة البيانات')
                );
                return res;
              }}
              onUpdateMerchantCommission={async (merchantId, rate) => {
                const res = await onUpdateMerchantCommission(merchantId, rate);
                showFeedback(
                  res.ok ? 'success' : 'error',
                  res.ok
                    ? (res.message ??
                        (rate === undefined
                          ? 'تمت إعادة المتجر إلى نسبة العمولة الافتراضية للقسم'
                          : `تم تحديث نسبة عمولة التطبيق للمتجر إلى ${rate}%`))
                    : (res.error ?? 'تعذر تحديث عمولة المتجر في قاعدة البيانات')
                );
                return res;
              }}
              onUpdateMerchantBillingPlan={async (merchantId, plan) => {
                const res = await onUpdateMerchantBillingPlan(merchantId, plan);
                showFeedback(
                  res.ok ? 'success' : 'error',
                  res.ok
                    ? (res.message ??
                        (plan === 'subscription'
                          ? 'تم تحويل المتجر إلى باقة الاشتراك الشهري'
                          : 'تم تحويل المتجر إلى باقة العمولة على كل طلب'))
                    : (res.error ?? 'تعذر تحديث الباقة المالية في قاعدة البيانات')
                );
                return res;
              }}
              onSaveMerchantBillingConfig={async (merchantId, config) => {
                const res = await onSaveMerchantBillingConfig(merchantId, config);
                showFeedback(
                  res.ok ? 'success' : 'error',
                  res.ok
                    ? (res.message ?? 'تم حفظ الباقة المالية للمتجر بنجاح')
                    : (res.error ?? 'تعذر حفظ الباقة المالية في قاعدة البيانات')
                );
                return res;
              }}
              onActivateMerchantSubscription={async (merchantId) => {
                const res = await onActivateMerchantSubscription(merchantId);
                showFeedback(
                  res.ok ? 'success' : 'error',
                  res.ok
                    ? (res.message ??
                        'تم تفعيل / تجديد الاشتراك الشهري للمتجر لمدة 30 يوماً (عمولة 0% على الطلبات)')
                    : (res.error ?? 'تعذر تفعيل الاشتراك الشهري في قاعدة البيانات')
                );
                return res;
              }}
              onUpdateMerchantSettlementCycle={handleUpdateMerchantCycle}
              onAddMerchant={async (merchant) => {
                const res = await onAddMerchant(merchant);
                if (res.ok && res.merchant) {
                  showFeedback(
                    'success',
                    `تمت إضافة المتجر "${res.merchant.storeName}" وتفعيل الرمز السري بنجاح`
                  );
                } else if (!res.ok && res.error) {
                  showFeedback('error', res.error);
                }
                return res;
              }}
              onUpdateMerchantAccessCode={async (merchantId, newAccessCode) => {
                const res = await onUpdateMerchantAccessCode(merchantId, newAccessCode);
                if (res.ok) {
                  showFeedback(
                    'success',
                    res.message ?? 'تم تحديث الرمز السري للمتجر بنجاح'
                  );
                } else if (res.error) {
                  showFeedback('error', res.error);
                }
                return res;
              }}
              onDeleteMerchant={async (merchantId) => {
                const res = await onDeleteMerchant(merchantId);
                showFeedback(
                  res.ok ? 'success' : 'error',
                  res.ok
                    ? (res.message ?? 'تم حذف حساب التاجر والمتجر بنجاح')
                    : (res.error ?? 'تعذر حذف حساب التاجر')
                );
              }}
            />
          )}

          {activeSection === 'couriers' && (
            <AdminCouriersSection
              state={state}
              onUpdateCourierStatus={async (courierId, status) => {
                const res = await onUpdateCourierStatus(courierId, status);
                showFeedback(
                  res.ok ? 'success' : 'error',
                  res.ok
                    ? (res.message ??
                        (status === 'approved'
                          ? 'تم توثيق وقبول حساب المندوب بنجاح'
                          : 'تم رفض / إيقاف حساب المندوب'))
                    : (res.error ?? 'تعذر تحديث حالة المندوب في قاعدة البيانات')
                );
                return res;
              }}
              onProcessCourierWithdrawal={handleWithdrawalDecision}
              onDeleteCourier={async (courierId) => {
                const res = await onDeleteCourier(courierId);
                showFeedback(
                  res.ok ? 'success' : 'error',
                  res.ok
                    ? (res.message ?? 'تم حذف حساب المندوب بنجاح')
                    : (res.error ?? 'تعذر حذف حساب المندوب')
                );
              }}
            />
          )}

          {activeSection === 'finance' && (
            <AdminFinanceSection
              state={state}
              onUpdateMerchantSettlementCycle={handleUpdateMerchantCycle}
              onSettleMerchantAccount={handleSettleMerchant}
              onSettleCourierAccount={handleSettleCourier}
              onExportSuccess={(msg) => showFeedback('success', msg)}
            />
          )}

          {activeSection === 'gmail' && (
            <AdminGmailSection onFeedback={showFeedback} />
          )}

          {activeSection === 'reels_settings' && (
            <AdminReelsAndSettingsSection
              state={state}
              onDeleteReel={(reelId, merchantId) => {
                onDeleteReel(reelId, merchantId);
                showFeedback('success', 'تم حذف فيديو الريلز المخالف بنجاح');
              }}
              onUpdateSettings={onUpdateSettings}
              onFeedback={showFeedback}
            />
          )}
          {onLogoutAdmin && (
            <div className="pt-4 mt-2 border-t border-slate-800/80">
              <button
                type="button"
                data-testid="admin-logout-bottom-btn"
                onClick={onLogoutAdmin}
                aria-label="تسجيل الخروج"
                className="w-full min-h-[48px] h-12 rounded-2xl bg-red-950/45 hover:bg-red-950/75 active:scale-[0.99] border border-red-800/70 text-red-200 font-extrabold text-sm flex items-center justify-center gap-2 cursor-pointer transition-all"
              >
                <LogOut className="w-4.5 h-4.5 shrink-0 text-red-400" aria-hidden="true" />
                <span>تسجيل الخروج</span>
              </button>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
