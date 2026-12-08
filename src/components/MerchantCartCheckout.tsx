import { useState } from 'react';
import {
  ArrowRight,
  Banknote,
  CheckCircle2,
  Lock,
  MapPin,
  Minus,
  Plus,
  ShoppingCart,
  Store,
  Trash2,
} from 'lucide-react';
import type {
  AdminSettings,
  CartItem,
  Courier,
  GeoCoordinates,
  Merchant,
  PaymentMethod,
} from '../types/marketplace';
import { canPlaceOrder, formatIQD } from '../utils/marketplace';
import {
  MAX_DELIVERY_RANGE_KM,
  evaluateOrderDeliveryQuote,
} from '../utils/deliveryPricing';
import { resolveStoreGpsTuple } from '../utils/tracking';
import type { ResolvedLocationResult } from '../utils/geolocation';
import { ResilientImage } from './ResilientImage';
import { ShomaliLocationPickerMap } from './ShomaliLocationPickerMap';

interface MerchantCartCheckoutProps {
  cart: CartItem[];
  merchants: Merchant[];
  currentMerchant?: Merchant;
  currentCourier?: Courier;
  settings: AdminSettings;
  initialError?: string;
  onUpdateCartQty: (id: string, delta: number) => void;
  onRemoveFromCart: (id: string) => void;
  onClearCart: () => void;
  onBackToMarket: () => void;
  onPlaceOrder: (payload: {
    customerName: string;
    customerPhone: string;
    customerAddress: string;
    customerCoords?: GeoCoordinates;
    roadDistanceKmOverride?: number;
    buyerMerchantId?: string;
    buyerCourierId?: string;
    paymentMethod: PaymentMethod;
  }) => { ok: boolean; error?: string; orderId?: string };
  onOrderSuccess: (orderId: string) => void;
}

export function MerchantCartCheckout({
  cart,
  merchants,
  currentMerchant,
  currentCourier,
  settings,
  initialError = '',
  onUpdateCartQty,
  onRemoveFromCart,
  onClearCart,
  onBackToMarket,
  onPlaceOrder,
  onOrderSuccess,
}: MerchantCartCheckoutProps) {
  const [recipientName, setRecipientName] = useState(() =>
    currentCourier
      ? currentCourier.name
      : currentMerchant
        ? `${currentMerchant.ownerName} (${currentMerchant.storeName})`
        : ''
  );
  const [recipientPhone, setRecipientPhone] = useState(
    () => currentCourier?.phone ?? currentMerchant?.phone ?? ''
  );
  const [recipientAddress, setRecipientAddress] = useState(() =>
    currentCourier
      ? currentCourier.residenceAddress ?? currentCourier.zone ?? ''
      : currentMerchant?.address ?? ''
  );
  const [recipientCoords, setRecipientCoords] = useState<GeoCoordinates | undefined>(
    () => currentCourier?.currentCoords ?? currentMerchant?.coords
  );

  const [osrmDistanceKm, setOsrmDistanceKm] = useState<number | null>(null);
  const [checkoutError, setCheckoutError] = useState(initialError);

  const cartCount = cart.reduce((sum, item) => sum + item.quantity, 0);
  const cartSubtotal = cart.reduce((sum, item) => sum + item.price * item.quantity, 0);
  const cartOrderCheck = canPlaceOrder(cart, merchants, new Date(), currentMerchant?.id);
  const targetStore = cart.length > 0 ? merchants.find((m) => m.id === cart[0].merchantId) : null;
  const targetStoreTuple = targetStore
    ? resolveStoreGpsTuple(targetStore.coords, targetStore.id)
    : null;
  const deliveryQuote =
    cart.length > 0
      ? evaluateOrderDeliveryQuote({
          merchant: targetStore,
          customerCoords: recipientCoords,
          customerAddress: recipientAddress,
          settings,
          roadDistanceKmOverride: osrmDistanceKm,
        })
      : null;
  const isDeliveryOutOfRange = Boolean(deliveryQuote && !deliveryQuote.ok);
  const totals = {
    subtotal: cartSubtotal,
    deliveryFee: deliveryQuote && deliveryQuote.ok ? deliveryQuote.deliveryFee : 0,
    total: cartSubtotal + (deliveryQuote && deliveryQuote.ok ? deliveryQuote.deliveryFee : 0),
  };

  const handleLocated = (result: ResolvedLocationResult) => {
    setRecipientAddress(result.formattedAddress);
    setRecipientCoords(result.coords);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setCheckoutError('');

    if (!recipientName.trim() || !recipientPhone.trim() || !recipientAddress.trim()) {
      setCheckoutError('يرجى إدخال اسم المستلم ورقم الهاتف وعنوان التوصيل');
      return;
    }

    const validation = canPlaceOrder(cart, merchants, new Date(), currentMerchant?.id);
    if (!validation.ok) {
      setCheckoutError(validation.reason ?? 'تعذر إرسال الطلب حالياً');
      return;
    }
    if (deliveryQuote && !deliveryQuote.ok) {
      setCheckoutError(deliveryQuote.error ?? 'عذرًا، موقعك خارج نطاق التوصيل الحالي');
      return;
    }

    const res = onPlaceOrder({
      customerName: recipientName.trim(),
      customerPhone: recipientPhone.trim(),
      customerAddress: recipientAddress.trim(),
      customerCoords: recipientCoords,
      roadDistanceKmOverride: osrmDistanceKm ?? undefined,
      buyerMerchantId: currentMerchant?.id,
      buyerCourierId: currentCourier?.id,
      paymentMethod: 'cash',
    });

    if (!res.ok || !res.orderId) {
      setCheckoutError(res.error ?? 'تعذر إتمام الطلب، حاول مرة أخرى');
      return;
    }

    onOrderSuccess(res.orderId);
  };

  return (
    <section
      aria-labelledby="merchant-cart-heading"
      className="bg-white dark:bg-[#11192C] rounded-3xl border border-slate-200 dark:border-slate-800 shadow-xs p-5 sm:p-6 space-y-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-4">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={onBackToMarket}
            className="h-9 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 font-bold text-xs flex items-center gap-1.5 cursor-pointer"
          >
            <ArrowRight className="w-4 h-4 text-[#1D63D8] dark:text-[#60A5FA]" aria-hidden="true" />
            <span>الرجوع للسوق</span>
          </button>
          <div>
            <h2
              id="merchant-cart-heading"
              className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white"
            >
              {currentCourier ? 'سلة مشتريات المندوب والدفع' : 'سلة مشتريات التاجر والدفع'}
            </h2>
            {targetStore && (
              <p className="text-xs font-bold text-[#1D63D8] dark:text-[#60A5FA] flex items-center gap-1">
                <Store className="w-3.5 h-3.5" aria-hidden="true" />
                <span>الطلب من متجر: {targetStore.storeName}</span>
              </p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-xs sm:text-sm font-bold text-[#1D63D8] dark:text-[#60A5FA]">
            {cartCount} منتجات
          </span>
          {cart.length > 0 && (
            <button
              type="button"
              onClick={onClearCart}
              className="h-8 px-2.5 rounded-lg bg-red-50 hover:bg-red-100 dark:bg-red-950/40 dark:hover:bg-red-900/50 text-red-600 dark:text-red-400 text-xs font-bold cursor-pointer"
            >
              إفراغ السلة
            </button>
          )}
        </div>
      </div>

      {cart.length === 0 ? (
        <div className="py-10 text-center space-y-4">
          <ShoppingCart className="w-12 h-12 text-slate-300 dark:text-slate-600 mx-auto" aria-hidden="true" />
          <p className="text-slate-600 dark:text-slate-300 font-bold">
            سلة المشتريات فارغة حالياً
          </p>
          <button
            type="button"
            onClick={onBackToMarket}
            className="px-6 py-3 rounded-xl bg-gradient-to-r from-[#2B7AE4] to-[#083B9C] hover:brightness-110 text-white font-extrabold text-sm cursor-pointer"
          >
            استكشاف المتاجر والمنتجات
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Cart Items */}
          <div className="lg:col-span-7 space-y-3">
            {cart.map((item) => (
              <div
                key={item.id}
                className="flex items-start gap-3.5 p-3.5 rounded-2xl border border-slate-200/90 dark:border-slate-700/80 bg-slate-50/80 dark:bg-slate-900/70"
              >
                <ResilientImage
                  src={item.image}
                  alt={item.name}
                  className="w-20 h-20 rounded-xl object-cover border border-slate-200/80 dark:border-slate-700 shrink-0"
                />

                <div className="flex-1 min-w-0 flex flex-col justify-between gap-2.5">
                  <div className="space-y-1 text-right">
                    <h3 className="font-bold text-sm text-slate-900 dark:text-white leading-snug break-words">
                      {item.name}
                    </h3>
                    <p className="text-sm font-extrabold text-[#1D63D8] dark:text-[#60A5FA] tabular-nums">
                      {formatIQD(item.price)}
                    </p>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-0.5">
                    <div className="inline-flex items-center rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 p-0.5 shadow-2xs">
                      <button
                        type="button"
                        onClick={() => onUpdateCartQty(item.id, 1)}
                        aria-label={`زيادة كمية ${item.name}`}
                        className="w-8 h-8 rounded-lg hover:bg-blue-50 dark:hover:bg-slate-700 text-[#1D63D8] dark:text-[#60A5FA] flex items-center justify-center cursor-pointer transition-colors"
                      >
                        <Plus className="w-4 h-4" aria-hidden="true" />
                      </button>
                      <span className="min-w-[2rem] text-center text-sm font-extrabold text-slate-900 dark:text-white tabular-nums">
                        {item.quantity}
                      </span>
                      <button
                        type="button"
                        onClick={() => onUpdateCartQty(item.id, -1)}
                        aria-label={`إنقاص كمية ${item.name}`}
                        className="w-8 h-8 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 flex items-center justify-center cursor-pointer transition-colors"
                      >
                        <Minus className="w-4 h-4" aria-hidden="true" />
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => onRemoveFromCart(item.id)}
                      aria-label={`حذف ${item.name} من السلة`}
                      className="h-9 px-2.5 rounded-xl bg-red-50 hover:bg-red-100 dark:bg-red-950/40 dark:hover:bg-red-900/50 text-red-600 dark:text-red-400 inline-flex items-center justify-center gap-1 text-xs font-bold cursor-pointer transition-colors shrink-0"
                    >
                      <Trash2 className="w-4 h-4" aria-hidden="true" />
                      <span>حذف</span>
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* Checkout Form */}
          <form onSubmit={handleSubmit} className="lg:col-span-5 space-y-4">
            <div className="rounded-2xl border border-slate-200 dark:border-slate-700 p-4 space-y-3 bg-white dark:bg-slate-900/70">
              <h3 className="font-extrabold text-slate-900 dark:text-white text-base">
                {currentCourier
                  ? 'بيانات استلام الطلب (عنوانك في الشوملي)'
                  : 'بيانات استلام الطلب (متجرك في الشوملي)'}
              </h3>

              <div>
                <label
                  htmlFor="mchk-name"
                  className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1"
                >
                  {currentCourier ? 'اسم المستلم' : 'اسم المستلم / المتجر'}
                </label>
                <input
                  id="mchk-name"
                  type="text"
                  value={recipientName}
                  onChange={(e) => setRecipientName(e.target.value)}
                  className="w-full h-11 px-3 rounded-xl border border-slate-300 dark:border-slate-700 dark:bg-slate-900 dark:text-white focus:border-[#1D63D8] dark:focus:border-[#60A5FA] focus:outline-none text-sm"
                />
              </div>

              <div>
                <label
                  htmlFor="mchk-phone"
                  className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1"
                >
                  رقم الهاتف للتواصل
                </label>
                <input
                  id="mchk-phone"
                  type="tel"
                  value={recipientPhone}
                  onChange={(e) => setRecipientPhone(e.target.value)}
                  className="w-full h-11 px-3 rounded-xl border border-slate-300 dark:border-slate-700 dark:bg-slate-900 dark:text-white focus:border-[#1D63D8] dark:focus:border-[#60A5FA] focus:outline-none text-sm font-mono-num"
                />
              </div>

              <div className="space-y-2.5">
                <label
                  htmlFor="mchk-address"
                  className="block text-xs font-bold text-slate-600 dark:text-slate-300"
                >
                  المنطقة / الحي
                </label>
                <input
                  id="mchk-address"
                  data-testid="merchant-checkout-address-input"
                  type="text"
                  value={recipientAddress}
                  onChange={(e) => {
                    setRecipientAddress(e.target.value);
                    setRecipientCoords(undefined);
                    setOsrmDistanceKm(null);
                  }}
                  placeholder="اكتب اسم منطقتك أو قريتك (مثال: حي الحسين، طريق الحلة...)"
                  className="w-full h-11 px-3 rounded-xl border border-slate-300 dark:border-slate-700 focus:border-[#1D63D8] dark:focus:border-[#60A5FA] focus:outline-none text-sm bg-white dark:bg-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500"
                />

                <ShomaliLocationPickerMap
                  value={recipientCoords}
                  onChange={(_coords, resolved) => handleLocated(resolved)}
                  originCoords={targetStoreTuple}
                  originLabel={targetStore?.storeName ?? 'المتجر'}
                  pinLabel="موقع الاستلام"
                  gpsButtonLabel="تحديد موقعي (GPS)"
                  helperText="حدد موقع الاستلام على الخريطة أو عبر GPS لحساب المسافة الفعلية وأجرة التوصيل."
                  heightClass="h-48"
                  testIdPrefix="merchant-checkout-location"
                  onRouteCalculated={(route) =>
                    setOsrmDistanceKm(route ? route.distanceKm : null)
                  }
                />

                {recipientCoords && (
                  <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 text-xs font-extrabold">
                    <MapPin className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>تم تحديد موقعك على الخريطة ✓</span>
                  </div>
                )}
              </div>

              {/* Payment Method (Cash on Delivery Only) */}
              <div className="pt-2 space-y-2">
                <span className="block text-xs font-bold text-slate-600 dark:text-slate-300">
                  طريقة الدفع
                </span>
                <div className="rounded-xl border border-[#083B9C] bg-[#1D63D8] text-white px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs font-extrabold">
                  <span className="flex items-center gap-2">
                    <Banknote className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>الدفع عند الاستلام</span>
                  </span>
                  <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-200" aria-hidden="true" />
                </div>
              </div>
            </div>

            {/* Totals Breakdown */}
            <div
              data-testid="merchant-cart-checkout-summary"
              className="rounded-2xl border border-blue-200 dark:border-blue-800/80 bg-blue-50 dark:bg-blue-950/40 p-4 space-y-2 text-sm"
            >
              <div className="flex justify-between">
                <span className="text-slate-700 dark:text-slate-300">مجموع المنتجات</span>
                <strong className="font-mono-num text-slate-900 dark:text-white">{formatIQD(totals.subtotal)}</strong>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-700 dark:text-slate-300">
                  أجرة التوصيل
                  {deliveryQuote ? (
                    <span className="text-xs text-slate-500 dark:text-slate-400 mr-1 font-mono-num">
                      ({deliveryQuote.distanceKm} كم)
                    </span>
                  ) : null}
                </span>
                <strong className="font-mono-num text-slate-900 dark:text-white">
                  {isDeliveryOutOfRange ? 'خارج النطاق' : formatIQD(totals.deliveryFee)}
                </strong>
              </div>
              <div className="flex justify-between text-base font-extrabold text-[#083B9C] dark:text-[#60A5FA] pt-2 border-t border-blue-200 dark:border-blue-800/80">
                <span>المبلغ عند الاستلام</span>
                <strong className="font-mono-num">{formatIQD(totals.total)}</strong>
              </div>
            </div>

            {isDeliveryOutOfRange && deliveryQuote?.error && (
              <div
                role="alert"
                className="rounded-xl border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/40 p-3 flex items-start gap-2 text-xs font-bold text-red-700 dark:text-red-300"
              >
                <MapPin className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{deliveryQuote.error}</span>
              </div>
            )}

            {!cartOrderCheck.ok && (
              <div
                role="alert"
                className="rounded-xl border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/40 p-3 flex items-start gap-2 text-xs font-bold text-red-700 dark:text-red-300"
              >
                <Lock className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{cartOrderCheck.reason}</span>
              </div>
            )}

            {checkoutError && (
              <p role="alert" className="text-sm font-bold text-red-600 dark:text-red-400">
                {checkoutError}
              </p>
            )}

            <button
              type="submit"
              disabled={!cartOrderCheck.ok || isDeliveryOutOfRange}
              className={`w-full h-11 rounded-2xl font-extrabold text-sm shadow-sm ${
                cartOrderCheck.ok && !isDeliveryOutOfRange
                  ? 'bg-gradient-to-r from-[#2B7AE4] to-[#083B9C] hover:brightness-110 text-white cursor-pointer'
                  : 'bg-slate-200 dark:bg-slate-800 text-slate-500 dark:text-slate-400 cursor-not-allowed'
              }`}
            >
              {!cartOrderCheck.ok
                ? 'تعذر إرسال الطلب حالياً'
                : isDeliveryOutOfRange
                  ? 'موقعك خارج نطاق التوصيل الحالي'
                  : `تأكيد الطلب — الدفع عند الاستلام (${formatIQD(totals.total)})`}
            </button>
          </form>
        </div>
      )}
    </section>
  );
}
