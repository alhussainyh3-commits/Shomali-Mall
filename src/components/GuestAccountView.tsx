import {
  Bike,
  ChevronLeft,
  FileText,
  LogIn,
  MessageCircle,
  Moon,
  ShieldAlert,
  ShieldCheck,
  Store,
  Sun,
} from 'lucide-react';
import type { UserRole } from '../types/marketplace';
import type { ThemeMode } from '../utils/theme';
import {
  buildWhatsAppSupportUrl,
  getSupportWhatsAppLineForAudience,
} from '../utils/supportContact';

interface GuestAccountViewProps {
  theme: ThemeMode;
  onToggleTheme: () => void;
  onSelectRole: (role: Exclude<UserRole, 'start' | 'admin'>) => void;
  promptMessage?: string;
  activeMerchantName?: string | null;
  activeCourierName?: string | null;
  settings?: { supportPhone1?: string; supportPhone2?: string } | null;
  onOpenPrivacyPolicy?: () => void;
  onOpenTerms: () => void;
}

export function GuestAccountView({
  theme,
  onToggleTheme,
  onSelectRole,
  promptMessage,
  activeMerchantName,
  activeCourierName,
  settings,
  onOpenPrivacyPolicy,
  onOpenTerms,
}: GuestAccountViewProps) {
  const isDark = theme === 'dark';
  const supportLine = getSupportWhatsAppLineForAudience('customer', settings);

  return (
    <div
      data-testid="guest-account-view"
      className="space-y-4 sm:space-y-5"
    >
      {promptMessage && (
        <div
          role="status"
          data-testid="role-auth-prompt-banner"
          className="rounded-2xl border border-[#C99535]/50 bg-amber-50 dark:bg-amber-950/30 px-4 py-3 flex items-center gap-2.5 text-xs sm:text-sm font-bold text-[#8A5E10] dark:text-[#F5D076]"
        >
          <ShieldAlert className="w-4 h-4 shrink-0 text-[#C99535]" aria-hidden="true" />
          <span>{promptMessage}</span>
        </div>
      )}

      {/* 1. Compact Welcome & Customer Entry Card */}
      <section
        data-testid="guest-welcome-card"
        aria-label="الدخول وإنشاء حساب زبون"
        className="bg-white dark:bg-[#11192C] rounded-2xl border border-slate-200/90 dark:border-slate-800 shadow-xs p-4 sm:p-5 transition-colors"
      >
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3.5 sm:gap-5">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-xl bg-blue-50 dark:bg-blue-950/60 border border-blue-100 dark:border-blue-900/70 flex items-center justify-center shrink-0 overflow-hidden">
              <img
                src="/pwa-192x192.png"
                alt="شعار شوملي مول"
                referrerPolicy="no-referrer"
                className="w-8 h-8 object-contain"
              />
            </div>
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white leading-snug">
                أهلًا بك في شوملي مول
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 font-medium mt-0.5 truncate">
                تسوّق من متاجر الشوملي وتابع طلباتك بكل سهولة
              </p>
            </div>
          </div>

          <button
            type="button"
            data-testid="role-choice-customer"
            onClick={() => onSelectRole('customer')}
            className="w-full sm:w-auto min-h-[44px] h-11 px-5 rounded-xl bg-gradient-to-l from-[#1D63D8] to-[#083B9C] hover:brightness-110 active:scale-[0.985] text-white font-extrabold text-xs sm:text-sm inline-flex items-center justify-center gap-2 shadow-xs transition-all cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1D63D8]"
          >
            <LogIn className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>تسجيل الدخول أو إنشاء حساب زبون</span>
          </button>
        </div>
      </section>

      {/* Responsive 2-column grid on desktop, crisp stacked order on mobile */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
        {/* 2. Partners Portal Section (Merchant & Courier compact horizontal rows) */}
        <section aria-labelledby="partners-portal-heading" className="space-y-2">
          <h3
            id="partners-portal-heading"
            className="text-xs font-extrabold text-slate-500 dark:text-slate-400 px-1"
          >
            بوابة الشركاء
          </h3>

          <div
            data-testid="partners-portal-list"
            className="bg-white dark:bg-[#11192C] rounded-2xl border border-slate-200/90 dark:border-slate-800 shadow-xs overflow-hidden divide-y divide-slate-100 dark:divide-slate-800/80 transition-colors"
          >
            <button
              type="button"
              data-testid="role-choice-merchant"
              onClick={() => onSelectRole('merchant')}
              className="group w-full min-h-[60px] px-4 py-3 flex items-center justify-between gap-3 text-right hover:bg-slate-50/90 dark:hover:bg-slate-800/40 active:bg-slate-100/80 dark:active:bg-slate-800/70 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-[#1D63D8]"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-[#1D63D8] dark:text-[#60A5FA] flex items-center justify-center shrink-0">
                  <Store className="w-5 h-5" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <span className="block text-sm font-extrabold text-slate-900 dark:text-white leading-tight">
                    أنا تاجر
                  </span>
                  <span className="block text-xs font-medium text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                    {activeMerchantName
                      ? `فتح لوحة: ${activeMerchantName}`
                      : 'إدارة متجرك ونشر المنتجات والريلز'}
                  </span>
                </div>
              </div>
              <ChevronLeft
                className="w-4 h-4 text-slate-400 group-hover:text-[#1D63D8] dark:group-hover:text-[#60A5FA] group-hover:-translate-x-0.5 transition-all shrink-0"
                aria-hidden="true"
              />
            </button>

            <button
              type="button"
              data-testid="role-choice-courier"
              onClick={() => onSelectRole('courier')}
              className="group w-full min-h-[60px] px-4 py-3 flex items-center justify-between gap-3 text-right hover:bg-slate-50/90 dark:hover:bg-slate-800/40 active:bg-slate-100/80 dark:active:bg-slate-800/70 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-[#C99535]"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-amber-50 dark:bg-amber-950/50 text-[#B47B1B] dark:text-[#F5D076] flex items-center justify-center shrink-0">
                  <Bike className="w-5 h-5" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <span className="block text-sm font-extrabold text-slate-900 dark:text-white leading-tight">
                    أنا مندوب
                  </span>
                  <span className="block text-xs font-medium text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                    {activeCourierName
                      ? `فتح لوحة: ${activeCourierName}`
                      : 'توصيل الطلبات وتحقيق دخل يومي مرن'}
                  </span>
                </div>
              </div>
              <ChevronLeft
                className="w-4 h-4 text-slate-400 group-hover:text-[#B47B1B] dark:group-hover:text-[#F5D076] group-hover:-translate-x-0.5 transition-all shrink-0"
                aria-hidden="true"
              />
            </button>
          </div>
        </section>

        {/* 3. Unified Settings & Help List */}
        <section aria-labelledby="guest-settings-heading" className="space-y-2">
          <h3
            id="guest-settings-heading"
            className="text-xs font-extrabold text-slate-500 dark:text-slate-400 px-1"
          >
            الإعدادات والمساعدة
          </h3>

          <div
            data-testid="guest-settings-list"
            className="bg-white dark:bg-[#11192C] rounded-2xl border border-slate-200/90 dark:border-slate-800 shadow-xs overflow-hidden divide-y divide-slate-100 dark:divide-slate-800/80 transition-colors"
          >
            {/* Theme Switch Row */}
            <button
              type="button"
              role="switch"
              aria-checked={isDark}
              aria-label="المظهر — تبديل بين الوضع الفاتح والداكن"
              data-testid="guest-theme-switch"
              onClick={onToggleTheme}
              className="w-full min-h-[54px] px-4 py-2.5 flex items-center justify-between gap-3 text-right hover:bg-slate-50/90 dark:hover:bg-slate-800/40 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-[#1D63D8]"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-[#F5D076] flex items-center justify-center shrink-0">
                  {isDark ? (
                    <Sun className="w-[18px] h-[18px]" aria-hidden="true" />
                  ) : (
                    <Moon className="w-[18px] h-[18px] text-[#1D63D8]" aria-hidden="true" />
                  )}
                </div>
                <div className="min-w-0">
                  <span className="block text-sm font-bold text-slate-900 dark:text-white leading-tight">
                    المظهر
                  </span>
                  <span
                    data-testid="guest-theme-mode-label"
                    className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mt-0.5"
                  >
                    {isDark ? 'الوضع الداكن' : 'الوضع الفاتح'}
                  </span>
                </div>
              </div>

              <span
                dir="ltr"
                aria-hidden="true"
                className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors duration-200 ${
                  isDark ? 'bg-[#1D63D8]' : 'bg-slate-300 dark:bg-slate-700'
                }`}
              >
                <span
                  className={`inline-block h-5 w-5 rounded-full bg-white shadow-xs transition-transform duration-200 ${
                    isDark ? 'translate-x-[22px]' : 'translate-x-[2px]'
                  }`}
                />
              </span>
            </button>

            {/* WhatsApp Customer Support Row */}
            <a
              href={buildWhatsAppSupportUrl(supportLine.internationalPhone)}
              target="_blank"
              rel="noopener noreferrer"
              data-testid="guest-whatsapp-support-link"
              aria-label="خدمة دعم الزبائن — تواصل عبر واتساب"
              className="group w-full min-h-[54px] px-4 py-2.5 flex items-center justify-between gap-3 text-right hover:bg-slate-50/90 dark:hover:bg-slate-800/40 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-emerald-600"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                  <MessageCircle className="w-[18px] h-[18px]" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <span className="block text-sm font-bold text-slate-900 dark:text-white leading-tight">
                    خدمة دعم الزبائن
                  </span>
                  <span className="block text-[11px] font-medium text-emerald-600 dark:text-emerald-400 mt-0.5">
                    تواصل عبر واتساب
                  </span>
                </div>
              </div>
              <ChevronLeft
                className="w-4 h-4 text-slate-400 group-hover:text-emerald-600 dark:group-hover:text-emerald-400 group-hover:-translate-x-0.5 transition-all shrink-0"
                aria-hidden="true"
              />
            </a>

            {/* Privacy Policy Row */}
            {onOpenPrivacyPolicy && (
              <button
                type="button"
                data-testid="account-privacy-policy-btn"
                onClick={onOpenPrivacyPolicy}
                className="group w-full min-h-[54px] px-4 py-2.5 flex items-center justify-between gap-3 text-right hover:bg-slate-50/90 dark:hover:bg-slate-800/40 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-[#1D63D8]"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-blue-50 dark:bg-blue-950/50 text-[#1D63D8] dark:text-[#60A5FA] flex items-center justify-center shrink-0">
                    <ShieldCheck className="w-[18px] h-[18px]" aria-hidden="true" />
                  </div>
                  <span className="text-sm font-bold text-slate-900 dark:text-white truncate">
                    سياسة الخصوصية
                  </span>
                </div>
                <ChevronLeft
                  className="w-4 h-4 text-slate-400 group-hover:text-[#1D63D8] dark:group-hover:text-[#60A5FA] group-hover:-translate-x-0.5 transition-all shrink-0"
                  aria-hidden="true"
                />
              </button>
            )}

            {/* Terms & Conditions Row */}
            <button
              type="button"
              data-testid="account-terms-btn"
              onClick={onOpenTerms}
              className="group w-full min-h-[54px] px-4 py-2.5 flex items-center justify-between gap-3 text-right hover:bg-slate-50/90 dark:hover:bg-slate-800/40 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-[#1D63D8]"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
                  <FileText className="w-[18px] h-[18px]" aria-hidden="true" />
                </div>
                <span className="text-sm font-bold text-slate-900 dark:text-white truncate">
                  الشروط والأحكام
                </span>
              </div>
              <ChevronLeft
                className="w-4 h-4 text-slate-400 group-hover:text-indigo-600 dark:group-hover:text-indigo-400 group-hover:-translate-x-0.5 transition-all shrink-0"
                aria-hidden="true"
              />
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}
