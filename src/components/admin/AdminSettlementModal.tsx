import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Banknote,
  Bike,
  CheckCircle2,
  Coins,
  Loader2,
  Store,
  X,
} from 'lucide-react';
import type { SettlementCycle } from '../../types/marketplace';
import { formatIQD } from '../../utils/marketplace';
import { normalizeDigits } from '../../utils/cards';
import {
  IQD_CASH_DENOMINATION_STEP,
  SETTLEMENT_CYCLE_LABELS,
  buildCashQuickAmounts,
  computePayableCashMultiple,
} from '../../utils/settlement';

export interface SettlementModalTarget {
  accountType: 'merchant' | 'courier';
  accountId: string;
  accountName: string;
  subtitle: string;
  cycle: SettlementCycle;
  currentBalance: number;
  balanceLabel: string;
  courierWages?: number;
  deliveriesCount?: number;
}

interface AdminSettlementModalProps {
  target: SettlementModalTarget | null;
  onClose: () => void;
  onConfirm: (
    target: SettlementModalTarget,
    settledAmount: number
  ) => Promise<{ ok: boolean; message?: string; error?: string }>;
}

export function AdminSettlementModal({
  target,
  onClose,
  onConfirm,
}: AdminSettlementModalProps) {
  const [amountInput, setAmountInput] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!target) {
      setAmountInput('');
      setErrorMsg(null);
      setSubmitting(false);
      return;
    }
    const payable250 = computePayableCashMultiple(
      target.currentBalance,
      IQD_CASH_DENOMINATION_STEP
    );
    const defaultAmount = payable250 > 0 ? payable250 : target.currentBalance;
    setAmountInput(String(defaultAmount));
    setErrorMsg(null);
    setSubmitting(false);
  }, [target]);

  const quickAmounts = useMemo(
    () => (target ? buildCashQuickAmounts(target.currentBalance) : []),
    [target]
  );

  if (!target) return null;

  const cleanedDigits = normalizeDigits(amountInput).replace(/[^\d]/g, '');
  const parsedAmount = cleanedDigits ? Number.parseInt(cleanedDigits, 10) : 0;
  const isOverBalance = parsedAmount > target.currentBalance;
  const isValidAmount = Number.isFinite(parsedAmount) && parsedAmount > 0 && !isOverBalance;
  const remainingAfter = isValidAmount
    ? Math.max(0, target.currentBalance - parsedAmount)
    : target.currentBalance;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    if (!cleanedDigits || parsedAmount <= 0) {
      setErrorMsg('يرجى إدخال المبلغ المسلّم نقدًا (أكبر من 0 د.ع)');
      return;
    }
    if (parsedAmount > target.currentBalance) {
      setErrorMsg(
        `المبلغ المدخل (${formatIQD(parsedAmount)}) أكبر من الرصيد المستحق حالياً (${formatIQD(target.currentBalance)})`
      );
      return;
    }

    setErrorMsg(null);
    setSubmitting(true);
    try {
      const res = await onConfirm(target, parsedAmount);
      if (res.ok) {
        onClose();
      } else {
        setErrorMsg(res.error ?? 'تعذر حفظ التصفية في قاعدة البيانات، يرجى المحاولة مجدداً');
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'حدث خطأ غير متوقع أثناء حفظ التصفية المالية'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-settlement-modal-title"
      data-testid="admin-settlement-modal"
      dir="rtl"
      className="fixed inset-0 z-[80] flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-xs p-0 sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget && !submitting) {
          onClose();
        }
      }}
    >
      <div className="w-full sm:max-w-md max-h-[92dvh] overflow-y-auto rounded-t-3xl sm:rounded-2xl bg-[#121722] border border-slate-700/90 shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 px-5 pt-5 pb-4 border-b border-slate-800">
          <div className="flex items-center gap-3 min-w-0">
            <div
              className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border ${
                target.accountType === 'merchant'
                  ? 'bg-[#D4A243]/15 border-[#D4A243]/35 text-[#F5D076]'
                  : 'bg-emerald-500/15 border-emerald-500/35 text-emerald-400'
              }`}
            >
              {target.accountType === 'merchant' ? (
                <Store className="w-5 h-5" aria-hidden="true" />
              ) : (
                <Bike className="w-5 h-5" aria-hidden="true" />
              )}
            </div>
            <div className="min-w-0">
              <h3
                id="admin-settlement-modal-title"
                className="text-sm sm:text-base font-extrabold text-white truncate"
              >
                تصفية نقدية — {target.accountName}
              </h3>
              <p className="text-xs text-slate-400 truncate mt-0.5">
                {target.subtitle} · {SETTLEMENT_CYCLE_LABELS[target.cycle]}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            aria-label="إغلاق نافذة التصفية"
            data-testid="settlement-modal-close-btn"
            className="w-9 h-9 rounded-xl bg-[#0B0E14] border border-slate-800 hover:border-slate-600 text-slate-400 hover:text-white inline-flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-50"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {/* Current Due Balance Card */}
          <div className="rounded-xl bg-[#0B0E14] border border-slate-800 p-4 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-slate-400">{target.balanceLabel}</span>
              <Banknote className="w-4 h-4 text-[#D4A243] shrink-0" aria-hidden="true" />
            </div>
            <p
              data-testid="settlement-modal-current-balance"
              className={`text-2xl font-extrabold font-mono-num tabular-nums ${
                target.accountType === 'merchant' ? 'text-[#F5D076]' : 'text-emerald-400'
              }`}
            >
              {formatIQD(target.currentBalance)}
            </p>
            {target.accountType === 'courier' &&
              (target.courierWages !== undefined || target.deliveriesCount !== undefined) && (
                <div className="pt-2 border-t border-slate-800/90 flex items-center justify-between gap-3 text-[11px] text-slate-400">
                  <span>
                    أرباح المندوب:{' '}
                    <strong className="font-mono-num text-[#F5D076]">
                      {formatIQD(target.courierWages ?? 0)}
                    </strong>
                  </span>
                  <span>
                    التوصيلات:{' '}
                    <strong className="font-mono-num text-white">
                      {target.deliveriesCount ?? 0}
                    </strong>
                  </span>
                </div>
              )}
          </div>

          {/* Amount Input */}
          <div className="space-y-1.5">
            <label
              htmlFor="settlement-cash-amount-input"
              className="block text-xs font-extrabold text-slate-200"
            >
              المبلغ المسلّم / المصفّى نقدًا (د.ع)
            </label>
            <div className="relative">
              <input
                id="settlement-cash-amount-input"
                data-testid="settlement-amount-input"
                type="text"
                inputMode="numeric"
                autoComplete="off"
                dir="ltr"
                value={amountInput}
                disabled={submitting}
                onChange={(e) => {
                  const normalized = normalizeDigits(e.target.value).replace(/[^\d]/g, '');
                  setAmountInput(normalized);
                  if (errorMsg) setErrorMsg(null);
                }}
                placeholder="مثال: 10000"
                className={`w-full h-12 rounded-xl bg-[#0B0E14] border px-4 pl-14 text-left text-lg font-extrabold font-mono-num tabular-nums text-white placeholder:text-slate-600 focus:outline-none transition-colors ${
                  isOverBalance
                    ? 'border-rose-500 focus:border-rose-400'
                    : 'border-slate-700 focus:border-[#D4A243]'
                }`}
              />
              <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400">
                د.ع
              </span>
            </div>
            {isOverBalance && (
              <p className="text-[11px] font-bold text-rose-400">
                لا يمكن إدخال مبلغ أكبر من الرصيد المستحق ({formatIQD(target.currentBalance)})
              </p>
            )}
          </div>

          {/* Quick Cash Denomination / Payable-250 Buttons */}
          {quickAmounts.length > 0 && (
            <div className="space-y-2">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-slate-400">
                <Coins className="w-3.5 h-3.5 text-[#D4A243]" aria-hidden="true" />
                <span>اختيار سريع لفئات النقد</span>
              </span>
              <div className="flex flex-wrap gap-2">
                {quickAmounts.map((opt) => {
                  const isSelected = parsedAmount === opt.amount;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      disabled={submitting}
                      data-testid={`settlement-quick-${opt.id}`}
                      onClick={() => {
                        setAmountInput(String(opt.amount));
                        if (errorMsg) setErrorMsg(null);
                      }}
                      className={`min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-extrabold transition-colors cursor-pointer inline-flex items-center gap-1.5 border ${
                        isSelected
                          ? 'bg-[#D4A243]/20 border-[#D4A243] text-[#F5D076]'
                          : 'bg-[#0B0E14] border-slate-800 hover:border-slate-600 text-slate-200'
                      }`}
                    >
                      <span>{opt.label}</span>
                      {(opt.id === 'payable-250' || opt.id === 'full-balance') && (
                        <span className="font-mono-num tabular-nums text-[11px] opacity-90">
                          ({opt.amount.toLocaleString('en-US')})
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Live Remaining Balance Preview */}
          <div
            data-testid="settlement-modal-remaining-preview"
            className="rounded-xl bg-[#0F141F] border border-slate-800 p-3.5 space-y-2"
          >
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="text-slate-400 font-semibold">المبلغ المسلّم نقدًا</span>
              <span className="font-mono-num tabular-nums font-extrabold text-emerald-400">
                {formatIQD(isValidAmount ? parsedAmount : 0)}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2 text-xs pt-2 border-t border-slate-800">
              <span className="text-slate-300 font-bold">الرصيد المتبقي المرحّل</span>
              <span
                data-testid="settlement-modal-remaining-value"
                className={`font-mono-num tabular-nums text-sm font-extrabold ${
                  remainingAfter > 0 ? 'text-amber-300' : 'text-slate-300'
                }`}
              >
                {formatIQD(remainingAfter)}
              </span>
            </div>
            <p className="text-[11px] text-slate-400 leading-relaxed">
              {isValidAmount && remainingAfter > 0
                ? `سيتم طرح ${formatIQD(parsedAmount)} فقط، ويبقى ${formatIQD(remainingAfter)} في الرصيد للتصفية القادمة.`
                : isValidAmount && remainingAfter === 0
                  ? 'تصفية كاملة — سيصبح الرصيد المستحق 0 د.ع بعد الحفظ.'
                  : 'أدخل المبلغ المسلّم فعليًا لمعاينة الرصيد المتبقي.'}
            </p>
          </div>

          {errorMsg && (
            <div
              role="alert"
              data-testid="settlement-modal-error"
              className="rounded-xl bg-rose-950/60 border border-rose-500/40 px-3.5 py-2.5 text-xs font-bold text-rose-200 flex items-start gap-2"
            >
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Footer Buttons */}
          <div className="flex items-center gap-2.5 pt-1">
            <button
              type="submit"
              disabled={!isValidAmount || submitting}
              data-testid="settlement-modal-confirm-btn"
              className="flex-1 min-h-[44px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 disabled:cursor-not-allowed text-white text-xs sm:text-sm font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin shrink-0" aria-hidden="true" />
                  <span>جاري حفظ التصفية...</span>
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>تأكيد التصفية النقدية</span>
                </>
              )}
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={onClose}
              className="min-h-[44px] px-4 rounded-xl bg-[#0B0E14] hover:bg-slate-800 border border-slate-700 text-slate-300 text-xs font-bold cursor-pointer disabled:opacity-50"
            >
              إلغاء
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
