import { useState } from 'react';
import {
  Lock,
  MapPin,
  Phone,
  Pill,
  Send,
  User,
  X,
} from 'lucide-react';
import type { GeoCoordinates, Merchant } from '../types/marketplace';
import { CourierDocumentCaptureCard } from './CourierDocumentCapture';
import { LocateMeButton } from './LocateMeButton';
import type { ResolvedLocationResult } from '../utils/geolocation';
import { useModalTransition } from '../hooks/useModalTransition';

export interface PrescriptionDraftPayload {
  merchantId: string;
  prescriptionImage: string;
  prescriptionNotes: string;
}

interface PrescriptionOrderModalProps {
  merchant: Merchant;
  deliveryFee: number;
  isAuthenticated: boolean;
  defaultName: string;
  defaultPhone: string;
  defaultAddress: string;
  defaultCoords?: GeoCoordinates;
  initialDraft?: PrescriptionDraftPayload | null;
  onClose: () => void;
  onRequireAuth: (draft: PrescriptionDraftPayload) => void;
  onSubmitPrescription: (payload: {
    merchantId: string;
    prescriptionImage: string;
    prescriptionNotes: string;
    customerName: string;
    customerPhone: string;
    customerAddress: string;
    customerCoords?: GeoCoordinates;
  }) => { ok: boolean; error?: string; orderId?: string };
}

export function PrescriptionOrderModal({
  merchant,
  deliveryFee: _deliveryFee,
  isAuthenticated,
  defaultName,
  defaultPhone,
  defaultAddress,
  defaultCoords,
  initialDraft,
  onClose,
  onRequireAuth,
  onSubmitPrescription,
}: PrescriptionOrderModalProps) {
  const { requestClose, backdropClass, sheetClass } = useModalTransition({ onClose });
  const [prescriptionImage, setPrescriptionImage] = useState(
    initialDraft?.merchantId === merchant.id ? initialDraft.prescriptionImage : ''
  );
  const [prescriptionNotes, setPrescriptionNotes] = useState(
    initialDraft?.merchantId === merchant.id ? initialDraft.prescriptionNotes : ''
  );
  const [customerName, setCustomerName] = useState(defaultName);
  const [customerPhone, setCustomerPhone] = useState(defaultPhone);
  const [customerAddress, setCustomerAddress] = useState(defaultAddress || '');
  const [customerCoords, setCustomerCoords] = useState<GeoCoordinates | undefined>(defaultCoords);
  const [error, setError] = useState('');

  const handleLocated = (loc: ResolvedLocationResult) => {
    setCustomerAddress(loc.nearestNeighborhood);
    setCustomerCoords(loc.coords);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!prescriptionImage.trim()) {
      setError('يرجى تصوير أو إرفاق صورة الوصفة الطبية أولاً');
      return;
    }

    if (!isAuthenticated) {
      onRequireAuth({
        merchantId: merchant.id,
        prescriptionImage,
        prescriptionNotes,
      });
      return;
    }

    const res = onSubmitPrescription({
      merchantId: merchant.id,
      prescriptionImage,
      prescriptionNotes,
      customerName,
      customerPhone,
      customerAddress,
      customerCoords,
    });
    if (!res.ok) {
      setError(res.error ?? 'تعذر إرسال الوصفة الطبية، يرجى التأكد من البيانات');
      return;
    }
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="prescription-modal-title"
      data-testid="prescription-order-modal"
      className={`fixed inset-0 z-[75] w-full h-[100dvh] bg-white dark:bg-[#11192C] sm:bg-slate-950/70 sm:backdrop-blur-xs flex items-stretch sm:items-center justify-center p-0 sm:p-4 ${backdropClass}`}
      onClick={(e) => {
        if (e.target === e.currentTarget) requestClose();
      }}
    >
      <div
        className={`bg-white dark:bg-[#11192C] border-0 sm:border sm:border-slate-200 sm:dark:border-slate-700 rounded-none sm:rounded-3xl w-full sm:max-w-lg h-[100dvh] sm:h-auto sm:max-h-[92vh] overflow-hidden shadow-none sm:shadow-2xl flex flex-col ${sheetClass}`}
      >
        {/* Sticky Header */}
        <div className="sticky top-0 z-20 shrink-0 bg-gradient-to-l from-[#2B7AE4] via-[#1D63D8] to-[#033DA0] text-white px-4 py-4 sm:p-5 flex items-start justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0 flex-1">
            <div className="w-11 h-11 rounded-2xl bg-white/15 border border-white/25 flex items-center justify-center shrink-0">
              <Pill className="w-5 h-5 text-[#F5D076]" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2
                id="prescription-modal-title"
                className="text-base font-extrabold leading-snug break-words"
              >
                ارسل الوصفة الطبية
              </h2>
              <p className="text-xs text-blue-100 leading-snug break-words">
                {merchant.storeName} · {merchant.address}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={requestClose}
            aria-label="إغلاق نافذة إرسال الوصفة الطبية"
            className="min-w-[44px] min-h-[44px] w-11 h-11 rounded-xl bg-white/15 hover:bg-white/25 flex items-center justify-center cursor-pointer shrink-0 transition-colors"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 min-h-0 flex flex-col">
          <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 sm:p-5 space-y-4">
          {/* Step 1: Prescription Image Capture / Upload */}
          <CourierDocumentCaptureCard
            id="prescription-image-input"
            label="صورة الوصفة الطبية (الروشتة) *"
            hint="التقط صورة واضحة للوصفة بالكاميرا أو ارفعها من الاستوديو"
            value={prescriptionImage}
            onChange={(val) => {
              setPrescriptionImage(val);
              if (error) setError('');
            }}
            testId="prescription-image-capture"
          />

          {/* Step 2: Optional Pharmacist Notes */}
          <div>
            <label
              htmlFor="prescription-notes-input"
              className="block text-xs font-extrabold text-slate-700 dark:text-slate-200 mb-1.5"
            >
              ملاحظات للصيدلي (اختياري)
            </label>
            <textarea
              id="prescription-notes-input"
              data-testid="prescription-notes-input"
              rows={2}
              value={prescriptionNotes}
              onChange={(e) => setPrescriptionNotes(e.target.value)}
              placeholder="مثال: يرجى توفير البديل المناسب إن لم يتوفر الدواء الأصلي، أو العمر..."
              className="w-full p-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-xs sm:text-sm focus:border-[#1D63D8] focus:outline-none"
            />
          </div>

          {/* Step 3: Delivery Details (or Auth Prompt for Guests) */}
          {!isAuthenticated ? (
            <div className="rounded-2xl border border-[#C99535]/50 bg-amber-50/70 dark:bg-amber-950/30 p-3.5 flex items-start gap-2.5 text-xs text-[#8A5E10] dark:text-[#F5D076]">
              <Lock className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>
                يمكنك إرفاق صورة الوصفة الآن، وعند الضغط على الزر أدناه سيُطلب منك تسجيل الدخول لإرسالها إلى{' '}
                <strong>{merchant.storeName}</strong>.
              </span>
            </div>
          ) : (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-extrabold text-slate-800 dark:text-slate-100">
                  بيانات التوصيل في الشوملي
                </h3>
                <LocateMeButton variant="compact" onLocated={handleLocated} />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="rx-customer-name"
                    className="flex items-center gap-1 shomali-subtext font-bold text-slate-600 dark:text-slate-300 mb-1"
                  >
                    <User className="w-3 h-3" aria-hidden="true" />
                    <span>الاسم</span>
                  </label>
                  <input
                    id="rx-customer-name"
                    data-testid="prescription-customer-name"
                    type="text"
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white text-xs sm:text-sm"
                  />
                </div>

                <div>
                  <label
                    htmlFor="rx-customer-phone"
                    className="flex items-center gap-1 shomali-subtext font-bold text-slate-600 dark:text-slate-300 mb-1"
                  >
                    <Phone className="w-3 h-3" aria-hidden="true" />
                    <span>رقم الهاتف</span>
                  </label>
                  <input
                    id="rx-customer-phone"
                    data-testid="prescription-customer-phone"
                    type="tel"
                    dir="ltr"
                    value={customerPhone}
                    onChange={(e) => setCustomerPhone(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white text-xs sm:text-sm font-mono-num text-left"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="rx-customer-address"
                  className="flex items-center gap-1 shomali-subtext font-bold text-slate-600 dark:text-slate-300 mb-1"
                >
                  <MapPin className="w-3 h-3" aria-hidden="true" />
                  <span>المنطقة / الحي</span>
                </label>
                <input
                  id="rx-customer-address"
                  data-testid="prescription-customer-address"
                  type="text"
                  value={customerAddress}
                  onChange={(e) => setCustomerAddress(e.target.value)}
                  placeholder="اكتب اسم منطقتك أو قريتك (مثال: حي الحسين، طريق الحلة...)"
                  className="w-full h-10 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 text-xs sm:text-sm"
                />
              </div>
            </div>
          )}

          {error && (
            <p
              role="alert"
              data-testid="prescription-form-error"
              className="text-xs font-bold text-red-600 dark:text-red-400"
            >
              {error}
            </p>
          )}
          </div>

          <div className="sticky bottom-0 z-20 shrink-0 px-4 pt-3.5 pb-[max(1rem,env(safe-area-inset-bottom))] sm:p-4 border-t border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#11192C]/95 backdrop-blur-md flex items-center gap-2.5">
            <button
              type="submit"
              data-testid="submit-prescription-btn"
              className="flex-1 h-12 px-4 rounded-2xl bg-gradient-to-r from-[#2B7AE4] to-[#083B9C] hover:brightness-110 text-white font-extrabold text-sm flex items-center justify-center gap-2 shadow-sm cursor-pointer"
            >
              <Send className="w-4 h-4" aria-hidden="true" />
              <span>
                {isAuthenticated
                  ? 'إرسال الوصفة الطبية للصيدلية'
                  : 'تسجيل الدخول وإرسال الوصفة الطبية'}
              </span>
            </button>
            <button
              type="button"
              onClick={requestClose}
              className="h-12 px-4 rounded-2xl border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-bold text-sm hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              إلغاء
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
