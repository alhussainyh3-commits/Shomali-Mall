import { useState } from 'react';
import {
  Ban,
  Bike,
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  Clock,
  FileText,
  MapPin,
  Package,
  Phone,
  Pill,
  ShieldAlert,
  Store,
  Truck,
  User,
  X,
} from 'lucide-react';
import type {
  AdminSettings,
  Courier,
  Merchant,
  Order,
  OrderTrackingStep,
} from '../../types/marketplace';
import {
  ADMIN_ORDER_STATUS_LABELS,
  formatOrderExactDateTimeAr,
  formatOrderRelativeTimeAr,
  isHistoryOrderStatus,
} from '../../utils/adminDashboard';
import {
  EXTERNAL_DELIVERY_BADGE_LABEL,
  isExternalDeliveryOrder,
} from '../../utils/externalDelivery';
import { formatIQD } from '../../utils/marketplace';
import { resolveActualOrderCommissions } from '../../utils/merchantBillingPlan';
import { FullScreenModal } from '../FullScreenModal';

export type OrderAdminActionResult = { ok: boolean; message?: string; error?: string };

export const QUICK_CANCEL_REASONS = [
  'الزبون لم يرد على الاتصال',
  'المتجر مغلق أو نفد الصنف المطلوب',
  'لا يتوفر مندوب في المنطقة حالياً',
  'طلب الزبون إلغاء الطلب عبر الدعم',
];

interface AdminOrderDetailsModalProps {
  order: Order;
  merchant?: Merchant;
  assignedCourier?: Courier;
  approvedCouriers: Courier[];
  settings: AdminSettings;
  nowMs: number;
  onClose: () => void;
  onAssignCourier: (
    orderId: string,
    courierId: string
  ) => OrderAdminActionResult | Promise<OrderAdminActionResult>;
  onChangeOrderStatus: (
    orderId: string,
    nextStatus: Extract<OrderTrackingStep, 'pending_courier' | 'at_store' | 'on_the_way' | 'delivered'>
  ) => OrderAdminActionResult | Promise<OrderAdminActionResult>;
  onCancelOrderWithReason: (
    orderId: string,
    reason: string
  ) => OrderAdminActionResult | Promise<OrderAdminActionResult>;
}

function getStatusBadgeStyle(status: OrderTrackingStep): string {
  switch (status) {
    case 'pending_courier':
      return 'bg-amber-500/15 border-amber-500/40 text-amber-300';
    case 'at_store':
      return 'bg-sky-500/15 border-sky-500/40 text-sky-300';
    case 'on_the_way':
      return 'bg-indigo-500/15 border-indigo-500/40 text-indigo-300';
    case 'delivered':
      return 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300';
    case 'cancelled':
      return 'bg-red-500/15 border-red-500/40 text-red-300';
  }
}

function sanitizeTelHref(phone?: string): string | null {
  if (!phone) return null;
  const cleaned = phone.replace(/[^\d+]/g, '');
  return cleaned.length >= 7 ? `tel:${cleaned}` : null;
}

export function AdminOrderDetailsModal({
  order,
  merchant,
  assignedCourier,
  approvedCouriers,
  settings,
  nowMs,
  onClose,
  onAssignCourier,
  onChangeOrderStatus,
  onCancelOrderWithReason,
}: AdminOrderDetailsModalProps) {
  const [busyAction, setBusyAction] = useState<'courier' | 'status' | 'cancel' | null>(null);
  const [actionError, setActionError] = useState('');
  const [showCancelForm, setShowCancelForm] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelError, setCancelError] = useState('');

  const isClosed = isHistoryOrderStatus(order.status);
  const isExternal = isExternalDeliveryOrder(order);
  const isPrescription = order.orderType === 'prescription' || Boolean(order.prescriptionImage);
  const isListOrder =
    order.orderType === 'grocery_list' ||
    order.orderType === 'market_list' ||
    Boolean(order.groceryListText?.trim());

  const resolvedCommission = resolveActualOrderCommissions(order, merchant, settings);
  const customerTel = sanitizeTelHref(order.customerPhone);
  const merchantPhone = merchant?.phone?.trim() || '';
  const merchantTel = sanitizeTelHref(merchantPhone);
  const courierPhone = assignedCourier?.phone?.trim() || '';
  const courierTel = sanitizeTelHref(courierPhone);

  const handleCourierChange = async (courierId: string) => {
    if (!courierId || busyAction) return;
    setActionError('');
    setBusyAction('courier');
    try {
      const res = await onAssignCourier(order.id, courierId);
      if (!res.ok) {
        setActionError(res.error ?? 'تعذر تعيين المندوب، يرجى المحاولة مجدداً');
      }
    } finally {
      setBusyAction(null);
    }
  };

  const handleStatusChange = async (
    nextStatus: Extract<OrderTrackingStep, 'pending_courier' | 'at_store' | 'on_the_way' | 'delivered'>
  ) => {
    if (busyAction || nextStatus === order.status) return;
    setActionError('');
    setBusyAction('status');
    try {
      const res = await onChangeOrderStatus(order.id, nextStatus);
      if (!res.ok) {
        setActionError(res.error ?? 'تعذر تحديث حالة الطلب، يرجى المحاولة مجدداً');
      }
    } finally {
      setBusyAction(null);
    }
  };

  const handleConfirmCancel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busyAction) return;
    const trimmed = cancelReason.trim();
    if (trimmed.length < 3) {
      setCancelError('يرجى كتابة سبب إلغاء الطلب لتوثيقه في السجل');
      return;
    }
    setCancelError('');
    setBusyAction('cancel');
    try {
      const res = await onCancelOrderWithReason(order.id, trimmed);
      if (!res.ok) {
        setCancelError(res.error ?? 'تعذر إلغاء الطلب في قاعدة البيانات، يرجى المحاولة مجدداً');
        return;
      }
      setShowCancelForm(false);
      setCancelReason('');
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <FullScreenModal
      onClose={onClose}
      ariaLabelledBy="admin-order-details-title"
      testId="admin-order-details-modal"
      maxWidthClass="sm:max-w-2xl"
      surface="dark"
    >
      {({ requestClose }) => (
        <>
          {/* Sticky Header */}
          <div className="sticky top-0 z-20 shrink-0 px-4 sm:px-5 py-3.5 sm:py-4 border-b border-slate-800 bg-[#121722] flex items-start justify-between gap-3">
            <div className="min-w-0 space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <h3
                  id="admin-order-details-title"
                  className="text-base font-extrabold text-white font-mono-num"
                >
                  {order.id}
                </h3>
                <span
                  data-testid="admin-order-details-status-badge"
                  className={`px-2 py-0.5 rounded-lg border text-[11px] font-extrabold ${getStatusBadgeStyle(
                    order.status
                  )}`}
                >
                  {ADMIN_ORDER_STATUS_LABELS[order.status]}
                </span>
                {isExternal && (
                  <span className="px-2 py-0.5 rounded-lg bg-amber-500/20 border border-amber-500/40 text-amber-300 text-[11px] font-extrabold inline-flex items-center gap-1">
                    <Truck className="w-3 h-3" aria-hidden="true" />
                    <span>{EXTERNAL_DELIVERY_BADGE_LABEL}</span>
                  </span>
                )}
                {isPrescription && (
                  <span className="px-2 py-0.5 rounded-lg bg-teal-500/15 border border-teal-500/40 text-teal-300 text-[11px] font-extrabold inline-flex items-center gap-1">
                    <Pill className="w-3 h-3" aria-hidden="true" />
                    <span>وصفة طبية</span>
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-400">
                <span
                  data-testid="admin-order-details-exact-time"
                  className="inline-flex items-center gap-1 font-mono-num"
                >
                  <CalendarClock className="w-3.5 h-3.5 text-[#F5D076] shrink-0" aria-hidden="true" />
                  <span>{formatOrderExactDateTimeAr(order.createdAt)}</span>
                </span>
                <span className="text-slate-600" aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1 text-slate-300 font-semibold">
                  <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                  <span>{formatOrderRelativeTimeAr(order.createdAt, nowMs)}</span>
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={requestClose}
              aria-label="إغلاق نافذة تفاصيل الطلب"
              data-testid="admin-order-details-close-btn"
              className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 flex items-center justify-center shrink-0 cursor-pointer transition-colors"
            >
              <X className="w-5 h-5" aria-hidden="true" />
            </button>
          </div>

          {/* Scrollable Body */}
          <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-5 space-y-5">
            {/* Parties & Quick Call Cards */}
            <section aria-label="بيانات الاتصال السريع" className="space-y-2.5">
              <h4 className="text-xs font-extrabold text-slate-300 flex items-center gap-1.5">
                <Phone className="w-3.5 h-3.5 text-[#F5D076]" aria-hidden="true" />
                <span>أطراف الطلب والاتصال السريع</span>
              </h4>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {/* Customer */}
                <div className="rounded-xl bg-[#0B0E14] border border-slate-800 p-3 flex flex-col justify-between gap-2.5">
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-400">
                      <User className="w-3.5 h-3.5 text-amber-400 shrink-0" aria-hidden="true" />
                      <span>الزبون</span>
                    </div>
                    <p className="text-xs font-extrabold text-white truncate">{order.customerName}</p>
                    <p className="text-[11px] text-slate-400 font-mono-num text-right" dir="ltr">
                      {order.customerPhone || 'غير مسجل'}
                    </p>
                    <p className="text-[11px] text-slate-400 leading-snug flex items-start gap-1 pt-0.5">
                      <MapPin className="w-3 h-3 text-slate-500 shrink-0 mt-0.5" aria-hidden="true" />
                      <span className="break-words">{order.customerAddress}</span>
                    </p>
                  </div>
                  {customerTel && (
                    <a
                      href={customerTel}
                      data-testid="admin-order-call-customer"
                      aria-label={`اتصال بالزبون ${order.customerName}`}
                      className="h-8 px-2.5 rounded-lg bg-emerald-600/15 hover:bg-emerald-600/25 border border-emerald-500/35 text-emerald-300 text-[11px] font-extrabold inline-flex items-center justify-center gap-1.5 transition-colors"
                    >
                      <Phone className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>اتصال بالزبون</span>
                    </a>
                  )}
                </div>

                {/* Merchant */}
                <div className="rounded-xl bg-[#0B0E14] border border-slate-800 p-3 flex flex-col justify-between gap-2.5">
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-400">
                      <Store className="w-3.5 h-3.5 text-sky-400 shrink-0" aria-hidden="true" />
                      <span>المتجر</span>
                    </div>
                    <p className="text-xs font-extrabold text-white truncate">{order.merchantName}</p>
                    <p className="text-[11px] text-slate-400 font-mono-num text-right" dir="ltr">
                      {merchantPhone || 'لا يوجد رقم هاتف'}
                    </p>
                    {merchant?.address && (
                      <p className="text-[11px] text-slate-500 truncate">{merchant.address}</p>
                    )}
                  </div>
                  {merchantTel ? (
                    <a
                      href={merchantTel}
                      data-testid="admin-order-call-merchant"
                      aria-label={`اتصال بالمتجر ${order.merchantName}`}
                      className="h-8 px-2.5 rounded-lg bg-sky-600/15 hover:bg-sky-600/25 border border-sky-500/35 text-sky-300 text-[11px] font-extrabold inline-flex items-center justify-center gap-1.5 transition-colors"
                    >
                      <Phone className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>اتصال بالمتجر</span>
                    </a>
                  ) : (
                    <span className="text-[11px] text-slate-500 text-center py-1">
                      الرقم غير متوفر
                    </span>
                  )}
                </div>

                {/* Courier */}
                <div className="rounded-xl bg-[#0B0E14] border border-slate-800 p-3 flex flex-col justify-between gap-2.5">
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-400">
                      <Bike className="w-3.5 h-3.5 text-indigo-400 shrink-0" aria-hidden="true" />
                      <span>المندوب</span>
                    </div>
                    <p
                      data-testid="admin-order-details-courier-name"
                      className="text-xs font-extrabold text-white truncate"
                    >
                      {assignedCourier?.name ?? order.courierName ?? 'بانتظار تعيين مندوب'}
                    </p>
                    <p className="text-[11px] text-slate-400 font-mono-num text-right" dir="ltr">
                      {courierPhone || (order.courierId ? 'الرقم غير مسجل' : '—')}
                    </p>
                    {assignedCourier?.vehicleInfo && (
                      <p className="text-[11px] text-slate-500 truncate">
                        {assignedCourier.vehicleInfo}
                      </p>
                    )}
                  </div>
                  {courierTel ? (
                    <a
                      href={courierTel}
                      data-testid="admin-order-call-courier"
                      aria-label={`اتصال بالمندوب ${assignedCourier?.name ?? order.courierName ?? ''}`}
                      className="h-8 px-2.5 rounded-lg bg-indigo-600/15 hover:bg-indigo-600/25 border border-indigo-500/35 text-indigo-300 text-[11px] font-extrabold inline-flex items-center justify-center gap-1.5 transition-colors"
                    >
                      <Phone className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>اتصال بالمندوب</span>
                    </a>
                  ) : (
                    <span className="text-[11px] text-slate-500 text-center py-1">
                      {order.courierId ? 'الرقم غير متوفر' : 'لم يُعيّن بعد'}
                    </span>
                  )}
                </div>
              </div>
            </section>

            {/* Order Items / Prescription / List / External Delivery Details */}
            <section aria-label="تفاصيل ومحتويات الطلب" className="space-y-2.5">
              <h4 className="text-xs font-extrabold text-slate-300 flex items-center gap-1.5">
                <Package className="w-3.5 h-3.5 text-[#F5D076]" aria-hidden="true" />
                <span>محتويات وتفاصيل الطلب</span>
              </h4>

              <div className="rounded-xl bg-[#0B0E14] border border-slate-800 p-3.5 space-y-3">
                {/* External delivery summary */}
                {isExternal && (
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-bold text-amber-300">طلب توصيل خارجي من المتجر</span>
                      <span
                        className={`px-2 py-0.5 rounded-md text-[11px] font-extrabold border ${
                          order.isPrepaidToMerchant
                            ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                            : 'bg-slate-800 border-slate-700 text-slate-200'
                        }`}
                      >
                        {order.isPrepaidToMerchant
                          ? 'مدفوع للتاجر مسبقاً (تحصيل التوصيل فقط)'
                          : 'تحصيل مبلغ الفاتورة + التوصيل عند الاستلام'}
                      </span>
                    </div>
                    {order.externalNotes?.trim() && (
                      <div className="rounded-lg bg-[#121722] border border-slate-800 p-2.5 text-xs text-slate-200 leading-relaxed">
                        <span className="text-[11px] font-bold text-slate-400 block mb-1">
                          ملاحظات التاجر للمندوب:
                        </span>
                        {order.externalNotes}
                      </div>
                    )}
                  </div>
                )}

                {/* Prescription image & notes */}
                {isPrescription && (
                  <div className="space-y-2.5">
                    {order.prescriptionImage && (
                      <div className="rounded-xl overflow-hidden border border-slate-800 bg-black/40">
                        <img
                          src={order.prescriptionImage}
                          alt="صورة الوصفة الطبية المرفقة"
                          className="w-full max-h-60 object-contain"
                        />
                      </div>
                    )}
                    {order.prescriptionNotes?.trim() && (
                      <div className="rounded-lg bg-[#121722] border border-slate-800 p-2.5 text-xs text-slate-200 leading-relaxed">
                        <span className="text-[11px] font-bold text-teal-300 flex items-center gap-1 mb-1">
                          <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>ملاحظات الوصفة:</span>
                        </span>
                        {order.prescriptionNotes}
                      </div>
                    )}
                  </div>
                )}

                {/* Written grocery / market list */}
                {isListOrder && order.groceryListText?.trim() && (
                  <div className="rounded-lg bg-[#121722] border border-slate-800 p-3 text-xs text-slate-200 whitespace-pre-line leading-relaxed">
                    <span className="text-[11px] font-bold text-[#F5D076] flex items-center gap-1 mb-1.5">
                      <ClipboardList className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>قائمة الطلب المكتوبة:</span>
                    </span>
                    {order.groceryListText}
                  </div>
                )}

                {/* Standard ordered items */}
                {order.items.length > 0 && (
                  <div className="divide-y divide-slate-800/80">
                    {order.items.map((item, idx) => (
                      <div
                        key={`${item.productId ?? item.name}-${idx}`}
                        className="py-2.5 first:pt-0 last:pb-0 flex items-center justify-between gap-3"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          {item.image ? (
                            <img
                              src={item.image}
                              alt={item.name}
                              className="w-10 h-10 rounded-lg object-cover border border-slate-800 shrink-0 bg-slate-900"
                            />
                          ) : (
                            <div className="w-10 h-10 rounded-lg bg-slate-800/80 border border-slate-700 flex items-center justify-center shrink-0 text-slate-400">
                              <Package className="w-4 h-4" aria-hidden="true" />
                            </div>
                          )}
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-white truncate">{item.name}</p>
                            <p className="text-[11px] text-slate-400 font-mono-num">
                              {formatIQD(item.price)} × {item.quantity}
                            </p>
                          </div>
                        </div>
                        <span className="text-xs font-extrabold font-mono-num text-[#F5D076] shrink-0">
                          {formatIQD(item.price * item.quantity)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                {/* Financial Summary */}
                <div className="pt-3 border-t border-slate-800 space-y-1.5 text-xs">
                  <div className="flex items-center justify-between text-slate-400">
                    <span>{isExternal ? 'مبلغ الفاتورة' : 'مجموع المنتجات'}</span>
                    <span className="font-mono-num font-bold text-slate-200">
                      {formatIQD(order.subtotal)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-slate-400">
                    <span>أجرة التوصيل</span>
                    <span className="font-mono-num font-bold text-slate-200">
                      {formatIQD(order.deliveryFee)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-slate-400">
                    <span>عمولة التطبيق</span>
                    <span className="font-mono-num font-bold text-slate-300">
                      {formatIQD(resolvedCommission.totalAppCommission)}
                    </span>
                  </div>
                  <div className="pt-1.5 border-t border-slate-800/80 flex items-center justify-between text-sm font-extrabold">
                    <span className="text-white">الإجمالي الكلي</span>
                    <span className="font-mono-num text-[#F5D076]">{formatIQD(order.total)}</span>
                  </div>
                </div>
              </div>
            </section>

            {/* Cancelled reason alert (for cancelled orders) */}
            {order.status === 'cancelled' && (
              <div className="rounded-xl bg-red-950/35 border border-red-800/60 p-3.5 space-y-1">
                <div className="flex items-center gap-1.5 text-xs font-extrabold text-red-300">
                  <Ban className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>تم إلغاء هذا الطلب</span>
                </div>
                {order.cancellationReason && (
                  <p className="text-xs text-red-200/90 leading-relaxed">
                    السبب الموثّق: {order.cancellationReason}
                  </p>
                )}
              </div>
            )}

            {/* Delivered confirmation banner */}
            {order.status === 'delivered' && (
              <div className="rounded-xl bg-emerald-950/30 border border-emerald-800/50 p-3.5 flex items-center gap-2 text-xs font-bold text-emerald-300">
                <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>تم تسليم هذا الطلب بنجاح وأرشفته ضمن السجل السابق.</span>
              </div>
            )}

            {/* Active Order Admin Control Panel */}
            {!isClosed && (
              <section
                aria-label="أدوات التحكم الإداري للطلب"
                data-testid="admin-order-details-controls"
                className="rounded-2xl bg-[#161C2A] border border-slate-700/80 p-4 space-y-4"
              >
                <div className="flex items-center gap-2">
                  <ShieldAlert className="w-4 h-4 text-[#F5D076] shrink-0" aria-hidden="true" />
                  <h4 className="text-xs sm:text-sm font-extrabold text-white">
                    التحكم الإداري بالطلب النشط
                  </h4>
                </div>

                {actionError && (
                  <p role="alert" className="text-xs font-bold text-red-400">
                    {actionError}
                  </p>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {/* Manual Courier Assignment */}
                  <div className="space-y-1.5">
                    <label
                      htmlFor="admin-modal-assign-courier"
                      className="block text-[11px] font-bold text-slate-300"
                    >
                      تعيين أو تغيير المندوب يدوياً
                    </label>
                    <select
                      id="admin-modal-assign-courier"
                      data-testid="admin-modal-assign-courier"
                      disabled={busyAction !== null}
                      value={order.courierId ?? ''}
                      onChange={(e) => handleCourierChange(e.target.value)}
                      className="w-full h-10 px-3 rounded-xl bg-[#0B0E14] border border-slate-700 focus:border-[#D4A243] focus:outline-none text-xs font-bold text-white disabled:opacity-60"
                    >
                      <option value="">-- اختر مندوباً --</option>
                      {approvedCouriers.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name} ({c.isAvailable !== false ? 'متاح' : 'غير متاح'})
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Manual Status Update */}
                  <div className="space-y-1.5">
                    <label
                      htmlFor="admin-modal-change-status"
                      className="block text-[11px] font-bold text-slate-300"
                    >
                      تغيير حالة الطلب
                    </label>
                    <select
                      id="admin-modal-change-status"
                      data-testid="admin-modal-change-status"
                      disabled={busyAction !== null}
                      value={order.status}
                      onChange={(e) =>
                        handleStatusChange(
                          e.target.value as Extract<
                            OrderTrackingStep,
                            'pending_courier' | 'at_store' | 'on_the_way' | 'delivered'
                          >
                        )
                      }
                      className="w-full h-10 px-3 rounded-xl bg-[#0B0E14] border border-slate-700 focus:border-[#D4A243] focus:outline-none text-xs font-extrabold text-white disabled:opacity-60"
                    >
                      <option value="pending_courier">جديد</option>
                      <option value="at_store">قيد التجهيز</option>
                      <option value="on_the_way">في الطريق</option>
                      <option value="delivered">مكتمل (تم التسليم)</option>
                    </select>
                  </div>
                </div>

                {/* Cancel Order With Reason Section */}
                <div className="pt-3 border-t border-slate-800">
                  {!showCancelForm ? (
                    <button
                      type="button"
                      data-testid="admin-modal-open-cancel-btn"
                      onClick={() => {
                        setShowCancelForm(true);
                        setCancelError('');
                      }}
                      className="w-full sm:w-auto h-10 px-4 rounded-xl bg-red-500/15 hover:bg-red-500/25 border border-red-500/35 text-red-300 text-xs font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
                    >
                      <Ban className="w-4 h-4" aria-hidden="true" />
                      <span>إلغاء الطلب مع كتابة السبب</span>
                    </button>
                  ) : (
                    <form onSubmit={handleConfirmCancel} className="space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-extrabold text-red-300">
                          تأكيد إلغاء الطلب مع توثيق السبب
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setShowCancelForm(false);
                            setCancelError('');
                          }}
                          className="text-[11px] font-bold text-slate-400 hover:text-slate-200 cursor-pointer"
                        >
                          تراجع
                        </button>
                      </div>

                      <div className="flex flex-wrap gap-1.5">
                        {QUICK_CANCEL_REASONS.map((preset) => (
                          <button
                            key={preset}
                            type="button"
                            onClick={() => {
                              setCancelReason(preset);
                              setCancelError('');
                            }}
                            className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer ${
                              cancelReason === preset
                                ? 'bg-[#D4A243] text-black border-[#D4A243]'
                                : 'bg-[#0B0E14] text-slate-300 border-slate-700 hover:border-slate-500'
                            }`}
                          >
                            {preset}
                          </button>
                        ))}
                      </div>

                      <div>
                        <label
                          htmlFor="admin-modal-cancel-reason-input"
                          className="sr-only"
                        >
                          سبب إلغاء الطلب
                        </label>
                        <textarea
                          id="admin-modal-cancel-reason-input"
                          data-testid="admin-modal-cancel-reason-input"
                          rows={2}
                          value={cancelReason}
                          onChange={(e) => {
                            setCancelReason(e.target.value);
                            if (cancelError) setCancelError('');
                          }}
                          placeholder="اكتب سبب الإلغاء الإداري..."
                          className="w-full p-3 rounded-xl bg-[#0B0E14] border border-slate-700 focus:border-red-400 focus:outline-none text-xs sm:text-sm text-white placeholder:text-slate-500"
                        />
                      </div>

                      {cancelError && (
                        <p
                          role="alert"
                          data-testid="admin-modal-cancel-error"
                          className="text-xs font-bold text-red-400"
                        >
                          {cancelError}
                        </p>
                      )}

                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          disabled={busyAction === 'cancel'}
                          onClick={() => setShowCancelForm(false)}
                          className="h-9 px-3.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold cursor-pointer"
                        >
                          إلغاء الإجراء
                        </button>
                        <button
                          type="submit"
                          disabled={busyAction === 'cancel'}
                          data-testid="admin-modal-confirm-cancel-btn"
                          className="h-9 px-4 rounded-xl bg-red-600 hover:bg-red-500 disabled:opacity-60 text-white text-xs font-extrabold cursor-pointer"
                        >
                          {busyAction === 'cancel' ? 'جاري الإلغاء...' : 'تأكيد إلغاء الطلب'}
                        </button>
                      </div>
                    </form>
                  )}
                </div>
              </section>
            )}
          </div>
        </>
      )}
    </FullScreenModal>
  );
}
