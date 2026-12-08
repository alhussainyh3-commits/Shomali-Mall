import { useEffect, useState } from 'react';
import {
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Mail,
  Phone,
  ShieldCheck,
  X,
} from 'lucide-react';
import type { AdminCredentials, AdminSettings } from '../types/marketplace';
import {
  authenticateAdminLogin,
  hashAdminPassword,
  isAdminConfigured,
  resolveAdminCredentials,
  validateAdminCredentialsForm,
} from '../utils/adminAuth';
import {
  fetchAdminCredentialsFromSupabase,
  isSupabaseProductionReady,
  upsertAppSettingsInSupabase,
} from '../utils/supabaseDatabase';
import { useModalTransition } from '../hooks/useModalTransition';

interface AdminLoginModalProps {
  credentials: AdminCredentials;
  settings?: AdminSettings;
  onUpdateSettings?: (settings: AdminSettings) => void;
  onSuccess: (authenticatedIdentifier: string) => void;
  onClose: () => void;
}

export function AdminLoginModal({
  credentials,
  settings,
  onUpdateSettings,
  onSuccess,
  onClose,
}: AdminLoginModalProps) {
  const { requestClose, backdropClass, sheetClass } = useModalTransition({ onClose });

  const [checkingRemote, setCheckingRemote] = useState(true);
  const [effectiveCredentials, setEffectiveCredentials] =
    useState<AdminCredentials>(credentials);
  const [effectiveSettings, setEffectiveSettings] = useState<AdminSettings | undefined>(
    settings
  );

  // Login fields
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // First-time Admin setup fields (only when Supabase has no admin credentials yet)
  const [setupEmail, setSetupEmail] = useState('');
  const [setupPhone, setSetupPhone] = useState('');
  const [setupPassword, setSetupPassword] = useState('');
  const [setupConfirmPassword, setSetupConfirmPassword] = useState('');
  const [showSetupPassword, setShowSetupPassword] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const configured = isAdminConfigured(effectiveCredentials);
  const supabaseReady = isSupabaseProductionReady();

  useEffect(() => {
    let active = true;
    const baseSettings: AdminSettings = settings ?? {
      deliveryFee: 1000,
      extraKmFee: 250,
      maxDeliveryFee: 5000,
      maxCoverageKm: 20,
      deliveryAppSharePercent: 20,
      courierDebtLimitIqd: 150_000,
      pricingSchemaVersion: 2,
      isAppPaused: false,
      adminCredentials: credentials,
    };

    fetchAdminCredentialsFromSupabase(baseSettings)
      .then((res) => {
        if (!active) return;
        setEffectiveCredentials(res.credentials);
        setEffectiveSettings(res.settings);
      })
      .finally(() => {
        if (active) setCheckingRemote(false);
      });

    return () => {
      active = false;
    };
  }, [credentials, settings]);

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);

    try {
      const baseSettings: AdminSettings = effectiveSettings ?? {
        deliveryFee: 1000,
        extraKmFee: 250,
        maxDeliveryFee: 5000,
        maxCoverageKm: 20,
        deliveryAppSharePercent: 20,
        courierDebtLimitIqd: 150_000,
        pricingSchemaVersion: 2,
        isAppPaused: false,
        adminCredentials: effectiveCredentials,
      };
      const remote = await fetchAdminCredentialsFromSupabase(baseSettings);
      const latestCreds = remote.ok ? remote.credentials : effectiveCredentials;

      if (!isAdminConfigured(latestCreds)) {
        setEffectiveCredentials(latestCreds);
        setError('لم يتم إعداد حساب الإدارة في قاعدة البيانات بعد.');
        setSubmitting(false);
        return;
      }

      const res = await authenticateAdminLogin({ identifier, password }, latestCreds);
      if (!res.ok) {
        setError(res.error ?? 'تعذر تسجيل الدخول، يرجى التحقق من البيانات');
        setSubmitting(false);
        return;
      }

      if (remote.ok) {
        if (!remote.settings.adminCredentials) {
          const syncedSettings: AdminSettings = {
            ...remote.settings,
            adminCredentials: latestCreds,
          };
          void upsertAppSettingsInSupabase(syncedSettings);
          onUpdateSettings?.(syncedSettings);
        } else {
          onUpdateSettings?.(remote.settings);
        }
      }
      const authenticatedIdentifier = identifier.trim() || latestCreds.email || latestCreds.phone;
      setIdentifier('');
      setPassword('');
      onSuccess(authenticatedIdentifier);
    } catch {
      setError('حدث خطأ أثناء التحقق من بيانات الإدارة، يرجى المحاولة مرة أخرى.');
      setSubmitting(false);
    }
  };

  const handleInitialSetupSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!supabaseReady) {
      setError('لا يمكن إنشاء حساب الإدارة قبل تهيئة متغيرات بيئة Supabase في الإنتاج.');
      return;
    }

    const validation = validateAdminCredentialsForm({
      email: setupEmail,
      phone: setupPhone,
      password: setupPassword,
      confirmPassword: setupConfirmPassword,
    });
    if (!validation.ok || !validation.normalized) {
      setError(validation.error ?? 'يرجى إكمال بيانات حساب الإدارة بشكل صحيح');
      return;
    }

    setSubmitting(true);
    try {
      const hashedPassword = await hashAdminPassword(validation.normalized.password);
      const nextCredentials: AdminCredentials = {
        email: validation.normalized.email,
        phone: validation.normalized.phone,
        password: hashedPassword,
      };
      const baseSettings: AdminSettings = effectiveSettings ?? {
        deliveryFee: 1000,
        extraKmFee: 250,
        maxDeliveryFee: 5000,
        maxCoverageKm: 20,
        deliveryAppSharePercent: 20,
        courierDebtLimitIqd: 150_000,
        pricingSchemaVersion: 2,
        supportPhone1: '07748061798',
        supportPhone2: '07712864979',
        isAppPaused: false,
      };
      const nextSettings: AdminSettings = {
        ...baseSettings,
        adminCredentials: nextCredentials,
      };

      const saved = await upsertAppSettingsInSupabase(nextSettings);
      if (!saved.synced) {
        setError(
          saved.error
            ? `تعذر حفظ حساب الإدارة في Supabase: ${saved.error}`
            : 'تعذر حفظ حساب الإدارة في قاعدة البيانات Supabase.'
        );
        setSubmitting(false);
        return;
      }

      setEffectiveCredentials(resolveAdminCredentials(saved.settings));
      setEffectiveSettings(saved.settings);
      onUpdateSettings?.(saved.settings);
      onSuccess(nextCredentials.email || nextCredentials.phone);
    } catch {
      setError('تعذر تشفير وحفظ بيانات الإدارة، يرجى المحاولة مرة أخرى.');
      setSubmitting(false);
    }
  };

  return (
    <div
      className={`fixed inset-0 z-[75] w-full h-[100dvh] bg-[#121216] sm:bg-black/75 sm:backdrop-blur-sm flex items-stretch sm:items-center justify-center p-0 sm:p-4 ${backdropClass}`}
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-login-title"
      data-testid="admin-login-modal"
      onClick={(e) => {
        if (e.target === e.currentTarget) requestClose();
      }}
    >
      <div
        className={`bg-[#121216] border-0 sm:border sm:border-[#D4A243]/50 text-white rounded-none sm:rounded-3xl w-full sm:max-w-md h-[100dvh] sm:h-auto sm:max-h-[92vh] shadow-none sm:shadow-2xl flex flex-col overflow-hidden ${sheetClass}`}
      >
        <div className="sticky top-0 z-20 shrink-0 px-5 py-4 sm:px-7 sm:pt-6 sm:pb-4 border-b border-zinc-800/80 bg-[#121216]/95 backdrop-blur-md flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src="/pwa-192x192.png"
              alt="شعار شوملي مول"
              data-testid="admin-login-logo"
              className="w-11 h-11 rounded-xl object-contain shrink-0 border border-[#D4A243]/40 bg-zinc-900 p-0.5 shadow-sm"
            />
            <div className="min-w-0">
              <h2
                id="admin-login-title"
                className="text-base font-extrabold text-white leading-snug break-words"
              >
                {configured ? 'تسجيل دخول الإدارة' : 'إعداد حساب الإدارة لأول مرة'}
              </h2>
              <p className="text-xs text-[#F5D076] leading-snug">
                خاص بصاحب تطبيق شوملي مول فقط
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={requestClose}
            aria-label="إغلاق نافذة تسجيل دخول الأدمن"
            className="min-w-[44px] min-h-[44px] w-11 h-11 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-300 flex items-center justify-center cursor-pointer shrink-0 transition-colors"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        {checkingRemote ? (
          <div className="p-8 flex flex-col items-center justify-center gap-3 text-center">
            <Loader2 className="w-6 h-6 text-[#F5D076] animate-spin" aria-hidden="true" />
            <p className="text-xs font-bold text-zinc-300">
              جاري التحقق من إعدادات الإدارة في قاعدة البيانات...
            </p>
          </div>
        ) : configured ? (
          <form onSubmit={handleLoginSubmit} className="flex-1 min-h-0 flex flex-col">
            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-5 sm:px-7 sm:py-5 space-y-4">
              <div className="rounded-2xl border px-3.5 py-2.5 text-xs flex items-start gap-2.5 bg-emerald-950/35 border-emerald-700/50 text-emerald-200">
                <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5 text-[#F5D076]" aria-hidden="true" />
                <p className="leading-relaxed">
                  الدخول محمي ومرتبط بقاعدة بيانات Supabase. أدخل البريد الإلكتروني أو رقم الهاتف
                  وكلمة المرور المعتمدة للإدارة.
                </p>
              </div>

              <div>
                <label
                  htmlFor="admin-login-identifier"
                  className="flex items-center gap-1.5 text-xs font-semibold text-zinc-200 mb-2"
                >
                  {effectiveCredentials.email && !effectiveCredentials.phone ? (
                    <Mail className="w-3.5 h-3.5 text-[#F5D076]" aria-hidden="true" />
                  ) : (
                    <Phone className="w-3.5 h-3.5 text-[#F5D076]" aria-hidden="true" />
                  )}
                  <span>البريد الإلكتروني أو رقم الهاتف</span>
                </label>
                <input
                  id="admin-login-identifier"
                  data-testid="admin-login-identifier"
                  type="text"
                  dir="ltr"
                  autoComplete="username"
                  value={identifier}
                  onChange={(e) => {
                    setIdentifier(e.target.value);
                    if (error) setError('');
                  }}
                  placeholder="example@email.com / 07XXXXXXXXX"
                  className="w-full h-11 px-4 rounded-xl bg-zinc-900 border border-zinc-700 focus:border-[#D4A243] focus:outline-none text-white text-sm font-mono-num text-left"
                  autoFocus
                />
              </div>

              <div>
                <label
                  htmlFor="admin-login-password"
                  className="flex items-center gap-1.5 text-xs font-semibold text-zinc-200 mb-2"
                >
                  <KeyRound className="w-3.5 h-3.5 text-[#F5D076]" aria-hidden="true" />
                  <span>رمز الدخول الخاص بلوحة التحكم</span>
                </label>
                <div className="relative">
                  <input
                    id="admin-login-password"
                    data-testid="admin-login-password"
                    type={showPassword ? 'text' : 'password'}
                    dir="ltr"
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      if (error) setError('');
                    }}
                    placeholder="••••••••••••"
                    className="w-full h-11 pl-11 pr-4 rounded-xl bg-zinc-900 border border-zinc-700 focus:border-[#D4A243] focus:outline-none text-white text-sm font-mono-num text-left"
                  />
                  <button
                    type="button"
                    data-testid="admin-password-toggle"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'إخفاء رمز الدخول' : 'إظهار رمز الدخول'}
                    className="absolute left-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-lg text-zinc-400 hover:text-white flex items-center justify-center cursor-pointer"
                  >
                    {showPassword ? (
                      <EyeOff className="w-4 h-4" aria-hidden="true" />
                    ) : (
                      <Eye className="w-4 h-4" aria-hidden="true" />
                    )}
                  </button>
                </div>
              </div>

              {error && (
                <div
                  data-testid="admin-login-error"
                  className="rounded-xl border border-red-700/60 bg-red-950/50 px-3.5 py-2.5 text-xs text-red-200 font-semibold leading-relaxed"
                  role="alert"
                >
                  {error}
                </div>
              )}
            </div>

            <div className="sticky bottom-0 z-20 shrink-0 px-5 pt-3.5 pb-[max(1rem,env(safe-area-inset-bottom))] sm:px-7 sm:py-4 border-t border-zinc-800/80 bg-[#121216]/95 backdrop-blur-md">
              <button
                type="submit"
                disabled={submitting}
                data-testid="admin-login-submit"
                className="w-full h-12 rounded-xl bg-gradient-to-r from-[#F5D076] to-[#C99535] hover:brightness-105 disabled:opacity-60 text-black font-extrabold text-sm transition-all cursor-pointer flex items-center justify-center gap-2"
              >
                {submitting && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
                <span>{submitting ? 'جاري التحقق...' : 'دخول إلى لوحة التحكم'}</span>
              </button>
            </div>
          </form>
        ) : (
          <form onSubmit={handleInitialSetupSubmit} className="flex-1 min-h-0 flex flex-col">
            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-5 sm:px-7 sm:py-5 space-y-4">
              <div className="rounded-2xl border px-3.5 py-2.5 text-xs flex items-start gap-2.5 bg-amber-950/35 border-[#D4A243]/40 text-amber-200">
                <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5 text-[#F5D076]" aria-hidden="true" />
                <p className="leading-relaxed">
                  لم يتم تعيين حساب إدارة في قاعدة البيانات بعد. أنشئ بريدك الإلكتروني أو رقم هاتفك
                  مع كلمة مرور قوية (8 خانات على الأقل بحروف وأرقام) لتأمين لوحة التحكم.
                </p>
              </div>

              <div>
                <label
                  htmlFor="admin-setup-email"
                  className="flex items-center gap-1.5 text-xs font-semibold text-zinc-200 mb-1.5"
                >
                  <Mail className="w-3.5 h-3.5 text-[#F5D076]" aria-hidden="true" />
                  <span>البريد الإلكتروني للإدارة</span>
                </label>
                <input
                  id="admin-setup-email"
                  data-testid="admin-setup-email"
                  type="email"
                  dir="ltr"
                  value={setupEmail}
                  onChange={(e) => {
                    setSetupEmail(e.target.value);
                    if (error) setError('');
                  }}
                  placeholder="admin@shomalimall.iq"
                  className="w-full h-11 px-4 rounded-xl bg-zinc-900 border border-zinc-700 focus:border-[#D4A243] focus:outline-none text-white text-sm font-mono-num text-left"
                />
              </div>

              <div>
                <label
                  htmlFor="admin-setup-phone"
                  className="flex items-center gap-1.5 text-xs font-semibold text-zinc-200 mb-1.5"
                >
                  <Phone className="w-3.5 h-3.5 text-[#F5D076]" aria-hidden="true" />
                  <span>رقم الهاتف (أو اتركه فارغاً عند استخدام البريد)</span>
                </label>
                <input
                  id="admin-setup-phone"
                  data-testid="admin-setup-phone"
                  type="tel"
                  dir="ltr"
                  maxLength={11}
                  value={setupPhone}
                  onChange={(e) => {
                    setSetupPhone(e.target.value);
                    if (error) setError('');
                  }}
                  placeholder="07XXXXXXXXX"
                  className="w-full h-11 px-4 rounded-xl bg-zinc-900 border border-zinc-700 focus:border-[#D4A243] focus:outline-none text-white text-sm font-mono-num text-left"
                />
              </div>

              <div>
                <label
                  htmlFor="admin-setup-password"
                  className="flex items-center gap-1.5 text-xs font-semibold text-zinc-200 mb-1.5"
                >
                  <KeyRound className="w-3.5 h-3.5 text-[#F5D076]" aria-hidden="true" />
                  <span>كلمة مرور قوية (8 خانات بحروف وأرقام)</span>
                </label>
                <div className="relative">
                  <input
                    id="admin-setup-password"
                    data-testid="admin-setup-password"
                    type={showSetupPassword ? 'text' : 'password'}
                    dir="ltr"
                    value={setupPassword}
                    onChange={(e) => {
                      setSetupPassword(e.target.value);
                      if (error) setError('');
                    }}
                    placeholder="••••••••"
                    className="w-full h-11 pl-11 pr-4 rounded-xl bg-zinc-900 border border-zinc-700 focus:border-[#D4A243] focus:outline-none text-white text-sm font-mono-num text-left"
                  />
                  <button
                    type="button"
                    onClick={() => setShowSetupPassword((prev) => !prev)}
                    aria-label={showSetupPassword ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
                    className="absolute left-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-lg text-zinc-400 hover:text-white flex items-center justify-center cursor-pointer"
                  >
                    {showSetupPassword ? (
                      <EyeOff className="w-4 h-4" aria-hidden="true" />
                    ) : (
                      <Eye className="w-4 h-4" aria-hidden="true" />
                    )}
                  </button>
                </div>
              </div>

              <div>
                <label
                  htmlFor="admin-setup-confirm-password"
                  className="flex items-center gap-1.5 text-xs font-semibold text-zinc-200 mb-1.5"
                >
                  <ShieldCheck className="w-3.5 h-3.5 text-[#F5D076]" aria-hidden="true" />
                  <span>تأكيد كلمة المرور</span>
                </label>
                <input
                  id="admin-setup-confirm-password"
                  data-testid="admin-setup-confirm-password"
                  type={showSetupPassword ? 'text' : 'password'}
                  dir="ltr"
                  value={setupConfirmPassword}
                  onChange={(e) => {
                    setSetupConfirmPassword(e.target.value);
                    if (error) setError('');
                  }}
                  placeholder="••••••••"
                  className="w-full h-11 px-4 rounded-xl bg-zinc-900 border border-zinc-700 focus:border-[#D4A243] focus:outline-none text-white text-sm font-mono-num text-left"
                />
              </div>

              {error && (
                <p
                  data-testid="admin-login-error"
                  className="text-xs text-red-400 font-semibold"
                  role="alert"
                >
                  {error}
                </p>
              )}
            </div>

            <div className="sticky bottom-0 z-20 shrink-0 px-5 pt-3.5 pb-[max(1rem,env(safe-area-inset-bottom))] sm:px-7 sm:py-4 border-t border-zinc-800/80 bg-[#121216]/95 backdrop-blur-md">
              <button
                type="submit"
                disabled={submitting}
                data-testid="admin-setup-submit"
                className="w-full h-12 rounded-xl bg-gradient-to-r from-[#F5D076] to-[#C99535] hover:brightness-105 disabled:opacity-60 text-black font-extrabold text-sm transition-all cursor-pointer flex items-center justify-center gap-2"
              >
                {submitting && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
                <span>{submitting ? 'جاري حفظ حساب الإدارة...' : 'حفظ ودخول لوحة التحكم'}</span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
