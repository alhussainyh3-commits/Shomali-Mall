import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Bell,
  BellOff,
  BellRing,
  Bike,
  CheckCheck,
  CheckCircle2,
  PackageCheck,
  Smartphone,
  X,
  XCircle,
} from 'lucide-react';
import type { PushNotificationEntry } from '../types/marketplace';
import {
  filterNotificationsByReadState,
  formatNotificationRelativeTime,
  getUnreadNotificationCount,
} from '../utils/orderNotifications';
import {
  ONESIGNAL_DEFAULT_CITY,
  getEffectivePushPermissionState,
  isIosNonStandaloneBrowser,
  requestPhoneNotificationsPermission,
  subscribePushPermissionChanges,
  type PushPermissionState,
} from '../utils/oneSignalPush';
import { PUSH_OPT_IN_BANNER_COPY } from './PushNotificationPromptButton';

interface NotificationsBellTrayProps {
  audience: 'customer' | 'merchant' | 'courier' | 'admin';
  activeUserId?: string | null;
  notifications: PushNotificationEntry[];
  /** Optional override for the bell icon badge count (e.g. merchant actionable active orders only). */
  badgeCountOverride?: number;
  onMarkRead: (notificationId: string) => void;
  onMarkAllRead: () => void;
  onSelectOrder?: (orderId: string) => void;
  buttonClassName?: string;
}

function getAlertToneMeta(entry: PushNotificationEntry): {
  iconWrap: string;
  Icon: typeof Bell;
} {
  if (entry.tone === 'danger' || entry.nextStatus === 'cancelled') {
    return {
      iconWrap: 'bg-red-50 text-red-600 dark:bg-red-500/15 dark:text-red-400',
      Icon: XCircle,
    };
  }
  if (entry.tone === 'success' || entry.nextStatus === 'delivered') {
    return {
      iconWrap: 'bg-emerald-50 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-400',
      Icon: CheckCircle2,
    };
  }
  if (entry.nextStatus === 'on_the_way') {
    return {
      iconWrap: 'bg-blue-50 text-[#1D63D8] dark:bg-blue-500/15 dark:text-[#60A5FA]',
      Icon: Bike,
    };
  }
  if (entry.tone === 'active') {
    return {
      iconWrap: 'bg-amber-50 text-[#B47A12] dark:bg-amber-500/15 dark:text-[#F5D076]',
      Icon: BellRing,
    };
  }
  return {
    iconWrap: 'bg-blue-50 text-[#1D63D8] dark:bg-blue-500/15 dark:text-[#60A5FA]',
    Icon: PackageCheck,
  };
}

export function NotificationsBellTray({
  audience,
  activeUserId,
  notifications,
  badgeCountOverride,
  onMarkRead,
  onMarkAllRead,
  onSelectOrder,
  buttonClassName = '',
}: NotificationsBellTrayProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [filter, setFilter] = useState<'all' | 'unread'>('all');
  const [permission, setPermission] = useState<PushPermissionState>(() =>
    getEffectivePushPermissionState()
  );
  const [requestingPush, setRequestingPush] = useState(false);

  const isIosBrowser = isIosNonStandaloneBrowser();

  useEffect(() => {
    setPermission(getEffectivePushPermissionState());
    return subscribePushPermissionChanges((next) => {
      setPermission(next);
    });
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setIsOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen]);

  const unreadCount = useMemo(
    () => getUnreadNotificationCount(notifications),
    [notifications]
  );

  const visibleItems = useMemo(
    () => filterNotificationsByReadState(notifications, filter),
    [notifications, filter]
  );

  const handleEnablePush = async () => {
    if (requestingPush) return;
    setRequestingPush(true);
    try {
      const next = await requestPhoneNotificationsPermission(
        activeUserId,
        undefined,
        audience === 'admin'
          ? undefined
          : {
              role: audience,
              city: ONESIGNAL_DEFAULT_CITY,
            }
      );
      setPermission(next);
    } finally {
      setRequestingPush(false);
    }
  };

  const handleItemClick = (entry: PushNotificationEntry) => {
    if (!entry.isRead) {
      onMarkRead(entry.id);
    }
    if (onSelectOrder && entry.orderId) {
      setIsOpen(false);
      onSelectOrder(entry.orderId);
    }
  };

  const trayPortal =
    isOpen && typeof document !== 'undefined'
      ? createPortal(
          <div
            dir="rtl"
            className="fixed inset-0 z-[80] flex justify-end sm:items-start sm:justify-end bg-slate-950/50 backdrop-blur-[2px]"
            onClick={() => setIsOpen(false)}
          >
            <section
              role="dialog"
              aria-modal="true"
              aria-label="الإشعارات والتنبيهات"
              data-testid="notifications-tray"
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md h-[100dvh] sm:h-[min(640px,calc(100dvh-2rem))] sm:m-4 bg-white dark:bg-[#11192C] sm:rounded-3xl border-r sm:border border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col overflow-hidden animate-modal-sheet-in"
            >
              {/* Tray Header */}
              <div className="px-4 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 bg-white dark:bg-[#11192C]">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-[#1D63D8] dark:text-[#60A5FA] flex items-center justify-center shrink-0">
                    <Bell className="w-4.5 h-4.5" aria-hidden="true" />
                  </div>
                  <div className="min-w-0">
                    <h2 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white leading-tight truncate">
                      الإشعارات والتنبيهات
                    </h2>
                    <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                      {unreadCount > 0
                        ? `لديك ${unreadCount} تنبيه غير مقروء`
                        : 'جميع التنبيهات مقروءة'}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {unreadCount > 0 && (
                    <button
                      type="button"
                      data-testid="notifications-mark-all-read-btn"
                      onClick={onMarkAllRead}
                      className="h-8 px-2.5 rounded-xl bg-blue-50 hover:bg-blue-100 text-[#1D63D8] dark:bg-blue-950/60 dark:hover:bg-blue-900/60 dark:text-[#60A5FA] text-[11px] font-extrabold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap transition-colors"
                    >
                      <CheckCheck className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span>قراءة الكل</span>
                    </button>
                  )}
                  <button
                    type="button"
                    data-testid="notifications-tray-close-btn"
                    onClick={() => setIsOpen(false)}
                    aria-label="إغلاق قائمة الإشعارات"
                    className="w-9 h-9 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 flex items-center justify-center cursor-pointer transition-colors"
                  >
                    <X className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>
              </div>

              {/* Push Permission / Native In-App Fallback Strip */}
              <div className="px-4 py-2.5 bg-slate-50/90 dark:bg-[#0D1526] border-b border-slate-200/80 dark:border-slate-800/80">
                {isIosBrowser ? (
                  <div
                    data-testid="notifications-tray-fallback-status"
                    className="flex items-start gap-2 text-[11px] font-semibold text-slate-600 dark:text-slate-300"
                  >
                    <Smartphone
                      className="w-4 h-4 text-[#1D63D8] dark:text-[#60A5FA] shrink-0 mt-0.5"
                      aria-hidden="true"
                    />
                    <span>
                      التنبيهات داخل التطبيق مفعّلة تلقائياً. لاستلام إشعارات الخلفية على iPhone، أضف التطبيق إلى الشاشة الرئيسية.
                    </span>
                  </div>
                ) : permission === 'granted' ? (
                  <div
                    data-testid="notifications-tray-push-active"
                    className="flex items-center gap-2 text-xs font-bold text-emerald-700 dark:text-emerald-400"
                  >
                    <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>إشعارات الهاتف الفورية مفعّلة · الشوملي</span>
                  </div>
                ) : permission === 'default' ? (
                  <div className="flex items-center justify-between gap-2.5">
                    <div className="flex items-center gap-2 min-w-0">
                      <BellRing
                        className="w-4 h-4 text-[#1D63D8] dark:text-[#60A5FA] shrink-0"
                        aria-hidden="true"
                      />
                      <span className="text-[11px] font-bold text-slate-700 dark:text-slate-200 leading-snug">
                        {PUSH_OPT_IN_BANNER_COPY}
                      </span>
                    </div>
                    <button
                      type="button"
                      data-testid="tray-enable-push-btn"
                      disabled={requestingPush}
                      onClick={handleEnablePush}
                      className="h-8 px-3 rounded-lg bg-[#1D63D8] hover:bg-[#1552B8] disabled:opacity-60 text-white text-[11px] font-extrabold shrink-0 cursor-pointer whitespace-nowrap"
                    >
                      {requestingPush ? '...' : 'تفعيل'}
                    </button>
                  </div>
                ) : (
                  <div
                    data-testid="notifications-tray-fallback-status"
                    className="flex items-start gap-2 text-[11px] font-semibold text-slate-600 dark:text-slate-300"
                  >
                    <BellOff
                      className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0 mt-0.5"
                      aria-hidden="true"
                    />
                    <span>
                      وضع التنبيهات داخل التطبيق مفعّل تلقائياً — ستظهر لك جميع تنبيهات الطلبات هنا فورياً حتى بدون إشعارات المتصفح.
                    </span>
                  </div>
                )}
              </div>

              {/* Filter Tabs */}
              <div className="px-4 py-2 border-b border-slate-100 dark:border-slate-800/80 flex items-center gap-2 bg-white dark:bg-[#11192C]">
                <button
                  type="button"
                  data-testid="notifications-filter-all"
                  onClick={() => setFilter('all')}
                  className={`h-8 px-3 rounded-xl text-xs font-extrabold transition-colors cursor-pointer ${
                    filter === 'all'
                      ? 'bg-[#1D63D8] text-white'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                  }`}
                >
                  الكل ({notifications.length})
                </button>
                <button
                  type="button"
                  data-testid="notifications-filter-unread"
                  onClick={() => setFilter('unread')}
                  className={`h-8 px-3 rounded-xl text-xs font-extrabold transition-colors cursor-pointer ${
                    filter === 'unread'
                      ? 'bg-[#1D63D8] text-white'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                  }`}
                >
                  غير مقروء ({unreadCount})
                </button>
              </div>

              {/* Scrollable RTL Alert Feed */}
              <div
                data-testid="notifications-tray-list"
                className="flex-1 overflow-y-auto overscroll-contain divide-y divide-slate-100 dark:divide-slate-800/80"
              >
                {visibleItems.length === 0 ? (
                  <div
                    data-testid="notifications-tray-empty"
                    className="py-16 px-6 text-center space-y-2.5"
                  >
                    <div className="w-12 h-12 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-400 dark:text-slate-500 flex items-center justify-center mx-auto">
                      <Bell className="w-6 h-6" aria-hidden="true" />
                    </div>
                    <p className="text-sm font-extrabold text-slate-800 dark:text-white">
                      {filter === 'unread'
                        ? 'لا توجد إشعارات غير مقروءة'
                        : 'لا توجد إشعارات حالياً'}
                    </p>
                    <p className="text-xs font-medium text-slate-500 dark:text-slate-400 leading-relaxed max-w-xs mx-auto">
                      ستظهر هنا جميع تنبيهات الطلبات الجديدة، حالة التوصيل مع المندوب، وتأكيدات التسليم فور حدوثها.
                    </p>
                  </div>
                ) : (
                  visibleItems.map((entry) => {
                    const tone = getAlertToneMeta(entry);
                    const Icon = tone.Icon;
                    return (
                      <button
                        key={entry.id}
                        type="button"
                        data-testid={`notification-item-${entry.id}`}
                        data-unread={entry.isRead ? 'false' : 'true'}
                        onClick={() => handleItemClick(entry)}
                        className={`w-full text-right px-4 py-3.5 flex items-start gap-3 transition-colors cursor-pointer ${
                          entry.isRead
                            ? 'bg-white dark:bg-[#11192C] hover:bg-slate-50 dark:hover:bg-slate-800/40'
                            : 'bg-blue-50/55 dark:bg-blue-950/25 hover:bg-blue-50 dark:hover:bg-blue-950/40'
                        }`}
                      >
                        <span
                          className={`w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 mt-0.5 ${tone.iconWrap}`}
                        >
                          <Icon className="w-5 h-5" aria-hidden="true" />
                        </span>

                        <span className="flex-1 min-w-0 block">
                          <span className="flex items-center justify-between gap-2">
                            <span className="text-xs sm:text-[13px] font-extrabold text-slate-900 dark:text-white leading-snug">
                              {entry.title}
                            </span>
                            {!entry.isRead && (
                              <span
                                aria-label="غير مقروء"
                                className="w-2.5 h-2.5 rounded-full bg-[#1D63D8] dark:bg-[#60A5FA] shrink-0"
                              />
                            )}
                          </span>
                          <span className="block mt-1 text-xs font-medium text-slate-600 dark:text-slate-300 leading-relaxed">
                            {entry.message}
                          </span>
                          <span className="mt-1.5 flex items-center gap-2 text-[11px] font-semibold text-slate-400 dark:text-slate-500">
                            <span>{entry.merchantName}</span>
                            <span aria-hidden="true">•</span>
                            <span dir="ltr" className="font-mono-num">
                              #{entry.orderId.replace(/^#+/, '')}
                            </span>
                            <span aria-hidden="true">•</span>
                            <span>{formatNotificationRelativeTime(entry.createdAt)}</span>
                          </span>
                        </span>
                      </button>
                    );
                  })
                )}
              </div>
            </section>
          </div>,
          document.body
        )
      : null;

  const displayedBadgeCount =
    typeof badgeCountOverride === 'number' ? Math.max(0, badgeCountOverride) : unreadCount;

  return (
    <>
      <button
        type="button"
        data-testid="header-notifications-bell"
        onClick={() => setIsOpen(true)}
        aria-label={
          displayedBadgeCount > 0
            ? `الإشعارات (${displayedBadgeCount} نشط)`
            : 'الإشعارات والتنبيهات'
        }
        title="الإشعارات والتنبيهات"
        className={`relative w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-slate-100 hover:bg-blue-50 text-slate-700 hover:text-[#1D63D8] dark:bg-slate-800 dark:hover:bg-slate-700 dark:text-slate-200 flex items-center justify-center cursor-pointer shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D63D8] ${buttonClassName}`}
      >
        <Bell className="w-4 h-4 sm:w-4.5 sm:h-4.5" aria-hidden="true" />
        {displayedBadgeCount > 0 && (
          <span
            data-testid="header-notifications-badge"
            className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-red-600 text-white font-mono-num text-[10px] font-extrabold flex items-center justify-center leading-none ring-2 ring-white dark:ring-[#11192C]"
          >
            {displayedBadgeCount > 99 ? '99+' : displayedBadgeCount}
          </span>
        )}
      </button>
      {trayPortal}
    </>
  );
}
