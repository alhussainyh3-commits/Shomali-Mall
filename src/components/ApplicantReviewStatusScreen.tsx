import {
  ArrowLeft,
  ArrowRight,
  Bike,
  CheckCircle2,
  Clock,
  FileEdit,
  Home,
  MessageCircle,
  ShieldCheck,
  Store,
  XCircle,
} from 'lucide-react';
import type { AdminSettings, CourierStatus, MerchantStatus } from '../types/marketplace';
import { formatOnboardingSubmittedTime, type OnboardingApplicantRole } from '../utils/onboardingReview';
import {
  buildWhatsAppSupportUrl,
  getSupportWhatsAppLineForRole,
} from '../utils/supportContact';
import type { ThemeMode } from '../utils/theme';
import { ThemeToggleButton } from './ThemeToggleButton';

interface ApplicantReviewStatusScreenProps {
  role: OnboardingApplicantRole;
  status: MerchantStatus | CourierStatus;
  displayName: string;
  secondaryName?: string;
  phone: string;
  submittedAt?: number;
  rejectionReason?: string;
  settings: AdminSettings;
  theme: ThemeMode;
  onToggleTheme: () => void;
  onBackHome: () => void;
  onEditAndResubmit: () => void;
  onEnterApprovedPortal?: () => void;
}

export function ApplicantReviewStatusScreen({
  role,
  status,
  displayName,
  secondaryName,
  phone,
  submittedAt,
  rejectionReason,
  settings,
  theme,
  onToggleTheme,
  onBackHome,
  onEditAndResubmit,
  onEnterApprovedPortal,
}: ApplicantReviewStatusScreenProps) {
  const isMerchant = role === 'merchant';
  const isPending = status === 'pending';
  const isApproved = status === 'approved';
  const isRejected = status === 'rejected';

  const supportLine = getSupportWhatsAppLineForRole(role, null, settings);
  const supportUrl = buildWhatsAppSupportUrl(
    supportLine.displayPhone,
    isMerchant
      ? `مرحباً إدارة شوملي مول، أستفسر عن حالة طلب تسجيل متجر "${displayName}" (${phone}).`
      : `مرحباً إدارة شوملي مول، أستفسر عن حالة طلب تسجيل المندوب "${displayName}" (${phone}).`
  );

  return (
    <div
      dir="rtl"
      data-testid="applicant-review-status-screen"
      data-status={status}
      className="min-h-screen bg-[#F4F6FA] dark:bg-[#0B0E14] text-slate-900 dark:text-slate-100 flex flex-col transition-colors duration-200"
    >
      {/* Clean Minimal Top Bar */}
      <header className="sticky top-0 z-20 bg-white/95 dark:bg-[#111520]/95 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
        <button
          type="button"
          onClick={onBackHome}
          className="h-10 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
        >
          <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>العودة للسوق</span>
        </button>

        <div className="flex items-center gap-2 min-w-0">
          <span className="text-sm font-extrabold text-slate-900 dark:text-white truncate">
            شوملي مول
          </span>
        </div>

        <ThemeToggleButton theme={theme} onToggle={onToggleTheme} />
      </header>

      {/* Main Centered Status Card */}
      <main className="flex-1 flex items-center justify-center p-4 sm:p-6 lg:p-10">
        <div className="w-full max-w-xl rounded-3xl bg-white dark:bg-[#121722] border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
          <div className="p-6 sm:p-8 space-y-6">
            {/* Status Emblem & Heading */}
            <div className="text-center space-y-3">
              <div
                className={`w-16 h-16 rounded-2xl mx-auto flex items-center justify-center border ${
                  isApproved
                    ? 'bg-emerald-50 dark:bg-emerald-500/15 border-emerald-200 dark:border-emerald-500/35 text-emerald-600 dark:text-emerald-400'
                    : isRejected
                      ? 'bg-red-50 dark:bg-red-500/15 border-red-200 dark:border-red-500/35 text-red-600 dark:text-red-400'
                      : 'bg-amber-50 dark:bg-amber-500/15 border-amber-200 dark:border-amber-500/35 text-amber-600 dark:text-amber-400'
                }`}
              >
                {isApproved ? (
                  <CheckCircle2 className="w-8 h-8" aria-hidden="true" />
                ) : isRejected ? (
                  <XCircle className="w-8 h-8" aria-hidden="true" />
                ) : (
                  <Clock className="w-8 h-8" aria-hidden="true" />
                )}
              </div>

              <h1
                data-testid="applicant-review-title"
                className="text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white text-balance"
              >
                {isApproved
                  ? isMerchant
                    ? 'تمت الموافقة وتفعيل متجرك!'
                    : 'تمت الموافقة وتفعيل حساب المندوب!'
                  : isRejected
                    ? 'نعتذر، لم يتم قبول طلبك'
                    : 'طلبك قيد المراجعة من الإدارة حاليًا'}
              </h1>

              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed max-w-md mx-auto">
                {isApproved
                  ? 'جاري تحويلك تلقائياً إلى بوابتك الآن لبدء العمل واستقبال الطلبات.'
                  : isRejected
                    ? 'راجعت إدارة شوملي مول طلبك وبيّنت سبب الرفض أدناه. يمكنك تعديل البيانات وإعادة الإرسال مباشرة.'
                    : 'شكراً لتسجيلك في شوملي مول. يقوم فريق الإدارة بمراجعة بياناتك الآن، وستُحدّث هذه الشاشة تلقائياً للدخول إلى بوابتك فور الموافقة.'}
              </p>
            </div>

            {/* 3-Step Visual Review Progress */}
            {!isRejected && (
              <ol
                aria-label="مراحل مراجعة الطلب"
                className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-100 dark:border-slate-800/80"
              >
                {[
                  {
                    step: '1',
                    label: 'تم استلام الطلب',
                    done: true,
                    active: false,
                  },
                  {
                    step: '2',
                    label: 'مراجعة الإدارة',
                    done: isApproved,
                    active: isPending,
                  },
                  {
                    step: '3',
                    label: 'تفعيل ودخول البوابة',
                    done: isApproved,
                    active: false,
                  },
                ].map((s) => (
                  <li
                    key={s.step}
                    className="rounded-2xl bg-slate-50 dark:bg-[#0B0E14] border border-slate-200/80 dark:border-slate-800 p-3 text-center space-y-1.5"
                  >
                    <div
                      className={`w-7 h-7 rounded-full mx-auto flex items-center justify-center text-xs font-extrabold font-mono-num ${
                        s.done
                          ? 'bg-emerald-600 text-white'
                          : s.active
                            ? 'bg-[#D4A243] text-black'
                            : 'bg-slate-200 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {s.done ? <CheckCircle2 className="w-4 h-4" aria-hidden="true" /> : s.step}
                    </div>
                    <p
                      className={`text-[11px] font-bold leading-snug ${
                        s.done
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : s.active
                            ? 'text-slate-900 dark:text-white'
                            : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {s.label}
                    </p>
                  </li>
                ))}
              </ol>
            )}

            {/* Rejection Reason Box */}
            {isRejected && (
              <div
                data-testid="applicant-rejection-reason-box"
                className="rounded-2xl bg-red-50 dark:bg-[#261216] border border-red-200 dark:border-red-500/40 p-4 space-y-1.5"
              >
                <div className="text-xs font-extrabold text-red-700 dark:text-red-300 flex items-center gap-1.5">
                  <XCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>سبب الرفض من الإدارة</span>
                </div>
                <p className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white leading-relaxed">
                  {rejectionReason || 'يرجى مراجعة البيانات والمستمسكات المرفقة وإعادة التقديم.'}
                </p>
              </div>
            )}

            {/* Submitted Application Summary */}
            <div className="rounded-2xl bg-slate-50 dark:bg-[#0B0E14] border border-slate-200 dark:border-slate-800 p-4 space-y-2.5 text-xs">
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-200/80 dark:border-slate-800">
                <span className="font-bold text-slate-500 dark:text-slate-400 inline-flex items-center gap-1.5">
                  {isMerchant ? (
                    <Store className="w-3.5 h-3.5 text-[#C99535] dark:text-[#F5D076]" aria-hidden="true" />
                  ) : (
                    <Bike className="w-3.5 h-3.5 text-[#2B7AE4] dark:text-[#60A5FA]" aria-hidden="true" />
                  )}
                  <span>{isMerchant ? 'بيانات طلب المتجر' : 'بيانات طلب المندوب'}</span>
                </span>
                <span className="text-slate-500 dark:text-slate-400">
                  {formatOnboardingSubmittedTime(submittedAt)}
                </span>
              </div>

              <div className="flex items-center justify-between gap-3">
                <span className="text-slate-500 dark:text-slate-400">
                  {isMerchant ? 'اسم المتجر' : 'الاسم الكامل'}
                </span>
                <span className="font-extrabold text-slate-900 dark:text-white">{displayName}</span>
              </div>

              {secondaryName && (
                <div className="flex items-center justify-between gap-3">
                  <span className="text-slate-500 dark:text-slate-400">
                    {isMerchant ? 'صاحب المتجر' : 'المركبة'}
                  </span>
                  <span className="font-bold text-slate-800 dark:text-slate-200">
                    {secondaryName}
                  </span>
                </div>
              )}

              <div className="flex items-center justify-between gap-3">
                <span className="text-slate-500 dark:text-slate-400">رقم الهاتف</span>
                <span className="font-mono-num font-bold text-slate-900 dark:text-[#F5D076]">
                  {phone}
                </span>
              </div>
            </div>

            {isPending && (
              <div className="rounded-xl bg-blue-50/70 dark:bg-sky-950/35 border border-blue-200/80 dark:border-sky-800/60 px-4 py-3 text-xs text-slate-700 dark:text-slate-300 flex items-start gap-2.5">
                <ShieldCheck
                  className="w-4 h-4 text-[#083B9C] dark:text-[#60A5FA] shrink-0 mt-0.5"
                  aria-hidden="true"
                />
                <span>
                  بمجرد اعتماد طلبك من الإدارة، ستفتح بوابتك تلقائياً دون الحاجة لإعادة تحميل الصفحة أو تسجيل الدخول مجدداً.
                </span>
              </div>
            )}

            {/* Primary & Secondary Actions */}
            <div className="space-y-2.5 pt-1">
              {isApproved && onEnterApprovedPortal && (
                <button
                  type="button"
                  data-testid="enter-approved-portal-btn"
                  onClick={onEnterApprovedPortal}
                  className="w-full h-11 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs sm:text-sm font-extrabold inline-flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer transition-colors"
                >
                  <span>{isMerchant ? 'الدخول إلى لوحة التاجر' : 'الدخول إلى بوابة المندوب'}</span>
                  <ArrowLeft className="w-4 h-4 shrink-0" aria-hidden="true" />
                </button>
              )}

              {isRejected && (
                <button
                  type="button"
                  data-testid="resubmit-application-btn"
                  onClick={onEditAndResubmit}
                  className="w-full h-11 px-4 rounded-xl bg-gradient-to-r from-[#2B7AE4] to-[#083B9C] hover:brightness-105 text-white text-xs sm:text-sm font-extrabold inline-flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer transition-all"
                >
                  <FileEdit className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>تعديل البيانات وإعادة التقديم</span>
                </button>
              )}

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                <a
                  href={supportUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex-1 h-11 px-4 rounded-xl bg-emerald-600/10 hover:bg-emerald-600/20 border border-emerald-600/30 text-emerald-700 dark:text-emerald-300 text-xs sm:text-sm font-extrabold inline-flex items-center justify-center gap-2 whitespace-nowrap transition-colors"
                >
                  <MessageCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>التواصل مع دعم الإدارة</span>
                </a>

                <button
                  type="button"
                  onClick={onBackHome}
                  className="h-11 px-5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 text-xs sm:text-sm font-extrabold inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors"
                >
                  <Home className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>الرئيسية</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
