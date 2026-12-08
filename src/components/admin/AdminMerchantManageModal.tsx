import { useEffect, useState } from 'react';
import {
  BadgeCheck,
  Ban,
  CalendarCheck2,
  CalendarClock,
  Check,
  CheckCircle2,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  MessageCircle,
  Percent,
  RefreshCw,
  ShieldAlert,
  Store,
  Trash2,
  X,
} from 'lucide-react';
import type {
  Merchant,
  MerchantBillingPlanType,
  MerchantStatus,
  SettlementCycle,
} from '../../types/marketplace';
import { formatIQD } from '../../utils/marketplace';
import { getMerchantBillingSummary } from '../../utils/merchantBillingPlan';
import {
  SETTLEMENT_CYCLE_OPTIONS,
  SETTLEMENT_CYCLE_SHORT_LABELS,
  normalizeSettlementCycle,
} from '../../utils/settlement';
import { normalizeAccessCode } from '../../utils/accountCode';
import {
  buildMerchantCredentialsShareMessage,
  buildMerchantWhatsAppCredentialsUrl,
  copyTextToClipboard,
  generateUniqueMerchantAccessCode,
  getEffectiveMerchantAccessCode,
  type MerchantCredentialsSummary,
} from '../../utils/merchantCredentials';
import { FullScreenModal } from '../FullScreenModal';
import { MerchantBillingPlanSelector } from '../MerchantBillingPlanSelector';

export type MerchantAdminActionResult = { ok: boolean; message?: string; error?: string };

interface AdminMerchantManageModalProps {
  merchant: Merchant;
  allMerchants: Merchant[];
  categoryLabel: string;
  onClose: () => void;
  onUpdateMerchantStatus: (
    merchantId: string,
    status: MerchantStatus
  ) => MerchantAdminActionResult | Promise<MerchantAdminActionResult>;
  onToggleMerchantVerified: (
    merchantId: string,
    isVerified: boolean
  ) => MerchantAdminActionResult | Promise<MerchantAdminActionResult>;
  onUpdateMerchantCommission: (
    merchantId: string,
    commissionRatePercent: number | undefined
  ) => MerchantAdminActionResult | Promise<MerchantAdminActionResult>;
  onSaveMerchantBillingConfig: (
    merchantId: string,
    config: {
      billingPlan: MerchantBillingPlanType;
      commissionRatePercent: number | undefined;
    }
  ) => MerchantAdminActionResult | Promise<MerchantAdminActionResult>;
  onActivateMerchantSubscription: (
    merchantId: string
  ) => MerchantAdminActionResult | Promise<MerchantAdminActionResult>;
  onUpdateMerchantSettlementCycle: (
    merchantId: string,
    cycle: SettlementCycle
  ) => MerchantAdminActionResult | Promise<MerchantAdminActionResult>;
  onUpdateMerchantAccessCode: (
    merchantId: string,
    newAccessCode: string
  ) =>
    | { ok: boolean; accessCode?: string; message?: string; error?: string }
    | Promise<{ ok: boolean; accessCode?: string; message?: string; error?: string }>;
  onRequestDelete: (merchantId: string) => void;
}

export function AdminMerchantManageModal({
  merchant,
  allMerchants,
  categoryLabel,
  onClose,
  onUpdateMerchantStatus,
  onToggleMerchantVerified,
  onUpdateMerchantCommission,
  onSaveMerchantBillingConfig,
  onActivateMerchantSubscription,
  onUpdateMerchantSettlementCycle,
  onUpdateMerchantAccessCode,
  onRequestDelete,
}: AdminMerchantManageModalProps) {
  const billingSummary = getMerchantBillingSummary(merchant);
  const cycle = normalizeSettlementCycle(merchant.settlementCycle);
  const activeCode = getEffectiveMerchantAccessCode(merchant);

  const [editBillingPlan, setEditBillingPlan] = useState<MerchantBillingPlanType>(
    merchant.billingPlan ?? 'commission'
  );
  const [commissionInput, setCommissionInput] = useState(
    typeof merchant.commissionRatePercent === 'number'
      ? String(merchant.commissionRatePercent)
      : ''
  );
  const [billingError, setBillingError] = useState('');
  const [billingSuccess, setBillingSuccess] = useState('');
  const [billingSaving, setBillingSaving] = useState(false);

  const [revealCurrentCode, setRevealCurrentCode] = useState(false);
  const [editCodeInput, setEditCodeInput] = useState(activeCode);
  const [editCodeError, setEditCodeError] = useState('');
  const [codeCopyStatus, setCodeCopyStatus] = useState<'idle' | 'code' | 'message'>('idle');
  const [codeSaveSuccess, setCodeSaveSuccess] = useState(false);
  const [codeSaving, setCodeSaving] = useState(false);

  const [busyAction, setBusyAction] = useState<string | null>(null);

  useEffect(() => {
    setEditBillingPlan(merchant.billingPlan ?? 'commission');
    setCommissionInput(
      typeof merchant.commissionRatePercent === 'number'
        ? String(merchant.commissionRatePercent)
        : ''
    );
  }, [merchant.id, merchant.billingPlan, merchant.commissionRatePercent]);

  useEffect(() => {
    setEditCodeInput(activeCode);
  }, [merchant.id, activeCode]);

  const shareSummary: MerchantCredentialsSummary = {
    storeName: merchant.storeName,
    ownerName: merchant.ownerName,
    phone: merchant.phone,
    accessCode: activeCode,
  };
  const whatsappUrl = buildMerchantWhatsAppCredentialsUrl(shareSummary);

  const handleSaveBilling = async (e: React.FormEvent) => {
    e.preventDefault();
    if (billingSaving) return;
    const trimmed = commissionInput.trim();
    let parsedCommission: number | undefined = undefined;
    if (trimmed) {
      const num = Number(trimmed);
      if (!Number.isFinite(num) || num < 0 || num > 50) {
        setBillingError('يجب أن تكون نسبة العمولة بين 0% و 50%');
        return;
      }
      parsedCommission = Number(num.toFixed(1));
    }
    setBillingError('');
    setBillingSuccess('');
    setBillingSaving(true);
    try {
      const res = await onSaveMerchantBillingConfig(merchant.id, {
        billingPlan: editBillingPlan,
        commissionRatePercent: parsedCommission,
      });
      if (!res.ok) {
        setBillingError(res.error ?? 'تعذر حفظ الباقة المالية في قاعدة البيانات');
        return;
      }
      setBillingSuccess('تم حفظ إعدادات الباقة المالية بنجاح.');
    } finally {
      setBillingSaving(false);
    }
  };

  const handleActivateSubscription = async () => {
    if (billingSaving) return;
    setBillingError('');
    setBillingSuccess('');
    setBillingSaving(true);
    try {
      const res = await onActivateMerchantSubscription(merchant.id);
      if (!res.ok) {
        setBillingError(res.error ?? 'تعذر تفعيل الاشتراك الشهري في قاعدة البيانات');
        return;
      }
      setEditBillingPlan('subscription');
      setBillingSuccess('تم تفعيل / تجديد الاشتراك الشهري لمدة 30 يوماً.');
    } finally {
      setBillingSaving(false);
    }
  };

  const handleResetCommission = async () => {
    if (billingSaving) return;
    setBillingError('');
    setBillingSuccess('');
    setBillingSaving(true);
    try {
      const res = await onUpdateMerchantCommission(merchant.id, undefined);
      if (!res.ok) {
        setBillingError(res.error ?? 'تعذر إعادة نسبة العمولة للافتراضي');
        return;
      }
      setCommissionInput('');
      setBillingSuccess('تمت إعادة العمولة للنسبة المعتمدة للقسم.');
    } finally {
      setBillingSaving(false);
    }
  };

  const handleSaveCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (codeSaving) return;
    setCodeSaving(true);
    try {
      const res = await onUpdateMerchantAccessCode(merchant.id, editCodeInput);
      if (!res.ok || !res.accessCode) {
        setEditCodeError(res.error ?? 'الرمز السري غير صالح');
        setCodeSaveSuccess(false);
        return;
      }
      setEditCodeInput(res.accessCode);
      setEditCodeError('');
      setRevealCurrentCode(true);
      setCodeSaveSuccess(true);
      window.setTimeout(() => setCodeSaveSuccess(false), 2600);
    } finally {
      setCodeSaving(false);
    }
  };

  const runQuickAction = async (
    key: string,
    fn: () => MerchantAdminActionResult | Promise<MerchantAdminActionResult>
  ) => {
    if (busyAction) return;
    setBusyAction(key);
    try {
      await fn();
    } finally {
      setBusyAction(null);
    }
  };

  const statusMeta =
    merchant.status === 'approved'
      ? { label: 'مفعّل', cls: 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300' }
      : merchant.status === 'pending'
        ? { label: 'بانتظار القبول', cls: 'bg-amber-500/15 border-amber-500/35 text-amber-300' }
        : merchant.status === 'rejected'
          ? { label: 'مرفوض', cls: 'bg-red-500/15 border-red-500/35 text-red-300' }
          : { label: 'موقوف', cls: 'bg-red-500/15 border-red-500/35 text-red-300' };

  return (
    <FullScreenModal
      onClose={onClose}
      ariaLabelledBy="admin-merchant-manage-title"
      testId="admin-merchant-manage-modal"
      maxWidthClass="sm:max-w-2xl"
      surface="dark"
    >
      {({ requestClose }) => (
        <>
          {/* Sticky Modal Header */}
          <div className="sticky top-0 z-20 shrink-0 px-4 sm:px-5 py-3.5 sm:py-4 border-b border-slate-800 bg-[#121722] flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              {merchant.image ? (
                <img
                  src={merchant.image}
                  alt={merchant.storeName}
                  className="w-11 h-11 rounded-xl object-cover border border-slate-700 shrink-0 bg-slate-900"
                />
              ) : (
                <div className="w-11 h-11 rounded-xl bg-slate-800 border border-slate-700 flex items-center justify-center text-[#F5D076] shrink-0">
                  <Store className="w-5 h-5" aria-hidden="true" />
                </div>
              )}

              <div className="min-w-0">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <h3
                    id="admin-merchant-manage-title"
                    className="text-sm sm:text-base font-extrabold text-white truncate"
                  >
                    {merchant.storeName}
                  </h3>
                  {merchant.isVerified && (
                    <BadgeCheck className="w-4 h-4 text-sky-400 shrink-0" aria-label="متجر موثق" />
                  )}
                  <span
                    className={`px-2 py-0.5 rounded-md border text-[10px] font-extrabold ${statusMeta.cls}`}
                  >
                    {statusMeta.label}
                  </span>
                </div>
                <p className="text-[11px] sm:text-xs text-slate-400 mt-0.5 truncate">
                  {merchant.ownerName} ·{' '}
                  <span className="font-mono-num" dir="ltr">
                    {merchant.phone}
                  </span>{' '}
                  · {categoryLabel}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={requestClose}
              aria-label="إغلاق نافذة إدارة المتجر"
              data-testid="admin-merchant-manage-close-btn"
              className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 flex items-center justify-center shrink-0 cursor-pointer"
            >
              <X className="w-5 h-5" aria-hidden="true" />
            </button>
          </div>

          {/* Scrollable Body */}
          <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-5 space-y-5 bg-[#121722]">
            {/* Compact Balance & Plan Summary Strip */}
            <div className="grid grid-cols-2 gap-2.5">
              <div className="rounded-xl bg-[#0B0E14] border border-slate-800 p-3">
                <span className="text-[11px] font-bold text-slate-400 block">الرصيد الحالي</span>
                <span className="text-sm sm:text-base font-extrabold font-mono-num text-[#F5D076] mt-0.5 block">
                  {formatIQD(merchant.walletBalance)}
                </span>
              </div>
              <div className="rounded-xl bg-[#0B0E14] border border-slate-800 p-3">
                <span className="text-[11px] font-bold text-slate-400 block">الباقة الحالية</span>
                <span className="text-xs sm:text-sm font-extrabold text-white mt-0.5 block truncate">
                  {billingSummary.isSubscriptionActive
                    ? `اشتراك سارٍ (${billingSummary.daysRemaining} يوم)`
                    : billingSummary.shortLabel}
                </span>
              </div>
            </div>

            {/* Section 1: Billing Plan & Subscription Renewal */}
            <form
              onSubmit={handleSaveBilling}
              data-testid="admin-manage-billing-section"
              className="rounded-2xl bg-[#0B0E14] border border-slate-800 p-4 space-y-3.5"
            >
              <div className="flex items-center gap-2">
                <Percent className="w-4 h-4 text-[#F5D076] shrink-0" aria-hidden="true" />
                <h4 className="text-xs sm:text-sm font-extrabold text-white">
                  تعديل الباقة المالية وتجديد الاشتراك
                </h4>
              </div>

              <MerchantBillingPlanSelector
                value={editBillingPlan}
                onChange={(plan) => {
                  setEditBillingPlan(plan);
                  setBillingError('');
                  setBillingSuccess('');
                }}
                category={merchant.category}
                storeType={merchant.storeType}
                merchant={merchant}
                surface="dark"
                testIdPrefix="admin-manage-billing-plan"
              />

              <div className="rounded-xl bg-emerald-950/30 border border-emerald-700/50 p-3 flex flex-wrap items-center justify-between gap-2.5">
                <div className="space-y-0.5">
                  <p className="text-xs font-extrabold text-emerald-300">
                    تفعيل أو تجديد الاشتراك (30 يوماً)
                  </p>
                  <p className="text-[11px] text-slate-300">
                    قيمة اشتراك القسم:{' '}
                    <span className="font-mono-num font-extrabold text-[#F5D076]">
                      {formatIQD(billingSummary.tier.monthlyFeeIqd)}
                    </span>{' '}
                    · عمولة 0% على الطلبات
                  </p>
                </div>
                <button
                  type="button"
                  data-testid="admin-modal-activate-subscription-btn"
                  disabled={billingSaving}
                  onClick={() => void handleActivateSubscription()}
                  className="h-9 px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <CalendarCheck2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{billingSaving ? 'جاري التفعيل...' : 'تفعيل / تجديد 30 يوماً'}</span>
                </button>
              </div>

              <div>
                <label
                  htmlFor="manage-merchant-commission-input"
                  className="block text-[11px] font-bold text-slate-300 mb-1.5"
                >
                  نسبة عمولة مخصصة (%) — اتركه فارغاً لعمولة القسم المعتمدة ({billingSummary.tier.commissionPercent}%)
                </label>
                <div className="flex items-center gap-2">
                  <input
                    id="manage-merchant-commission-input"
                    data-testid="admin-merchant-commission-input"
                    type="number"
                    step="0.5"
                    min="0"
                    max="50"
                    dir="ltr"
                    disabled={billingSaving}
                    value={commissionInput}
                    onChange={(e) => {
                      setCommissionInput(e.target.value);
                      if (billingError) setBillingError('');
                    }}
                    placeholder={`${billingSummary.tier.commissionPercent} (افتراضي القسم)`}
                    className="flex-1 h-10 px-3 rounded-xl bg-[#121722] border border-slate-700 focus:border-[#D4A243] focus:outline-none text-white text-sm font-mono-num text-left disabled:opacity-60"
                  />
                  <button
                    type="button"
                    disabled={billingSaving}
                    onClick={() => void handleResetCommission()}
                    className="h-10 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-60 text-slate-200 text-xs font-bold whitespace-nowrap cursor-pointer"
                  >
                    افتراضي القسم
                  </button>
                </div>
              </div>

              {billingError && (
                <p role="alert" className="text-xs font-bold text-red-400">
                  {billingError}
                </p>
              )}
              {billingSuccess && (
                <p role="status" className="text-xs font-bold text-emerald-400 flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{billingSuccess}</span>
                </p>
              )}

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={billingSaving}
                  data-testid="admin-save-merchant-commission-btn"
                  className="h-9 px-4 rounded-xl bg-[#D4A243] hover:bg-[#E4B859] disabled:opacity-60 text-black text-xs font-extrabold cursor-pointer"
                >
                  {billingSaving ? 'جاري الحفظ...' : 'حفظ الباقة المالية'}
                </button>
              </div>
            </form>

            {/* Section 2: Settlement Cycle (Daily / Weekly) */}
            <div
              data-testid="admin-manage-settlement-section"
              className="rounded-2xl bg-[#0B0E14] border border-slate-800 p-4 flex flex-wrap items-center justify-between gap-3"
            >
              <div className="flex items-center gap-2">
                <CalendarClock className="w-4 h-4 text-sky-400 shrink-0" aria-hidden="true" />
                <div>
                  <h4 className="text-xs sm:text-sm font-extrabold text-white">
                    نظام تصفية الحساب
                  </h4>
                  <p className="text-[11px] text-slate-400">
                    تحديد دورة تسليم المستحقات المالية للتاجر
                  </p>
                </div>
              </div>

              <div
                role="radiogroup"
                aria-label={`نظام تصفية حساب ${merchant.storeName}`}
                className="inline-flex rounded-xl bg-[#121722] border border-slate-700 p-1 gap-1"
              >
                {SETTLEMENT_CYCLE_OPTIONS.map((opt) => (
                  <button
                    key={opt}
                    type="button"
                    role="radio"
                    aria-checked={cycle === opt}
                    data-testid={`admin-merchant-cycle-${opt}-${merchant.id}`}
                    disabled={busyAction !== null}
                    onClick={() =>
                      void runQuickAction(`cycle-${opt}`, () =>
                        onUpdateMerchantSettlementCycle(merchant.id, opt)
                      )
                    }
                    className={`h-8 px-3.5 rounded-lg text-xs font-extrabold cursor-pointer transition-colors whitespace-nowrap disabled:opacity-60 ${
                      cycle === opt
                        ? 'bg-[#2563EB] text-white'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {SETTLEMENT_CYCLE_SHORT_LABELS[opt]}
                  </button>
                ))}
              </div>
            </div>

            {/* Section 3: Secret Access Code View / Copy / Change */}
            <div
              data-testid="admin-manage-code-section"
              className="rounded-2xl bg-[#0B0E14] border border-slate-800 p-4 space-y-3.5"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <KeyRound className="w-4 h-4 text-[#F5D076] shrink-0" aria-hidden="true" />
                  <h4 className="text-xs sm:text-sm font-extrabold text-white">
                    الرمز السري للدخول
                  </h4>
                </div>
                <button
                  type="button"
                  data-testid="admin-toggle-reveal-merchant-code-btn"
                  onClick={() => setRevealCurrentCode((v) => !v)}
                  className="text-xs font-bold text-sky-400 hover:text-sky-300 inline-flex items-center gap-1 cursor-pointer"
                >
                  {revealCurrentCode ? (
                    <>
                      <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>إخفاء</span>
                    </>
                  ) : (
                    <>
                      <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>إظهار الرمز</span>
                    </>
                  )}
                </button>
              </div>

              <div className="flex items-center justify-between gap-2 rounded-xl bg-[#121722] border border-slate-800 px-3.5 py-2.5">
                <span
                  data-testid="admin-current-merchant-code-display"
                  dir="ltr"
                  className="font-mono-num font-extrabold text-base tracking-widest text-[#F5D076]"
                >
                  {revealCurrentCode ? activeCode : '••••••••'}
                </span>
                <button
                  type="button"
                  data-testid="admin-copy-merchant-code-only-btn"
                  onClick={async () => {
                    const ok = await copyTextToClipboard(activeCode);
                    if (ok) {
                      setCodeCopyStatus('code');
                      window.setTimeout(() => setCodeCopyStatus('idle'), 2200);
                    }
                  }}
                  className="h-8 px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                >
                  {codeCopyStatus === 'code' ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
                      <span className="text-emerald-300">تم النسخ</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>نسخ الرمز</span>
                    </>
                  )}
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  data-testid="admin-copy-merchant-full-credentials-btn"
                  onClick={async () => {
                    const ok = await copyTextToClipboard(
                      buildMerchantCredentialsShareMessage(shareSummary)
                    );
                    if (ok) {
                      setCodeCopyStatus('message');
                      window.setTimeout(() => setCodeCopyStatus('idle'), 2200);
                    }
                  }}
                  className="h-9 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-100 text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
                >
                  {codeCopyStatus === 'message' ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
                      <span className="text-emerald-300">تم نسخ الرسالة</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5 text-[#F5D076]" aria-hidden="true" />
                      <span>نسخ بيانات الدخول</span>
                    </>
                  )}
                </button>

                <a
                  href={whatsappUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  data-testid="admin-whatsapp-existing-merchant-code-btn"
                  className="h-9 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors"
                >
                  <MessageCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>إرسال عبر واتساب</span>
                </a>
              </div>

              <form onSubmit={handleSaveCode} className="space-y-2.5 pt-3 border-t border-slate-800">
                <label
                  htmlFor="admin-edit-merchant-code-input"
                  className="block text-[11px] font-bold text-slate-300"
                >
                  تغيير الرمز السري للدخول
                </label>
                <div className="flex items-center gap-2">
                  <input
                    id="admin-edit-merchant-code-input"
                    data-testid="admin-edit-merchant-code-input"
                    type="text"
                    dir="ltr"
                    maxLength={16}
                    value={editCodeInput}
                    onChange={(e) => {
                      setEditCodeInput(normalizeAccessCode(e.target.value));
                      if (editCodeError) setEditCodeError('');
                    }}
                    className="flex-1 h-10 px-3 rounded-xl bg-[#121722] border border-slate-700 focus:border-[#D4A243] focus:outline-none text-white text-sm font-mono-num font-bold tracking-widest text-left uppercase"
                  />
                  <button
                    type="button"
                    data-testid="admin-regenerate-existing-code-btn"
                    onClick={() => {
                      setEditCodeInput(generateUniqueMerchantAccessCode(allMerchants));
                      setEditCodeError('');
                    }}
                    className="h-10 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-100 text-xs font-extrabold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5 text-[#F5D076]" aria-hidden="true" />
                    <span>توليد</span>
                  </button>
                  <button
                    type="submit"
                    disabled={codeSaving}
                    data-testid="admin-save-updated-merchant-code-btn"
                    className="h-10 px-3.5 rounded-xl bg-[#D4A243] hover:bg-[#E4B859] disabled:opacity-60 text-black text-xs font-extrabold whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {codeSaving ? 'حفظ...' : 'حفظ الرمز'}
                  </button>
                </div>

                {editCodeError && (
                  <p role="alert" className="text-xs font-bold text-red-400">
                    {editCodeError}
                  </p>
                )}
                {codeSaveSuccess && (
                  <p
                    role="status"
                    data-testid="admin-code-updated-status"
                    className="text-xs font-bold text-emerald-400 flex items-center gap-1.5"
                  >
                    <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>تم حفظ الرمز السري الجديد وربطه بحساب المتجر فوراً.</span>
                  </p>
                )}
              </form>
            </div>

            {/* Section 4: Account Status, Verification & Danger Zone */}
            <div
              data-testid="admin-manage-account-actions"
              className="rounded-2xl bg-[#0B0E14] border border-slate-800 p-4 space-y-3"
            >
              <div className="flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 text-slate-300 shrink-0" aria-hidden="true" />
                <h4 className="text-xs sm:text-sm font-extrabold text-white">
                  حالة المتجر والتوثيق والحساب
                </h4>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  data-testid={`admin-verify-merchant-${merchant.id}`}
                  disabled={busyAction !== null}
                  onClick={() =>
                    void runQuickAction('verify', () =>
                      onToggleMerchantVerified(merchant.id, !merchant.isVerified)
                    )
                  }
                  className={`h-10 px-3 rounded-xl text-xs font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors disabled:opacity-60 ${
                    merchant.isVerified
                      ? 'bg-sky-500/20 text-sky-300 border border-sky-500/40 hover:bg-sky-500/30'
                      : 'bg-slate-800 hover:bg-slate-700 text-slate-100 border border-slate-700'
                  }`}
                >
                  <BadgeCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{merchant.isVerified ? 'إلغاء شارة التوثيق' : 'توثيق المتجر'}</span>
                </button>

                {merchant.status !== 'approved' ? (
                  <button
                    type="button"
                    data-testid={`admin-approve-merchant-${merchant.id}`}
                    disabled={busyAction !== null}
                    onClick={() =>
                      void runQuickAction('approve', () =>
                        onUpdateMerchantStatus(merchant.id, 'approved')
                      )
                    }
                    className="h-10 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-xs font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Check className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>تفعيل المتجر</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    data-testid={`admin-pause-merchant-${merchant.id}`}
                    disabled={busyAction !== null}
                    onClick={() =>
                      void runQuickAction('pause', () =>
                        onUpdateMerchantStatus(merchant.id, 'blocked')
                      )
                    }
                    className="h-10 px-3 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 disabled:opacity-60 border border-amber-500/40 text-amber-300 text-xs font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Ban className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>إيقاف مؤقت</span>
                  </button>
                )}
              </div>

              <div className="pt-2 border-t border-slate-800/80">
                <button
                  type="button"
                  data-testid={`admin-delete-merchant-${merchant.id}`}
                  aria-label={`حذف المتجر / الحساب ${merchant.storeName}`}
                  onClick={() => {
                    onClose();
                    onRequestDelete(merchant.id);
                  }}
                  className="w-full h-10 px-4 rounded-xl bg-red-600/15 hover:bg-red-600/25 border border-red-500/40 text-red-300 text-xs font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
                >
                  <Trash2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>حذف المتجر / الحساب نهائياً</span>
                </button>
              </div>
            </div>
          </div>
        </>
      )}
    </FullScreenModal>
  );
}
