import { ShoppingBag, Store, Bike, ShieldAlert, ShieldCheck, LogOut } from 'lucide-react';
import type { UserRole } from '../types/marketplace';

interface RoleOptionsGridProps {
  onSelectRole: (role: Exclude<UserRole, 'start' | 'admin'>) => void;
  promptMessage?: string;
  activeCustomerName?: string | null;
  activeMerchantName?: string | null;
  activeCourierName?: string | null;
  isAdminAuthenticated?: boolean;
  adminIdentifier?: string | null;
  onOpenAdminLogin?: () => void;
  onReturnToAdmin?: () => void;
  onLogoutAdmin?: () => void;
}

export function RoleOptionsGrid({
  onSelectRole,
  promptMessage,
  activeCustomerName,
  activeMerchantName,
  activeCourierName,
  isAdminAuthenticated = false,
  adminIdentifier,
  onReturnToAdmin,
  onLogoutAdmin,
}: RoleOptionsGridProps) {
  return (
    <section
      data-testid="role-options-grid"
      aria-label="اختيار نوع الحساب"
      className="bg-white dark:bg-[#11192C] rounded-3xl border border-slate-200 dark:border-slate-800 shadow-xs p-5 sm:p-7 space-y-5 transition-colors"
    >
      <div className="text-center space-y-1.5">
        <h2 className="shomali-section-title font-extrabold text-slate-900 dark:text-white">
          حسابي في{' '}
          <span className="text-[#1D63D8] dark:text-[#60A5FA]">شوملي مول</span>
        </h2>
        <p className="shomali-body text-slate-600 dark:text-slate-300 font-semibold">
          اختر نوع حسابك للتسجيل أو الدخول إلى حسابك السابق
        </p>
      </div>

      {promptMessage && (
        <div
          role="status"
          data-testid="role-auth-prompt-banner"
          className="rounded-2xl border border-[#C99535]/60 bg-amber-50 dark:bg-amber-950/30 px-4 py-3 flex items-center gap-2.5 shomali-body font-extrabold text-[#8A5E10] dark:text-[#F5D076]"
        >
          <ShieldAlert className="w-4 h-4 shrink-0 text-[#C99535]" aria-hidden="true" />
          <span>{promptMessage}</span>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
        <button
          type="button"
          data-testid="role-choice-customer"
          onClick={() => onSelectRole('customer')}
          className="group bg-gradient-to-br from-[#3A84E3] via-[#1D63D8] to-[#033DA0] hover:brightness-110 active:scale-[0.98] text-white rounded-2xl p-4 flex flex-col items-center justify-center gap-2.5 shadow-sm transition-all min-h-[124px] cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1D63D8]"
        >
          <div className="w-10 h-10 rounded-xl bg-white/20 text-[#F5D076] flex items-center justify-center">
            <ShoppingBag className="w-5 h-5" aria-hidden="true" />
          </div>
          <span className="shomali-section-title font-extrabold whitespace-nowrap">انا زبون</span>
          <span className="shomali-subtext text-blue-50 font-medium text-center">
            {activeCustomerName
              ? `مسجل: ${activeCustomerName}`
              : 'تصفح المتاجر وأكمل طلباتك'}
          </span>
        </button>

        <button
          type="button"
          data-testid="role-choice-merchant"
          onClick={() => onSelectRole('merchant')}
          className="group bg-white dark:bg-slate-900/90 hover:bg-blue-50 dark:hover:bg-slate-800 active:scale-[0.98] text-slate-900 dark:text-white border-2 border-[#1D63D8] dark:border-[#3A84E3] rounded-2xl p-4 flex flex-col items-center justify-center gap-2.5 shadow-sm transition-all min-h-[124px] cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1D63D8]"
        >
          <div className="w-10 h-10 rounded-xl bg-blue-100 dark:bg-blue-950 text-[#1D63D8] dark:text-[#60A5FA] flex items-center justify-center">
            <Store className="w-5 h-5" aria-hidden="true" />
          </div>
          <span className="shomali-section-title font-extrabold whitespace-nowrap">انا تاجر</span>
          <span className="shomali-subtext text-slate-600 dark:text-slate-300 font-medium text-center">
            {activeMerchantName
              ? `فتح لوحة: ${activeMerchantName}`
              : 'إدارة متجرك ونشر المنتجات'}
          </span>
        </button>

        <button
          type="button"
          data-testid="role-choice-courier"
          onClick={() => onSelectRole('courier')}
          className="group bg-white dark:bg-slate-900/90 hover:bg-amber-50/70 dark:hover:bg-slate-800 active:scale-[0.98] text-slate-900 dark:text-white border-2 border-[#C99535] hover:border-[#9A6F1E] dark:border-[#D4A243] rounded-2xl p-4 flex flex-col items-center justify-center gap-2.5 shadow-sm transition-all min-h-[124px] cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-500"
        >
          <div className="w-10 h-10 rounded-xl bg-amber-100 dark:bg-amber-950/70 text-[#9A6F1E] dark:text-[#F5D076] flex items-center justify-center">
            <Bike className="w-5 h-5" aria-hidden="true" />
          </div>
          <span className="shomali-section-title font-extrabold whitespace-nowrap">أنا مندوب</span>
          <span className="shomali-subtext text-slate-600 dark:text-slate-300 font-medium text-center">
            {activeCourierName
              ? `فتح لوحة: ${activeCourierName}`
              : 'توصيل الطلبات وتحقيق دخل يومي مرن'}
          </span>
        </button>
      </div>

      {isAdminAuthenticated && (
        <div className="pt-3 border-t border-slate-100 dark:border-slate-800/90 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2 text-xs font-bold text-slate-700 dark:text-slate-200 min-w-0">
            <ShieldCheck className="w-4 h-4 text-[#C99535] dark:text-[#F5D076] shrink-0" aria-hidden="true" />
            <span className="truncate">
              جلسة الإدارة نشطة{adminIdentifier ? ` (${adminIdentifier})` : ''}
            </span>
          </div>
          <div className="flex items-center gap-2">
            {onReturnToAdmin && (
              <button
                type="button"
                data-testid="role-grid-return-admin-btn"
                onClick={onReturnToAdmin}
                className="h-9 px-3.5 rounded-xl bg-gradient-to-r from-[#F5D076] to-[#C99535] hover:brightness-105 text-slate-950 font-extrabold text-xs inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                <span>العودة إلى لوحة الإدارة</span>
              </button>
            )}
            {onLogoutAdmin && (
              <button
                type="button"
                data-testid="role-grid-logout-admin-btn"
                onClick={onLogoutAdmin}
                className="h-9 px-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/60 text-red-700 dark:text-red-300 font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                <span>تسجيل الخروج</span>
              </button>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
