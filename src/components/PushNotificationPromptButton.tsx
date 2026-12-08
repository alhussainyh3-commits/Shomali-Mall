import React, { useEffect, useState } from 'react';
import { BellRing, X } from 'lucide-react';
import {
  ONESIGNAL_DEFAULT_CITY,
  getEffectivePushPermissionState,
  isIosNonStandaloneBrowser,
  requestPhoneNotificationsPermission,
  subscribePushPermissionChanges,
  type PushPermissionState,
} from '../utils/oneSignalPush';

export const PUSH_OPT_IN_BANNER_COPY =
  'تفعيل الإشعارات للحصول على عروض وتنبيهات الطلبات';

const BANNER_DISMISS_STORAGE_KEY = 'shomali_push_banner_dismissed_v1';

interface PushNotificationPromptButtonProps {
  audience: 'merchant' | 'courier' | 'customer';
  activeUserId?: string | null;
  variant?: 'card' | 'banner';
  dismissible?: boolean;
  className?: string;
}

const AUDIENCE_SUBTEXT: Record<PushNotificationPromptButtonProps['audience'], string> = {
  merchant: 'استلم إشعار الطلبات الجديدة فور وصولها حتى عند إغلاق التطبيق',
  courier: 'استلم إشعارات طلبات التوصيل المتاحة في الشوملي لحظياً',
  customer: 'تابع حالة طلبك ووصول المندوب وعروض متاجر الشوملي أولاً بأول',
};

export function PushNotificationPromptButton({
  audience,
  activeUserId,
  variant = 'card',
  dismissible = false,
  className = '',
}: PushNotificationPromptButtonProps) {
  const [permission, setPermission] = useState<PushPermissionState>(() =>
    getEffectivePushPermissionState()
  );
  const [requesting, setRequesting] = useState(false);
  const [dismissed, setDismissed] = useState<boolean>(() => {
    if (!dismissible || typeof window === 'undefined') return false;
    try {
      return window.sessionStorage.getItem(`${BANNER_DISMISS_STORAGE_KEY}_${audience}`) === '1';
    } catch {
      return false;
    }
  });

  const isIosBrowser = isIosNonStandaloneBrowser();

  useEffect(() => {
    setPermission(getEffectivePushPermissionState());
    return subscribePushPermissionChanges((next) => {
      setPermission(next);
    });
  }, []);

  if (
    dismissed ||
    permission === 'granted' ||
    permission === 'denied' ||
    permission === 'unsupported' ||
    isIosBrowser
  ) {
    return null;
  }

  const handleDismiss = () => {
    setDismissed(true);
    try {
      window.sessionStorage.setItem(`${BANNER_DISMISS_STORAGE_KEY}_${audience}`, '1');
    } catch {
      // Ignore storage errors
    }
  };

  const handleRequestPermission = async () => {
    if (requesting) return;
    setRequesting(true);
    try {
      const next = await requestPhoneNotificationsPermission(activeUserId, undefined, {
        role: audience,
        city: ONESIGNAL_DEFAULT_CITY,
      });
      setPermission(next);
    } finally {
      setRequesting(false);
    }
  };

  // Subtle RTL top banner variant for Customer header / market entry
  if (variant === 'banner') {
    return (
      <div
        dir="rtl"
        data-testid={`push-notifications-banner-${audience}`}
        className={`rounded-2xl bg-gradient-to-l from-[#EFF6FF] via-white to-[#FFFBEB] dark:from-[#13213D] dark:via-[#11192C] dark:to-[#1E1B12] border border-blue-200/85 dark:border-blue-800/60 shadow-xs px-3 sm:px-4 py-2.5 flex items-center justify-between gap-2.5 ${className}`}
      >
        <div className="flex items-center gap-2.5 min-w-0 flex-1">
          <span className="w-8 h-8 rounded-xl bg-[#1D63D8]/10 dark:bg-[#60A5FA]/15 text-[#1D63D8] dark:text-[#60A5FA] flex items-center justify-center shrink-0">
            <BellRing className="w-4 h-4" aria-hidden="true" />
          </span>
          <p className="text-xs sm:text-[13px] font-extrabold text-slate-800 dark:text-slate-100 leading-snug">
            {PUSH_OPT_IN_BANNER_COPY}
          </p>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            data-testid="enable-phone-notifications-btn"
            disabled={requesting}
            onClick={handleRequestPermission}
            className="h-9 px-3 sm:px-3.5 rounded-xl bg-[#1D63D8] hover:bg-[#1552B8] disabled:opacity-60 text-white font-extrabold text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D63D8] focus-visible:ring-offset-1"
          >
            <BellRing className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>{requesting ? 'جاري التفعيل...' : 'تفعيل'}</span>
          </button>

          {dismissible && (
            <button
              type="button"
              data-testid="dismiss-push-banner-btn"
              onClick={handleDismiss}
              aria-label="إغلاق شريط تفعيل الإشعارات"
              className="w-8 h-8 rounded-xl flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 dark:hover:text-slate-200 dark:hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>
    );
  }

  // Card variant (used in Customer Account settings, Merchant Dashboard, Courier Portal)
  return (
    <div
      dir="rtl"
      data-testid={`push-notifications-prompt-${audience}`}
      className={`rounded-2xl bg-blue-50/85 dark:bg-blue-950/35 border border-blue-200/80 dark:border-blue-800/60 px-3.5 py-3 sm:py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3 ${className}`}
    >
      <div className="flex items-center gap-2.5 min-w-0 flex-1">
        <div className="w-9 h-9 rounded-xl bg-white dark:bg-[#11192C] border border-blue-200/80 dark:border-blue-800/70 text-[#1D63D8] dark:text-[#60A5FA] flex items-center justify-center shrink-0">
          <BellRing className="w-4 h-4" aria-hidden="true" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-xs sm:text-[13px] font-extrabold text-slate-900 dark:text-white leading-snug">
            {PUSH_OPT_IN_BANNER_COPY}
          </p>
          <p className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 leading-snug mt-0.5">
            {AUDIENCE_SUBTEXT[audience]}
          </p>
        </div>
      </div>

      <button
        type="button"
        data-testid="enable-phone-notifications-btn"
        disabled={requesting}
        onClick={handleRequestPermission}
        className="w-full sm:w-auto min-h-[42px] px-4 rounded-xl bg-[#1D63D8] hover:bg-[#1552B8] disabled:opacity-60 text-white font-extrabold text-xs sm:text-sm inline-flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D63D8] focus-visible:ring-offset-2"
      >
        <BellRing className="w-4 h-4 shrink-0" aria-hidden="true" />
        <span>{requesting ? 'جاري التفعيل...' : 'تفعيل الإشعارات'}</span>
      </button>
    </div>
  );
}
