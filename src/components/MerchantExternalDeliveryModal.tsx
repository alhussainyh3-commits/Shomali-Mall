import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Bike, Send, X } from 'lucide-react';
import type { AdminSettings, Merchant } from '../types/marketplace';
import {
  evaluateExternalDeliveryPreview,
  type ExternalDeliveryOrderInput,
} from '../utils/externalDelivery';
import { formatIQD } from '../utils/marketplace';
import { modalScrollLock } from '../utils/modalScrollLock';

interface MerchantExternalDeliveryModalProps {
  merchant: Merchant;
  settings: AdminSettings;
  onSubmit: (
    input: ExternalDeliveryOrderInput
  ) => Promise<{
    ok: boolean;
    error?: string;
    orderId?: string;
    message?: string;
  }>;
  onClose: () => void;
}

export function MerchantExternalDeliveryModal({
  merchant,
  settings,
  onSubmit,
  onClose,
}: MerchantExternalDeliveryModalProps) {
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerAddress, setCustomerAddress] = useState('');
  const [invoiceAmountInput, setInvoiceAmountInput] = useState('');
  const [isPrepaidToMerchant, setIsPrepaidToMerchant] = useState(false);
  const [notes, setNotes] = useState('');
  const [formError, setFormError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    modalScrollLock.lock();
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSubmitting) {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      modalScrollLock.unlock();
    };
  }, [onClose, isSubmitting]);

  const parsedInvoiceAmount = useMemo(() => {
    if (isPrepaidToMerchant) return 0;
    const trimmed = invoiceAmountInput.trim();
    if (!trimmed) return 0;
    const num = Number(trimmed);
    return Number.isFinite(num) ? num : NaN;
  }, [invoiceAmountInput, isPrepaidToMerchant]);

  const preview = useMemo(
    () =>
      evaluateExternalDeliveryPreview({
        merchant,
        locationMode: 'auto',
        customerAddress,
        invoiceAmount: Number.isFinite(parsedInvoiceAmount) ? parsedInvoiceAmount : 0,
        isPrepaidToMerchant,
        settings,
      }),
    [merchant, customerAddress, parsedInvoiceAmount, isPrepaidToMerchant, settings]
  );

  const formattedDistanceLabel = useMemo(() => {
    if (!Number.isFinite(preview.distanceKm) || preview.distanceKm <= 0) {
      return 'أقل من 1 كم';
    }
    const rounded = Number(preview.distanceKm.toFixed(1));
    return `${rounded} كم`;
  }, [preview.distanceKm]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    setFormError('');

    const input: ExternalDeliveryOrderInput = {
      customerName,
      customerPhone,
      customerAddress,
      locationMode: 'auto',
      invoiceAmount: isPrepaidToMerchant
        ? 0
        : invoiceAmountInput.trim() === ''
          ? 0
          : Number(invoiceAmountInput),
      isPrepaidToMerchant,
      notes,
    };

    setIsSubmitting(true);
    try {
      const res = await onSubmit(input);
      if (!res.ok) {
        setFormError(res.error ?? 'تعذر إرسال طلب التوصيل الخارجي، يرجى المحاولة مرة أخرى.');
        return;
      }
      onClose();
    } finally {
      setIsSubmitting(false);
    }
  };

  const modalNode = (
    <div
      data-testid="external-delivery-modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="external-delivery-modal-title"
      className="fixed inset-0 z-[96] w-full h-[100dvh] bg-slate-50 dark:bg-[#0B1221] flex flex-col overflow-hidden"
    >
      {/* Compact Sticky Top Bar */}
      <header className="shrink-0 bg-white dark:bg-[#11192C] border-b border-slate-200/90 dark:border-slate-800">
        <div className="max-w-xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-3">
          <div className="min-w-0 flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-[#1D63D8] dark:text-[#60A5FA] flex items-center justify-center shrink-0">
              <Bike className="w-4.5 h-4.5" aria-hidden="true" />
            </div>
            <h2
              id="external-delivery-modal-title"
              className="text-base font-extrabold text-slate-900 dark:text-white tracking-tight truncate"
            >
              طلب توصيل خارجي
            </h2>
          </div>

          <button
            type="button"
            disabled={isSubmitting}
            data-testid="close-external-delivery-modal-btn"
            onClick={onClose}
            aria-label="إغلاق نافذة طلب التوصيل الخارجي"
            className="min-w-[44px] min-h-[44px] w-11 h-11 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 text-slate-600 dark:text-slate-300 flex items-center justify-center cursor-pointer shrink-0 transition-colors"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>
      </header>

      {/* Clean 3-Section Scrollable Form */}
      <form
        onSubmit={handleSubmit}
        className="flex-1 min-h-0 flex flex-col"
      >
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain">
          <div className="max-w-xl mx-auto px-4 sm:px-6 py-5 space-y-4">
            {/* Section 1: Customer Details */}
            <section
              data-testid="ext-section-customer"
              aria-labelledby="ext-sec-customer-title"
              className="rounded-2xl bg-white dark:bg-[#11192C] border border-slate-200/80 dark:border-slate-800 p-4 sm:p-5 space-y-3.5"
            >
              <h3
                id="ext-sec-customer-title"
                className="text-sm font-extrabold text-slate-900 dark:text-white"
              >
                بيانات الزبون
              </h3>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="space-y-1.5">
                  <label
                    htmlFor="ext-customer-name"
                    className="block text-xs font-bold text-slate-600 dark:text-slate-300"
                  >
                    اسم الزبون <span className="text-red-500" aria-hidden="true">*</span>
                  </label>
                  <input
                    id="ext-customer-name"
                    data-testid="ext-customer-name"
                    type="text"
                    autoComplete="name"
                    value={customerName}
                    onChange={(e) => {
                      setCustomerName(e.target.value);
                      if (formError) setFormError('');
                    }}
                    placeholder="مثال: علي حسين"
                    className="w-full h-11 px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-900 text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:bg-white dark:focus:bg-slate-900 focus:border-[#1D63D8] dark:focus:border-[#60A5FA] focus:ring-2 focus:ring-[#1D63D8]/15 focus:outline-none text-sm transition-colors"
                  />
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="ext-customer-phone"
                    className="block text-xs font-bold text-slate-600 dark:text-slate-300"
                  >
                    رقم الهاتف <span className="text-red-500" aria-hidden="true">*</span>
                  </label>
                  <input
                    id="ext-customer-phone"
                    data-testid="ext-customer-phone"
                    type="tel"
                    inputMode="numeric"
                    autoComplete="tel"
                    dir="ltr"
                    value={customerPhone}
                    onChange={(e) => {
                      setCustomerPhone(e.target.value);
                      if (formError) setFormError('');
                    }}
                    placeholder="07701234567"
                    className="w-full h-11 px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-900 text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:bg-white dark:focus:bg-slate-900 focus:border-[#1D63D8] dark:focus:border-[#60A5FA] focus:ring-2 focus:ring-[#1D63D8]/15 focus:outline-none text-sm font-mono-num tabular-nums text-left transition-colors"
                  />
                </div>
              </div>
            </section>

            {/* Section 2: Delivery Location */}
            <section
              data-testid="ext-section-location"
              aria-labelledby="ext-sec-location-title"
              className="rounded-2xl bg-white dark:bg-[#11192C] border border-slate-200/80 dark:border-slate-800 p-4 sm:p-5 space-y-3"
            >
              <h3
                id="ext-sec-location-title"
                className="text-sm font-extrabold text-slate-900 dark:text-white"
              >
                موقع التوصيل
              </h3>

              <div className="space-y-1.5">
                <label
                  htmlFor="ext-customer-address"
                  className="block text-xs font-bold text-slate-600 dark:text-slate-300"
                >
                  المنطقة / أقرب نقطة دالة <span className="text-red-500" aria-hidden="true">*</span>
                </label>
                <input
                  id="ext-customer-address"
                  data-testid="ext-customer-address"
                  type="text"
                  value={customerAddress}
                  onChange={(e) => {
                    setCustomerAddress(e.target.value);
                    if (formError) setFormError('');
                  }}
                  placeholder="مثال: حي المعلمين، قرب مدرسة النور"
                  className="w-full h-11 px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-900 text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:bg-white dark:focus:bg-slate-900 focus:border-[#1D63D8] dark:focus:border-[#60A5FA] focus:ring-2 focus:ring-[#1D63D8]/15 focus:outline-none text-sm transition-colors"
                />
              </div>
            </section>

            {/* Section 3: Collection & Notes */}
            <section
              data-testid="ext-section-collection"
              aria-labelledby="ext-sec-collection-title"
              className="rounded-2xl bg-white dark:bg-[#11192C] border border-slate-200/80 dark:border-slate-800 p-4 sm:p-5 space-y-4"
            >
              <h3
                id="ext-sec-collection-title"
                className="text-sm font-extrabold text-slate-900 dark:text-white"
              >
                التحصيل والملاحظات
              </h3>

              {/* Invoice Amount */}
              <div className="space-y-1.5">
                <label
                  htmlFor="ext-invoice-amount"
                  className="block text-xs font-bold text-slate-600 dark:text-slate-300"
                >
                  مبلغ الفاتورة (د.ع)
                </label>
                <div className="relative">
                  <input
                    id="ext-invoice-amount"
                    data-testid="ext-invoice-amount"
                    type="number"
                    inputMode="numeric"
                    min={0}
                    step={250}
                    disabled={isPrepaidToMerchant}
                    value={isPrepaidToMerchant ? '0' : invoiceAmountInput}
                    onChange={(e) => {
                      setInvoiceAmountInput(e.target.value);
                      if (formError) setFormError('');
                    }}
                    placeholder="0"
                    className="w-full h-11 pr-3.5 pl-12 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-900 disabled:bg-slate-100 dark:disabled:bg-slate-800/70 disabled:text-slate-400 text-slate-900 dark:text-white placeholder:text-slate-400 focus:bg-white dark:focus:bg-slate-900 focus:border-[#1D63D8] dark:focus:border-[#60A5FA] focus:ring-2 focus:ring-[#1D63D8]/15 focus:outline-none text-sm font-mono-num tabular-nums transition-colors"
                  />
                  <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400 dark:text-slate-500">
                    د.ع
                  </span>
                </div>
              </div>

              {/* Prepaid Toggle Row (separated by subtle hairline, no nested box) */}
              <div className="pt-3.5 border-t border-slate-100 dark:border-slate-800/80">
                <button
                  type="button"
                  role="switch"
                  aria-checked={isPrepaidToMerchant}
                  data-testid="ext-prepaid-toggle"
                  onClick={() => {
                    setIsPrepaidToMerchant((prev) => !prev);
                    if (formError) setFormError('');
                  }}
                  className="w-full min-h-[44px] py-1 text-right flex items-center justify-between gap-3 cursor-pointer"
                >
                  <div className="min-w-0 space-y-0.5">
                    <span className="block text-sm font-bold text-slate-900 dark:text-white">
                      تم الدفع للتاجر مسبقاً
                    </span>
                    <span className="block text-xs text-slate-500 dark:text-slate-400">
                      المندوب يحصّل أجرة التوصيل فقط من الزبون
                    </span>
                  </div>

                  <span
                    aria-hidden="true"
                    className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
                      isPrepaidToMerchant ? 'bg-[#1D63D8]' : 'bg-slate-300 dark:bg-slate-700'
                    }`}
                  >
                    <span
                      className={`inline-block h-4.5 w-4.5 rounded-full bg-white shadow-xs transition-transform ${
                        isPrepaidToMerchant ? '-translate-x-5.5' : '-translate-x-1'
                      }`}
                    />
                  </span>
                </button>
              </div>

              {/* Short Notes */}
              <div className="pt-3.5 border-t border-slate-100 dark:border-slate-800/80 space-y-1.5">
                <label
                  htmlFor="ext-notes"
                  className="block text-xs font-bold text-slate-600 dark:text-slate-300"
                >
                  ملاحظات مختصرة للمندوب (اختياري)
                </label>
                <textarea
                  id="ext-notes"
                  data-testid="ext-notes"
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="مثال: الاتصال قبل الوصول، الطلب قابل للكسر..."
                  className="w-full p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-900 text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:bg-white dark:focus:bg-slate-900 focus:border-[#1D63D8] dark:focus:border-[#60A5FA] focus:ring-2 focus:ring-[#1D63D8]/15 focus:outline-none text-sm resize-none transition-colors"
                />
              </div>
            </section>

            {/* Streamlined 3-Row Order Summary */}
            <section
              data-testid="ext-delivery-summary-card"
              aria-label="ملخص الطلب"
              className="rounded-2xl bg-white dark:bg-[#11192C] border border-slate-200/80 dark:border-slate-800 p-4 sm:p-5 space-y-2.5"
            >
              <div className="flex items-center justify-between gap-2 text-xs sm:text-sm">
                <span className="text-slate-500 dark:text-slate-400 font-semibold">
                  المسافة المحسوبة
                </span>
                <strong
                  data-testid="ext-summary-distance"
                  className="font-mono-num tabular-nums font-bold text-slate-800 dark:text-slate-200"
                >
                  {formattedDistanceLabel}
                </strong>
              </div>

              <div className="flex items-center justify-between gap-2 text-xs sm:text-sm">
                <span className="text-slate-500 dark:text-slate-400 font-semibold">
                  أجرة التوصيل
                </span>
                <strong
                  data-testid="ext-summary-delivery-fee"
                  className="font-mono-num tabular-nums font-bold text-slate-800 dark:text-slate-200"
                >
                  {formatIQD(preview.deliveryFee)}
                </strong>
              </div>

              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                <span className="text-sm font-extrabold text-slate-900 dark:text-white">
                  إجمالي المطلوب تحصيله من الزبون
                </span>
                <strong
                  data-testid="ext-summary-total-collect"
                  className="text-base font-mono-num tabular-nums font-extrabold text-[#1D63D8] dark:text-[#60A5FA]"
                >
                  {formatIQD(preview.totalToCollect)}
                </strong>
              </div>
            </section>
          </div>
        </div>

        {/* Sticky Bottom CTA Bar */}
        <footer className="shrink-0 bg-white dark:bg-[#11192C] border-t border-slate-200/90 dark:border-slate-800">
          {formError && (
            <div className="max-w-xl mx-auto px-4 sm:px-6 pt-3">
              <p
                role="alert"
                data-testid="external-delivery-error"
                className="text-xs font-bold text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 rounded-xl px-3.5 py-2.5"
              >
                {formError}
              </p>
            </div>
          )}

          <div className="max-w-xl mx-auto px-4 sm:px-6 pt-3 pb-[max(0.875rem,env(safe-area-inset-bottom))] flex items-center gap-2.5">
            <button
              type="submit"
              data-testid="submit-external-delivery-btn"
              disabled={isSubmitting || preview.outOfRange}
              className="flex-1 h-12 rounded-xl bg-gradient-to-r from-[#2B7AE4] to-[#083B9C] hover:brightness-110 active:scale-[0.99] disabled:opacity-60 disabled:cursor-not-allowed text-white font-extrabold text-sm cursor-pointer shadow-xs inline-flex items-center justify-center gap-2 transition-all whitespace-nowrap"
            >
              <Send className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>
                {isSubmitting ? 'جاري الإرسال للمندوب...' : 'إرسال للمندوب الآن'}
              </span>
            </button>

            <button
              type="button"
              disabled={isSubmitting}
              onClick={onClose}
              className="h-12 px-5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 disabled:opacity-50 disabled:cursor-not-allowed text-slate-700 dark:text-slate-200 font-bold text-sm cursor-pointer shrink-0 transition-colors whitespace-nowrap"
            >
              إلغاء
            </button>
          </div>
        </footer>
      </form>
    </div>
  );

  if (typeof document === 'undefined') {
    return modalNode;
  }

  return createPortal(modalNode, document.body);
}
