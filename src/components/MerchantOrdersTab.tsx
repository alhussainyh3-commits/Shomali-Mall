import { useState } from 'react';
import {
  Bike,
  CheckCircle2,
  ClipboardList,
  Clock,
  FileText,
  MapPin,
  Package,
  Phone,
  Pill,
  Plus,
  X,
  XCircle,
  ZoomIn,
} from 'lucide-react';
import type { Merchant, Order } from '../types/marketplace';
import {
  EXTERNAL_DELIVERY_BADGE_LABEL,
  getExternalOrderNotes,
  isExternalDeliveryOrder,
} from '../utils/externalDelivery';
import { formatIQD } from '../utils/marketplace';
import {
  computeMerchantOrderFilterCounts,
  filterMerchantOrdersByStatus,
  type MerchantOrderFilter,
} from '../utils/merchantDashboard';
import {
  getMerchantOrderNetProfitDisplay,
  getMerchantOrderStatusMeta,
  stripGpsCoordinatesFromAddress,
  type MerchantOrderStatusTone,
} from '../utils/merchantOrdersDisplay';
import { formatCancellationTime } from '../utils/orderCancellation';
import {
  DEFAULT_PHARMACY_UNAVAILABLE_REASON,
  getPrescriptionApprovalStatus,
  isCustomQuoteOrder,
} from '../utils/prescriptionOrder';
import { ResilientImage } from './ResilientImage';

interface MerchantOrdersTabProps {
  merchant?: Merchant;
  orders: Order[];
  actionableCount: number;
  onOpenExternalDelivery?: () => void;
  onConfirmOrder: (orderId: string) => void;
  onPreparePrescriptionOrder: (
    orderId: string,
    subtotal: number
  ) => { ok: boolean; error?: string };
  onRejectPrescriptionByPharmacy: (
    orderId: string,
    reason?: string
  ) =>
    | Promise<{ ok: boolean; message?: string; error?: string }>
    | { ok: boolean; message?: string; error?: string };
  onPreviewPrescription: (imageUrl: string) => void;
  onNotify: (message: string) => void;
}

function getStatusTextClass(tone: MerchantOrderStatusTone): string {
  switch (tone) {
    case 'warning':
      return 'text-[#B45309] dark:text-[#F5D076]';
    case 'active':
      return 'text-[#1D63D8] dark:text-[#60A5FA]';
    case 'success':
      return 'text-emerald-700 dark:text-emerald-400';
    case 'danger':
      return 'text-red-600 dark:text-red-400';
    case 'neutral':
    default:
      return 'text-slate-600 dark:text-slate-400';
  }
}

export function MerchantOrdersTab({
  merchant,
  orders,
  actionableCount,
  onOpenExternalDelivery,
  onConfirmOrder,
  onPreparePrescriptionOrder,
  onRejectPrescriptionByPharmacy,
  onPreviewPrescription,
  onNotify,
}: MerchantOrdersTabProps) {
  const [statusFilter, setStatusFilter] = useState<MerchantOrderFilter>('in_progress');
  const [prescriptionPrices, setPrescriptionPrices] = useState<Record<string, string>>({});
  const [prescriptionErrors, setPrescriptionErrors] = useState<Record<string, string>>({});
  const [rejectingOrderId, setRejectingOrderId] = useState<string | null>(null);
  const [rejectionReasons, setRejectionReasons] = useState<Record<string, string>>({});
  const [busyRejectOrderId, setBusyRejectOrderId] = useState<string | null>(null);

  const counts = computeMerchantOrderFilterCounts(orders);
  const filteredOrders = filterMerchantOrdersByStatus(orders, statusFilter);

  const filterOptions: Array<{ id: MerchantOrderFilter; label: string; count: number }> = [
    { id: 'in_progress', label: 'الطلبات النشطة', count: counts.inProgress },
    { id: 'history', label: 'السجل المكتمل والملغي', count: counts.history },
  ];

  return (
    <section
      data-testid="merchant-orders-tab-section"
      aria-labelledby="merchant-orders-tab-heading"
      className="space-y-4"
    >
      {/* Header + External Delivery CTA + Quick Filter Segmented Control */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-baseline gap-2.5 flex-wrap">
            <h2
              id="merchant-orders-tab-heading"
              className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white"
            >
              الطلبات الواردة
            </h2>
            {actionableCount > 0 && (
              <span
                data-testid="merchant-orders-actionable-note"
                className="text-xs font-bold text-[#B45309] dark:text-[#F5D076] tabular-nums"
              >
                · بانتظار التأكيد أو التسعير ({actionableCount})
              </span>
            )}
          </div>

          {onOpenExternalDelivery && (
            <button
              type="button"
              data-testid="open-external-delivery-modal-btn"
              onClick={onOpenExternalDelivery}
              className="min-h-[42px] h-10.5 px-3.5 sm:px-4 rounded-xl bg-gradient-to-r from-[#2B7AE4] to-[#083B9C] hover:brightness-110 active:scale-[0.99] text-white text-xs sm:text-sm font-extrabold inline-flex items-center justify-center gap-1.5 shadow-xs cursor-pointer transition-all whitespace-nowrap"
            >
              <Plus className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>طلب توصيل خارجي</span>
            </button>
          )}
        </div>

        {/* Segmented Filter: الطلبات النشطة / السجل المكتمل والملغي */}
        <div
          role="tablist"
          aria-label="تصفية الطلبات حسب الحالة"
          data-testid="merchant-orders-quick-filter"
          className="grid grid-cols-2 sm:inline-flex items-center p-1 rounded-xl bg-slate-200/75 dark:bg-slate-800/90 gap-1"
        >
          {filterOptions.map((opt) => {
            const isActive = statusFilter === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                data-testid={`merchant-order-filter-${opt.id}`}
                onClick={() => setStatusFilter(opt.id)}
                className={`min-h-[38px] px-3 sm:px-4 py-1.5 rounded-lg text-xs font-extrabold whitespace-nowrap cursor-pointer transition-all flex items-center justify-center gap-1.5 ${
                  isActive
                    ? 'bg-white dark:bg-[#11192C] text-[#1D63D8] dark:text-[#60A5FA] shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <span>{opt.label}</span>
                <span
                  className={`font-mono-num text-[11px] ${
                    isActive
                      ? 'text-[#1D63D8] dark:text-[#60A5FA]'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  ({opt.count})
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Orders List */}
      {filteredOrders.length === 0 ? (
        <div
          data-testid="merchant-orders-empty-state"
          className="bg-white dark:bg-[#11192C] rounded-2xl border border-slate-200 dark:border-slate-800 py-12 px-4 text-center space-y-2.5"
        >
          <div className="w-12 h-12 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-400 dark:text-slate-500 flex items-center justify-center mx-auto">
            <Package className="w-6 h-6" aria-hidden="true" />
          </div>
          <p className="text-sm font-bold text-slate-700 dark:text-slate-200">
            {statusFilter === 'in_progress'
              ? 'لا توجد طلبات نشطة قيد التنفيذ حالياً.'
              : 'لا توجد طلبات مكتملة أو ملغاة ضمن السجل حتى الآن.'}
          </p>
          {statusFilter === 'in_progress' && counts.history > 0 && (
            <button
              type="button"
              onClick={() => setStatusFilter('history')}
              className="mt-1 inline-flex items-center justify-center h-9 px-4 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-xs font-extrabold text-slate-700 dark:text-slate-200 cursor-pointer transition-colors"
            >
              عرض السجل المكتمل والملغي ({counts.history})
            </button>
          )}
          {statusFilter === 'history' && counts.inProgress > 0 && (
            <button
              type="button"
              onClick={() => setStatusFilter('in_progress')}
              className="mt-1 inline-flex items-center justify-center h-9 px-4 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-xs font-extrabold text-slate-700 dark:text-slate-200 cursor-pointer transition-colors"
            >
              العودة إلى الطلبات النشطة ({counts.inProgress})
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5 items-start">
          {filteredOrders.map((order) => {
            const isExternal = isExternalDeliveryOrder(order);
            const externalNotes = getExternalOrderNotes(order);
            const isPrescription = order.orderType === 'prescription';
            const isGroceryList = order.orderType === 'grocery_list';
            const isMarketList = order.orderType === 'market_list';
            const isWrittenList = isGroceryList || isMarketList;
            const isCustomQuote = isCustomQuoteOrder(order);
            const rxApprovalStatus = getPrescriptionApprovalStatus(order);
            const isCancelledOrder = order.status === 'cancelled';
            const isUnpricedCustomQuote =
              !isCancelledOrder && isCustomQuote && rxApprovalStatus === 'pending_pricing';

            const statusMeta = getMerchantOrderStatusMeta(order);
            const cleanAddress = stripGpsCoordinatesFromAddress(order.customerAddress);
            const profitDisplay = getMerchantOrderNetProfitDisplay(order, merchant);

            return (
              <article
                key={order.id}
                data-testid={`merchant-inline-order-card-${order.id}`}
                className={`bg-white dark:bg-[#11192C] rounded-2xl border p-4 space-y-3 transition-colors ${
                  isCancelledOrder
                    ? 'border-red-200 dark:border-red-900/60 bg-red-50/30 dark:bg-red-950/15'
                    : isUnpricedCustomQuote || (order.status === 'pending_courier' && !order.merchantConfirmed)
                      ? 'border-[#1D63D8]/45 dark:border-[#60A5FA]/40 shadow-xs'
                      : isExternal
                        ? 'border-amber-300/80 dark:border-amber-700/60'
                        : 'border-slate-200 dark:border-slate-800'
                }`}
              >
                {/* Row 1: Order ID · Type + Clean Unboxed Status */}
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                    <span className="font-mono-num font-extrabold text-slate-900 dark:text-white">
                      {order.id}
                    </span>
                    {isExternal && (
                      <span
                        data-testid={`merchant-external-order-badge-${order.id}`}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-100 dark:bg-amber-950/70 border border-amber-300/80 dark:border-amber-700/70 text-amber-800 dark:text-amber-300 text-[11px] font-extrabold"
                      >
                        <Bike className="w-3 h-3 shrink-0" aria-hidden="true" />
                        <span>{EXTERNAL_DELIVERY_BADGE_LABEL}</span>
                      </span>
                    )}
                    <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">·</span>
                    <span className="font-bold text-slate-700 dark:text-slate-200">
                      {order.customerName}
                    </span>
                    {order.customerPhone && (
                      <>
                        <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">·</span>
                        <a
                          href={`tel:${order.customerPhone.replace(/[^\d+]/g, '')}`}
                          className="inline-flex items-center gap-1 font-mono-num font-semibold text-slate-500 hover:text-[#1D63D8] dark:text-slate-400 dark:hover:text-[#60A5FA] transition-colors"
                          dir="ltr"
                        >
                          <Phone className="w-3 h-3 shrink-0" aria-hidden="true" />
                          <span>{order.customerPhone}</span>
                        </a>
                      </>
                    )}
                  </div>

                  <span
                    data-testid={`merchant-inline-order-status-${order.id}`}
                    className={`text-xs font-extrabold whitespace-nowrap shrink-0 ${getStatusTextClass(
                      statusMeta.tone
                    )}`}
                  >
                    {statusMeta.label}
                  </span>
                </div>

                {/* Order Items & Clean Address */}
                <div className="space-y-1">
                  <div className="flex items-start gap-1.5">
                    {isPrescription && (
                      <Pill className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" aria-hidden="true" />
                    )}
                    {isWrittenList && (
                      <ClipboardList className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" aria-hidden="true" />
                    )}
                    <p className="text-sm font-extrabold text-slate-900 dark:text-white leading-snug">
                      {isExternal
                        ? externalNotes ||
                          (order.isPrepaidToMerchant
                            ? 'توصيل خارجي (تم الدفع للتاجر مسبقاً)'
                            : 'طلب توصيل خارجي')
                        : order.items.map((i) => `${i.name} (×${i.quantity})`).join('، ')}
                    </p>
                  </div>

                  <p className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 shrink-0" aria-hidden="true" />
                    <span className="truncate">{cleanAddress}</span>
                  </p>

                  {isExternal && (
                    <p className="text-xs font-mono-num text-slate-600 dark:text-slate-300">
                      أجرة التوصيل: <strong>{formatIQD(order.deliveryFee)}</strong>
                      {' · '}
                      المطلوب تحصيله من الزبون:{' '}
                      <strong className="text-[#1D63D8] dark:text-[#60A5FA]">
                        {formatIQD(order.total)}
                      </strong>
                      {order.isPrepaidToMerchant ? ' (توصيل فقط — مدفوع مسبقاً)' : ''}
                    </p>
                  )}
                </div>

                {/* Cancelled Notice */}
                {isCancelledOrder && (
                  <div className="rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200/80 dark:border-red-900/60 px-3 py-2 space-y-1">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="inline-flex items-center gap-1.5 font-extrabold text-red-700 dark:text-red-300">
                        <XCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        <span>
                          {order.cancelledBy === 'merchant' && isPrescription
                            ? 'تم رفض الوصفة من الصيدلية وإبلاغ الزبون'
                            : 'تم إلغاء الطلب — يُرجى عدم تجهيزه'}
                        </span>
                      </span>
                      {order.cancelledAt && (
                        <span className="font-mono-num text-[11px] font-semibold text-red-600/80 dark:text-red-300/80">
                          {formatCancellationTime(order.cancelledAt)}
                        </span>
                      )}
                    </div>
                    {order.cancellationReason && (
                      <p className="text-xs text-red-700/90 dark:text-red-200/90">
                        السبب: {order.cancellationReason}
                      </p>
                    )}
                  </div>
                )}

                {/* Prescription Details */}
                {isPrescription && (
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/60 p-3 flex items-start gap-3">
                    {order.prescriptionImage && (
                      <button
                        type="button"
                        onClick={() => onPreviewPrescription(order.prescriptionImage!)}
                        className="relative group w-16 h-16 rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 shrink-0 cursor-pointer"
                        aria-label={`معاينة صورة الوصفة الطبية للطلب ${order.id}`}
                      >
                        <ResilientImage
                          src={order.prescriptionImage}
                          alt={`وصفة طبية ${order.id}`}
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                        />
                        <span className="absolute inset-x-0 bottom-0 bg-black/65 text-white text-[10px] font-bold py-0.5 flex items-center justify-center gap-0.5">
                          <ZoomIn className="w-2.5 h-2.5" aria-hidden="true" />
                          <span>تكبير</span>
                        </span>
                      </button>
                    )}
                    <div className="min-w-0 flex-1 space-y-1 text-xs">
                      <p className="font-extrabold text-emerald-700 dark:text-emerald-400 flex items-center gap-1">
                        <FileText className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        <span>تفاصيل الوصفة الطبية</span>
                      </p>
                      <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                        {order.prescriptionNotes || 'بدون ملاحظات إضافية.'}
                      </p>
                    </div>
                  </div>
                )}

                {/* Written Grocery/Market List */}
                {isWrittenList && (
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/60 p-3 space-y-1.5 text-xs">
                    <p className="font-extrabold text-emerald-700 dark:text-emerald-400">
                      {isMarketList ? 'قائمة المشتريات' : 'قائمة المسواك'}
                    </p>
                    <p className="text-slate-800 dark:text-slate-100 font-semibold leading-relaxed whitespace-pre-line">
                      {order.groceryListText || 'لم تُرفق قائمة مكتوبة.'}
                    </p>
                    {order.prescriptionNotes && (
                      <p className="text-slate-500 dark:text-slate-400">
                        ملاحظات: {order.prescriptionNotes}
                      </p>
                    )}
                  </div>
                )}

                {/* Footer: Pricing Form OR Unified Net Profit + Primary Action */}
                {isUnpricedCustomQuote ? (
                  <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800 space-y-2">
                    <div className="flex flex-wrap items-end gap-2">
                      <div className="flex-1 min-w-[150px]">
                        <label
                          htmlFor={`inline-rx-price-${order.id}`}
                          className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1"
                        >
                          {isMarketList
                            ? 'سعر المشتريات (د.ع)'
                            : isGroceryList
                              ? 'سعر المسواك (د.ع)'
                              : 'سعر الأدوية (د.ع)'}
                        </label>
                        <input
                          id={`inline-rx-price-${order.id}`}
                          type="number"
                          min={250}
                          step={250}
                          placeholder={isMarketList ? 'مثال: 24500' : isGroceryList ? 'مثال: 11500' : 'مثال: 18500'}
                          value={prescriptionPrices[order.id] ?? ''}
                          onChange={(e) => {
                            const val = e.target.value;
                            setPrescriptionPrices((prev) => ({ ...prev, [order.id]: val }));
                            setPrescriptionErrors((prev) => ({ ...prev, [order.id]: '' }));
                          }}
                          className="w-full h-10 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-sm font-mono-num"
                        />
                      </div>

                      <button
                        type="button"
                        disabled={busyRejectOrderId === order.id}
                        onClick={() => {
                          const raw = Number(prescriptionPrices[order.id]);
                          const res = onPreparePrescriptionOrder(order.id, raw);
                          if (!res.ok) {
                            setPrescriptionErrors((prev) => ({
                              ...prev,
                              [order.id]: res.error ?? 'يرجى إدخال السعر الإجمالي بشكل صحيح',
                            }));
                          } else {
                            setRejectingOrderId((cur) => (cur === order.id ? null : cur));
                            onNotify(
                              isMarketList
                                ? `تم إرسال تسعيرة قائمة المشتريات ${order.id} إلى الزبون`
                                : isGroceryList
                                  ? `تم إرسال تسعيرة قائمة المسواك ${order.id} إلى الزبون`
                                  : `تم إرسال تسعيرة الوصفة الطبية ${order.id} إلى الزبون`
                            );
                          }
                        }}
                        className="h-10 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-extrabold cursor-pointer shrink-0 transition-colors"
                      >
                        إرسال السعر للزبون
                      </button>
                    </div>

                    {/* Pharmacy Prescription Rejection (Medication Unavailable) */}
                    {isPrescription && (
                      <div className="pt-1">
                        {rejectingOrderId === order.id ? (
                          <div
                            data-testid={`reject-prescription-confirm-box-${order.id}`}
                            className="rounded-xl border border-red-200 dark:border-red-900/70 bg-red-50/70 dark:bg-red-950/30 p-3 space-y-2.5"
                          >
                            <div className="space-y-1">
                              <label
                                htmlFor={`inline-rx-reject-reason-${order.id}`}
                                className="block text-[11px] font-extrabold text-red-700 dark:text-red-300"
                              >
                                سبب الرفض (سيصل إشعار للزبون):
                              </label>
                              <input
                                id={`inline-rx-reject-reason-${order.id}`}
                                data-testid={`reject-prescription-reason-${order.id}`}
                                type="text"
                                value={
                                  rejectionReasons[order.id] ?? DEFAULT_PHARMACY_UNAVAILABLE_REASON
                                }
                                onChange={(e) => {
                                  const val = e.target.value;
                                  setRejectionReasons((prev) => ({ ...prev, [order.id]: val }));
                                  setPrescriptionErrors((prev) => ({ ...prev, [order.id]: '' }));
                                }}
                                placeholder={DEFAULT_PHARMACY_UNAVAILABLE_REASON}
                                className="w-full h-9 px-3 rounded-lg border border-red-200 dark:border-red-800 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-xs font-semibold"
                              />
                            </div>

                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                data-testid={`confirm-reject-prescription-${order.id}`}
                                disabled={busyRejectOrderId === order.id}
                                onClick={async () => {
                                  setBusyRejectOrderId(order.id);
                                  setPrescriptionErrors((prev) => ({ ...prev, [order.id]: '' }));
                                  try {
                                    const reasonToSend = (
                                      rejectionReasons[order.id] ??
                                      DEFAULT_PHARMACY_UNAVAILABLE_REASON
                                    ).trim();
                                    const res = await onRejectPrescriptionByPharmacy(
                                      order.id,
                                      reasonToSend || DEFAULT_PHARMACY_UNAVAILABLE_REASON
                                    );
                                    if (!res.ok) {
                                      setPrescriptionErrors((prev) => ({
                                        ...prev,
                                        [order.id]: res.error ?? 'تعذر رفض الطلب في قاعدة البيانات',
                                      }));
                                    } else {
                                      setRejectingOrderId(null);
                                      onNotify(
                                        res.message ??
                                          `تم رفض طلب الوصفة ${order.id} وإبلاغ الزبون بعدم توفر الدواء`
                                      );
                                    }
                                  } finally {
                                    setBusyRejectOrderId(null);
                                  }
                                }}
                                className="flex-1 h-9 px-3 rounded-lg bg-red-600 hover:bg-red-700 disabled:opacity-60 text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                              >
                                <XCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                                <span>
                                  {busyRejectOrderId === order.id
                                    ? 'جاري الرفض...'
                                    : 'تأكيد الرفض وإبلاغ الزبون'}
                                </span>
                              </button>

                              <button
                                type="button"
                                data-testid={`cancel-reject-prescription-${order.id}`}
                                disabled={busyRejectOrderId === order.id}
                                onClick={() => setRejectingOrderId(null)}
                                className="h-9 px-3.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 text-xs font-bold cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                              >
                                تراجع
                              </button>
                            </div>
                          </div>
                        ) : (
                          <button
                            type="button"
                            data-testid={`reject-prescription-trigger-${order.id}`}
                            onClick={() => {
                              setRejectionReasons((prev) => ({
                                ...prev,
                                [order.id]:
                                  prev[order.id] ?? DEFAULT_PHARMACY_UNAVAILABLE_REASON,
                              }));
                              setPrescriptionErrors((prev) => ({ ...prev, [order.id]: '' }));
                              setRejectingOrderId(order.id);
                            }}
                            className="w-full h-10 px-4 rounded-xl border border-red-200 dark:border-red-900/70 bg-red-50/70 hover:bg-red-100/80 dark:bg-red-950/30 dark:hover:bg-red-950/55 text-red-700 dark:text-red-300 text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                          >
                            <XCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                            <span>رفض الطلب (الدواء غير متوفر)</span>
                          </button>
                        )}
                      </div>
                    )}

                    {prescriptionErrors[order.id] && (
                      <p role="alert" className="text-xs font-bold text-red-600 dark:text-red-400">
                        {prescriptionErrors[order.id]}
                      </p>
                    )}
                  </div>
                ) : !isCancelledOrder ? (
                  <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3 flex-wrap">
                    <div className="space-y-0.5">
                      <div className="flex items-baseline gap-1.5">
                        <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                          {isExternal && order.isPrepaidToMerchant
                            ? 'الفاتورة:'
                            : 'صافي الربح:'}
                        </span>
                        <span className="text-sm font-extrabold text-[#1D63D8] dark:text-[#60A5FA] font-mono-num">
                          {isExternal && order.isPrepaidToMerchant
                            ? 'مدفوعة مسبقاً'
                            : profitDisplay.netProfitFormatted}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-400 dark:text-slate-500 font-mono-num">
                        عمولة التطبيق: {profitDisplay.commissionFormatted}
                        {isExternal ? ' (معفي للطلبات الخارجية)' : ''}
                      </p>
                    </div>

                    {order.status === 'pending_courier' && !order.merchantConfirmed ? (
                      <button
                        type="button"
                        data-testid={`inline-confirm-order-${order.id}`}
                        onClick={() => {
                          onConfirmOrder(order.id);
                          onNotify(`تم تأكيد الطلب ${order.id} بنجاح`);
                        }}
                        className="h-10 px-4 rounded-xl bg-gradient-to-r from-[#2B7AE4] to-[#083B9C] hover:brightness-110 text-white text-xs font-extrabold cursor-pointer shadow-xs shrink-0 transition-all"
                      >
                        تأكيد الطلب
                      </button>
                    ) : rxApprovalStatus === 'pending_customer' ? (
                      <span className="inline-flex items-center gap-1 text-xs font-bold text-[#B45309] dark:text-[#F5D076]">
                        <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>بانتظار موافقة الزبون</span>
                      </span>
                    ) : rxApprovalStatus === 'rejected' ? (
                      <span className="inline-flex items-center gap-1 text-xs font-bold text-red-600 dark:text-red-400">
                        <X className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>مرفوض من الزبون</span>
                      </span>
                    ) : order.merchantConfirmed || order.status !== 'pending_courier' ? (
                      <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700 dark:text-emerald-400">
                        <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>
                          {order.status === 'delivered'
                            ? 'مكتمل'
                            : isExternal || isCustomQuote
                              ? 'جاهز للمندوب'
                              : 'تم التأكيد'}
                        </span>
                      </span>
                    ) : null}
                  </div>
                ) : null}
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
