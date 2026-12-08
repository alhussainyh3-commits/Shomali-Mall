import { useEffect, useMemo, useState } from 'react';
import {
  Ban,
  Bike,
  ChevronLeft,
  Clock,
  Eye,
  History,
  MapPin,
  Radio,
  Search,
  Store,
  X,
} from 'lucide-react';
import type { AppState, Order, OrderTrackingStep } from '../../types/marketplace';
import {
  EXTERNAL_DELIVERY_BADGE_LABEL,
  isExternalDeliveryOrder,
} from '../../utils/externalDelivery';
import { formatIQD } from '../../utils/marketplace';
import { getCourierStatus } from '../../utils/courierAuth';
import {
  ADMIN_ORDER_STATUS_LABELS,
  filterAdminOrdersByScope,
  formatOrderRelativeTimeAr,
  isActiveOrderStatus,
  isHistoryOrderStatus,
  type AdminOrderStatusFilter,
  type AdminOrdersViewScope,
} from '../../utils/adminDashboard';
import { resolveActualOrderCommissions } from '../../utils/merchantBillingPlan';
import { FullScreenModal } from '../FullScreenModal';
import {
  AdminOrderDetailsModal,
  QUICK_CANCEL_REASONS,
  type OrderAdminActionResult,
} from './AdminOrderDetailsModal';

interface AdminOrdersSectionProps {
  state: AppState;
  initialQuery?: string;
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

const ACTIVE_STATUS_FILTERS: Array<{ id: AdminOrderStatusFilter; label: string }> = [
  { id: 'all', label: 'الكل' },
  { id: 'pending_courier', label: 'جديد' },
  { id: 'at_store', label: 'قيد التجهيز' },
  { id: 'on_the_way', label: 'في الطريق' },
];

const HISTORY_STATUS_FILTERS: Array<{ id: AdminOrderStatusFilter; label: string }> = [
  { id: 'all', label: 'الكل' },
  { id: 'delivered', label: 'مكتمل' },
  { id: 'cancelled', label: 'ملغى' },
];

function getStatusColorClass(status: OrderTrackingStep): string {
  switch (status) {
    case 'pending_courier':
      return 'text-amber-400';
    case 'at_store':
      return 'text-sky-400';
    case 'on_the_way':
      return 'text-indigo-400';
    case 'delivered':
      return 'text-emerald-400';
    case 'cancelled':
      return 'text-red-400';
  }
}

function getStatusPillClass(status: OrderTrackingStep): string {
  switch (status) {
    case 'pending_courier':
      return 'bg-amber-500/15 border-amber-500/35 text-amber-300';
    case 'at_store':
      return 'bg-sky-500/15 border-sky-500/35 text-sky-300';
    case 'on_the_way':
      return 'bg-indigo-500/15 border-indigo-500/35 text-indigo-300';
    case 'delivered':
      return 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300';
    case 'cancelled':
      return 'bg-red-500/15 border-red-500/35 text-red-300';
  }
}

export function AdminOrdersSection({
  state,
  initialQuery = '',
  onAssignCourier,
  onChangeOrderStatus,
  onCancelOrderWithReason,
}: AdminOrdersSectionProps) {
  const [scopeTab, setScopeTab] = useState<AdminOrdersViewScope>('active');
  const [searchQuery, setSearchQuery] = useState(initialQuery);
  const [statusFilter, setStatusFilter] = useState<AdminOrderStatusFilter>('all');
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const [cancellingOrder, setCancellingOrder] = useState<Order | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelError, setCancelError] = useState('');
  const [cancelSubmitting, setCancelSubmitting] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const approvedCouriers = useMemo(
    () => state.couriers.filter((c) => getCourierStatus(c) === 'approved'),
    [state.couriers]
  );

  const courierById = useMemo(
    () => new Map(state.couriers.map((c) => [c.id, c])),
    [state.couriers]
  );

  const merchantById = useMemo(
    () => new Map(state.merchants.map((m) => [m.id, m])),
    [state.merchants]
  );

  const counts = useMemo(() => {
    let activeTotal = 0;
    let historyTotal = 0;
    const byStatus: Record<OrderTrackingStep, number> = {
      pending_courier: 0,
      at_store: 0,
      on_the_way: 0,
      delivered: 0,
      cancelled: 0,
    };
    for (const o of state.orders) {
      byStatus[o.status] += 1;
      if (isActiveOrderStatus(o.status)) {
        activeTotal += 1;
      } else if (isHistoryOrderStatus(o.status)) {
        historyTotal += 1;
      }
    }
    return { activeTotal, historyTotal, byStatus };
  }, [state.orders]);

  const activeFiltersList =
    scopeTab === 'active' ? ACTIVE_STATUS_FILTERS : HISTORY_STATUS_FILTERS;

  const filteredOrders = useMemo(
    () => filterAdminOrdersByScope(state.orders, searchQuery, scopeTab, statusFilter),
    [state.orders, searchQuery, scopeTab, statusFilter]
  );

  const selectedOrder = useMemo(
    () => (selectedOrderId ? state.orders.find((o) => o.id === selectedOrderId) ?? null : null),
    [state.orders, selectedOrderId]
  );

  const handleSwitchScope = (nextScope: AdminOrdersViewScope) => {
    if (nextScope === scopeTab) return;
    setScopeTab(nextScope);
    setStatusFilter('all');
  };

  const handleConfirmCancel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cancellingOrder || cancelSubmitting) return;
    const trimmed = cancelReason.trim();
    if (trimmed.length < 3) {
      setCancelError('يرجى كتابة سبب إلغاء الطلب لتوثيقه في السجل');
      return;
    }
    setCancelError('');
    setCancelSubmitting(true);
    try {
      const res = await onCancelOrderWithReason(cancellingOrder.id, trimmed);
      if (!res.ok) {
        setCancelError(res.error ?? 'تعذر إلغاء الطلب في قاعدة البيانات، يرجى المحاولة مجدداً');
        return;
      }
      setCancellingOrder(null);
      setCancelReason('');
      setCancelError('');
    } finally {
      setCancelSubmitting(false);
    }
  };

  return (
    <section
      aria-labelledby="admin-orders-heading"
      data-testid="admin-section-orders"
      className="space-y-4 sm:space-y-5"
    >
      {/* Primary Active vs History Scope Tabs */}
      <div
        role="tablist"
        aria-label="نطاق عرض الطلبات"
        data-testid="admin-orders-scope-tabs"
        className="grid grid-cols-[1.28fr_1fr] sm:grid-cols-2 gap-1.5 sm:gap-2 p-1.5 rounded-2xl bg-[#121722] border border-slate-800"
      >
        <button
          type="button"
          role="tab"
          aria-selected={scopeTab === 'active'}
          data-testid="admin-orders-tab-active"
          onClick={() => handleSwitchScope('active')}
          className={`min-h-[42px] sm:min-h-[44px] px-2 sm:px-3 py-2 rounded-xl text-[11px] sm:text-sm font-extrabold inline-flex items-center justify-center gap-1.5 sm:gap-2 transition-colors cursor-pointer whitespace-nowrap ${
            scopeTab === 'active'
              ? 'bg-[#D4A243] text-black shadow-sm'
              : 'bg-transparent text-slate-300 hover:bg-slate-800/70 hover:text-white'
          }`}
        >
          <Radio
            className={`w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0 ${
              scopeTab === 'active' ? 'text-black' : 'text-emerald-400'
            }`}
            aria-hidden="true"
          />
          <span>الطلبات النشطة الآن</span>
          <span
            data-testid="admin-orders-tab-active-count"
            className={`min-w-[20px] sm:min-w-[22px] h-5 px-1.5 rounded-md font-mono-num text-[11px] font-extrabold inline-flex items-center justify-center shrink-0 ${
              scopeTab === 'active'
                ? 'bg-black/15 text-black'
                : 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
            }`}
          >
            {counts.activeTotal}
          </span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={scopeTab === 'history'}
          data-testid="admin-orders-tab-history"
          onClick={() => handleSwitchScope('history')}
          className={`min-h-[42px] sm:min-h-[44px] px-2 sm:px-3 py-2 rounded-xl text-[11px] sm:text-sm font-extrabold inline-flex items-center justify-center gap-1.5 sm:gap-2 transition-colors cursor-pointer whitespace-nowrap ${
            scopeTab === 'history'
              ? 'bg-[#D4A243] text-black shadow-sm'
              : 'bg-transparent text-slate-300 hover:bg-slate-800/70 hover:text-white'
          }`}
        >
          <History className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" aria-hidden="true" />
          <span>السجل السابق</span>
          <span
            data-testid="admin-orders-tab-history-count"
            className={`min-w-[20px] sm:min-w-[22px] h-5 px-1.5 rounded-md font-mono-num text-[11px] font-extrabold inline-flex items-center justify-center shrink-0 ${
              scopeTab === 'history'
                ? 'bg-black/15 text-black'
                : 'bg-slate-800 text-slate-300 border border-slate-700'
            }`}
          >
            {counts.historyTotal}
          </span>
        </button>
      </div>

      {/* Search & Wrapped Status Filter Toolbar */}
      <div className="rounded-2xl bg-[#121722] border border-slate-800 p-4 sm:p-5 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <h2 id="admin-orders-heading" className="text-sm sm:text-base font-extrabold text-white">
              {scopeTab === 'active'
                ? `الطلبات النشطة الآن (${filteredOrders.length})`
                : `سجل الطلبات السابقة (${filteredOrders.length})`}
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              {scopeTab === 'active'
                ? 'اضغط على أي طلب لعرض المنتجات والاتصال السريع وتعيين المندوب أو تعديل الحالة.'
                : 'أرشيف الطلبات المكتملة والملغاة مع إمكانية استعراض كافة تفاصيلها.'}
            </p>
          </div>

          <div className="relative w-full md:w-80">
            <label htmlFor="admin-orders-search" className="sr-only">
              بحث برقم الطلب أو اسم الزبون
            </label>
            <Search
              className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              id="admin-orders-search"
              data-testid="admin-orders-search"
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="ابحث برقم الطلب، اسم الزبون، أو المتجر..."
              className="w-full h-10 pr-10 pl-3 rounded-xl bg-[#0B0E14] border border-slate-700 focus:border-[#D4A243] focus:outline-none text-xs sm:text-sm text-white placeholder:text-slate-500"
            />
          </div>
        </div>

        {/* Status Filters — Clean flex-wrap gap-2 with zero clipping */}
        <div
          role="group"
          aria-label="تصفية الطلبات حسب الحالة"
          data-testid="admin-orders-status-filters"
          className="flex flex-wrap items-center gap-2"
        >
          {activeFiltersList.map((f) => {
            const active = statusFilter === f.id;
            const filterCount =
              f.id === 'all'
                ? scopeTab === 'active'
                  ? counts.activeTotal
                  : counts.historyTotal
                : counts.byStatus[f.id];

            return (
              <button
                key={f.id}
                type="button"
                data-testid={`admin-order-filter-${f.id}`}
                aria-pressed={active}
                onClick={() => setStatusFilter(f.id)}
                className={`h-9 px-3.5 rounded-xl text-xs font-extrabold inline-flex items-center gap-2 whitespace-nowrap cursor-pointer transition-colors ${
                  active
                    ? 'bg-[#D4A243] text-black shadow-sm'
                    : 'bg-[#0B0E14] text-slate-300 border border-slate-800 hover:border-slate-700 hover:text-white'
                }`}
              >
                <span>{f.label}</span>
                <span
                  className={`font-mono-num text-[11px] font-extrabold ${
                    active ? 'text-black/75' : 'text-slate-400'
                  }`}
                >
                  {filterCount}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Empty State */}
      {filteredOrders.length === 0 ? (
        <div
          data-testid="admin-orders-empty-state"
          className="rounded-2xl bg-[#121722] border border-slate-800 p-10 text-center space-y-2"
        >
          <p className="text-sm font-bold text-white">
            {searchQuery.trim()
              ? 'لا توجد طلبات مطابقة للبحث الحالي'
              : scopeTab === 'active'
                ? 'لا توجد طلبات نشطة حالياً'
                : 'لا توجد طلبات في السجل السابق ضمن هذا الفلتر'}
          </p>
          <p className="text-xs text-slate-400">
            {searchQuery.trim()
              ? 'جرّب مسح نص البحث أو اختيار حالة أخرى لعرض الطلبات.'
              : scopeTab === 'active'
                ? 'ستظهر الطلبات الجديدة وقيد التجهيز وفي الطريق هنا فور ورودها.'
                : 'تنتقل الطلبات المكتملة والملغاة تلقائياً إلى السجل السابق.'}
          </p>
        </div>
      ) : (
        <>
          {/* Desktop High-Density Table */}
          <div className="hidden lg:block rounded-2xl bg-[#121722] border border-slate-800 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-right text-xs">
                <thead>
                  <tr className="border-b border-slate-800 bg-[#0F141F] text-slate-400">
                    <th className="py-3.5 px-4 font-bold">الطلب والوقت</th>
                    <th className="py-3.5 px-3 font-bold">الزبون والعنوان</th>
                    <th className="py-3.5 px-3 font-bold">المتجر</th>
                    <th className="py-3.5 px-3 font-bold">الإجمالي</th>
                    <th className="py-3.5 px-3 font-bold">تعيين المندوب</th>
                    <th className="py-3.5 px-3 font-bold">حالة الطلب</th>
                    <th className="py-3.5 px-4 font-bold">التفاصيل والتحكم</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80">
                  {filteredOrders.map((order) => {
                    const assignedCourier = order.courierId
                      ? courierById.get(order.courierId)
                      : undefined;
                    const orderMerchant = merchantById.get(order.merchantId);
                    const resolvedCommission = resolveActualOrderCommissions(
                      order,
                      orderMerchant,
                      state.settings
                    );
                    const isExternal = isExternalDeliveryOrder(order);
                    const isClosed = isHistoryOrderStatus(order.status);
                    const relativeTimeLabel = formatOrderRelativeTimeAr(order.createdAt, nowMs);

                    return (
                      <tr
                        key={order.id}
                        data-testid={`admin-order-row-${order.id}`}
                        onClick={() => setSelectedOrderId(order.id)}
                        className="hover:bg-slate-800/40 transition-colors cursor-pointer"
                      >
                        <td className="py-3.5 px-4 align-top">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-mono-num font-extrabold text-[#F5D076]">
                              {order.id}
                            </span>
                            {isExternal && (
                              <span
                                data-testid={`admin-external-order-badge-${order.id}`}
                                className="px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-500/40 text-amber-300 text-[10px] font-extrabold"
                              >
                                {EXTERNAL_DELIVERY_BADGE_LABEL}
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-slate-300 mt-1 flex items-center gap-1 font-semibold">
                            <Clock className="w-3 h-3 text-[#F5D076] shrink-0" aria-hidden="true" />
                            <span>{relativeTimeLabel}</span>
                          </div>
                        </td>

                        <td className="py-3.5 px-3 align-top">
                          <div className="font-bold text-white">{order.customerName}</div>
                          <div className="text-[11px] text-slate-400 font-mono-num mt-0.5">
                            {order.customerPhone}
                          </div>
                          <div className="text-[11px] text-slate-400 mt-0.5 truncate max-w-[200px]">
                            {order.customerAddress}
                          </div>
                        </td>

                        <td className="py-3.5 px-3 align-top">
                          <div className="font-bold text-slate-100">{order.merchantName}</div>
                          <div className="text-[11px] text-slate-400 mt-0.5">
                            {isExternal
                              ? order.isPrepaidToMerchant
                                ? 'خارجي · مدفوع مسبقاً'
                                : 'توصيل خارجي'
                              : order.orderType === 'prescription'
                                ? 'وصفة طبية'
                                : `${order.items.length} صنف`}
                          </div>
                        </td>

                        <td className="py-3.5 px-3 align-top">
                          <div className="font-mono-num font-extrabold text-white">
                            {formatIQD(order.total)}
                          </div>
                          <div
                            data-testid={`admin-order-commission-${order.id}`}
                            className="text-[11px] text-slate-400 font-mono-num mt-0.5"
                          >
                            عمولة التطبيق: {formatIQD(resolvedCommission.totalAppCommission)}
                          </div>
                        </td>

                        <td
                          className="py-3.5 px-3 align-top"
                          onClick={(e) => e.stopPropagation()}
                        >
                          {isClosed ? (
                            <span className="text-slate-300 font-semibold">
                              {assignedCourier?.name ?? order.courierName ?? 'لم يُعيّن'}
                            </span>
                          ) : (
                            <select
                              aria-label={`تعيين مندوب للطلب ${order.id}`}
                              data-testid={`admin-assign-courier-${order.id}`}
                              value={order.courierId ?? ''}
                              onChange={(e) => {
                                if (e.target.value) {
                                  onAssignCourier(order.id, e.target.value);
                                }
                              }}
                              className="h-9 px-2.5 rounded-lg bg-[#0B0E14] border border-slate-700 focus:border-[#D4A243] focus:outline-none text-slate-100 text-xs font-semibold min-w-[155px]"
                            >
                              <option value="">-- اختر مندوباً --</option>
                              {approvedCouriers.map((c) => (
                                <option key={c.id} value={c.id}>
                                  {c.name} ({c.isAvailable !== false ? 'متاح' : 'غير متاح'})
                                </option>
                              ))}
                            </select>
                          )}
                        </td>

                        <td
                          className="py-3.5 px-3 align-top"
                          onClick={(e) => e.stopPropagation()}
                        >
                          {order.status === 'cancelled' ? (
                            <div>
                              <span
                                data-testid={`admin-order-status-${order.id}`}
                                className="font-extrabold text-red-400"
                              >
                                {ADMIN_ORDER_STATUS_LABELS[order.status]}
                              </span>
                              {order.cancellationReason && (
                                <p className="text-[11px] text-red-300/80 mt-0.5 max-w-[180px] leading-snug">
                                  السبب: {order.cancellationReason}
                                </p>
                              )}
                            </div>
                          ) : order.status === 'delivered' ? (
                            <span
                              data-testid={`admin-order-status-${order.id}`}
                              className="font-extrabold text-emerald-400"
                            >
                              {ADMIN_ORDER_STATUS_LABELS[order.status]}
                            </span>
                          ) : (
                            <select
                              aria-label={`تغيير حالة الطلب ${order.id}`}
                              data-testid={`admin-change-status-${order.id}`}
                              value={order.status}
                              onChange={(e) =>
                                onChangeOrderStatus(
                                  order.id,
                                  e.target.value as Extract<
                                    OrderTrackingStep,
                                    'pending_courier' | 'at_store' | 'on_the_way' | 'delivered'
                                  >
                                )
                              }
                              className={`h-9 px-2.5 rounded-lg bg-[#0B0E14] border border-slate-700 focus:border-[#D4A243] focus:outline-none text-xs font-extrabold ${getStatusColorClass(
                                order.status
                              )}`}
                            >
                              <option value="pending_courier" className="text-white">
                                جديد
                              </option>
                              <option value="at_store" className="text-white">
                                قيد التجهيز
                              </option>
                              <option value="on_the_way" className="text-white">
                                في الطريق
                              </option>
                              <option value="delivered" className="text-white">
                                مكتمل (تم التسليم)
                              </option>
                            </select>
                          )}
                        </td>

                        <td
                          className="py-3.5 px-4 align-top"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              data-testid={`admin-open-order-details-${order.id}`}
                              onClick={() => setSelectedOrderId(order.id)}
                              className="h-9 px-3 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-100 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors"
                            >
                              <Eye className="w-3.5 h-3.5 text-[#F5D076]" aria-hidden="true" />
                              <span>التفاصيل</span>
                            </button>

                            {!isClosed && (
                              <button
                                type="button"
                                data-testid={`admin-cancel-order-${order.id}`}
                                onClick={() => {
                                  setCancellingOrder(order);
                                  setCancelReason('');
                                  setCancelError('');
                                }}
                                className="h-9 px-2.5 rounded-lg bg-red-500/15 hover:bg-red-500/25 border border-red-500/35 text-red-300 text-xs font-extrabold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                              >
                                <Ban className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>إلغاء</span>
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Mobile & Tablet Interactive Operational Cards */}
          <div className="lg:hidden space-y-3">
            {filteredOrders.map((order) => {
              const assignedCourier = order.courierId
                ? courierById.get(order.courierId)
                : undefined;
              const isClosed = isHistoryOrderStatus(order.status);
              const relativeTimeLabel = formatOrderRelativeTimeAr(order.createdAt, nowMs);

              return (
                <button
                  key={order.id}
                  type="button"
                  data-testid={`admin-order-card-${order.id}`}
                  aria-label={`عرض تفاصيل الطلب ${order.id} للزبون ${order.customerName}`}
                  onClick={() => setSelectedOrderId(order.id)}
                  className="w-full text-right rounded-2xl bg-[#121722] hover:bg-[#171E2C] active:scale-[0.995] border border-slate-800 hover:border-slate-700 p-4 space-y-3 transition-all cursor-pointer block"
                >
                  {/* Top Row: ID, Status, Relative Time, Total */}
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono-num text-sm font-extrabold text-[#F5D076]">
                          {order.id}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-md border text-[10px] font-extrabold ${getStatusPillClass(
                            order.status
                          )}`}
                        >
                          {ADMIN_ORDER_STATUS_LABELS[order.status]}
                        </span>
                        {isExternalDeliveryOrder(order) && (
                          <span
                            data-testid={`admin-external-order-card-badge-${order.id}`}
                            className="px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-500/40 text-amber-300 text-[10px] font-extrabold"
                          >
                            {EXTERNAL_DELIVERY_BADGE_LABEL}
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-extrabold text-white">{order.customerName}</span>
                        <span className="text-slate-600" aria-hidden="true">·</span>
                        <span
                          data-testid={`admin-order-card-time-${order.id}`}
                          className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-300"
                        >
                          <Clock className="w-3 h-3 text-[#F5D076] shrink-0" aria-hidden="true" />
                          <span>{relativeTimeLabel}</span>
                        </span>
                      </div>
                    </div>

                    <span className="font-mono-num text-sm font-extrabold text-white shrink-0">
                      {formatIQD(order.total)}
                    </span>
                  </div>

                  {/* Metadata Summary */}
                  <div className="text-xs text-slate-400 space-y-1.5">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <Store className="w-3.5 h-3.5 text-slate-500 shrink-0" aria-hidden="true" />
                      <span className="text-slate-200 font-semibold truncate">
                        {order.merchantName}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 min-w-0">
                      <MapPin className="w-3.5 h-3.5 text-slate-500 shrink-0" aria-hidden="true" />
                      <span className="truncate">{order.customerAddress}</span>
                    </div>
                    <div className="flex items-center gap-1.5 min-w-0">
                      <Bike className="w-3.5 h-3.5 text-slate-500 shrink-0" aria-hidden="true" />
                      <span className="truncate">
                        المندوب: {assignedCourier?.name ?? order.courierName ?? 'بانتظار تعيين مندوب'}
                      </span>
                    </div>
                  </div>

                  {order.status === 'cancelled' && order.cancellationReason && (
                    <p className="text-xs text-red-300 bg-red-950/35 border border-red-900/50 rounded-xl px-3 py-2">
                      سبب الإلغاء: {order.cancellationReason}
                    </p>
                  )}

                  {/* Footer Action Cue */}
                  <div className="pt-2.5 border-t border-slate-800/90 flex items-center justify-between text-[11px] font-extrabold text-[#F5D076]">
                    <span>
                      {isClosed
                        ? 'عرض تفاصيل الطلب الكاملة'
                        : 'عرض التفاصيل، الاتصال، والتحكم بالطلب'}
                    </span>
                    <ChevronLeft className="w-4 h-4 shrink-0" aria-hidden="true" />
                  </div>
                </button>
              );
            })}
          </div>
        </>
      )}

      {/* Full Order Details & Admin Control Modal */}
      {selectedOrder && (
        <AdminOrderDetailsModal
          order={selectedOrder}
          merchant={merchantById.get(selectedOrder.merchantId)}
          assignedCourier={
            selectedOrder.courierId ? courierById.get(selectedOrder.courierId) : undefined
          }
          approvedCouriers={approvedCouriers}
          settings={state.settings}
          nowMs={nowMs}
          onClose={() => setSelectedOrderId(null)}
          onAssignCourier={onAssignCourier}
          onChangeOrderStatus={onChangeOrderStatus}
          onCancelOrderWithReason={onCancelOrderWithReason}
        />
      )}

      {/* Quick Cancel Order With Reason Modal (from Desktop Row Quick Button) */}
      {cancellingOrder && (
        <FullScreenModal
          onClose={() => setCancellingOrder(null)}
          ariaLabelledBy="admin-cancel-order-title"
          testId="admin-cancel-order-modal"
          maxWidthClass="sm:max-w-md"
          surface="dark"
        >
          {({ requestClose }) => (
            <>
              <div className="sticky top-0 z-20 shrink-0 px-5 py-4 border-b border-slate-800 bg-[#121722] flex items-center justify-between gap-3">
                <div>
                  <h3 id="admin-cancel-order-title" className="text-base font-extrabold text-white">
                    إلغاء الطلب {cancellingOrder.id}
                  </h3>
                  <p className="text-xs text-slate-400 mt-0.5">
                    {cancellingOrder.customerName} · {cancellingOrder.merchantName}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={requestClose}
                  aria-label="إغلاق نافذة الإلغاء"
                  className="w-10 h-10 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 flex items-center justify-center cursor-pointer"
                >
                  <X className="w-5 h-5" aria-hidden="true" />
                </button>
              </div>

              <form onSubmit={handleConfirmCancel} className="flex-1 min-h-0 flex flex-col">
                <div className="flex-1 min-h-0 overflow-y-auto p-5 space-y-4">
                  <div className="space-y-2">
                    <p className="text-xs font-bold text-slate-300">
                      أسباب شائعة (اختر أو اكتب سبباً):
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {QUICK_CANCEL_REASONS.map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => {
                            setCancelReason(preset);
                            setCancelError('');
                          }}
                          className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                            cancelReason === preset
                              ? 'bg-[#D4A243] text-black border-[#D4A243]'
                              : 'bg-[#0B0E14] text-slate-300 border-slate-700 hover:border-slate-500'
                          }`}
                        >
                          {preset}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="admin-cancel-reason-input"
                      className="block text-xs font-bold text-slate-200 mb-1.5"
                    >
                      سبب الإلغاء الإداري
                    </label>
                    <textarea
                      id="admin-cancel-reason-input"
                      data-testid="admin-cancel-reason-input"
                      rows={3}
                      value={cancelReason}
                      onChange={(e) => {
                        setCancelReason(e.target.value);
                        if (cancelError) setCancelError('');
                      }}
                      placeholder="اكتب سبب إلغاء الطلب ليظهر في السجل وللمندوب والزبون..."
                      className="w-full p-3 rounded-xl bg-[#0B0E14] border border-slate-700 focus:border-[#D4A243] focus:outline-none text-sm text-white"
                    />
                  </div>

                  {cancelError && (
                    <p
                      role="alert"
                      data-testid="admin-cancel-order-error"
                      className="text-xs font-bold text-red-400"
                    >
                      {cancelError}
                    </p>
                  )}
                </div>

                <div className="sticky bottom-0 z-20 px-5 py-4 border-t border-slate-800 bg-[#121722] flex items-center justify-end gap-2.5">
                  <button
                    type="button"
                    disabled={cancelSubmitting}
                    onClick={requestClose}
                    className="h-10 px-4 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-60 text-slate-200 text-xs font-bold cursor-pointer"
                  >
                    تراجع
                  </button>
                  <button
                    type="submit"
                    disabled={cancelSubmitting}
                    data-testid="admin-confirm-cancel-order-btn"
                    className="h-10 px-5 rounded-xl bg-red-600 hover:bg-red-500 disabled:opacity-60 text-white text-xs font-extrabold cursor-pointer"
                  >
                    {cancelSubmitting ? 'جاري إلغاء الطلب...' : 'تأكيد إلغاء الطلب'}
                  </button>
                </div>
              </form>
            </>
          )}
        </FullScreenModal>
      )}
    </section>
  );
}
