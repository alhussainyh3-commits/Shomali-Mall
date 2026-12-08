import { useState } from 'react';
import {
  Bike,
  CheckCircle2,
  ClipboardList,
  ExternalLink,
  FileText,
  Map as MapIcon,
  MapPin,
  Navigation,
  Phone,
  Store,
  X,
  XCircle,
} from 'lucide-react';
import type { GeoCoordinates, Order, OrderTrackingStep } from '../types/marketplace';
import {
  EXTERNAL_DELIVERY_BADGE_LABEL,
  getExternalOrderNotes,
  isExternalDeliveryOrder,
} from '../utils/externalDelivery';
import { formatIQD } from '../utils/marketplace';
import { isCourierAllowedToViewCustomerPhone } from '../utils/privacyPolicy';
import { COURIER_CANCEL_REASONS } from '../utils/orderCancellation';
import {
  COURIER_ACTIVE_STEPS,
  buildCustomerTelHref,
  formatCourierDisplayAddress,
  getCourierActiveOrderFlowState,
} from '../utils/courierDashboard';
import { resolveCourierActiveNavigationTarget } from '../utils/tracking';
import { FullScreenModal } from './FullScreenModal';

interface CourierActiveOrderCardProps {
  order: Order;
  courierId: string;
  storeAddress?: string;
  storeCoords?: GeoCoordinates;
  courierCoords?: GeoCoordinates;
  hasConfirmedArrivalAtStore: boolean;
  onFocusOrderMap?: (orderId: string) => void;
  onAdvanceStep: (
    orderId: string,
    nextStep: Extract<OrderTrackingStep, 'at_store' | 'on_the_way' | 'delivered'>
  ) => void;
  onCancelOrder?: (
    orderId: string,
    reason: string
  ) => { ok: boolean; error?: string } | void;
}

export function CourierActiveOrderCard({
  order,
  courierId,
  storeAddress,
  storeCoords,
  courierCoords,
  hasConfirmedArrivalAtStore,
  onFocusOrderMap,
  onAdvanceStep,
  onCancelOrder,
}: CourierActiveOrderCardProps) {
  const isExternal = isExternalDeliveryOrder(order);
  const externalNotes = getExternalOrderNotes(order);
  const [showCancelModal, setShowCancelModal] = useState(false);
  const [cancelReason, setCancelReason] = useState<string>(COURIER_CANCEL_REASONS[0]);
  const [cancelError, setCancelError] = useState('');
  const flow = getCourierActiveOrderFlowState(
    order.status,
    hasConfirmedArrivalAtStore,
    order.courierShare
  );
  const cleanAddress = formatCourierDisplayAddress(order.customerAddress);
  const canViewPhone = isCourierAllowedToViewCustomerPhone(order, courierId);
  const telHref = canViewPhone ? buildCustomerTelHref(order.customerPhone) : '';
  const navTarget = resolveCourierActiveNavigationTarget({
    status: order.status,
    merchantId: order.merchantId,
    storeCoords,
    customerAddress: order.customerAddress,
    customerCoords: order.customerCoords,
    courierId,
    courierCoords,
  });

  const ctaColorClass =
    flow.ctaTone === 'emerald'
      ? 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-emerald-600/20'
      : flow.ctaTone === 'indigo'
        ? 'bg-gradient-to-r from-[#1D63D8] to-[#083B9C] hover:brightness-110 text-white shadow-blue-600/20'
        : 'bg-gradient-to-r from-[#2B7AE4] to-[#1D63D8] hover:brightness-110 text-white shadow-blue-600/20';

  return (
    <article
      data-testid={`courier-active-order-card-${order.id}`}
      className="bg-white dark:bg-[#11192C] rounded-2xl border-2 border-[#1D63D8] dark:border-[#3A84E3] p-4 sm:p-5 space-y-4 shadow-sm"
    >
      {/* Top Row: Order Meta + Collection Summary */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <span className="font-mono-num font-extrabold text-[#1D63D8] dark:text-[#60A5FA]">
              {order.id}
            </span>
            {isExternal && (
              <span
                data-testid={`courier-external-badge-${order.id}`}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-100 dark:bg-amber-950/80 border border-amber-300/90 dark:border-amber-700 text-amber-900 dark:text-amber-300 text-[11px] font-extrabold"
              >
                <Bike className="w-3 h-3 shrink-0" aria-hidden="true" />
                <span>{EXTERNAL_DELIVERY_BADGE_LABEL}</span>
              </span>
            )}
            <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">·</span>
            <span className="font-bold text-slate-700 dark:text-slate-200">
              من {order.merchantName}
            </span>
            {order.orderType === 'prescription' && (
              <span
                data-testid={`courier-prescription-badge-${order.id}`}
                className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-extrabold"
              >
                <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">·</span>
                <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                <span>وصفة طبية مجهزة</span>
              </span>
            )}
            {order.orderType === 'grocery_list' && (
              <span
                data-testid={`courier-grocery-list-badge-${order.id}`}
                className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-extrabold"
              >
                <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">·</span>
                <ClipboardList className="w-3.5 h-3.5" aria-hidden="true" />
                <span>قائمة مسواك مجهزة</span>
              </span>
            )}
            {order.orderType === 'market_list' && (
              <span
                data-testid={`courier-market-list-badge-${order.id}`}
                className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-extrabold"
              >
                <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">·</span>
                <ClipboardList className="w-3.5 h-3.5" aria-hidden="true" />
                <span>قائمة مشتريات مجهزة</span>
              </span>
            )}
          </div>
          {storeAddress && (
            <p className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1">
              <Store className="w-3 h-3 text-[#C99535] shrink-0" aria-hidden="true" />
              <span className="truncate">موقع المتجر: {storeAddress}</span>
            </p>
          )}
        </div>

        <div className="text-left font-mono-num tabular-nums shrink-0">
          <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 block">
            المطلوب تحصيله
          </span>
          <strong className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white">
            {formatIQD(order.total)}
          </strong>
          {isExternal && order.isPrepaidToMerchant && (
            <span className="block text-[10px] font-bold text-emerald-700 dark:text-emerald-400 font-sans">
              أجرة التوصيل فقط (مدفوع للتاجر)
            </span>
          )}
        </div>
      </div>

      {/* Customer Info + Direct Call Action */}
      <div className="rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200/80 dark:border-slate-800 p-3.5 flex items-center justify-between gap-2.5">
        <div className="min-w-0 space-y-1 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <h4 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white">
              {order.customerName}
            </h4>
            {canViewPhone && order.customerPhone && (
              <span
                dir="ltr"
                className="text-xs font-mono-num font-bold text-slate-600 dark:text-slate-300"
              >
                {order.customerPhone}
              </span>
            )}
          </div>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 flex items-center gap-1.5 min-w-0">
            <MapPin className="w-3.5 h-3.5 text-[#1D63D8] dark:text-[#60A5FA] shrink-0" aria-hidden="true" />
            <span className="truncate">{cleanAddress}</span>
          </p>
        </div>

        {canViewPhone && telHref && (
          <a
            href={telHref}
            data-testid={`courier-call-customer-${order.id}`}
            aria-label={`اتصال مباشر بالزبون ${order.customerName}`}
            className="min-h-[42px] h-10.5 px-3 sm:px-3.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 active:scale-[0.98] dark:bg-emerald-950/60 dark:hover:bg-emerald-900/70 border border-emerald-300/80 dark:border-emerald-700/80 text-emerald-800 dark:text-emerald-300 font-extrabold text-xs inline-flex items-center justify-center gap-1.5 transition-all whitespace-nowrap shrink-0"
          >
            <Phone className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>اتصال مباشر</span>
          </a>
        )}
      </div>

      {/* Turn-by-Turn Navigation Actions: Waze Voice Navigation + Open Map */}
      <div
        data-testid={`courier-navigation-actions-${order.id}`}
        className="rounded-xl bg-sky-50/70 dark:bg-sky-950/25 border border-sky-200/80 dark:border-sky-800/60 p-3 space-y-2.5"
      >
        <div className="flex items-center justify-between gap-2 text-xs">
          <span className="inline-flex items-center gap-1.5 font-extrabold text-slate-800 dark:text-slate-100 min-w-0">
            {navTarget.phase === 'to_store' ? (
              <Store className="w-3.5 h-3.5 text-[#C99535] dark:text-[#F5D076] shrink-0" aria-hidden="true" />
            ) : (
              <MapPin className="w-3.5 h-3.5 text-[#1D63D8] dark:text-[#60A5FA] shrink-0" aria-hidden="true" />
            )}
            <span className="truncate">
              {navTarget.phase === 'to_store'
                ? `وجهة الملاحة: المتجر (${order.merchantName})`
                : `وجهة الملاحة: الزبون (${cleanAddress})`}
            </span>
          </span>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <a
            href={navTarget.wazeUrl}
            target="_blank"
            rel="noopener noreferrer"
            data-testid={`courier-waze-nav-btn-${order.id}`}
            data-nav-phase={navTarget.phase}
            aria-label={`التوجيه عبر Waze نحو ${navTarget.targetLabel}`}
            className="min-h-[44px] h-11 px-3 rounded-xl bg-[#33CCFF] hover:bg-[#19C2FA] active:scale-[0.98] border border-[#0EB2EA] text-slate-950 font-extrabold text-xs sm:text-[13px] inline-flex items-center justify-center gap-1.5 shadow-xs transition-all whitespace-nowrap"
          >
            <Navigation className="w-4 h-4 fill-slate-950/15 shrink-0" aria-hidden="true" />
            <span>التوجيه عبر Waze</span>
            <ExternalLink className="w-3 h-3 opacity-75 shrink-0" aria-hidden="true" />
          </a>

          {onFocusOrderMap ? (
            <button
              type="button"
              data-testid={`courier-open-map-btn-${order.id}`}
              onClick={() => onFocusOrderMap(order.id)}
              className="min-h-[44px] h-11 px-3 rounded-xl bg-white hover:bg-blue-50 active:scale-[0.98] dark:bg-slate-900 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[#083B9C] dark:text-[#60A5FA] font-extrabold text-xs sm:text-[13px] inline-flex items-center justify-center gap-1.5 shadow-2xs cursor-pointer transition-all whitespace-nowrap"
            >
              <MapIcon className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>فتح الخريطة</span>
            </button>
          ) : (
            <a
              href={navTarget.osmMapUrl}
              target="_blank"
              rel="noopener noreferrer"
              data-testid={`courier-open-map-btn-${order.id}`}
              className="min-h-[44px] h-11 px-3 rounded-xl bg-white hover:bg-blue-50 active:scale-[0.98] dark:bg-slate-900 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[#083B9C] dark:text-[#60A5FA] font-extrabold text-xs sm:text-[13px] inline-flex items-center justify-center gap-1.5 shadow-2xs transition-all whitespace-nowrap"
            >
              <MapIcon className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>فتح الخريطة</span>
            </a>
          )}
        </div>
      </div>

      {/* Optional Written List / Notes */}
      {((order.orderType === 'grocery_list' || order.orderType === 'market_list') &&
        order.groceryListText) ||
      ((order.orderType === 'prescription' ||
        order.orderType === 'grocery_list' ||
        order.orderType === 'market_list') &&
        order.prescriptionNotes) ||
      (isExternal && externalNotes) ? (
        <div className="space-y-1 text-xs text-slate-600 dark:text-slate-300">
          {(order.orderType === 'grocery_list' || order.orderType === 'market_list') &&
            order.groceryListText && (
              <p className="line-clamp-2 whitespace-pre-line">
                <strong className="text-slate-800 dark:text-slate-100">
                  {order.orderType === 'market_list' ? 'قائمة المشتريات:' : 'قائمة المسواك:'}
                </strong>{' '}
                {order.groceryListText}
              </p>
            )}
          {(order.orderType === 'prescription' ||
            order.orderType === 'grocery_list' ||
            order.orderType === 'market_list') &&
            order.prescriptionNotes && (
              <p className="text-emerald-700 dark:text-emerald-300 font-medium">
                ملاحظات: {order.prescriptionNotes}
              </p>
            )}
          {isExternal && externalNotes && (
            <p className="text-amber-800 dark:text-amber-300 font-semibold">
              ملاحظات الطلب الخارجي: {externalNotes}
            </p>
          )}
        </div>
      ) : null}

      {/* Quiet Cash Split Note */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono-num text-slate-500 dark:text-slate-400">
        <span>
          أجرتك (80%): <strong className="text-[#1D63D8] dark:text-[#60A5FA]">+{formatIQD(order.courierShare)}</strong>
          {typeof order.distanceKm === 'number' && order.distanceKm > 0 ? (
            <span className="text-slate-400 mr-1.5">· {order.distanceKm} كم</span>
          ) : null}
        </span>
        <span>
          الباقي للإدارة: <strong className="text-emerald-700 dark:text-emerald-400">{formatIQD(Math.max(0, order.total - order.courierShare))}</strong>
        </span>
      </div>

      {/* Mini Stepper + Single Dynamic Step-by-Step Primary Action Button */}
      <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-3">
        <div className="space-y-2" data-testid={`courier-active-stepper-${order.id}`}>
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-extrabold text-slate-700 dark:text-slate-200">
              {flow.stageBadge}
            </span>
          </div>

          <ol className="grid grid-cols-3 gap-2" aria-label="مراحل تنفيذ التوصيل">
            {COURIER_ACTIVE_STEPS.map((step, index) => {
              const isCompleted = index < flow.activeStepIndex;
              const isCurrent = index === flow.activeStepIndex;
              return (
                <li key={step.id} className="space-y-1.5">
                  <div
                    className={`h-1.5 rounded-full transition-colors ${
                      isCompleted
                        ? 'bg-emerald-500'
                        : isCurrent
                          ? 'bg-[#1D63D8]'
                          : 'bg-slate-200 dark:bg-slate-700'
                    }`}
                  />
                  <span
                    className={`block text-[11px] font-bold truncate ${
                      isCurrent
                        ? 'text-[#1D63D8] dark:text-[#60A5FA] font-extrabold'
                        : isCompleted
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-slate-400 dark:text-slate-500'
                    }`}
                  >
                    {step.label}
                  </span>
                </li>
              );
            })}
          </ol>
        </div>

        <button
          type="button"
          data-testid={`courier-primary-step-btn-${order.id}`}
          onClick={() => onAdvanceStep(order.id, flow.nextStepAction)}
          className={`w-full min-h-[48px] h-12 px-4 rounded-xl font-extrabold text-sm flex items-center justify-center gap-2 shadow-sm active:scale-[0.99] cursor-pointer transition-all ${ctaColorClass}`}
        >
          {flow.nextStepAction === 'at_store' ? (
            <Store className="w-4 h-4 shrink-0" aria-hidden="true" />
          ) : flow.nextStepAction === 'on_the_way' ? (
            <Bike className="w-4 h-4 shrink-0" aria-hidden="true" />
          ) : (
            <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
          )}
          <span className="whitespace-nowrap">{flow.ctaLabel}</span>
        </button>

        <p className="text-[11px] text-center text-slate-500 dark:text-slate-400 font-medium">
          {flow.ctaHelper}
        </p>

        {onCancelOrder && (
          <div className="pt-1 flex justify-end">
            <button
              type="button"
              data-testid={`courier-cancel-order-btn-${order.id}`}
              onClick={() => {
                setCancelReason(COURIER_CANCEL_REASONS[0]);
                setCancelError('');
                setShowCancelModal(true);
              }}
              className="h-9 px-3 rounded-xl border border-red-200 dark:border-red-900/70 bg-red-50/70 hover:bg-red-100 dark:bg-red-950/35 dark:hover:bg-red-950/60 text-red-600 dark:text-red-400 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <XCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>إلغاء الطلب</span>
            </button>
          </div>
        )}
      </div>

      {showCancelModal && onCancelOrder && (
        <FullScreenModal
          onClose={() => setShowCancelModal(false)}
          ariaLabel="إلغاء الطلب من قِبل المندوب"
          testId={`courier-cancel-modal-${order.id}`}
          maxWidthClass="sm:max-w-md"
        >
          {({ requestClose }) => (
            <>
              <div className="sticky top-0 z-20 px-4 py-3.5 sm:px-5 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-[#11192C] flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 min-w-0">
                  <XCircle className="w-5 h-5 text-red-600 dark:text-red-400 shrink-0" aria-hidden="true" />
                  <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white truncate">
                    إلغاء الطلب {order.id}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={requestClose}
                  aria-label="إغلاق نافذة الإلغاء"
                  className="w-9 h-9 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const trimmed = cancelReason.trim();
                  if (trimmed.length < 3) {
                    setCancelError('يرجى تحديد سبب واضح لإلغاء الطلب');
                    return;
                  }
                  const res = onCancelOrder(order.id, trimmed);
                  if (res && !res.ok) {
                    setCancelError(res.error ?? 'تعذر إلغاء الطلب');
                    return;
                  }
                  setShowCancelModal(false);
                }}
                className="p-4 sm:p-5 space-y-4 overflow-y-auto"
              >
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  اختر سبب إلغاء الطلب لتوثيقه في سجل الإدارة وإشعار المتجر والزبون:
                </p>

                <div className="flex flex-wrap gap-2">
                  {COURIER_CANCEL_REASONS.map((preset) => {
                    const selected = cancelReason === preset;
                    return (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => {
                          setCancelReason(preset);
                          setCancelError('');
                        }}
                        className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer border transition-colors ${
                          selected
                            ? 'bg-red-600 text-white border-red-600'
                            : 'bg-slate-50 dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-red-300'
                        }`}
                      >
                        {preset}
                      </button>
                    );
                  })}
                </div>

                <div>
                  <label
                    htmlFor={`courier-cancel-reason-${order.id}`}
                    className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5"
                  >
                    سبب الإلغاء
                  </label>
                  <textarea
                    id={`courier-cancel-reason-${order.id}`}
                    rows={2}
                    value={cancelReason}
                    onChange={(e) => {
                      setCancelReason(e.target.value);
                      setCancelError('');
                    }}
                    className="w-full p-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-xs sm:text-sm focus:outline-none focus:border-red-500 resize-none"
                  />
                </div>

                {cancelError && (
                  <p role="alert" className="text-xs font-bold text-red-600 dark:text-red-400">
                    {cancelError}
                  </p>
                )}

                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="submit"
                    data-testid={`courier-confirm-cancel-btn-${order.id}`}
                    className="flex-1 h-11 rounded-xl bg-red-600 hover:bg-red-700 text-white font-extrabold text-xs sm:text-sm cursor-pointer"
                  >
                    تأكيد إلغاء الطلب
                  </button>
                  <button
                    type="button"
                    onClick={requestClose}
                    className="h-11 px-4 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold text-xs sm:text-sm cursor-pointer"
                  >
                    تراجع
                  </button>
                </div>
              </form>
            </>
          )}
        </FullScreenModal>
      )}
    </article>
  );
}
