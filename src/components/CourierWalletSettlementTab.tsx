import {
  AlertTriangle,
  ArrowDownToLine,
  CheckCircle2,
  Clock,
  Landmark,
  Receipt,
  Wallet,
} from 'lucide-react';
import type {
  CourierWithdrawalRequest,
  Order,
  SettlementRecord,
} from '../types/marketplace';
import { formatIQD } from '../utils/marketplace';
import {
  SETTLEMENT_CYCLE_LABELS,
  formatSettlementTimestampArabic,
} from '../utils/settlement';
import {
  WITHDRAWAL_METHOD_LABELS,
  WITHDRAWAL_STATUS_LABELS,
  computeOrderCourierCashBreakdown,
  type CourierCashAccountsSummary,
  type CourierWalletSummary,
} from '../utils/courierWallet';
import { formatCourierDisplayAddress } from '../utils/courierDashboard';
import {
  COURIER_ADMIN_DEBT_LIMIT_IQD,
  COURIER_DEBT_LIMIT_WARNING_MESSAGE,
} from '../utils/deliveryPricing';

interface CourierWalletSettlementTabProps {
  walletSummary: CourierWalletSummary;
  cashAccounts: CourierCashAccountsSummary;
  completedOrders: Order[];
  withdrawalRequests: CourierWithdrawalRequest[];
  receivedSettlements: SettlementRecord[];
  walletFeedback: string | null;
  debtLimitIqd?: number;
  courierSharePercent?: number;
  onOpenWithdrawalModal: () => void;
}

export function CourierWalletSettlementTab({
  walletSummary,
  cashAccounts,
  completedOrders,
  withdrawalRequests,
  receivedSettlements,
  walletFeedback,
  debtLimitIqd = COURIER_ADMIN_DEBT_LIMIT_IQD,
  courierSharePercent = 80,
  onOpenWithdrawalModal,
}: CourierWalletSettlementTabProps) {
  const sortedCompletedOrders = [...completedOrders].sort(
    (a, b) => b.createdAt - a.createdAt
  );
  const effectiveDebtLimit =
    typeof debtLimitIqd === 'number' && Number.isFinite(debtLimitIqd) && debtLimitIqd >= 1000
      ? Math.round(debtLimitIqd)
      : COURIER_ADMIN_DEBT_LIMIT_IQD;
  const isAtDebtLimit = cashAccounts.cashDueToAdmin >= effectiveDebtLimit;
  const debtLimitProgressPercent = Math.min(
    100,
    Math.round((cashAccounts.cashDueToAdmin / effectiveDebtLimit) * 100)
  );
  const dynamicWarningMessage =
    effectiveDebtLimit === COURIER_ADMIN_DEBT_LIMIT_IQD
      ? COURIER_DEBT_LIMIT_WARNING_MESSAGE
      : `وصلت ذمتك المالية للإدارة إلى ${effectiveDebtLimit.toLocaleString('en-US')} د.ع أو أكثر. يرجى تسوية الحساب مع الإدارة لتفعيل استلام الطلبات الجديدة.`;

  return (
    <section
      aria-labelledby="courier-wallet-heading"
      data-testid="courier-wallet-view"
      className="space-y-5"
    >
      {isAtDebtLimit && (
        <div
          role="alert"
          data-testid="courier-wallet-debt-limit-banner"
          className="rounded-2xl bg-red-50 dark:bg-red-950/45 border border-red-300 dark:border-red-800 px-4 py-3.5 flex items-start gap-3 text-red-800 dark:text-red-200"
        >
          <AlertTriangle className="w-5 h-5 text-red-600 dark:text-red-400 shrink-0 mt-0.5" aria-hidden="true" />
          <div className="space-y-0.5 text-xs sm:text-sm">
            <p className="font-extrabold">تم إيقاف استقبال الطلبات الجديدة مؤقتاً</p>
            <p className="font-semibold leading-relaxed">{dynamicWarningMessage}</p>
          </div>
        </div>
      )}

      {walletFeedback && (
        <div
          role="status"
          data-testid="wallet-action-feedback"
          className="bg-emerald-600 text-white rounded-2xl px-4 py-3 flex items-center gap-2 font-bold text-sm shadow-xs"
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{walletFeedback}</span>
        </div>
      )}

      {/* Unified Split Hero Card: Withdrawable Earnings + Daily Admin Settlement */}
      <div
        data-testid="courier-unified-wallet-card"
        className="bg-gradient-to-br from-[#0F2754] via-[#133875] to-[#0A1F44] text-white rounded-3xl border border-[#C99535]/60 shadow-sm overflow-hidden"
      >
        <div className="grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x lg:divide-x-reverse divide-white/15">
          {/* Right Half (RTL): Withdrawable Earnings + Withdraw CTA */}
          <div className="p-5 sm:p-6 flex flex-col justify-between gap-4">
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <h2
                  id="courier-wallet-heading"
                  className="text-xs sm:text-sm font-bold text-blue-100 flex items-center gap-2"
                >
                  <Wallet className="w-4 h-4 text-[#F5D076] shrink-0" aria-hidden="true" />
                  <span>أرباحك القابلة للسحب</span>
                </h2>
                <span className="text-[11px] font-bold text-[#F5D076] whitespace-nowrap">
                  أجور التوصيل
                </span>
              </div>

              <p
                data-testid="wallet-remaining-balance"
                className="text-2xl sm:text-3xl font-extrabold font-mono-num tabular-nums text-white tracking-tight"
              >
                {formatIQD(walletSummary.availableToWithdraw)}
              </p>

              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-blue-100/90 font-mono-num">
                <span data-testid="wallet-daily-commissions">
                  اليوم: <strong className="text-white">{formatIQD(walletSummary.dailyCommissions)}</strong> ({walletSummary.dailyDeliveriesCount})
                </span>
                <span aria-hidden="true" className="text-white/35">·</span>
                <span data-testid="wallet-received-payments">
                  المستلمة: <strong className="text-emerald-300">{formatIQD(walletSummary.receivedPayments)}</strong>
                </span>
                {walletSummary.pendingWithdrawalAmount > 0 && (
                  <>
                    <span aria-hidden="true" className="text-white/35">·</span>
                    <span className="text-[#F5D076]">
                      معلّق: {formatIQD(walletSummary.pendingWithdrawalAmount)}
                    </span>
                  </>
                )}
              </div>
            </div>

            <button
              type="button"
              data-testid="courier-request-withdrawal-btn"
              disabled={walletSummary.availableToWithdraw <= 0}
              onClick={onOpenWithdrawalModal}
              className="w-full sm:w-auto sm:self-start min-h-[44px] h-11 px-5 rounded-xl bg-gradient-to-r from-[#F5D076] to-[#C99535] hover:brightness-105 active:scale-[0.99] disabled:opacity-45 disabled:cursor-not-allowed text-slate-950 font-extrabold text-sm flex items-center justify-center gap-2 shadow-sm cursor-pointer transition-all whitespace-nowrap"
            >
              <ArrowDownToLine className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>طلب سحب الأرباح</span>
            </button>
          </div>

          {/* Left Half (RTL): Net Cash Due to Admin at Daily Settlement */}
          <div
            data-testid="courier-accounts-cash-summary"
            className="p-5 sm:p-6 flex flex-col justify-between gap-4 bg-white/[0.04]"
          >
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs sm:text-sm font-bold text-emerald-200 flex items-center gap-2">
                  <Landmark className="w-4 h-4 text-emerald-300 shrink-0" aria-hidden="true" />
                  <span>صافي المتبقي تسليمه للإدارة</span>
                </span>
                <span className="text-[11px] font-bold text-emerald-200/90 whitespace-nowrap">
                  تصفية يومية
                </span>
              </div>

              <p
                data-testid="courier-accounts-due-to-admin"
                className="text-2xl sm:text-3xl font-extrabold font-mono-num tabular-nums text-emerald-300 tracking-tight"
              >
                {formatIQD(cashAccounts.cashDueToAdmin)}
              </p>

              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-blue-100/90 font-mono-num">
                <span data-testid="courier-accounts-collected-cash">
                  المستحصل: <strong className="text-white">{formatIQD(cashAccounts.collectedCashTotal)}</strong>
                </span>
                <span aria-hidden="true" className="text-white/35">·</span>
                <span data-testid="courier-accounts-wages-taken">
                  أجورك:{' '}
                  <strong className="text-[#F5D076]">
                    <span dir="ltr">-{cashAccounts.deliveryWagesTaken.toLocaleString('en-US')}</span> د.ع
                  </strong>
                </span>
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between text-[11px] font-bold">
                <span className="text-blue-100/85">سقف التصفية الأقصى قبل الإيقاف</span>
                <span className={`font-mono-num ${isAtDebtLimit ? 'text-red-300 font-extrabold' : 'text-[#F5D076]'}`}>
                  {formatIQD(cashAccounts.cashDueToAdmin)} / {formatIQD(effectiveDebtLimit)}
                </span>
              </div>
              <div className="w-full h-2 rounded-full bg-white/15 overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${
                    isAtDebtLimit
                      ? 'bg-red-400'
                      : debtLimitProgressPercent >= 75
                        ? 'bg-amber-400'
                        : 'bg-emerald-400'
                  }`}
                  style={{ width: `${debtLimitProgressPercent}%` }}
                />
              </div>
              <p className="text-xs text-blue-100/80 leading-relaxed">
                المبلغ المتبقي في عهدتك من تحصيل الطلبات بعد استقطاع أجور توصيلك ({courierSharePercent}%) فقط، يُسلّم للإدارة عند التصفية.
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Compact Accounts & Deliveries Ledger */}
      <div
        data-testid="courier-ledger-list"
        className="bg-white dark:bg-[#11192C] rounded-2xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-3"
      >
        <div className="flex items-center justify-between gap-2">
          <h3
            id="courier-accounts-heading"
            className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white flex items-center gap-2"
          >
            <Landmark className="w-4 h-4 text-[#1D63D8] dark:text-[#60A5FA] shrink-0" aria-hidden="true" />
            <span>سجل الحسابات والتوصيلات</span>
          </h3>
          <span className="text-xs font-bold text-slate-500 dark:text-slate-400 font-mono-num">
            {sortedCompletedOrders.length} طلب
          </span>
        </div>

        {sortedCompletedOrders.length === 0 ? (
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 py-6 text-center">
            لم تكمل توصيلات بعد في هذه الجلسة. ستظهر تفاصيل التحصيل والباقي للإدارة هنا فور إتمام أي طلب.
          </p>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {sortedCompletedOrders.map((order) => {
              const breakdown = computeOrderCourierCashBreakdown(order);
              const cleanAddress = formatCourierDisplayAddress(order.customerAddress);
              return (
                <div
                  key={order.id}
                  data-testid={`courier-ledger-row-${order.id}`}
                  className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex items-center gap-2 text-xs sm:text-sm min-w-0">
                      <span className="font-mono-num font-extrabold text-slate-900 dark:text-white shrink-0">
                        {order.id}
                      </span>
                      <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">·</span>
                      <span className="font-bold text-slate-800 dark:text-slate-100 truncate">
                        {order.merchantName}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                      {cleanAddress}
                      <span aria-hidden="true" className="mx-1.5 text-slate-300 dark:text-slate-600">·</span>
                      <span
                        className={
                          order.courierAdminSettled
                            ? 'text-slate-500 dark:text-slate-400 font-semibold'
                            : 'text-[#1D63D8] dark:text-[#60A5FA] font-bold'
                        }
                      >
                        {order.courierAdminSettled ? 'مُسلّم للإدارة' : 'للتصفية اليومية'}
                      </span>
                    </p>
                  </div>

                  <div className="flex items-center justify-between sm:justify-end gap-4 text-xs font-mono-num tabular-nums shrink-0 pt-1 sm:pt-0">
                    <div>
                      <span className="text-slate-400 dark:text-slate-500 block text-[11px]">المستلم</span>
                      <span className="font-bold text-slate-700 dark:text-slate-200">
                        {formatIQD(breakdown.collectedFromCustomer)}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-400 dark:text-slate-500 block text-[11px]">أجرتك</span>
                      <span className="font-bold text-[#1D63D8] dark:text-[#60A5FA]">
                        +{formatIQD(breakdown.deliveryWagesTaken)}
                      </span>
                    </div>
                    <div className="text-left">
                      <span className="text-slate-400 dark:text-slate-500 block text-[11px]">للإدارة</span>
                      <span className="font-extrabold text-emerald-700 dark:text-emerald-400">
                        {formatIQD(breakdown.remainingDueToAdmin)}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Compact Withdrawals, Daily Commissions & Past Settlements */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Daily Commissions Breakdown */}
        <div
          data-testid="wallet-daily-commissions-section"
          className="bg-white dark:bg-[#11192C] rounded-2xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-3"
        >
          <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
            <Clock className="w-4 h-4 text-[#1D63D8] dark:text-[#60A5FA] shrink-0" aria-hidden="true" />
            <span>ملخص العمولات اليومية</span>
          </h3>

          {walletSummary.dailyBreakdown.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400 py-4 text-center">
              ستظهر عمولاتك اليومية هنا تلقائياً بعد إتمام التوصيلات.
            </p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs sm:text-sm">
              {walletSummary.dailyBreakdown.map((day) => (
                <div key={day.dateKey} className="py-2.5 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="font-mono-num font-bold text-slate-900 dark:text-white">
                      {day.dateKey}
                    </span>
                    <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">·</span>
                    <span className="text-xs text-slate-500 dark:text-slate-400">
                      {day.deliveriesCount} توصيلة
                    </span>
                  </div>
                  <span className="font-mono-num tabular-nums font-extrabold text-emerald-700 dark:text-emerald-400">
                    +{formatIQD(day.commissionTotal)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Withdrawals & Settlements History */}
        <div
          data-testid="wallet-payouts-history-section"
          className="bg-white dark:bg-[#11192C] rounded-2xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-3"
        >
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
              <Receipt className="w-4 h-4 text-[#C99535] shrink-0" aria-hidden="true" />
              <span>طلبات السحب والتصفيات</span>
            </h3>
            <span className="text-xs font-bold text-slate-500 dark:text-slate-400 font-mono-num">
              {withdrawalRequests.length + receivedSettlements.length} عملية
            </span>
          </div>

          {withdrawalRequests.length === 0 && receivedSettlements.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400 py-4 text-center">
              لا توجد طلبات سحب أو تصفيات سابقة حتى الآن.
            </p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {withdrawalRequests.map((req) => (
                <div
                  key={req.id}
                  data-testid={`wallet-withdrawal-item-${req.id}`}
                  className="py-2.5 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span
                        className={`font-extrabold ${
                          req.status === 'approved'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : req.status === 'rejected'
                              ? 'text-red-600 dark:text-red-400'
                              : 'text-[#9A6F1E] dark:text-[#F5D076]'
                        }`}
                      >
                        {WITHDRAWAL_STATUS_LABELS[req.status]}
                      </span>
                      <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">·</span>
                      <span className="font-bold text-slate-700 dark:text-slate-200">
                        {WITHDRAWAL_METHOD_LABELS[req.method]}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono-num truncate">
                      {formatSettlementTimestampArabic(req.requestedAt)}
                      {req.destinationNote ? ` · ${req.destinationNote}` : ''}
                    </p>
                  </div>
                  <span className="font-mono-num tabular-nums font-extrabold text-sm text-slate-900 dark:text-white shrink-0">
                    {formatIQD(req.amount)}
                  </span>
                </div>
              ))}

              {receivedSettlements.map((rec) => (
                <div key={rec.id} className="py-2.5 flex items-center justify-between gap-3">
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="font-extrabold text-emerald-700 dark:text-emerald-400">
                        تصفية {SETTLEMENT_CYCLE_LABELS[rec.cycle]}
                      </span>
                      {typeof rec.adminHandoverAmount === 'number' && (
                        <>
                          <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">·</span>
                          <span className="text-slate-600 dark:text-slate-300 font-mono-num">
                            للإدارة: {formatIQD(rec.adminHandoverAmount)}
                          </span>
                        </>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono-num">
                      {formatSettlementTimestampArabic(rec.settledAt)}
                    </p>
                  </div>
                  <span className="font-mono-num tabular-nums font-extrabold text-sm text-emerald-700 dark:text-emerald-400 shrink-0">
                    {formatIQD(rec.amount)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
