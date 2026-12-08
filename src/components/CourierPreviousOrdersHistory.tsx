import { useState } from 'react';
import { CheckCircle2, XCircle } from 'lucide-react';
import type { Order } from '../types/marketplace';
import {
  EXTERNAL_DELIVERY_BADGE_LABEL,
  isExternalDeliveryOrder,
} from '../utils/externalDelivery';
import { formatIQD } from '../utils/marketplace';
import { formatCancellationTime } from '../utils/orderCancellation';
import {
  formatCourierDisplayAddress,
  type CourierHistoryTab,
} from '../utils/courierDashboard';

interface CourierPreviousOrdersHistoryProps {
  completedOrders: Order[];
  cancelledOrders: Order[];
}

export function CourierPreviousOrdersHistory({
  completedOrders,
  cancelledOrders,
}: CourierPreviousOrdersHistoryProps) {
  const [historyTab, setHistoryTab] = useState<CourierHistoryTab>('completed');
  const totalCount = completedOrders.length + cancelledOrders.length;

  return (
    <section
      data-testid="courier-previous-orders-history"
      className="bg-white dark:bg-[#11192C] rounded-2xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-3.5"
    >
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white">
          سجل الطلبات السابقة
        </h3>
        <span className="text-xs font-bold text-slate-500 dark:text-slate-400 font-mono-num">
          {totalCount} طلب
        </span>
      </div>

      {/* Sub-tabs: Completed ("مكتملة") vs Cancelled ("ملغاة") */}
      <div
        role="tablist"
        aria-label="تصفية سجل الطلبات السابقة"
        className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-slate-100 dark:bg-slate-900/80 border border-slate-200/80 dark:border-slate-800"
      >
        <button
          type="button"
          role="tab"
          aria-selected={historyTab === 'completed'}
          data-testid="courier-history-tab-completed"
          onClick={() => setHistoryTab('completed')}
          className={`min-h-[40px] px-3 py-2 rounded-lg text-xs sm:text-sm font-extrabold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
            historyTab === 'completed'
              ? 'bg-white dark:bg-[#18223A] text-emerald-700 dark:text-emerald-400 shadow-xs border border-slate-200/80 dark:border-slate-700'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>مكتملة</span>
          <span
            data-testid="courier-history-completed-count"
            className={`font-mono-num text-xs px-1.5 py-0.5 rounded-md ${
              historyTab === 'completed'
                ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                : 'bg-slate-200/70 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
            }`}
          >
            {completedOrders.length}
          </span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={historyTab === 'cancelled'}
          data-testid="courier-history-tab-cancelled"
          onClick={() => setHistoryTab('cancelled')}
          className={`min-h-[40px] px-3 py-2 rounded-lg text-xs sm:text-sm font-extrabold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
            historyTab === 'cancelled'
              ? 'bg-white dark:bg-[#18223A] text-red-700 dark:text-red-400 shadow-xs border border-slate-200/80 dark:border-slate-700'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          <XCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>ملغاة</span>
          <span
            data-testid="courier-history-cancelled-count"
            className={`font-mono-num text-xs px-1.5 py-0.5 rounded-md ${
              historyTab === 'cancelled'
                ? 'bg-red-50 dark:bg-red-950/60 text-red-700 dark:text-red-300'
                : 'bg-slate-200/70 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
            }`}
          >
            {cancelledOrders.length}
          </span>
        </button>
      </div>

      {/* Tab Panel: Completed Orders */}
      {historyTab === 'completed' && (
        <div role="tabpanel" data-testid="courier-history-completed-panel">
          {completedOrders.length === 0 ? (
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 py-4 text-center">
              لا توجد طلبات مكتملة في السجل بعد.
            </p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs sm:text-sm">
              {completedOrders.map((order) => (
                <div
                  key={order.id}
                  data-testid={`courier-history-completed-card-${order.id}`}
                  className="py-2.5 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                      <span className="font-mono-num font-extrabold text-slate-900 dark:text-white shrink-0">
                        {order.id}
                      </span>
                      {isExternalDeliveryOrder(order) && (
                        <span className="px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300 text-[10px] font-extrabold shrink-0">
                          {EXTERNAL_DELIVERY_BADGE_LABEL}
                        </span>
                      )}
                      <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
                        ·
                      </span>
                      <span className="font-bold text-slate-700 dark:text-slate-200 truncate">
                        {order.merchantName}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                      {formatCourierDisplayAddress(order.customerAddress)}
                    </p>
                  </div>
                  <span className="font-mono-num tabular-nums font-extrabold text-emerald-700 dark:text-emerald-400 shrink-0">
                    +{formatIQD(order.courierShare)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Tab Panel: Cancelled Orders */}
      {historyTab === 'cancelled' && (
        <div role="tabpanel" data-testid="courier-history-cancelled-panel">
          {cancelledOrders.length === 0 ? (
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 py-4 text-center">
              لا توجد طلبات ملغاة في السجل.
            </p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs sm:text-sm">
              {cancelledOrders.map((order) => (
                <div
                  key={order.id}
                  data-testid={`courier-history-cancelled-card-${order.id}`}
                  className="py-3 flex items-start justify-between gap-3"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-mono-num font-extrabold text-slate-900 dark:text-white shrink-0">
                        {order.id}
                      </span>
                      <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
                        ·
                      </span>
                      <span className="font-bold text-slate-700 dark:text-slate-200 truncate">
                        {order.merchantName}
                      </span>
                      {order.cancelledAt && (
                        <span className="text-slate-400 font-mono-num text-[11px]">
                          ({formatCancellationTime(order.cancelledAt)})
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-300 truncate">
                      الزبون: {order.customerName} · {formatCourierDisplayAddress(order.customerAddress)}
                    </p>
                    {order.cancellationReason && (
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        السبب: {order.cancellationReason}
                      </p>
                    )}
                  </div>
                  <span
                    data-testid={`courier-cancelled-badge-${order.id}`}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-900 text-red-700 dark:text-red-300 text-[11px] font-extrabold shrink-0"
                  >
                    <XCircle className="w-3 h-3" aria-hidden="true" />
                    <span>ملغي</span>
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
