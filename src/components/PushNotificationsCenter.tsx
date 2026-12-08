import { Bike, Lock, Package, PackageCheck, X } from 'lucide-react';
import type { Order } from '../types/marketplace';
import { formatIQD } from '../utils/marketplace';
import {
  getActiveCustomerOrdersCount,
  getCustomerOrdersForDisplay,
  getCustomerOrderStatusDisplay,
  type CustomerOrderDisplayTone,
} from '../utils/customerOrders';
import { useModalTransition } from '../hooks/useModalTransition';

interface PushNotificationsCenterProps {
  isOpen: boolean;
  onClose: () => void;
  onTrackOrder?: (orderId: string) => void;
  orders?: Order[];
  isCustomerAuthenticated?: boolean;
  buyerMerchantId?: string;
  buyerCourierId?: string;
  onRequireCustomerAuth?: () => void;
  onApprovePrescriptionQuote?: (orderId: string) => void;
  onRejectPrescriptionQuote?: (orderId: string) => void;
}

function getOrderToneClasses(tone: CustomerOrderDisplayTone): string {
  switch (tone) {
    case 'active':
      return 'bg-blue-50 text-[#1D63D8] dark:bg-blue-950/70 dark:text-[#60A5FA]';
    case 'warning':
      return 'bg-amber-100 text-[#8A5E10] dark:bg-amber-950/60 dark:text-[#F5D076]';
    case 'success':
      return 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300';
    case 'danger':
      return 'bg-red-50 text-red-700 dark:bg-red-950/60 dark:text-red-300';
    case 'neutral':
    default:
      return 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300';
  }
}

export function PushNotificationsCenter({
  isOpen,
  onClose,
  onTrackOrder,
  orders = [],
  isCustomerAuthenticated = false,
  buyerMerchantId,
  buyerCourierId,
  onRequireCustomerAuth,
  onApprovePrescriptionQuote,
  onRejectPrescriptionQuote,
}: PushNotificationsCenterProps) {
  const { requestClose, backdropClass, sheetClass } = useModalTransition({
    isOpen,
    onClose,
  });

  if (!isOpen) return null;

  const customerOrders = buyerMerchantId
    ? orders.filter((o) => o.buyerMerchantId === buyerMerchantId)
    : buyerCourierId
      ? orders.filter((o) => o.buyerCourierId === buyerCourierId)
      : getCustomerOrdersForDisplay(orders);

  const activeOrdersCount =
    buyerMerchantId || buyerCourierId
      ? customerOrders.filter((o) => o.status !== 'delivered' && o.status !== 'cancelled').length
      : getActiveCustomerOrdersCount(orders);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="طلباتي"
      data-testid="push-notifications-center"
      className={`fixed inset-0 z-[70] w-full h-[100dvh] bg-white dark:bg-[#11192C] sm:bg-slate-950/60 sm:backdrop-blur-xs flex justify-end ${backdropClass}`}
      onClick={(e) => {
        if (e.target === e.currentTarget) requestClose();
      }}
    >
      <div
        className={`w-full sm:max-w-md bg-white dark:bg-[#11192C] h-[100dvh] sm:h-full rounded-none shadow-none sm:shadow-2xl border-0 sm:border-r sm:border-slate-200 sm:dark:border-slate-800 flex flex-col overflow-hidden ${sheetClass}`}
      >
        {/* Sticky Header */}
        <div className="sticky top-0 z-20 shrink-0 bg-gradient-to-br from-[#3A84E3] via-[#1D63D8] to-[#033DA0] text-white px-4 sm:px-5 py-4 flex items-start justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0 flex-1">
            <div className="w-11 h-11 rounded-2xl bg-white/15 border border-white/25 flex items-center justify-center shrink-0">
              <PackageCheck className="w-5 h-5 text-[#F5D076]" aria-hidden="true" />
            </div>
            <div className="min-w-0 flex-1">
              <h2 className="shomali-section-title font-extrabold leading-snug break-words">طلباتي</h2>
              <p className="shomali-subtext text-blue-100 leading-relaxed">
                متابعة حالة طلباتك خطوة بخطوة ·{' '}
                <span className="font-mono-num text-[#F5D076] font-extrabold whitespace-nowrap">
                  {isCustomerAuthenticated
                    ? `${activeOrdersCount} طلب نشط`
                    : 'سجّل دخولك لمتابعة الطلبات'}
                </span>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={requestClose}
            aria-label="إغلاق نافذة طلباتي"
            className="min-w-[44px] min-h-[44px] w-11 h-11 rounded-xl bg-white/15 hover:bg-white/25 flex items-center justify-center cursor-pointer shrink-0 transition-colors"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <div
          data-testid="merged-orders-panel"
          className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 pb-[calc(1.5rem+env(safe-area-inset-bottom,0px))] space-y-3"
        >
          {!isCustomerAuthenticated ? (
            <div className="py-12 px-4 text-center space-y-4 rounded-3xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50">
              <div className="w-12 h-12 rounded-2xl bg-blue-50 dark:bg-blue-950/60 text-[#1D63D8] dark:text-[#60A5FA] flex items-center justify-center mx-auto">
                <Lock className="w-6 h-6" aria-hidden="true" />
              </div>
              <div className="space-y-1">
                <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
                  سجّل دخولك لمتابعة طلباتك
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  بعد تسجيل الدخول بحساب الزبون يمكنك متابعة حالة كل طلب لحظة بلحظة والموافقة على تسعيرة الصيدلية أو المتجر.
                </p>
              </div>
              {onRequireCustomerAuth && (
                <button
                  type="button"
                  data-testid="merged-orders-login-btn"
                  onClick={onRequireCustomerAuth}
                  className="h-10 px-5 rounded-xl bg-gradient-to-r from-[#2B7AE4] to-[#083B9C] hover:brightness-110 text-white font-extrabold text-xs cursor-pointer shadow-xs"
                >
                  تسجيل الدخول لعرض طلباتي
                </button>
              )}
            </div>
          ) : customerOrders.length === 0 ? (
            <div className="py-16 text-center space-y-2">
              <Package className="w-10 h-10 text-slate-300 dark:text-slate-700 mx-auto" aria-hidden="true" />
              <p className="text-sm font-bold text-slate-600 dark:text-slate-300">
                لا توجد طلبات حالياً. اطلب من أي متجر وستظهر طلباتك هنا لمتابعتها خطوة بخطوة.
              </p>
            </div>
          ) : (
            customerOrders.map((order) => {
              const display = getCustomerOrderStatusDisplay(order);
              return (
                <article
                  key={order.id}
                  data-testid={`merged-order-item-${order.id}`}
                  className={`rounded-2xl border p-3.5 space-y-2.5 transition-colors ${
                    display.isActive
                      ? 'bg-blue-50/40 dark:bg-blue-950/20 border-[#2B7AE4]/40 dark:border-[#60A5FA]/35'
                      : 'bg-white dark:bg-slate-900/60 border-slate-200 dark:border-slate-800'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5 text-xs">
                        <span className="font-mono-num font-extrabold text-slate-900 dark:text-white">
                          {order.id}
                        </span>
                        <span className="text-slate-400">·</span>
                        <span className="font-bold text-slate-700 dark:text-slate-200 truncate">
                          {order.merchantName}
                        </span>
                      </div>
                      {display.typeBadge && (
                        <span className="inline-block mt-1 px-2 py-0.5 rounded-lg bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 shomali-badge font-extrabold">
                          {display.typeBadge}
                        </span>
                      )}
                    </div>

                    <span
                      className={`px-2 py-0.5 rounded-lg shomali-badge font-extrabold shrink-0 ${getOrderToneClasses(
                        display.tone
                      )}`}
                    >
                      {display.statusLabel}
                    </span>
                  </div>

                  <p className="text-xs font-semibold text-slate-700 dark:text-slate-300 line-clamp-2">
                    {order.items.map((item) => item.name).join('، ')}
                  </p>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-100 dark:border-slate-800">
                    <span className="text-xs font-extrabold text-[#1D63D8] dark:text-[#60A5FA] font-mono-num">
                      {display.isAwaitingPricing ? 'بانتظار التسعير' : formatIQD(order.total)}
                    </span>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {display.isAwaitingApproval &&
                        onApprovePrescriptionQuote &&
                        onRejectPrescriptionQuote && (
                          <>
                            <button
                              type="button"
                              data-testid={`merged-approve-quote-${order.id}`}
                              onClick={() => {
                                onApprovePrescriptionQuote(order.id);
                                onTrackOrder?.(order.id);
                                onClose();
                              }}
                              className="h-8 px-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold shomali-badge cursor-pointer"
                            >
                              موافقة
                            </button>
                            <button
                              type="button"
                              data-testid={`merged-reject-quote-${order.id}`}
                              onClick={() => onRejectPrescriptionQuote(order.id)}
                              className="h-8 px-2.5 rounded-lg bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 dark:bg-red-950/50 dark:border-red-800 dark:text-red-300 font-extrabold shomali-badge cursor-pointer"
                            >
                              رفض
                            </button>
                          </>
                        )}
                      {onTrackOrder && (
                        <button
                          type="button"
                          data-testid={`merged-track-order-${order.id}`}
                          onClick={() => {
                            onTrackOrder(order.id);
                            onClose();
                          }}
                          className="h-8 px-3 rounded-lg bg-gradient-to-r from-[#2B7AE4] to-[#083B9C] hover:brightness-110 text-white font-extrabold shomali-badge inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Bike className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>{display.actionLabel}</span>
                        </button>
                      )}
                    </div>
                  </div>
                </article>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
