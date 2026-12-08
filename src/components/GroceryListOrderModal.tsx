import { useState } from 'react';
import {
  ClipboardList,
  Lock,
  MapPin,
  Phone,
  Send,
  ShoppingBasket,
  User,
  X,
} from 'lucide-react';
import type { GeoCoordinates, Merchant } from '../types/marketplace';
import { LocateMeButton } from './LocateMeButton';
import type { ResolvedLocationResult } from '../utils/geolocation';
import { useModalTransition } from '../hooks/useModalTransition';

export interface GroceryListDraftPayload {
  merchantId: string;
  groceryListText: string;
  notes: string;
}

interface GroceryListOrderModalProps {
  merchant: Merchant;
  deliveryFee: number;
  isAuthenticated: boolean;
  defaultName: string;
  defaultPhone: string;
  defaultAddress: string;
  defaultCoords?: GeoCoordinates;
  initialDraft?: GroceryListDraftPayload | null;
  onClose: () => void;
  onRequireAuth: (draft: GroceryListDraftPayload) => void;
  onSubmitGroceryList: (payload: {
    merchantId: string;
    groceryListText: string;
    notes: string;
    customerName: string;
    customerPhone: string;
    customerAddress: string;
    customerCoords?: GeoCoordinates;
  }) => { ok: boolean; error?: string; orderId?: string };
}

export function GroceryListOrderModal({
  merchant,
  isAuthenticated,
  defaultName,
  defaultPhone,
  defaultAddress,
  defaultCoords,
  initialDraft,
  onClose,
  onRequireAuth,
  onSubmitGroceryList,
}: GroceryListOrderModalProps) {
  const { requestClose, backdropClass, sheetClass } = useModalTransition({ onClose });
  const [groceryListText, setGroceryListText] = useState(
    initialDraft?.merchantId === merchant.id ? initialDraft.groceryListText : ''
  );
  const [notes, setNotes] = useState(
    initialDraft?.merchantId === merchant.id ? initialDraft.notes : ''
  );
  const [customerName, setCustomerName] = useState(defaultName);
  const [customerPhone, setCustomerPhone] = useState(defaultPhone);
  const [customerAddress, setCustomerAddress] = useState(defaultAddress || '');
  const [customerCoords, setCustomerCoords] = useState<GeoCoordinates | undefined>(defaultCoords);
  const [error, setError] = useState('');
  const isMarket = merchant.category === 'supermarket';

  const handleLocated = (loc: ResolvedLocationResult) => {
    setCustomerAddress(loc.nearestNeighborhood);
    setCustomerCoords(loc.coords);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (groceryListText.trim().length < 3) {
      setError(
        isMarket
          ? 'يرجى كتابة قائمة مشترياتك المطلوبة أولاً'
          : 'يرجى كتابة قائمة المسواك المطلوبة أولاً'
      );
      return;
    }

    if (!isAuthenticated) {
      onRequireAuth({
        merchantId: merchant.id,
        groceryListText,
        notes,
      });
      return;
    }

    const res = onSubmitGroceryList({
      merchantId: merchant.id,
      groceryListText,
      notes,
      customerName,
      customerPhone,
      customerAddress,
      customerCoords,
    });
    if (!res.ok) {
      setError(res.error ?? 'تعذر إرسال قائمة المسواك، يرجى التأكد من البيانات');
      return;
    }
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="grocery-list-modal-title"
      data-testid="grocery-list-order-modal"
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
              <ShoppingBasket className="w-5 h-5 text-[#F5D076]" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2
                id="grocery-list-modal-title"
                className="text-base font-extrabold leading-snug break-words"
              >
                {isMarket ? 'اكتب قائمة مشترياتك' : 'اكتب قائمة مسواكك'}
              </h2>
              <p className="text-xs text-blue-100 leading-snug break-words">
                {merchant.storeName} · {merchant.address}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={requestClose}
            aria-label={isMarket ? 'إغلاق نافذة قائمة المشتريات' : 'إغلاق نافذة قائمة المسواك'}
            className="min-w-[44px] min-h-[44px] w-11 h-11 rounded-xl bg-white/15 hover:bg-white/25 flex items-center justify-center cursor-pointer shrink-0 transition-colors"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 min-h-0 flex flex-col">
          <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 sm:p-5 space-y-4">
          {/* How Written List Order Works Banner */}
          <div className="rounded-2xl border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/80 dark:bg-emerald-950/30 px-3.5 py-2.5 text-xs font-bold text-emerald-900 dark:text-emerald-200 flex items-center gap-2">
            <ClipboardList className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />
            <p data-testid="grocery-list-banner-text">
              سيقوم البائع بتجهيزها وإضافة المبلغ
            </p>
          </div>

          {/* Step 1: Written List Textarea */}
          <div>
            <label
              htmlFor="grocery-list-textarea"
              className="block text-xs font-extrabold text-slate-700 dark:text-slate-200 mb-1.5"
            >
              {isMarket
                ? 'قائمة مشترياتك (الأصناف والكميات المطلوبة) *'
                : 'قائمة مسواكك (الأصناف والكميات المطلوبة) *'}
            </label>
            <textarea
              id="grocery-list-textarea"
              data-testid="grocery-list-textarea"
              rows={5}
              value={groceryListText}
              onChange={(e) => {
                setGroceryListText(e.target.value);
                if (error) setError('');
              }}
              placeholder={
                isMarket
                  ? 'مثال:\n2 بطل زيت طبخ\n5 كيلو تمن عنبر\n1 كارتون حليب\n2 علبة معجون طماطة\nمسحوق غسيل'
                  : 'مثال:\n2 كيلو طماطة\n1 كيلو خيار\n2 كيلو بتيته\n1 كيلو بصل أحمر\nباقة معدنوس وكرفس'
              }
              className="w-full p-3.5 rounded-2xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-xs sm:text-sm leading-relaxed focus:border-[#1D63D8] focus:outline-none"
            />
          </div>

          {/* Step 2: Optional Notes */}
          <div>
            <label
              htmlFor="grocery-list-notes-input"
              className="block text-xs font-extrabold text-slate-700 dark:text-slate-200 mb-1.5"
            >
              ملاحظات إضافية للبائع (اختياري)
            </label>
            <input
              id="grocery-list-notes-input"
              data-testid="grocery-list-notes-input"
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder={
                isMarket
                  ? 'مثال: تمن عنبر درجة أولى، أو تغليف المنظفات بكيس منفصل...'
                  : 'مثال: طماطة قوية للزلاطة، أو تغليف كل صنف بكيس...'
              }
              className="w-full h-10 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-xs sm:text-sm focus:border-[#1D63D8] focus:outline-none"
            />
          </div>

          {/* Step 3: Delivery Details (or Auth Prompt for Guests) */}
          {!isAuthenticated ? (
            <div className="rounded-2xl border border-[#C99535]/50 bg-amber-50/70 dark:bg-amber-950/30 p-3.5 flex items-start gap-2.5 text-xs text-[#8A5E10] dark:text-[#F5D076]">
              <Lock className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>
                {isMarket
                  ? 'يمكنك كتابة قائمة مشترياتك الآن، وعند الضغط على الزر أدناه سيُطلب منك تسجيل الدخول لإرسالها إلى '
                  : 'يمكنك كتابة قائمة مسواكك الآن، وعند الضغط على الزر أدناه سيُطلب منك تسجيل الدخول لإرسالها إلى '}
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
                    htmlFor="gl-customer-name"
                    className="flex items-center gap-1 shomali-subtext font-bold text-slate-600 dark:text-slate-300 mb-1"
                  >
                    <User className="w-3 h-3" aria-hidden="true" />
                    <span>الاسم</span>
                  </label>
                  <input
                    id="gl-customer-name"
                    data-testid="grocery-list-customer-name"
                    type="text"
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white text-xs sm:text-sm"
                  />
                </div>

                <div>
                  <label
                    htmlFor="gl-customer-phone"
                    className="flex items-center gap-1 shomali-subtext font-bold text-slate-600 dark:text-slate-300 mb-1"
                  >
                    <Phone className="w-3 h-3" aria-hidden="true" />
                    <span>رقم الهاتف</span>
                  </label>
                  <input
                    id="gl-customer-phone"
                    data-testid="grocery-list-customer-phone"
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
                  htmlFor="gl-customer-address"
                  className="flex items-center gap-1 shomali-subtext font-bold text-slate-600 dark:text-slate-300 mb-1"
                >
                  <MapPin className="w-3 h-3" aria-hidden="true" />
                  <span>المنطقة / الحي</span>
                </label>
                <input
                  id="gl-customer-address"
                  data-testid="grocery-list-customer-address"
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
              data-testid="grocery-list-form-error"
              className="text-xs font-bold text-red-600 dark:text-red-400"
            >
              {error}
            </p>
          )}
          </div>

          <div className="sticky bottom-0 z-20 shrink-0 px-4 pt-3.5 pb-[max(1rem,env(safe-area-inset-bottom))] sm:p-4 border-t border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#11192C]/95 backdrop-blur-md flex items-center gap-2.5">
            <button
              type="submit"
              data-testid="submit-grocery-list-btn"
              className="flex-1 h-12 px-4 rounded-2xl bg-gradient-to-r from-[#2B7AE4] to-[#083B9C] hover:brightness-110 text-white font-extrabold text-sm flex items-center justify-center gap-2 shadow-sm cursor-pointer"
            >
              <Send className="w-4 h-4" aria-hidden="true" />
              <span>
                {isAuthenticated
                  ? isMarket
                    ? 'إرسال قائمة المشتريات للمتجر'
                    : 'إرسال قائمة المسواك للمتجر'
                  : 'تسجيل الدخول وإرسال القائمة'}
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
