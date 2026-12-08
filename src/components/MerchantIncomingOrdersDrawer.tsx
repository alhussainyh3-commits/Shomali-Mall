import { useState } from 'react';
import {
  Bell,
  CheckCircle2,
  ClipboardList,
  Clock,
  FileText,
  MapPin,
  Package,
  Pill,
  X,
  XCircle,
  ZoomIn,
} from 'lucide-react';
import type { Merchant, Order } from '../types/marketplace';
import {
  DEFAULT_PHARMACY_UNAVAILABLE_REASON,
  getPrescriptionApprovalStatus,
  isCustomQuoteOrder,
} from '../utils/prescriptionOrder';
import {
  getMerchantOrderNetProfitDisplay,
  getMerchantOrderStatusMeta,
  stripGpsCoordinatesFromAddress,
  type MerchantOrderStatusTone,
} from '../utils/merchantOrdersDisplay';
import { formatCancellationTime } from '../utils/orderCancellation';
import { useModalTransition } from '../hooks/useModalTransition';
import { ResilientImage } from './ResilientImage';

interface MerchantIncomingOrdersDrawerProps {
  merchant?: Merchant;
  isOpen: boolean;
  onClose: () => void;
  orders: Order[];
  actionableCount: number;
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

function getStatusBadgeClasses(tone: MerchantOrderStatusTone): string {
  switch (tone) {
    case 'warning':
      return 'bg-amber-50 dark:bg-amber-950/60 border-amber-200 dark:border-amber-800 text-[#9A6F1E] dark:text-[#F5D076]';
    case 'active':
      return 'bg-blue-50 dark:bg-blue-950/60 border-blue-200 dark:border-blue-800 text-[#1D63D8] dark:text-[#60A5FA]';
    case 'success':
      return 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300';
    case 'danger':
      return 'bg-red-50 dark:bg-red-950/60 border-red-200 dark:border-red-800 text-red-700 dark:text-red-300';
    case 'neutral':
    default:
      return 'bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300';
  }
}

export function MerchantIncomingOrdersDrawer({
  merchant,
  isOpen,
  onClose,
  orders,
  actionableCount,
  onConfirmOrder,
  onPreparePrescriptionOrder,
  onRejectPrescriptionByPharmacy,
  onPreviewPrescription,
  onNotify,
}: MerchantIncomingOrdersDrawerProps) {
  const [prescriptionPrices, setPrescriptionPrices] = useState<Record<string, string>>({});
  const [prescriptionErrors, setPrescriptionErrors] = useState<Record<string, string>>({});
  const [rejectingOrderId, setRejectingOrderId] = useState<string | null>(null);
  const [rejectionReasons, setRejectionReasons] = useState<Record<string, string>>({});
  const [busyRejectOrderId, setBusyRejectOrderId] = useState<string | null>(null);

  const { requestClose, backdropClass, sheetClass } = useModalTransition({
    isOpen,
    onClose,
  });

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="merchant-incoming-orders-drawer-title"
      data-testid="merchant-incoming-orders-drawer"
      className={`fixed inset-0 z-[70] w-full h-[100dvh] bg-white dark:bg-[#11192C] sm:bg-slate-950/60 sm:backdrop-blur-xs flex justify-end ${backdropClass}`}
      onClick={(e) => {
        if (e.target === e.currentTarget) requestClose();
      }}
    >
      <div
        className={`w-full sm:max-w-lg bg-white dark:bg-[#11192C] h-[100dvh] sm:h-full rounded-none shadow-none sm:shadow-2xl border-0 sm:border-r sm:border-slate-200 sm:dark:border-slate-800 flex flex-col overflow-hidden ${sheetClass}`}
      >
        {/* Sticky Drawer Header */}
        <div className="sticky top-0 z-20 shrink-0 bg-gradient-to-br from-[#3A84E3] via-[#1D63D8] to-[#033DA0] text-white px-4 sm:px-5 py-4 flex items-start justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0 flex-1">
            <div className="w-11 h-11 rounded-2xl bg-white/15 border border-white/25 flex items-center justify-center shrink-0">
              <Bell className="w-5 h-5 text-[#F5D076]" aria-hidden="true" />
            </div>
            <div className="min-w-0 flex-1">
              <h2
                id="merchant-incoming-orders-drawer-title"
                className="shomali-section-title font-extrabold leading-snug break-words"
              >
                قائمة الطلبات الواردة للمتجر ({orders.length})
              </h2>
              {actionableCount > 0 && (
                <p
                  data-testid="merchant-actionable-orders-summary"
                  className="shomali-subtext text-[#F5D076] font-extrabold font-mono-num"
                >
                  بانتظار تسعيرك أو تأكيدك: {actionableCount}
                </p>
              )}
            </div>
          </div>

          <button
            type="button"
            data-testid="close-merchant-orders-drawer-btn"
            onClick={requestClose}
            aria-label="إغلاق قائمة الطلبات الواردة"
            className="min-w-[44px] min-h-[44px] w-11 h-11 rounded-xl bg-white/15 hover:bg-white/25 flex items-center justify-center cursor-pointer shrink-0 transition-colors"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        {/* Orders List Body */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 pb-[calc(1.5rem+env(safe-area-inset-bottom,0px))] space-y-3">
          {orders.length === 0 ? (
            <div className="py-14 px-4 text-center space-y-3 rounded-3xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50">
              <div className="w-12 h-12 rounded-2xl bg-blue-50 dark:bg-blue-950/60 text-[#1D63D8] dark:text-[#60A5FA] flex items-center justify-center mx-auto">
                <Package className="w-6 h-6" aria-hidden="true" />
              </div>
              <p className="shomali-body font-bold text-slate-600 dark:text-slate-300">
                لا توجد طلبات واردة لهذا المتجر حتى الآن.
              </p>
            </div>
          ) : (
            orders.map((order) => {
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
                  data-testid={`merchant-order-card-${order.id}`}
                  className={`rounded-2xl border p-4 space-y-3 ${
                    isCancelledOrder
                      ? 'border-red-200 dark:border-red-900/70 bg-red-50/45 dark:bg-red-950/20'
                      : isCustomQuote
                        ? 'border-emerald-300 dark:border-emerald-800/80 bg-emerald-50/40 dark:bg-emerald-950/20'
                        : 'border-slate-200 dark:border-slate-700 bg-slate-50/80 dark:bg-slate-900/70'
                  }`}
                >
                  {/* Top Row: Order ID + Customer Name + Status Badge */}
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                      <span
                        data-testid={`merchant-order-id-${order.id}`}
                        className="font-mono-num shomali-subtext font-extrabold text-slate-900 dark:text-white"
                      >
                        {order.id}
                      </span>
                      <span className="text-slate-400">·</span>
                      <span
                        data-testid={`merchant-order-customer-${order.id}`}
                        className="shomali-subtext font-bold text-slate-700 dark:text-slate-200"
                      >
                        {order.customerName}
                      </span>
                      {isPrescription && (
                        <span
                          data-testid={`prescription-badge-${order.id}`}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-emerald-600 text-white shomali-badge font-extrabold"
                        >
                          <Pill className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>وصفة طبية</span>
                        </span>
                      )}
                      {isGroceryList && (
                        <span
                          data-testid={`grocery-list-badge-${order.id}`}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-emerald-600 text-white shomali-badge font-extrabold"
                        >
                          <ClipboardList className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>قائمة مسواك</span>
                        </span>
                      )}
                      {isMarketList && (
                        <span
                          data-testid={`market-list-badge-${order.id}`}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-emerald-600 text-white shomali-badge font-extrabold"
                        >
                          <ClipboardList className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>قائمة مشتريات</span>
                        </span>
                      )}
                    </div>

                    <span
                      data-testid={`merchant-order-status-${order.id}`}
                      className={`inline-flex items-center px-2.5 py-1 rounded-lg border shomali-badge font-extrabold shrink-0 ${getStatusBadgeClasses(
                        statusMeta.tone
                      )}`}
                    >
                      {statusMeta.label}
                    </span>
                  </div>

                  {/* Products & Clean Textual Address (No GPS coordinates) */}
                  <div className="space-y-1.5">
                    <p
                      data-testid={`merchant-order-items-${order.id}`}
                      className="shomali-card-title font-extrabold text-slate-900 dark:text-white leading-snug"
                    >
                      {order.items.map((i) => `${i.name} (×${i.quantity})`).join('، ')}
                    </p>
                    <p
                      data-testid={`merchant-order-address-${order.id}`}
                      className="shomali-subtext text-slate-600 dark:text-slate-300 flex items-center gap-1.5"
                    >
                      <MapPin className="w-3.5 h-3.5 text-[#1D63D8] dark:text-[#60A5FA] shrink-0" aria-hidden="true" />
                      <span>العنوان: {cleanAddress}</span>
                    </p>
                  </div>

                  {/* Cancelled Order Warning for Merchant (Prevent Preparation) */}
                  {isCancelledOrder && (
                    <div
                      data-testid={`merchant-cancelled-notice-${order.id}`}
                      className="rounded-xl border border-red-200 dark:border-red-800/80 bg-red-50 dark:bg-red-950/50 px-3.5 py-2.5 space-y-1"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-red-700 dark:text-red-300">
                          <XCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                          <span>
                            {order.cancelledBy === 'merchant' && isPrescription
                              ? 'تم رفض الوصفة من الصيدلية وإبلاغ الزبون'
                              : 'تم إلغاء الطلب — يُرجى عدم تجهيز هذا الطلب'}
                          </span>
                        </span>
                        {order.cancelledAt && (
                          <span className="text-[11px] font-bold text-red-600/80 dark:text-red-300/80 font-mono-num">
                            {formatCancellationTime(order.cancelledAt)}
                          </span>
                        )}
                      </div>
                      {order.cancellationReason && (
                        <p className="text-xs font-semibold text-red-700/90 dark:text-red-200/90">
                          سبب الإلغاء: {order.cancellationReason}
                        </p>
                      )}
                    </div>
                  )}

                  {/* Prescription Photo & Pharmacist Notes */}
                  {isPrescription && (
                    <div className="rounded-xl border border-emerald-200 dark:border-emerald-800/70 bg-white dark:bg-[#11192C] p-3 flex flex-wrap items-start gap-3">
                      {order.prescriptionImage && (
                        <button
                          type="button"
                          data-testid={`merchant-prescription-thumb-${order.id}`}
                          onClick={() => onPreviewPrescription(order.prescriptionImage!)}
                          className="relative group w-20 h-20 rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 shrink-0 cursor-pointer"
                          aria-label={`معاينة صورة الوصفة الطبية للطلب ${order.id}`}
                        >
                          <ResilientImage
                            src={order.prescriptionImage}
                            alt={`وصفة طبية ${order.id}`}
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                          />
                          <span className="absolute inset-x-0 bottom-0 bg-black/65 text-white shomali-badge font-bold py-0.5 flex items-center justify-center gap-1">
                            <ZoomIn className="w-3 h-3" aria-hidden="true" />
                            <span>تكبير</span>
                          </span>
                        </button>
                      )}
                      <div className="min-w-0 flex-1 space-y-1 shomali-subtext">
                        <p className="font-extrabold text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5">
                          <FileText className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          <span>تفاصيل الوصفة الطبية</span>
                        </p>
                        {order.prescriptionNotes ? (
                          <p className="text-slate-700 dark:text-slate-200 leading-relaxed">
                            {order.prescriptionNotes}
                          </p>
                        ) : (
                          <p className="text-slate-500 dark:text-slate-400">
                            بدون ملاحظات إضافية.
                          </p>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Customer Written Grocery or Market List */}
                  {isWrittenList && (
                    <div className="rounded-xl border border-emerald-200 dark:border-emerald-800/70 bg-white dark:bg-[#11192C] p-3 space-y-1.5 shomali-subtext">
                      <p className="font-extrabold text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5">
                        <ClipboardList className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        <span>
                          {isMarketList ? 'قائمة المشتريات' : 'قائمة المسواك'}
                        </span>
                      </p>
                      <div
                        data-testid={`merchant-grocery-list-text-${order.id}`}
                        className="rounded-lg bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 p-2.5 text-slate-800 dark:text-slate-100 font-semibold leading-relaxed whitespace-pre-line"
                      >
                        {order.groceryListText || 'لم تُرفق قائمة مكتوبة.'}
                      </div>
                      {order.prescriptionNotes && (
                        <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                          ملاحظات: {order.prescriptionNotes}
                        </p>
                      )}
                    </div>
                  )}

                  {/* Footer: Custom Quote Pricing Form OR Single Net Profit + Action Button */}
                  {isUnpricedCustomQuote ? (
                    <div
                      data-testid={`prescription-prepare-box-${order.id}`}
                      className="rounded-xl border border-emerald-300 dark:border-emerald-700/80 bg-white dark:bg-[#11192C] p-3 space-y-2.5"
                    >
                      <div className="flex flex-wrap items-end gap-2">
                        <div className="flex-1 min-w-[160px]">
                          <label
                            htmlFor={`rx-price-${order.id}`}
                            className="block shomali-subtext font-extrabold text-slate-700 dark:text-slate-200 mb-1"
                          >
                            {isMarketList
                              ? 'سعر المشتريات (د.ع)'
                              : isGroceryList
                                ? 'سعر المسواك (د.ع)'
                                : 'سعر الأدوية (د.ع)'}
                          </label>
                          <input
                            id={`rx-price-${order.id}`}
                            data-testid={`prescription-price-input-${order.id}`}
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
                            className="w-full h-10 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white shomali-body font-mono-num"
                          />
                        </div>

                        <button
                          type="button"
                          data-testid={`prepare-prescription-btn-${order.id}`}
                          disabled={busyRejectOrderId === order.id}
                          onClick={() => {
                            const raw = Number(prescriptionPrices[order.id]);
                            const res = onPreparePrescriptionOrder(order.id, raw);
                            if (!res.ok) {
                              setPrescriptionErrors((prev) => ({
                                ...prev,
                                [order.id]:
                                  res.error ?? 'يرجى إدخال السعر الإجمالي بشكل صحيح',
                              }));
                            } else {
                              setRejectingOrderId((cur) => (cur === order.id ? null : cur));
                              onNotify(
                                isMarketList
                                  ? `تم إرسال تسعيرة قائمة المشتريات ${order.id} إلى الزبون بانتظار موافقته`
                                  : isGroceryList
                                    ? `تم إرسال تسعيرة قائمة المسواك ${order.id} إلى الزبون بانتظار موافقته`
                                    : `تم إرسال تسعيرة الوصفة الطبية ${order.id} إلى الزبون بانتظار موافقته`
                              );
                            }
                          }}
                          className="h-10 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-extrabold shomali-btn cursor-pointer shadow-xs shrink-0"
                        >
                          إرسال السعر للزبون
                        </button>
                      </div>

                      {/* Pharmacy Prescription Rejection (Medication Unavailable) */}
                      {isPrescription && (
                        <div className="pt-1">
                          {rejectingOrderId === order.id ? (
                            <div
                              data-testid={`drawer-reject-prescription-confirm-box-${order.id}`}
                              className="rounded-xl border border-red-200 dark:border-red-900/70 bg-red-50/70 dark:bg-red-950/30 p-3 space-y-2.5"
                            >
                              <div className="space-y-1">
                                <label
                                  htmlFor={`drawer-rx-reject-reason-${order.id}`}
                                  className="block text-[11px] font-extrabold text-red-700 dark:text-red-300"
                                >
                                  سبب الرفض (سيصل إشعار للزبون):
                                </label>
                                <input
                                  id={`drawer-rx-reject-reason-${order.id}`}
                                  data-testid={`drawer-reject-prescription-reason-${order.id}`}
                                  type="text"
                                  value={
                                    rejectionReasons[order.id] ??
                                    DEFAULT_PHARMACY_UNAVAILABLE_REASON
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
                                  data-testid={`drawer-confirm-reject-prescription-${order.id}`}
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
                                          [order.id]:
                                            res.error ?? 'تعذر رفض الطلب في قاعدة البيانات',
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
                                  data-testid={`drawer-cancel-reject-prescription-${order.id}`}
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
                              data-testid={`drawer-reject-prescription-trigger-${order.id}`}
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
                        <p
                          role="alert"
                          className="shomali-subtext font-bold text-red-600 dark:text-red-400"
                        >
                          {prescriptionErrors[order.id]}
                        </p>
                      )}
                    </div>
                  ) : isCancelledOrder ? null : (
                    <div className="rounded-xl border border-[#C99535]/45 bg-white dark:bg-[#11192C] px-3.5 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
                      <div
                        data-testid={`merchant-order-net-profit-${order.id}`}
                        className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5"
                      >
                        <span className="shomali-subtext font-bold text-slate-600 dark:text-slate-300">
                          صافي الربح:
                        </span>
                        <span className="shomali-price font-extrabold text-[#1D63D8] dark:text-[#60A5FA] font-mono-num">
                          {profitDisplay.netProfitFormatted}
                        </span>
                        <span className="shomali-badge text-slate-500 dark:text-slate-400 font-mono-num">
                          (بعد خصم عمولة {profitDisplay.commissionFormatted})
                        </span>
                      </div>

                      {order.status === 'pending_courier' && !order.merchantConfirmed ? (
                        <button
                          type="button"
                          data-testid={`confirm-order-${order.id}`}
                          onClick={() => {
                            onConfirmOrder(order.id);
                            onNotify(`تم تأكيد الطلب ${order.id} بنجاح`);
                          }}
                          className="w-full sm:w-auto h-9 px-4 rounded-xl bg-gradient-to-r from-[#2B7AE4] to-[#083B9C] hover:brightness-110 text-white font-extrabold shomali-btn cursor-pointer shadow-xs shrink-0"
                        >
                          تأكيد الطلب
                        </button>
                      ) : rxApprovalStatus === 'pending_customer' ? (
                        <span
                          data-testid={`awaiting-customer-badge-${order.id}`}
                          className="inline-flex items-center justify-center gap-1 px-2.5 py-1 rounded-lg bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-800 shomali-badge font-extrabold text-[#9A6F1E] dark:text-[#F5D076] shrink-0 self-start sm:self-auto"
                        >
                          <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>بانتظار موافقة الزبون</span>
                        </span>
                      ) : rxApprovalStatus === 'rejected' ? (
                        <span
                          data-testid={`rejected-badge-${order.id}`}
                          className="inline-flex items-center justify-center gap-1 px-2.5 py-1 rounded-lg bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800 shomali-badge font-extrabold text-red-700 dark:text-red-300 shrink-0 self-start sm:self-auto"
                        >
                          <X className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>مرفوض</span>
                        </span>
                      ) : order.merchantConfirmed ? (
                        <span
                          data-testid={`confirmed-badge-${order.id}`}
                          className="inline-flex items-center justify-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 shomali-badge font-extrabold text-emerald-700 dark:text-emerald-300 shrink-0 self-start sm:self-auto"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>{isCustomQuote ? 'جاهز للمندوب ✓' : 'تم التأكيد ✓'}</span>
                        </span>
                      ) : null}
                    </div>
                  )}
                </article>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
