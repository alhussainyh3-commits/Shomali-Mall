import { useState } from 'react';
import { ShoppingBag, Store, Bike, MapPin, ShieldAlert, Zap } from 'lucide-react';
import type { AdminSettings, UserRole } from '../types/marketplace';
import type { ThemeMode } from '../utils/theme';
import { resolveAdminCredentials } from '../utils/adminAuth';
import { PWAInstallButton } from './PWAInstallButton';
import { ThemeToggleButton } from './ThemeToggleButton';
import { AdminLoginModal } from './AdminLoginModal';

interface StartPageProps {
  isAppPaused: boolean;
  settings?: AdminSettings;
  theme: ThemeMode;
  onToggleTheme: () => void;
  onSelectRole: (role: Exclude<UserRole, 'start' | 'admin'>) => void;
  onUpdateSettings?: (settings: AdminSettings) => void;
  onOpenAdmin: (authenticatedIdentifier?: string) => void;
}

export function StartPage({
  isAppPaused,
  settings,
  theme,
  onToggleTheme,
  onSelectRole,
  onUpdateSettings,
  onOpenAdmin,
}: StartPageProps) {
  const [logoClicks, setLogoClicks] = useState(0);
  const [showAdminLogin, setShowAdminLogin] = useState(false);

  const handleLogoTap = () => {
    const next = logoClicks + 1;
    if (next >= 5) {
      setLogoClicks(0);
      setShowAdminLogin(true);
    } else {
      setLogoClicks(next);
    }
  };

  return (
    <div className="min-h-screen bg-[#F0F2F5] dark:bg-[#0B1120] flex flex-col transition-colors duration-200">
      <header className="bg-white dark:bg-[#11192C] border-b border-slate-200 dark:border-slate-800 sticky top-0 z-20 transition-colors">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={handleLogoTap}
            aria-label="شوملي مول"
            className="flex items-center gap-3 cursor-pointer focus-visible:outline-2 focus-visible:outline-[#1D63D8] rounded-xl px-2 py-1 transition-transform active:scale-95"
          >
            <img
              src="/pwa-192x192.png"
              alt="أيقونة شوملي مول"
              className="w-10 h-10 rounded-xl object-contain shrink-0"
            />
            <div className="text-right">
              <span className="block shomali-section-title font-extrabold tracking-tight text-[#1D63D8] dark:text-[#60A5FA] leading-none">
                شوملي مول
              </span>
              <span className="block shomali-subtext font-bold text-[#9A6F1E] dark:text-[#F5D076] tracking-wider mt-0.5">
                SHOMALI MALL
              </span>
            </div>
          </button>

          <div className="flex items-center gap-2 sm:gap-3">
            <ThemeToggleButton theme={theme} onToggle={onToggleTheme} />
            <PWAInstallButton />
            <div className="hidden md:flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300 font-semibold whitespace-nowrap">
              <MapPin className="w-4 h-4 text-[#1D63D8] dark:text-[#60A5FA]" aria-hidden="true" />
              <span>مدينة الشوملي · بابل · العراق</span>
            </div>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-4xl w-full mx-auto px-4 sm:px-6 py-5 sm:py-10 flex flex-col justify-center gap-5">
        {isAppPaused && (
          <div
            role="alert"
            className="bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-700/60 rounded-2xl p-4 sm:p-5 flex items-start gap-3 text-amber-950 dark:text-amber-100"
          >
            <ShieldAlert className="w-6 h-6 text-amber-600 dark:text-[#F5D076] shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <h2 className="font-bold text-base">التطبيق متوقف مؤقتاً للصيانة</h2>
              <p className="text-sm text-amber-900 dark:text-amber-200/90 mt-1">
                قامت إدارة شوملي مول بإيقاف استقبال الطلبات مؤقتاً. يرجى المحاولة بعد قليل.
              </p>
            </div>
          </div>
        )}

        <section className="bg-white dark:bg-[#11192C] rounded-3xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden transition-colors">
          <div className="p-5 sm:p-8 flex flex-col justify-center">
            <h1 className="shomali-page-title font-extrabold text-slate-900 dark:text-white mb-5 text-center">
              شوملي مول..{' '}
              <span className="text-[#1D63D8] dark:text-[#60A5FA]">
                تسوّق، تِجارة، وفرص ربح للجميع!
              </span>
            </h1>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              <button
                type="button"
                onClick={() => onSelectRole('customer')}
                className="group bg-gradient-to-br from-[#3A84E3] via-[#1D63D8] to-[#033DA0] hover:brightness-110 active:scale-[0.98] text-white rounded-2xl p-4 flex flex-col items-center justify-center gap-2.5 shadow-sm transition-all min-h-[120px] cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1D63D8]"
              >
                <div className="w-10 h-10 rounded-xl bg-white/20 text-[#F5D076] flex items-center justify-center">
                  <ShoppingBag className="w-5 h-5" aria-hidden="true" />
                </div>
                <span className="shomali-section-title font-extrabold whitespace-nowrap">انا زبون</span>
                <span className="shomali-subtext text-blue-50 font-medium text-center">تصفح المتاجر واطلب الآن</span>
              </button>

              <button
                type="button"
                onClick={() => onSelectRole('merchant')}
                className="group bg-white dark:bg-slate-900/90 hover:bg-blue-50 dark:hover:bg-slate-800 active:scale-[0.98] text-slate-900 dark:text-white border-2 border-[#1D63D8] dark:border-[#3A84E3] rounded-2xl p-4 flex flex-col items-center justify-center gap-2.5 shadow-sm transition-all min-h-[120px] cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1D63D8]"
              >
                <div className="w-10 h-10 rounded-xl bg-blue-100 dark:bg-blue-950 text-[#1D63D8] dark:text-[#60A5FA] flex items-center justify-center">
                  <Store className="w-5 h-5" aria-hidden="true" />
                </div>
                <span className="shomali-section-title font-extrabold whitespace-nowrap">انا تاجر</span>
                <span className="shomali-subtext text-slate-600 dark:text-slate-300 font-medium text-center">إدارة متجرك ونشر المنتجات</span>
              </button>

              <button
                type="button"
                onClick={() => onSelectRole('courier')}
                className="group bg-white dark:bg-slate-900/90 hover:bg-amber-50/70 dark:hover:bg-slate-800 active:scale-[0.98] text-slate-900 dark:text-white border-2 border-[#C99535] hover:border-[#9A6F1E] dark:border-[#D4A243] rounded-2xl p-4 flex flex-col items-center justify-center gap-2.5 shadow-sm transition-all min-h-[120px] cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-500"
              >
                <div className="w-10 h-10 rounded-xl bg-amber-100 dark:bg-amber-950/70 text-[#9A6F1E] dark:text-[#F5D076] flex items-center justify-center">
                  <Bike className="w-5 h-5" aria-hidden="true" />
                </div>
                <span className="shomali-section-title font-extrabold whitespace-nowrap">أنا مندوب</span>
                <span className="shomali-subtext text-slate-600 dark:text-slate-300 font-medium text-center">توصيل الطلبات وتحقيق دخل يومي مرن</span>
              </button>
            </div>
          </div>

          <div className="border-t border-slate-100 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/50 px-5 py-4 flex items-center justify-center gap-2.5">
            <Zap className="w-4 h-4 text-[#C99535] dark:text-[#F5D076] shrink-0" aria-hidden="true" />
            <p className="text-sm sm:text-base font-extrabold text-[#1D63D8] dark:text-[#60A5FA] text-center">
              توصيل سريع داخل الشوملي
            </p>
          </div>
        </section>
      </main>

      {showAdminLogin && (
        <AdminLoginModal
          credentials={resolveAdminCredentials(settings)}
          settings={settings}
          onUpdateSettings={onUpdateSettings}
          onSuccess={(authenticatedIdentifier) => {
            setShowAdminLogin(false);
            onOpenAdmin(authenticatedIdentifier);
          }}
          onClose={() => setShowAdminLogin(false)}
        />
      )}
    </div>
  );
}
