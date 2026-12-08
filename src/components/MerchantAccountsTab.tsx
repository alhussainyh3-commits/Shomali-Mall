import { CalendarCheck2, CheckCircle2, Landmark, Percent } from 'lucide-react';
import type { Merchant, Order, SettlementCycle, SettlementRecord } from '../types/marketplace';
import {
  EXTERNAL_DELIVERY_BADGE_LABEL,
  isExternalDeliveryOrder,
} from '../utils/externalDelivery';
import { formatIQD } from '../utils/marketplace';
import { getMerchantBillingSummary } from '../utils/merchantBillingPlan';
import {
  computeMerchantFinancialSummary,
  getMerchantLedgerRowDisplay,
} from '../utils/merchantDashboard';
import {
  SETTLEMENT_CYCLE_LABELS,
  formatSettlementTimestampArabic,
  getSettlementRecordCashAmount,
  normalizeSettlementCycle,
} from '../utils/settlement';
import type { ThemeMode } from '../utils/theme';
import { MerchantSalesCharts } from './MerchantSalesCharts';

interface MerchantAccountsTabProps {
  merchant: Merchant;
  orders: Order[];
  settlementHistory: SettlementRecord[];
  theme: ThemeMode;
  onUpdateSettlementCycle?: (merchantId: string, cycle: SettlementCycle) => void;
  onNotify?: (message: string) => void;
}

export function MerchantAccountsTab({
  merchant,
  orders,
  settlementHistory,
  theme,
}: MerchantAccountsTabProps) {
  const merchantOrders = orders.filter((o) => o.merchantId === merchant.id);
  const accountOrders = merchantOrders.filter((o) => o.status !== 'cancelled');
  const summary = computeMerchantFinancialSummary({ merchant, orders });
  const billingSummary = getMerchantBillingSummary(merchant);
  const activeCycle = normalizeSettlementCycle(merchant.settlementCycle);
  const merchantSettlements = settlementHistory.filter(
    (s) => s.accountType === 'merchant' && s.accountId === merchant.id
  );

  return (
    <section
      data-testid="merchant-accounts-tab-section"
      aria-labelledby="merchant-accounts-heading"
      className="space-y-5"
    >
      {/* 1. Single Unified Financial Summary Card (Replaces all duplicate balance/today/weekly/COD cards) */}
      <div
        data-testid="merchant-unified-financial-card"
        className="rounded-3xl overflow-hidden bg-gradient-to-br from-[#0F2454] via-[#133172] to-[#0B1B3F] text-white shadow-sm border border-[#1E3F8A]/60"
      >
        <div className="p-5 sm:p-6 space-y-5">
          {/* Primary Balance Header */}
          <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-2.5">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-blue-200/90 text-xs font-bold">
                <Landmark className="w-4 h-4 text-[#F5D076]" aria-hidden="true" />
                <span>الرصيد المستحق للتصفية</span>
              </div>
              <p
                data-testid="merchant-unified-balance-value"
                className="text-2xl sm:text-3xl font-extrabold font-mono-num tracking-tight text-white"
              >
                {formatIQD(summary.balanceDue)}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 sm:flex-col sm:items-end text-xs">
              <span className="text-blue-200/85 font-semibold">
                الطلبات المحتسبة: <strong className="text-white font-mono-num">{summary.totalOrdersCount}</strong>
              </span>
              <span className="text-emerald-300 font-semibold font-mono-num">
                صافي المسجل: {formatIQD(summary.totalNetProfit)}
              </span>
            </div>
          </div>

          {/* Unified 2-Metric Compact Strip (Daily & Weekly Sales) */}
          <div className="grid grid-cols-2 gap-3 sm:gap-4 pt-4 border-t border-white/12">
            <div className="min-w-0 space-y-0.5">
              <span className="text-[11px] font-semibold text-blue-200/80 block truncate">
                مبيعات اليوم
              </span>
              <strong
                data-testid="merchant-summary-today-sales"
                className="text-sm sm:text-base font-extrabold text-white font-mono-num block truncate"
              >
                {formatIQD(summary.todaySales)}
              </strong>
            </div>

            <div className="min-w-0 space-y-0.5 border-r border-white/12 pr-3 sm:pr-4">
              <span className="text-[11px] font-semibold text-blue-200/80 block truncate">
                حساب الأسبوع
              </span>
              <strong
                data-testid="merchant-summary-weekly-sales"
                className="text-sm sm:text-base font-extrabold text-[#F5D076] font-mono-num block truncate"
              >
                {formatIQD(summary.weeklySales)}
              </strong>
            </div>
          </div>

          {/* Active Billing Plan Strip */}
          <div
            data-testid="merchant-accounts-billing-plan-strip"
            className="pt-3 border-t border-white/12 flex flex-wrap items-center justify-between gap-2 text-xs"
          >
            <span className="inline-flex items-center gap-1.5 font-extrabold text-[#F5D076]">
              {billingSummary.isSubscriptionActive ? (
                <CalendarCheck2 className="w-4 h-4 shrink-0" aria-hidden="true" />
              ) : (
                <Percent className="w-4 h-4 shrink-0" aria-hidden="true" />
              )}
              <span>الباقة المالية: {billingSummary.shortLabel}</span>
            </span>
            <span className="text-[11px] font-semibold text-blue-100/85">
              {billingSummary.isSubscriptionActive
                ? `عمولة الطلبات 0% · متبقي ${billingSummary.daysRemaining} يوم`
                : billingSummary.plan === 'subscription'
                  ? `عمولة ${billingSummary.effectiveCommissionPercent}% مؤقتاً حتى التفعيل · اشتراك القسم ${formatIQD(billingSummary.tier.monthlyFeeIqd)}`
                  : `تُحتسب على المنتجات فقط · اشتراك القسم ${formatIQD(billingSummary.tier.monthlyFeeIqd)}/شهرياً`}
            </span>
          </div>
        </div>
      </div>

      {/* 2. Admin-Managed Settlement Balance & Settled Payments History */}
      <div
        data-testid="merchant-settlement-card"
        className="bg-white dark:bg-[#11192C] rounded-2xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-3.5"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5 min-w-0">
            <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />
              <span>التصفيات والمستحقات</span>
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              النظام المعتمد من الإدارة: <strong className="text-slate-700 dark:text-slate-200">{SETTLEMENT_CYCLE_LABELS[activeCycle]}</strong>
            </p>
          </div>

          <div className="rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 px-3.5 py-2 text-left shrink-0">
            <span className="block text-[10px] font-bold text-slate-500 dark:text-slate-400">
              الرصيد المستحق حالياً
            </span>
            <span
              data-testid="merchant-settlement-due-balance"
              className="block text-sm font-extrabold font-mono-num text-[#1D63D8] dark:text-[#60A5FA]"
            >
              {formatIQD(summary.balanceDue)}
            </span>
          </div>
        </div>

        <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2">
          <h4 className="text-xs font-bold text-slate-500 dark:text-slate-400">
            سجل المبالغ المصفّاة ({merchantSettlements.length})
          </h4>
          {merchantSettlements.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400 py-2">
              لا توجد عمليات تصفية مسجلة حتى الآن.
            </p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {merchantSettlements.map((rec) => {
                const paidAmount = getSettlementRecordCashAmount(rec);
                return (
                  <div
                    key={rec.id}
                    data-testid={`merchant-settlement-row-${rec.id}`}
                    className="py-2.5 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
                        <span className="font-extrabold text-[#1D63D8] dark:text-[#60A5FA]">
                          دفعة مصفّاة
                        </span>
                        <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">·</span>
                        <span className="font-mono-num text-slate-500 dark:text-slate-400">
                          {formatSettlementTimestampArabic(rec.settledAt)}
                        </span>
                      </div>
                      {typeof rec.remainingBalance === 'number' && rec.remainingBalance > 0 && (
                        <p className="text-[11px] font-mono-num text-slate-500 dark:text-slate-400">
                          المتبقي بعد التصفية: {formatIQD(rec.remainingBalance)}
                        </p>
                      )}
                    </div>
                    <span className="font-mono-num font-extrabold text-emerald-700 dark:text-emerald-400 shrink-0">
                      {formatIQD(paidAmount)}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* 3. Compact Sales Charts (without duplicating the top KPI balance cards) */}
      <MerchantSalesCharts
        merchant={merchant}
        orders={orders}
        theme={theme}
        hideTopKpis
      />

      {/* 4. Unified Net Profit & Commission Accounts Ledger */}
      <div className="bg-white dark:bg-[#11192C] rounded-2xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3
            id="merchant-accounts-heading"
            className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white flex items-center gap-2"
          >
            <Landmark className="w-4 h-4 text-[#1D63D8] dark:text-[#60A5FA] shrink-0" aria-hidden="true" />
            <span>سجل الحسابات ({accountOrders.length})</span>
          </h3>
          {accountOrders.length > 0 && (
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 font-mono-num">
              إجمالي العمولة: {formatIQD(summary.totalCommission)}
            </span>
          )}
        </div>

        {accountOrders.length === 0 ? (
          <p className="text-sm text-slate-500 dark:text-slate-400 py-8 text-center">
            لا توجد حركات مالية مسجلة لهذا المتجر حتى الآن.
          </p>
        ) : (
          <div
            data-testid="merchant-accounts-ledger-list"
            className="divide-y divide-slate-100 dark:divide-slate-800"
          >
            {accountOrders.map((order) => {
              const row = getMerchantLedgerRowDisplay(order, merchant);
              const isExternal = isExternalDeliveryOrder(order);
              return (
                <div
                  key={order.id}
                  data-testid={`merchant-ledger-row-${order.id}`}
                  className="py-3 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-1.5 text-xs sm:text-sm">
                      <span className="font-mono-num font-extrabold text-slate-900 dark:text-white shrink-0">
                        {row.orderId}
                      </span>
                      {isExternal && (
                        <span className="px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300 text-[10px] font-extrabold shrink-0">
                          {EXTERNAL_DELIVERY_BADGE_LABEL}
                        </span>
                      )}
                      <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">·</span>
                      <span className="font-bold text-slate-700 dark:text-slate-200 truncate">
                        {row.customerName}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                      <span
                        className={
                          row.isDelivered
                            ? 'text-emerald-700 dark:text-emerald-400 font-semibold'
                            : 'text-slate-500 dark:text-slate-400'
                        }
                      >
                        {row.statusLabel}
                      </span>
                      {' · '}
                      <span>{row.cleanAddress}</span>
                    </p>
                  </div>

                  {/* Unified Net Profit + Commission Column */}
                  <div className="text-left shrink-0 space-y-0.5">
                    <p className="text-sm font-extrabold text-emerald-700 dark:text-emerald-400 font-mono-num">
                      <span dir="ltr">+{Math.round(row.netProfit).toLocaleString('en-US')}</span> د.ع
                    </p>
                    <p className="text-[11px] font-semibold text-slate-400 dark:text-slate-500 font-mono-num">
                      عمولة {row.commissionFormatted}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
