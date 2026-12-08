import { useEffect, useMemo, useState } from 'react';
import { FullScreenModal } from './FullScreenModal';
import {
  Phone,
  MapPin,
  Store,
  CheckCircle2,
  Bike,
  Clock,
  Star,
  ArrowRight,
  X,
  MessageSquareText,
  Radio,
  Navigation,
  BellRing,
  FileText,
  ClipboardList,
  ChevronDown,
  ChevronUp,
  Map as MapIcon,
  XCircle,
  Info,
  Loader2,
} from 'lucide-react';
import type {
  Courier,
  GeoCoordinates,
  Order,
  OrderTrackingStep,
  Product,
  ProductReview,
} from '../types/marketplace';
import { formatIQD } from '../utils/marketplace';
import {
  getPrescriptionApprovalStatus,
  isCustomQuoteOrder,
} from '../utils/prescriptionOrder';
import {
  findReviewForOrderProduct,
  resolveOrderItemProductId,
} from '../utils/productReviews';
import {
  buildCustomerLiveTrackingData,
  getTrackingEtaText,
  resolveAssignedCourierDisplay,
} from '../utils/tracking';
import {
  getBrowserPushPermissionStatus,
  requestBrowserPushPermission,
  type BrowserPushPermission,
} from '../utils/orderNotifications';
import { formatCleanCustomerAddress } from '../utils/customerAccount';
import {
  buildUnifiedRatingPlan,
  getTrackingStepperState,
  type ProductRatingDraft,
} from '../utils/orderJourney';
import {
  CUSTOMER_CANCEL_REASONS,
  CUSTOMER_CANCEL_WINDOW_MS,
  formatCancellationTime,
  getOrderCancellationState,
  isOrderInCancellableStage,
} from '../utils/orderCancellation';
import { ResilientImage } from './ResilientImage';
import { ShomaliLeafletMap, type OsrmRouteMetrics } from './ShomaliLeafletMap';

interface OrderTrackingViewProps {
  order: Order;
  courier: Courier | null;
  merchantCoords?: GeoCoordinates;
  products: Product[];
  productReviews: ProductReview[];
  onBack: () => void;
  onUpdateOrderStep?: (
    orderId: string,
    nextStep: Extract<OrderTrackingStep, 'at_store' | 'on_the_way' | 'delivered'>
  ) => void;
  onRateOrder: (orderId: string, merchantRating: number, courierRating: number) => void;
  onRateProduct: (payload: {
    orderId: string;
    productId: string;
    rating: number;
    comment: string;
  }) => { ok: boolean; error?: string };
  onApprovePrescriptionQuote?: (orderId: string) => { ok: boolean; error?: string };
  onRejectPrescriptionQuote?: (orderId: string) => { ok: boolean; error?: string };
  onCancelOrder?: (orderId: string, reason?: string) => { ok: boolean; error?: string };
}

export function OrderTrackingView({
  order,
  courier,
  merchantCoords,
  products,
  productReviews,
  onBack,
  onRateOrder,
  onRateProduct,
  onApprovePrescriptionQuote,
  onRejectPrescriptionQuote,
  onCancelOrder,
}: OrderTrackingViewProps) {
  const [routeMetrics, setRouteMetrics] = useState<OsrmRouteMetrics | null>(null);
  const [showCallModal, setShowCallModal] = useState(false);
  const [merchantStars, setMerchantStars] = useState(order.merchantRated ?? 5);
  const [courierStars, setCourierStars] = useState(order.courierRated ?? 5);
  const [productDrafts, setProductDrafts] = useState<Record<string, ProductRatingDraft>>({});
  const [unifiedRatingError, setUnifiedRatingError] = useState('');
  const [showDeliveredMap, setShowDeliveredMap] = useState(false);
  const [pushPermission, setPushPermission] = useState<BrowserPushPermission>(() =>
    getBrowserPushPermissionStatus()
  );
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [showCancelModal, setShowCancelModal] = useState(false);
  const [selectedCancelReason, setSelectedCancelReason] = useState<string>('');
  const [customCancelReason, setCustomCancelReason] = useState<string>('');
  const [cancelError, setCancelError] = useState<string>('');

  // Tick every 1 second strictly while the order is inside its 3-minute cancellation window
  useEffect(() => {
    setNowMs(Date.now());
    if (!isOrderInCancellableStage(order.status)) return;
    if (Date.now() - order.createdAt >= CUSTOMER_CANCEL_WINDOW_MS) return;

    const timer = window.setInterval(() => {
      const current = Date.now();
      setNowMs(current);
      if (current - order.createdAt >= CUSTOMER_CANCEL_WINDOW_MS) {
        window.clearInterval(timer);
      }
    }, 1000);

    return () => window.clearInterval(timer);
  }, [order.id, order.createdAt, order.status]);

  const cancelState = useMemo(
    () => getOrderCancellationState(order, nowMs),
    [order.createdAt, order.status, nowMs]
  );

  // Ensure the order details / delivered invoice always opens at the top of the viewport
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [order.id]);

  const assignedCourier = useMemo(
    () => resolveAssignedCourierDisplay(order, courier),
    [order.courierId, order.courierName, order.status, courier]
  );

  const trackingData = useMemo(() => {
    return buildCustomerLiveTrackingData({
      merchantId: order.merchantId,
      storeCoords: merchantCoords,
      customerAddress: order.customerAddress,
      customerCoords: order.customerCoords,
      courierCoords: assignedCourier.coords,
      status: order.status,
    });
  }, [
    order.merchantId,
    merchantCoords,
    order.customerAddress,
    order.customerCoords,
    assignedCourier.coords,
    order.status,
  ]);

  // Close cancel/call modals cleanly if order becomes cancelled or unassigned
  useEffect(() => {
    if (order.status === 'cancelled') {
      setShowCancelModal(false);
      setShowCallModal(false);
    }
  }, [order.status]);

  useEffect(() => {
    if (!assignedCourier.isAssigned || !assignedCourier.phone) {
      setShowCallModal(false);
    }
  }, [assignedCourier.isAssigned, assignedCourier.phone]);

  const effectiveProgress =
    order.status === 'delivered'
      ? 1
      : order.status === 'on_the_way'
        ? trackingData.isLiveCourierGps && trackingData.liveProgress !== null
          ? trackingData.liveProgress
          : 0.5
        : 0;

  const liveEtaMinutes = routeMetrics
    ? Math.max(1, Math.round(routeMetrics.durationMillis / 60000))
    : trackingData.isLiveCourierGps
      ? trackingData.etaMinutes
      : undefined;

  const etaText = getTrackingEtaText(order.status, effectiveProgress, liveEtaMinutes);

  const rxApprovalStatus = getPrescriptionApprovalStatus(order);
  const isPrescription = order.orderType === 'prescription';
  const isGroceryList = order.orderType === 'grocery_list';
  const isMarketList = order.orderType === 'market_list';
  const isWrittenList = isGroceryList || isMarketList;
  const isCustomQuote = isCustomQuoteOrder(order);
  const isUnpricedPrescription =
    isCustomQuote && rxApprovalStatus === 'pending_pricing';
  const isPendingCustomerPrescriptionApproval =
    isCustomQuote && rxApprovalStatus === 'pending_customer';
  const isRejectedPrescription =
    isCustomQuote && rxApprovalStatus === 'rejected';
  const isAwaitingPrescriptionGate =
    isUnpricedPrescription || isPendingCustomerPrescriptionApproval;

  const displayEtaText = isUnpricedPrescription
    ? isWrittenList
      ? 'بانتظار تسعير المتجر'
      : 'بانتظار تسعير الصيدلية'
    : isPendingCustomerPrescriptionApproval
      ? 'بانتظار موافقتك'
      : isRejectedPrescription
        ? 'تم إلغاء الطلب'
        : etaText;

  const statusHeadline =
    isUnpricedPrescription
      ? isMarketList
        ? 'تم إرسال قائمة مشترياتك — بانتظار تسعير المتجر'
        : isGroceryList
          ? 'تم إرسال قائمة مسواكك — بانتظار تسعير المتجر'
          : 'تم إرسال الوصفة الطبية — بانتظار تسعير الصيدلية'
      : isPendingCustomerPrescriptionApproval
        ? isMarketList
          ? 'تم تسعير قائمة مشترياتك — بانتظار موافقتك'
          : isGroceryList
            ? 'تم تسعير قائمة مسواكك — بانتظار موافقتك'
            : 'تم تسعير الوصفة الطبية — بانتظار موافقتك'
        : isRejectedPrescription
          ? order.cancelledBy === 'merchant'
            ? 'تم رفض الوصفة — الدواء غير متوفر في الصيدلية'
            : 'تم رفض التسعيرة وإلغاء الطلب'
          : order.status === 'pending_courier'
            ? 'جاري إسناد طلبك لأقرب مندوب بالشوملي'
            : order.status === 'at_store'
              ? 'المندوب في المحل ويستلم طلبك الآن'
              : order.status === 'on_the_way'
                ? etaText
                : order.status === 'delivered'
                  ? 'تم التوصيل بنجاح! بالعافية'
                  : order.cancelledBy === 'customer'
                    ? 'تم إلغاء الطلب بناءً على طلبك'
                    : order.cancelledBy === 'merchant'
                      ? 'تم رفض الطلب من المتجر'
                      : 'تم إلغاء الطلب من الإدارة';

  const customerLabel = formatCleanCustomerAddress(order.customerAddress)
    .split('·')[0]
    .split('-')[0]
    .trim();
  const isDelivered = order.status === 'delivered';
  const isCancelled = order.status === 'cancelled';
  const isRated = Boolean(order.merchantRated && order.courierRated);
  const progressPercent = Math.round(effectiveProgress * 100);
  const remainingKmDisplay = routeMetrics
    ? (routeMetrics.distanceMeters / 1000).toFixed(2)
    : trackingData.remainingDistanceKm.toFixed(2);

  const handleOpenCancelModal = () => {
    setCancelError('');
    setSelectedCancelReason('');
    setCustomCancelReason('');
    setShowCancelModal(true);
  };

  const handleConfirmCancelOrder = () => {
    if (!onCancelOrder) return;
    setCancelError('');
    const finalReason =
      selectedCancelReason === 'سبب آخر'
        ? customCancelReason.trim() || 'سبب آخر'
        : selectedCancelReason || undefined;

    const result = onCancelOrder(order.id, finalReason);
    if (!result.ok) {
      setCancelError(result.error ?? 'تعذر إلغاء الطلب');
      return;
    }
    setShowCancelModal(false);
  };

  const stepperState = useMemo(
    () => getTrackingStepperState(order.status),
    [order.status]
  );

  const hasUnreviewedRateableProducts = useMemo(() => {
    return order.items.some((item) => {
      const pid = resolveOrderItemProductId(item, order.merchantId, products);
      if (!pid) return false;
      return !findReviewForOrderProduct(order.id, pid, productReviews);
    });
  }, [order.items, order.merchantId, order.id, products, productReviews]);

  const handleUnifiedRatingSubmit = () => {
    setUnifiedRatingError('');
    const plan = buildUnifiedRatingPlan({
      orderId: order.id,
      merchantId: order.merchantId,
      items: order.items,
      products,
      productReviews,
      isOrderRated: isRated,
      productDrafts,
    });

    if (plan.missingCommentError) {
      setUnifiedRatingError(plan.missingCommentError);
      return;
    }

    if (plan.shouldRateOrder) {
      onRateOrder(order.id, merchantStars, courierStars);
    }

    for (const sub of plan.productSubmissions) {
      const res = onRateProduct({
        orderId: order.id,
        productId: sub.productId,
        rating: sub.rating,
        comment: sub.comment,
      });
      if (!res.ok) {
        setProductDrafts((prev) => ({
          ...prev,
          [sub.draftKey]: {
            ...(prev[sub.draftKey] ?? { rating: sub.rating, comment: sub.comment }),
            error: res.error ?? 'تعذر إرسال التقييم',
          },
        }));
      }
    }
  };

  const courierInitial = assignedCourier.name?.trim().slice(0, 1) || 'م';

  const courierDetailsSection = assignedCourier.isAssigned ? (
    <section
      data-testid="order-courier-section"
      className="bg-white dark:bg-[#11192C] rounded-3xl border border-slate-200 dark:border-slate-800 shadow-sm p-4 sm:p-5"
    >
      <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white mb-2.5">
        بيانات المندوب
      </h3>
      <div
        className={
          isDelivered
            ? 'flex items-center justify-between gap-3'
            : 'flex flex-col sm:flex-row sm:items-center justify-between gap-4'
        }
      >
        <div className="flex items-center gap-3.5 min-w-0">
          {assignedCourier.image ? (
            <ResilientImage
              src={assignedCourier.image}
              alt={assignedCourier.name ?? 'المندوب'}
              className="w-12 h-12 sm:w-14 sm:h-14 rounded-2xl object-cover border-2 border-[#C99535] shrink-0"
            />
          ) : (
            <div
              aria-hidden="true"
              className="w-12 h-12 sm:w-14 sm:h-14 rounded-2xl bg-gradient-to-br from-[#2B7AE4] to-[#083B9C] border-2 border-[#C99535] text-white font-extrabold text-lg flex items-center justify-center shrink-0"
            >
              {courierInitial}
            </div>
          )}
          <div className="min-w-0">
            <p className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white truncate">
              {assignedCourier.name}
            </p>
            {assignedCourier.phone && (
              <p
                dir="ltr"
                className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 font-mono-num mt-0.5 text-right"
              >
                {assignedCourier.phone}
              </p>
            )}
            {assignedCourier.vehicleLabel && (
              <p
                data-testid="order-courier-vehicle"
                className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-600 dark:text-slate-300 mt-1"
              >
                <Bike className="w-3.5 h-3.5 text-[#C99535] shrink-0" aria-hidden="true" />
                <span className="truncate">{assignedCourier.vehicleLabel}</span>
              </p>
            )}
            <p className="text-xs font-bold text-[#1D63D8] dark:text-[#60A5FA] mt-1 truncate">
              {isDelivered
                ? 'تم تسليم الطلب بنجاح'
                : `${displayEtaText} · توصيل شوملي السريع`}
            </p>
          </div>
        </div>

        {assignedCourier.phone && (
          <button
            type="button"
            data-testid="call-courier-btn"
            onClick={() => setShowCallModal(true)}
            className={
              isDelivered
                ? 'inline-flex items-center justify-center gap-1.5 h-9 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-bold text-xs cursor-pointer shrink-0 whitespace-nowrap transition-colors'
                : 'inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-2xl bg-gradient-to-r from-[#2B7AE4] to-[#083B9C] hover:brightness-110 text-white font-extrabold text-sm cursor-pointer min-h-[44px] shrink-0 whitespace-nowrap transition-all'
            }
          >
            <Phone
              className={
                isDelivered ? 'w-3.5 h-3.5 text-slate-500 dark:text-slate-400' : 'w-4 h-4'
              }
              aria-hidden="true"
            />
            <span>اتصل بالمندوب</span>
          </button>
        )}
      </div>
    </section>
  ) : !isDelivered && !isCancelled ? (
    <section
      data-testid="order-courier-waiting-card"
      aria-live="polite"
      className="bg-white dark:bg-[#11192C] rounded-3xl border border-blue-200/80 dark:border-slate-800 shadow-sm p-4 sm:p-5"
    >
      <div className="flex items-center gap-4">
        <div className="relative w-12 h-12 rounded-2xl bg-blue-50 dark:bg-blue-950/60 border border-blue-200/80 dark:border-blue-800/70 text-[#1D63D8] dark:text-[#60A5FA] flex items-center justify-center shrink-0">
          <span
            aria-hidden="true"
            className="absolute inset-0 rounded-2xl bg-blue-400/20 animate-ping"
          />
          <Loader2 className="relative w-5 h-5 animate-spin" aria-hidden="true" />
        </div>
        <div className="min-w-0 space-y-1">
          <p className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white leading-snug">
            {isUnpricedPrescription
              ? isWrittenList
                ? 'بانتظار تسعير المتجر قبل إسناد المندوب...'
                : 'بانتظار تسعير الصيدلية قبل إسناد المندوب...'
              : isPendingCustomerPrescriptionApproval
                ? 'بانتظار موافقتك على التسعيرة لإسناد الطلب لأقرب مندوب...'
                : 'جاري إسناد طلبك لأقرب مندوب متاح حاليًا...'}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
            ستظهر بيانات المندوب وموقعه على الخريطة تلقائيًا فور قبول الطلب.
          </p>
        </div>
      </div>
    </section>
  ) : null;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-4">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-blue-50 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 font-bold text-sm cursor-pointer min-h-[44px]"
        >
          <ArrowRight className="w-4 h-4 text-[#1D63D8] dark:text-[#60A5FA]" aria-hidden="true" />
          <span>الرجوع للتسوق</span>
        </button>

        <div className="text-left">
          <span className="text-xs text-slate-500 dark:text-slate-400 block">رقم الطلب</span>
          <span className="font-mono-num font-bold text-slate-900 dark:text-white">{order.id}</span>
        </div>
      </div>

      {/* Cancelled Order Clean Banner (Tracking & Simulation Stopped) */}
      {isCancelled ? (
        <section
          data-testid="cancelled-order-banner"
          className="bg-white dark:bg-[#11192C] rounded-3xl border border-red-200 dark:border-red-900/80 shadow-sm overflow-hidden"
        >
          <div className="p-5 sm:p-6 bg-gradient-to-l from-red-50/90 via-white to-slate-50/40 dark:from-red-950/40 dark:via-[#11192C] dark:to-slate-900/20 space-y-3.5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-start gap-3 min-w-0">
                <div className="w-11 h-11 rounded-2xl bg-red-600 text-white flex items-center justify-center shrink-0 shadow-xs">
                  <XCircle className="w-6 h-6" aria-hidden="true" />
                </div>
                <div className="min-w-0 space-y-1">
                  <span
                    data-testid="customer-cancelled-badge"
                    className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg bg-red-100 dark:bg-red-950/70 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-300 text-xs font-extrabold"
                  >
                    <span>تم إلغاء الطلب</span>
                  </span>
                  <h2 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white">
                    {statusHeadline}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {order.merchantName}
                    {order.cancelledAt ? ` · وقت الإلغاء: ${formatCancellationTime(order.cancelledAt)}` : ''}
                  </p>
                </div>
              </div>
            </div>

            {order.cancellationReason && (
              <div
                data-testid="cancelled-order-reason"
                className="rounded-xl bg-white/90 dark:bg-slate-900/70 border border-red-100 dark:border-red-900/60 px-3.5 py-2.5 text-xs sm:text-sm text-slate-700 dark:text-slate-200"
              >
                <span className="font-extrabold text-red-700 dark:text-red-300">سبب الإلغاء: </span>
                <span>{order.cancellationReason}</span>
              </div>
            )}

            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              تم إيقاف التتبع المباشر وإشعار المتجر والمندوب فوراً بعدم تجهيز أو توصيل هذا الطلب.
            </p>
          </div>
        </section>
      ) : isDelivered ? (
        <section
          data-testid="delivered-order-summary-banner"
          className="bg-white dark:bg-[#11192C] rounded-3xl border border-emerald-200 dark:border-emerald-800/80 shadow-sm overflow-hidden"
        >
          <div className="p-5 sm:p-6 flex flex-wrap items-center justify-between gap-3 bg-gradient-to-l from-emerald-50/80 via-white to-blue-50/40 dark:from-emerald-950/35 dark:via-[#11192C] dark:to-blue-950/20">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-11 h-11 rounded-2xl bg-emerald-600 text-white flex items-center justify-center shrink-0 shadow-xs">
                <CheckCircle2 className="w-6 h-6" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-bold text-emerald-700 dark:text-emerald-400">
                  {order.merchantName}
                </p>
                <h2 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white">
                  {statusHeadline}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                  العنوان: {formatCleanCustomerAddress(order.customerAddress)}
                </p>
              </div>
            </div>

            <button
              type="button"
              data-testid="toggle-delivered-map-btn"
              aria-expanded={showDeliveredMap}
              onClick={() => setShowDeliveredMap((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-bold text-xs cursor-pointer shrink-0"
            >
              <MapIcon className="w-3.5 h-3.5 text-[#1D63D8] dark:text-[#60A5FA]" aria-hidden="true" />
              <span>{showDeliveredMap ? 'إخفاء خريطة المسار' : 'عرض خريطة المسار'}</span>
              {showDeliveredMap ? (
                <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
              )}
            </button>
          </div>

          {showDeliveredMap && (
            <div
              data-testid="delivered-order-expanded-map"
              className="p-4 sm:p-5 bg-slate-50 dark:bg-slate-900/70 border-t border-slate-200 dark:border-slate-800"
            >
              <ShomaliLeafletMap
                route={trackingData.activeRoute}
                progress={1}
                status={order.status}
                storeName={order.merchantName}
                customerLabel={customerLabel}
                courierName={assignedCourier.name ?? ''}
                storeCoord={trackingData.storeCoord}
                customerCoord={trackingData.customerCoord}
                liveCourierCoord={null}
                isLiveCourierGps={false}
                showCourierMarker={assignedCourier.showOnMap}
                onRouteMetricsChange={setRouteMetrics}
              />
            </div>
          )}
        </section>
      ) : (
      /* Live OpenStreetMap + Satellite + OSRM GPS Tracking Card (active orders only) */
      <section className="bg-white dark:bg-[#11192C] rounded-3xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
        <div className="px-4 py-3.5 sm:px-5 sm:py-4 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2.5">
          <div>
            <p className="text-xs font-bold text-[#1D63D8] dark:text-[#60A5FA] flex items-center gap-1.5">
              <span>تتبع الطلب المباشر عبر خرائط الشوملي و GPS</span>
              {assignedCourier.showOnMap && trackingData.isLiveCourierGps && order.status === 'on_the_way' && (
                <span className="inline-flex items-center gap-1 shomali-badge font-extrabold text-emerald-600 dark:text-emerald-400">
                  <Radio className="w-3.5 h-3.5 animate-pulse" aria-hidden="true" />
                  <span>GPS متصل</span>
                </span>
              )}
            </p>
            <h2 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white mt-1">
              {statusHeadline}
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {isPrescription && (
              <span
                data-testid="tracking-prescription-badge"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 font-extrabold text-xs"
              >
                <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                <span>طلب بوصفة طبية</span>
              </span>
            )}
            {isGroceryList && (
              <span
                data-testid="tracking-grocery-list-badge"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 font-extrabold text-xs"
              >
                <ClipboardList className="w-3.5 h-3.5" aria-hidden="true" />
                <span>طلب قائمة مسواك</span>
              </span>
            )}
            {isMarketList && (
              <span
                data-testid="tracking-market-list-badge"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 font-extrabold text-xs"
              >
                <ClipboardList className="w-3.5 h-3.5" aria-hidden="true" />
                <span>طلب قائمة مشتريات</span>
              </span>
            )}

            {pushPermission === 'default' && (
              <button
                type="button"
                data-testid="tracking-enable-push-btn"
                onClick={async () => {
                  const next = await requestBrowserPushPermission();
                  setPushPermission(next);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 dark:bg-amber-950/50 text-[#9A6F1E] dark:text-[#F5D076] border border-[#C99535]/60 font-extrabold text-xs cursor-pointer min-h-[40px]"
              >
                <BellRing className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>تفعيل إشعارات حالة الطلب</span>
              </button>
            )}

            {(isAwaitingPrescriptionGate || order.status === 'cancelled') && (
              <div className="flex items-center gap-2 text-sm font-bold text-[#1D63D8] dark:text-[#60A5FA] bg-blue-50 dark:bg-blue-950/60 px-4 py-2 rounded-xl border border-blue-200 dark:border-blue-800">
                <Clock className="w-4 h-4" aria-hidden="true" />
                <span>{displayEtaText}</span>
              </div>
            )}
          </div>
        </div>

        {/* Customer Prescription Quote Approval / Rejection Card */}
        {isPendingCustomerPrescriptionApproval &&
          onApprovePrescriptionQuote &&
          onRejectPrescriptionQuote && (
            <div
              data-testid="prescription-customer-approval-card"
              className="m-4 sm:m-6 mb-0 rounded-2xl border-2 border-emerald-400 dark:border-emerald-600 bg-gradient-to-l from-emerald-50 via-white to-amber-50/70 dark:from-emerald-950/50 dark:via-[#11192C] dark:to-amber-950/30 p-4 sm:p-5 space-y-4 shadow-sm"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1">
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-100 dark:bg-amber-950/60 text-[#8A5E10] dark:text-[#F5D076] text-xs font-extrabold">
                    <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>بانتظار موافقتك على التسعيرة</span>
                  </span>
                  <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white pt-1">
                    {isMarketList
                      ? `حدد ${order.merchantName} سعر قائمة مشترياتك`
                      : isGroceryList
                        ? `حدد ${order.merchantName} سعر قائمة مسواكك`
                        : `حددت ${order.merchantName} سعر الأدوية للوصفة الطبية`}
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                    راجع السعر الإجمالي أدناه: عند الموافقة سيظهر الطلب فوراً للمندوبين لاستلامه وتوصيله لك، وعند الرفض سيتم إلغاء الطلب.
                  </p>
                </div>

                {order.prescriptionImage && (
                  <ResilientImage
                    src={order.prescriptionImage}
                    alt="صورة الوصفة الطبية"
                    className="w-16 h-16 rounded-xl object-cover border border-emerald-200 dark:border-emerald-800 shrink-0"
                  />
                )}
              </div>

              {isWrittenList && order.groceryListText && (
                <div className="rounded-xl bg-white/80 dark:bg-slate-900/70 border border-emerald-200 dark:border-emerald-800 p-3 text-xs text-slate-800 dark:text-slate-100 whitespace-pre-line">
                  <span className="block font-extrabold text-emerald-800 dark:text-emerald-300 mb-1">
                    {isMarketList ? 'قائمة مشترياتك:' : 'قائمة مسواكك:'}
                  </span>
                  {order.groceryListText}
                </div>
              )}

              <div className="grid grid-cols-3 gap-2.5 rounded-xl bg-white dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800 p-3 text-center">
                <div>
                  <span className="block shomali-subtext text-slate-500 dark:text-slate-400 font-bold">
                    {isMarketList ? 'سعر المشتريات' : isGroceryList ? 'سعر المسواك' : 'سعر الأدوية'}
                  </span>
                  <span
                    data-testid="prescription-quote-subtotal"
                    className="shomali-price font-extrabold text-slate-900 dark:text-white font-mono-num"
                  >
                    {formatIQD(order.subtotal)}
                  </span>
                </div>
                <div>
                  <span className="block shomali-subtext text-slate-500 dark:text-slate-400 font-bold">
                    أجرة التوصيل
                  </span>
                  <span className="shomali-price font-extrabold text-slate-900 dark:text-white font-mono-num">
                    {formatIQD(order.deliveryFee)}
                  </span>
                </div>
                <div>
                  <span className="block shomali-subtext text-slate-500 dark:text-slate-400 font-bold">
                    المجموع الكلي
                  </span>
                  <span
                    data-testid="prescription-quote-total"
                    className="text-sm font-extrabold text-[#1D63D8] dark:text-[#60A5FA] font-mono-num"
                  >
                    {formatIQD(order.total)}
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  data-testid="approve-prescription-quote-btn"
                  onClick={() => onApprovePrescriptionQuote(order.id)}
                  className="flex-1 min-w-[170px] h-11 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-xs sm:text-sm inline-flex items-center justify-center gap-2 shadow-xs cursor-pointer"
                >
                  <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>موافقة وإرسال للمندوب</span>
                </button>
                <button
                  type="button"
                  data-testid="reject-prescription-quote-btn"
                  onClick={() => onRejectPrescriptionQuote(order.id)}
                  className="w-full sm:w-auto h-11 px-4 rounded-xl bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 dark:bg-red-950/40 dark:hover:bg-red-900/50 dark:text-red-300 dark:border-red-800 font-extrabold text-xs sm:text-sm inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <X className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>رفض وإلغاء الطلب</span>
                </button>
              </div>
            </div>
          )}

        {/* Interactive Leaflet Map (OpenStreetMap + Satellite + OSRM Route) */}
        <div className="p-3 sm:p-4 bg-slate-50 dark:bg-slate-900/70 space-y-2.5">
          <ShomaliLeafletMap
            route={trackingData.activeRoute}
            progress={effectiveProgress}
            status={order.status}
            storeName={order.merchantName}
            customerLabel={customerLabel}
            courierName={assignedCourier.name ?? ''}
            storeCoord={trackingData.storeCoord}
            customerCoord={trackingData.customerCoord}
            liveCourierCoord={
              assignedCourier.showOnMap && trackingData.isLiveCourierGps
                ? trackingData.courierCoord
                : null
            }
            isLiveCourierGps={assignedCourier.showOnMap && trackingData.isLiveCourierGps}
            showCourierMarker={assignedCourier.showOnMap}
            onRouteMetricsChange={setRouteMetrics}
          />

          {/* Compact Delivery Telemetry Card (ETA + Remaining Distance + Sleek Progress Bar, No Raw GPS Coords) */}
          {order.status !== 'cancelled' && (
            <div
              data-testid="tracking-progress-card"
              className="bg-white dark:bg-[#11192C] rounded-2xl border border-slate-200/90 dark:border-slate-800 px-3.5 py-2.5 space-y-2"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-3 text-xs sm:text-sm font-extrabold">
                  <span className="inline-flex items-center gap-1.5 text-[#1D63D8] dark:text-[#60A5FA]">
                    <Clock className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>{displayEtaText}</span>
                  </span>
                  <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1 text-slate-700 dark:text-slate-200 tabular-nums">
                    <Navigation className="w-3.5 h-3.5 text-[#1D63D8] dark:text-[#60A5FA] shrink-0" aria-hidden="true" />
                    <span>{remainingKmDisplay} كم</span>
                  </span>
                </div>

                <span
                  className="text-xs font-extrabold tabular-nums text-[#1D63D8] dark:text-[#60A5FA]"
                  data-testid="route-progress-pct"
                >
                  {progressPercent}%
                </span>
              </div>

              <div className="w-full h-2 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-[#3A84E3] to-[#083B9C] transition-all duration-200"
                  style={{ width: `${progressPercent}%` }}
                />
              </div>
            </div>
          )}
        </div>

        {/* Connected Horizontal Progress Stepper: في المحل — في الطريق — وصل */}
        <div className="px-4 sm:px-6 py-3.5" data-testid="tracking-horizontal-stepper">
          <div className="relative">
            {/* Continuous Background Track & Active Connector Line */}
            <div
              aria-hidden="true"
              className="absolute top-5 right-8 left-8 h-1 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden"
            >
              <div
                className="h-full bg-gradient-to-l from-[#2B7AE4] to-[#083B9C] rounded-full transition-all duration-300"
                style={{ width: `${stepperState.connectorProgressPercent}%` }}
              />
            </div>

            <div className="relative z-10 grid grid-cols-3 gap-2">
              {stepperState.steps.map((step) => {
                const Icon =
                  step.key === 'at_store'
                    ? Store
                    : step.key === 'on_the_way'
                      ? Bike
                      : CheckCircle2;

                return (
                  <div
                    key={step.key}
                    data-testid={`tracking-step-${step.key}`}
                    className="flex flex-col items-center gap-2"
                  >
                    <span
                      className={`w-10 h-10 rounded-full flex items-center justify-center border-2 transition-all duration-200 ${
                        step.completed
                          ? 'bg-gradient-to-br from-[#2B7AE4] to-[#083B9C] text-white border-[#083B9C] shadow-sm'
                          : step.current
                            ? 'bg-white dark:bg-[#11192C] text-[#1D63D8] dark:text-[#60A5FA] border-[#1D63D8] ring-4 ring-blue-100 dark:ring-blue-950/70'
                            : 'bg-white dark:bg-slate-900 text-slate-400 dark:text-slate-500 border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      <Icon className="w-4 h-4" aria-hidden="true" />
                    </span>
                    <span
                      className={`text-xs sm:text-sm font-extrabold whitespace-nowrap ${
                        step.completed || step.current
                          ? 'text-slate-900 dark:text-white'
                          : 'text-slate-400 dark:text-slate-500'
                      }`}
                    >
                      {step.label}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Customer Cancellation Action / Late-Cancellation Protection Notice */}
        {onCancelOrder &&
          (cancelState.canCancel ||
            cancelState.isWindowExpired ||
            cancelState.isOnTheWay ||
            cancelState.isPreparationStarted) && (
          <div
            data-testid="order-cancellation-footer"
            className="px-4 sm:px-6 py-2.5 border-t border-slate-100 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/40 flex flex-wrap items-center justify-between gap-2.5"
          >
            {cancelState.canCancel ? (
              <>
                <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  يمكنك إلغاء الطلب مباشرة قبل بدء التحضير أو انطلاق المندوب خلال أول 3 دقائق من تأكيده.
                </p>
                <button
                  type="button"
                  data-testid="cancel-order-btn"
                  onClick={handleOpenCancelModal}
                  className="w-full sm:w-auto min-h-[44px] px-4 py-2 rounded-xl border border-red-300 dark:border-red-800/80 bg-white hover:bg-red-50/90 dark:bg-transparent dark:hover:bg-red-950/40 text-red-600 dark:text-red-400 font-extrabold text-xs sm:text-sm inline-flex items-center justify-center gap-2 cursor-pointer transition-colors whitespace-nowrap shrink-0"
                >
                  <XCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>إلغاء الطلب</span>
                  <span
                    data-testid="cancel-order-countdown"
                    dir="ltr"
                    className="font-mono-num tabular-nums"
                  >
                    ({cancelState.formattedCountdown})
                  </span>
                </button>
              </>
            ) : (
              <p
                data-testid="cancel-window-expired-note"
                className="w-full text-xs text-slate-500 dark:text-slate-400 flex items-center gap-2 leading-relaxed"
              >
                <Info className="w-4 h-4 text-slate-400 dark:text-slate-500 shrink-0" aria-hidden="true" />
                <span>
                  {cancelState.isOnTheWay || cancelState.isPreparationStarted
                    ? 'لا يمكن للزبون إلغاء الطلب بعد بدء التحضير أو خروجه مع المندوب — يتم الإلغاء فقط عبر المندوب أو الإدارة.'
                    : 'انتهت مهلة الإلغاء المباشر، للمساعدة تواصل مع المندوب أو الإدارة.'}
                </span>
              </p>
            )}
          </div>
        )}
      </section>
      )}

      {/* For active orders, show Courier Details before Invoice; for delivered orders, Invoice & Rating come right at the top followed by Courier Details */}
      {!isDelivered && !isCancelled && courierDetailsSection}

      {/* Order Summary & Star Rating after Delivery */}
      <section
        data-testid="order-invoice-section"
        className="bg-white dark:bg-[#11192C] rounded-3xl border border-slate-200 dark:border-slate-800 shadow-sm p-5 sm:p-6 space-y-4"
      >
        <div className="flex items-center justify-between">
          <h3 className="text-base font-extrabold text-slate-900 dark:text-white">ملخص الفاتورة</h3>
          <span className="text-sm font-bold text-slate-600 dark:text-slate-300">
            الدفع: عند الاستلام
          </span>
        </div>

        <div className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
          {order.items.map((item, idx) => (
            <div key={idx} className="py-2.5 flex items-center justify-between gap-3">
              <span className="font-semibold text-slate-800 dark:text-slate-200">
                {item.name} × {item.quantity}
              </span>
              <span className="font-mono-num font-bold text-slate-900 dark:text-white whitespace-nowrap shrink-0">
                {isUnpricedPrescription
                  ? isWrittenList
                    ? 'بانتظار تسعير المتجر'
                    : 'بانتظار تسعير الصيدلية'
                  : formatIQD(item.price * item.quantity)}
              </span>
            </div>
          ))}
          {isWrittenList && order.groceryListText && (
            <div className="py-2.5 text-xs text-slate-700 dark:text-slate-200 space-y-1">
              <span className="font-extrabold text-emerald-700 dark:text-emerald-300 block">
                {isMarketList ? 'تفاصيل قائمة المشتريات:' : 'تفاصيل قائمة المسواك:'}
              </span>
              <p className="whitespace-pre-line leading-relaxed">{order.groceryListText}</p>
            </div>
          )}
          {isCustomQuote && order.prescriptionNotes && (
            <div className="py-2.5 text-xs text-slate-600 dark:text-slate-300">
              {isMarketList
                ? 'ملاحظات المشتريات: '
                : isGroceryList
                  ? 'ملاحظات المسواك: '
                  : 'ملاحظات الوصفة: '}
              {order.prescriptionNotes}
            </div>
          )}
          <div className="py-2.5 flex items-center justify-between text-slate-600 dark:text-slate-400">
            <span>
              أجرة التوصيل
              {typeof order.distanceKm === 'number' && order.distanceKm > 0 ? (
                <span className="text-xs text-slate-400 mr-1 font-mono-num">
                  ({order.distanceKm} كم)
                </span>
              ) : null}
            </span>
            <span className="font-mono-num font-bold">{formatIQD(order.deliveryFee)}</span>
          </div>
          <div className="pt-3 flex items-center justify-between text-base font-extrabold text-[#1D63D8] dark:text-[#60A5FA]">
            <span>المجموع الكلي</span>
            <span className="font-mono-num">
              {isUnpricedPrescription
                ? isWrittenList
                  ? 'يتحدد بعد تسعير المتجر'
                  : 'يتحدد بعد تسعير الصيدلية'
                : formatIQD(order.total)}
            </span>
          </div>
        </div>

        {order.status === 'delivered' && (
          <div
            data-testid="unified-rating-section"
            className="pt-5 border-t border-slate-200 dark:border-slate-800 space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-base font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                <MessageSquareText className="w-5 h-5 text-[#1D63D8] dark:text-[#60A5FA]" aria-hidden="true" />
                <span>تقييم التجربة والمنتجات</span>
              </h4>
              <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                يظهر تقييم المنتجات في صفحة المتجر
              </span>
            </div>

            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/70 p-4 space-y-4">
              {/* Part 1: Merchant & Courier Star Ratings */}
              {isRated ? (
                <div
                  data-testid="service-rating-saved-banner"
                  className="rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 px-3.5 py-2.5 text-xs sm:text-sm font-bold text-emerald-800 dark:text-emerald-200 flex items-center gap-2"
                >
                  <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                  <span>
                    تم حفظ تقييمك للتاجر ({order.merchantRated}/5) وللمندوب ({order.courierRated}/5).
                  </span>
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs sm:text-sm font-bold text-slate-800 dark:text-slate-200">
                      تقييم التاجر ({order.merchantName})
                    </span>
                    <div className="flex items-center gap-1">
                      {[1, 2, 3, 4, 5].map((star) => (
                        <button
                          key={star}
                          type="button"
                          onClick={() => {
                            setMerchantStars(star);
                            setUnifiedRatingError('');
                          }}
                          aria-label={`تقييم التاجر ${star} نجوم`}
                          className="p-1 cursor-pointer"
                        >
                          <Star
                            className={`w-6 h-6 ${
                              star <= merchantStars
                                ? 'fill-amber-400 text-amber-500'
                                : 'text-slate-300 dark:text-slate-600'
                            }`}
                          />
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs sm:text-sm font-bold text-slate-800 dark:text-slate-200">
                      تقييم المندوب ({assignedCourier.name ?? 'المندوب'})
                    </span>
                    <div className="flex items-center gap-1">
                      {[1, 2, 3, 4, 5].map((star) => (
                        <button
                          key={star}
                          type="button"
                          onClick={() => {
                            setCourierStars(star);
                            setUnifiedRatingError('');
                          }}
                          aria-label={`تقييم المندوب ${star} نجوم`}
                          className="p-1 cursor-pointer"
                        >
                          <Star
                            className={`w-6 h-6 ${
                              star <= courierStars
                                ? 'fill-amber-400 text-amber-500'
                                : 'text-slate-300 dark:text-slate-600'
                            }`}
                          />
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* Part 2: Product Star Ratings & Optional Comment Inputs */}
              {order.items.length > 0 && (
                <div className="pt-3.5 border-t border-slate-200/80 dark:border-slate-800 space-y-3">
                  {order.items.map((item, idx) => {
                    const productId = resolveOrderItemProductId(
                      item,
                      order.merchantId,
                      products
                    );
                    const existingReview = productId
                      ? findReviewForOrderProduct(order.id, productId, productReviews)
                      : undefined;
                    const draftKey = productId ?? `item-${idx}`;
                    const draft = productDrafts[draftKey] ?? {
                      rating: 5,
                      comment: '',
                    };

                    return (
                      <div
                        key={`${draftKey}-${idx}`}
                        className="rounded-xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-[#11192C] p-3.5 space-y-2.5"
                      >
                        <div className="flex items-center gap-3">
                          <ResilientImage
                            src={item.image}
                            alt={item.name}
                            className="w-11 h-11 rounded-xl object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                          />
                          <div className="min-w-0 flex-1">
                            <p className="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-white leading-snug">
                              {item.name}
                            </p>
                            <p className="text-xs tabular-nums text-slate-500 dark:text-slate-400">
                              {formatIQD(item.price)} × {item.quantity}
                            </p>
                          </div>
                        </div>

                        {existingReview ? (
                          <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 px-3 py-2.5 space-y-1">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-extrabold text-emerald-800 dark:text-emerald-300">
                                تم نشر تقييمك للمنتج
                              </span>
                              <span className="inline-flex items-center gap-1 text-xs font-extrabold text-amber-700 dark:text-[#F5D076]">
                                <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-500" aria-hidden="true" />
                                {existingReview.rating}/5
                              </span>
                            </div>
                            <p className="text-xs text-slate-700 dark:text-slate-200 leading-relaxed">
                              "{existingReview.comment}"
                            </p>
                          </div>
                        ) : !productId ? (
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            هذا المنتج غير متاح للتقييم حالياً.
                          </p>
                        ) : (
                          <div className="space-y-2">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="text-xs font-bold text-slate-600 dark:text-slate-300">
                                تقييم المنتج
                              </span>
                              <div className="flex items-center gap-0.5">
                                {[1, 2, 3, 4, 5].map((star) => (
                                  <button
                                    key={star}
                                    type="button"
                                    onClick={() => {
                                      setUnifiedRatingError('');
                                      setProductDrafts((prev) => ({
                                        ...prev,
                                        [draftKey]: {
                                          ...draft,
                                          rating: star,
                                          error: undefined,
                                        },
                                      }));
                                    }}
                                    aria-label={`تقييم ${item.name} ${star} نجوم`}
                                    className="p-1 cursor-pointer"
                                  >
                                    <Star
                                      className={`w-5 h-5 ${
                                        star <= draft.rating
                                          ? 'fill-amber-400 text-amber-500'
                                          : 'text-slate-300 dark:text-slate-600'
                                      }`}
                                    />
                                  </button>
                                ))}
                              </div>
                            </div>

                            <div>
                              <label
                                htmlFor={`review-comment-${draftKey}`}
                                className="sr-only"
                              >
                                تعليقك على {item.name}
                              </label>
                              <textarea
                                id={`review-comment-${draftKey}`}
                                rows={2}
                                value={draft.comment}
                                onChange={(e) => {
                                  setUnifiedRatingError('');
                                  setProductDrafts((prev) => ({
                                    ...prev,
                                    [draftKey]: {
                                      ...draft,
                                      comment: e.target.value,
                                      error: undefined,
                                    },
                                  }));
                                }}
                                placeholder="اكتب تعليقك عن جودة المنتج وطريقة التحضير (اختياري)..."
                                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-900 text-slate-900 dark:text-white placeholder:text-slate-400 text-xs focus:border-[#1D63D8] dark:focus:border-[#60A5FA] focus:bg-white dark:focus:bg-slate-900 focus:outline-none transition-colors"
                              />
                            </div>

                            {draft.error && (
                              <p role="alert" className="text-xs font-bold text-red-600 dark:text-red-400">
                                {draft.error}
                              </p>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {unifiedRatingError && (
                <p role="alert" className="text-xs font-bold text-red-600 dark:text-red-400">
                  {unifiedRatingError}
                </p>
              )}

              {/* Single Unified Submit Button */}
              {(!isRated || hasUnreviewedRateableProducts) && (
                <button
                  type="button"
                  data-testid="submit-unified-rating-btn"
                  onClick={handleUnifiedRatingSubmit}
                  className="w-full h-11 rounded-xl bg-gradient-to-r from-[#2B7AE4] to-[#083B9C] hover:brightness-110 text-white font-extrabold text-sm cursor-pointer shadow-xs transition-all"
                >
                  إرسال التقييم
                </button>
              )}
            </div>
          </div>
        )}
      </section>

      {isDelivered && courierDetailsSection}

      {/* Call Courier Dialog (only rendered when a real courier with a phone is assigned) */}
      {showCallModal && assignedCourier.isAssigned && assignedCourier.phone && (
        <FullScreenModal
          onClose={() => setShowCallModal(false)}
          ariaLabelledBy="call-courier-title"
          maxWidthClass="sm:max-w-sm"
        >
          {({ requestClose }) => (
            <>
              <div className="sticky top-0 z-20 shrink-0 px-4 py-3.5 sm:px-5 sm:py-4 border-b border-slate-100 dark:border-slate-800 bg-white/95 dark:bg-[#11192C]/95 backdrop-blur-md flex items-center justify-between gap-3">
                <h3 id="call-courier-title" className="text-base font-extrabold text-slate-900 dark:text-white leading-snug">
                  الاتصال بالمندوب
                </h3>
                <button
                  type="button"
                  onClick={requestClose}
                  aria-label="إغلاق نافذة الاتصال"
                  className="min-w-[44px] min-h-[44px] w-11 h-11 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 dark:text-slate-200 flex items-center justify-center cursor-pointer shrink-0 transition-colors"
                >
                  <X className="w-5 h-5" aria-hidden="true" />
                </button>
              </div>

              <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-6 text-center flex flex-col items-center justify-center space-y-4">
                {assignedCourier.image ? (
                  <ResilientImage
                    src={assignedCourier.image}
                    alt={assignedCourier.name ?? 'المندوب'}
                    className="w-24 h-24 rounded-full object-cover mx-auto border-2 border-[#C99535]"
                  />
                ) : (
                  <div
                    aria-hidden="true"
                    className="w-24 h-24 rounded-full bg-gradient-to-br from-[#2B7AE4] to-[#083B9C] border-2 border-[#C99535] text-white font-extrabold text-3xl flex items-center justify-center mx-auto"
                  >
                    {courierInitial}
                  </div>
                )}
                <div>
                  <p className="text-base font-extrabold text-slate-900 dark:text-white">
                    {assignedCourier.name}
                  </p>
                  {assignedCourier.vehicleLabel && (
                    <p className="text-xs font-bold text-slate-500 dark:text-slate-400 mt-1">
                      {assignedCourier.vehicleLabel}
                    </p>
                  )}
                  <p
                    dir="ltr"
                    className="text-xl font-mono-num font-extrabold text-[#1D63D8] dark:text-[#60A5FA] mt-2"
                  >
                    {assignedCourier.phone}
                  </p>
                </div>
                <div className="flex items-center justify-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <MapPin className="w-4 h-4 text-[#1D63D8] dark:text-[#60A5FA]" aria-hidden="true" />
                  <span>مدينة الشوملي - التوصيل المباشر</span>
                </div>
              </div>

              <div className="sticky bottom-0 z-20 shrink-0 px-4 pt-3.5 pb-[max(1rem,env(safe-area-inset-bottom))] sm:p-4 border-t border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#11192C]/95 backdrop-blur-md">
                <a
                  href={`tel:${assignedCourier.phone}`}
                  data-testid="call-courier-tel-link"
                  onClick={requestClose}
                  className="w-full h-12 rounded-2xl bg-gradient-to-r from-[#2B7AE4] to-[#083B9C] hover:brightness-110 text-white font-extrabold flex items-center justify-center gap-2"
                >
                  <Phone className="w-5 h-5" aria-hidden="true" />
                  <span>بدء المكالمة الآن</span>
                </a>
              </div>
            </>
          )}
        </FullScreenModal>
      )}

      {/* Order Cancellation Confirmation Modal */}
      {showCancelModal && (
        <FullScreenModal
          onClose={() => setShowCancelModal(false)}
          ariaLabelledBy="cancel-order-modal-title"
          testId="cancel-order-modal"
          maxWidthClass="sm:max-w-md"
        >
          {({ requestClose }) => (
            <>
              <div className="sticky top-0 z-20 shrink-0 px-4 py-3.5 sm:px-5 sm:py-4 border-b border-slate-100 dark:border-slate-800 bg-white/95 dark:bg-[#11192C]/95 backdrop-blur-md flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800/80 text-red-600 dark:text-red-400 flex items-center justify-center shrink-0">
                    <XCircle className="w-5 h-5" aria-hidden="true" />
                  </div>
                  <h3
                    id="cancel-order-modal-title"
                    className="text-base font-extrabold text-slate-900 dark:text-white leading-snug"
                  >
                    هل أنت متأكد من إلغاء الطلب؟
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={requestClose}
                  aria-label="إغلاق نافذة إلغاء الطلب"
                  className="min-w-[44px] min-h-[44px] w-11 h-11 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 dark:text-slate-200 flex items-center justify-center cursor-pointer shrink-0 transition-colors"
                >
                  <X className="w-5 h-5" aria-hidden="true" />
                </button>
              </div>

              <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-5 space-y-4">
                <div className="flex items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-900/70 border border-slate-200/80 dark:border-slate-800 rounded-xl px-3.5 py-2.5">
                  <span>طلب {order.id} · {order.merchantName}</span>
                  {cancelState.canCancel ? (
                    <span
                      dir="ltr"
                      className="font-mono-num tabular-nums font-extrabold text-red-600 dark:text-red-400 shrink-0"
                    >
                      {cancelState.formattedCountdown}
                    </span>
                  ) : (
                    <span className="font-extrabold text-amber-700 dark:text-amber-400 shrink-0">
                      انتهت المهلة
                    </span>
                  )}
                </div>

                <div className="space-y-2.5">
                  <p className="text-xs sm:text-sm font-extrabold text-slate-800 dark:text-slate-100">
                    سبب الإلغاء <span className="font-normal text-slate-400">(اختياري)</span>
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    {CUSTOMER_CANCEL_REASONS.map((reason, idx) => {
                      const isSelected = selectedCancelReason === reason;
                      return (
                        <button
                          key={reason}
                          type="button"
                          data-testid={`cancel-reason-option-${idx}`}
                          aria-pressed={isSelected}
                          onClick={() =>
                            setSelectedCancelReason((cur) => (cur === reason ? '' : reason))
                          }
                          className={`min-h-[44px] px-3 py-2.5 rounded-xl border text-xs sm:text-sm font-bold text-right transition-colors cursor-pointer ${
                            isSelected
                              ? 'border-red-400 bg-red-50 dark:bg-red-950/50 dark:border-red-700 text-red-700 dark:text-red-300'
                              : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900/60 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                          }`}
                        >
                          {reason}
                        </button>
                      );
                    })}
                  </div>

                  {selectedCancelReason === 'سبب آخر' && (
                    <input
                      type="text"
                      data-testid="cancel-custom-reason-input"
                      value={customCancelReason}
                      onChange={(e) => setCustomCancelReason(e.target.value)}
                      maxLength={140}
                      placeholder="اكتب السبب باختصار (اختياري)..."
                      className="w-full h-11 px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-sm placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-red-400/50"
                    />
                  )}
                </div>

                {(!cancelState.canCancel || cancelError) && (
                  <p
                    role="alert"
                    className="text-xs font-bold text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 rounded-xl px-3.5 py-2.5"
                  >
                    {cancelError || 'انتهت مهلة الإلغاء المباشر، للمساعدة تواصل مع الدعم'}
                  </p>
                )}
              </div>

              <div className="sticky bottom-0 z-20 shrink-0 px-4 pt-3.5 pb-[max(1rem,env(safe-area-inset-bottom))] sm:p-4 border-t border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#11192C]/95 backdrop-blur-md flex items-center gap-2.5">
                <button
                  type="button"
                  data-testid="confirm-cancel-order-btn"
                  disabled={!cancelState.canCancel}
                  onClick={handleConfirmCancelOrder}
                  className="flex-1 h-12 px-4 rounded-xl bg-red-600 hover:bg-red-700 disabled:bg-slate-300 dark:disabled:bg-slate-700 disabled:cursor-not-allowed text-white font-extrabold text-sm cursor-pointer transition-colors"
                >
                  نعم، إلغاء الطلب
                </button>
                <button
                  type="button"
                  data-testid="dismiss-cancel-order-btn"
                  onClick={requestClose}
                  className="h-12 px-5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-extrabold text-sm cursor-pointer transition-colors shrink-0"
                >
                  تراجع
                </button>
              </div>
            </>
          )}
        </FullScreenModal>
      )}
    </div>
  );
}
