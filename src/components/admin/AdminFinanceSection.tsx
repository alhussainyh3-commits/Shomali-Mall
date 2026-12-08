import { useMemo, useState } from 'react';
import {
  Bike,
  CalendarDays,
  CheckCircle2,
  Clock,
  Download,
  History,
  Phone,
  Search,
  Store,
  Wallet,
  X,
} from 'lucide-react';
import type { AppState, SettlementCycle } from '../../types/marketplace';
import { formatIQD, getTodayDateKey } from '../../utils/marketplace';
import {
  COURIER_SETTLEMENT_CYCLE,
  SETTLEMENT_CYCLE_LABELS,
  SETTLEMENT_CYCLE_OPTIONS,
  SETTLEMENT_CYCLE_SHORT_LABELS,
  computeMerchantDailyWeeklyTotals,
  filterSettlementHistoryByAccountType,
  formatSettlementTimestampArabic,
  getSettlementRecordCashAmount,
  normalizeSettlementCycle,
  summarizeSettlementHistoryByType,
} from '../../utils/settlement';
import {
  buildAdminFinancialCSV,
  computeCourierFinancialRows,
  computeMerchantFinancialRows,
} from '../../utils/adminDashboard';
import { computeActualAdminCommissionsBreakdown } from '../../utils/merchantBillingPlan';
import {
  AdminSettlementModal,
  type SettlementModalTarget,
} from './AdminSettlementModal';

interface AdminActionResult {
  ok: boolean;
  message?: string;
  error?: string;
}

interface AdminFinanceSectionProps {
  state: AppState;
  onUpdateMerchantSettlementCycle: (
    merchantId: string,
    cycle: SettlementCycle
  ) => AdminActionResult | Promise<AdminActionResult>;
  onSettleMerchantAccount: (
    merchantId: string,
    cycle: SettlementCycle,
    settledAmount?: number
  ) => AdminActionResult | Promise<AdminActionResult>;
  onSettleCourierAccount: (
    courierId: string,
    settledAmount?: number
  ) => AdminActionResult | Promise<AdminActionResult>;
  onExportSuccess: (message: string) => void;
}

type FinanceTab = 'merchants' | 'couriers' | 'history';
type SettlementCycleFilter = 'all' | SettlementCycle;

export function AdminFinanceSection({
  state,
  onUpdateMerchantSettlementCycle,
  onSettleMerchantAccount,
  onSettleCourierAccount,
  onExportSuccess,
}: AdminFinanceSectionProps) {
  const [activeTab, setActiveTab] = useState<FinanceTab>('merchants');
  const [cycleFilter, setCycleFilter] = useState<SettlementCycleFilter>('all');
  const [historyAccountTab, setHistoryAccountTab] = useState<'merchant' | 'courier'>('merchant');
  const [historySearchQuery, setHistorySearchQuery] = useState('');
  const [busyCycleMerchantId, setBusyCycleMerchantId] = useState<string | null>(null);
  const [settlementTarget, setSettlementTarget] = useState<SettlementModalTarget | null>(null);

  const merchantRows = useMemo(() => computeMerchantFinancialRows(state), [state]);
  const courierRows = useMemo(() => computeCourierFinancialRows(state), [state]);
  const actualCommissions = useMemo(
    () => computeActualAdminCommissionsBreakdown(state),
    [state]
  );

  const dailyWeeklyByMerchantId = useMemo(() => {
    const map = new Map<
      string,
      {
        dailyTotal: number;
        weeklyTotal: number;
        dailyOrdersCount: number;
        weeklyOrdersCount: number;
      }
    >();
    for (const row of merchantRows) {
      map.set(
        row.merchant.id,
        computeMerchantDailyWeeklyTotals(state.orders, row.merchant.id)
      );
    }
    return map;
  }, [merchantRows, state.orders]);

  const cycleStats = useMemo(() => {
    let dailyCount = 0;
    let dailyDue = 0;
    let weeklyCount = 0;
    let weeklyDue = 0;
    for (const row of merchantRows) {
      const cycle = normalizeSettlementCycle(row.merchant.settlementCycle);
      if (cycle === 'daily') {
        dailyCount += 1;
        dailyDue += row.dueForSettlement;
      } else {
        weeklyCount += 1;
        weeklyDue += row.dueForSettlement;
      }
    }
    return {
      allCount: merchantRows.length,
      allDue: dailyDue + weeklyDue,
      dailyCount,
      dailyDue,
      weeklyCount,
      weeklyDue,
    };
  }, [merchantRows]);

  const filteredMerchantRows = useMemo(() => {
    if (cycleFilter === 'all') return merchantRows;
    return merchantRows.filter(
      (row) => normalizeSettlementCycle(row.merchant.settlementCycle) === cycleFilter
    );
  }, [merchantRows, cycleFilter]);

  const totalMerchantsDue = cycleStats.allDue;
  const totalCouriersDueToAdmin = courierRows.reduce((sum, r) => sum + r.dueToAdmin, 0);
  const settlementRecords = state.settlementHistory ?? [];

  const historySummary = useMemo(
    () => summarizeSettlementHistoryByType(settlementRecords),
    [settlementRecords]
  );

  const filteredHistoryRecords = useMemo(
    () =>
      filterSettlementHistoryByAccountType(
        settlementRecords,
        historyAccountTab,
        historySearchQuery
      ),
    [settlementRecords, historyAccountTab, historySearchQuery]
  );

  const filteredHistoryTotal = useMemo(
    () =>
      filteredHistoryRecords.reduce(
        (sum, rec) => sum + getSettlementRecordCashAmount(rec),
        0
      ),
    [filteredHistoryRecords]
  );

  const handleChangeCycle = async (merchantId: string, nextCycle: SettlementCycle) => {
    if (busyCycleMerchantId) return;
    setBusyCycleMerchantId(merchantId);
    try {
      await onUpdateMerchantSettlementCycle(merchantId, nextCycle);
    } finally {
      setBusyCycleMerchantId(null);
    }
  };

  const openMerchantSettlementModal = (
    row: (typeof merchantRows)[number],
    cycle: SettlementCycle
  ) => {
    if (row.dueForSettlement <= 0) return;
    setSettlementTarget({
      accountType: 'merchant',
      accountId: row.merchant.id,
      accountName: row.merchant.storeName,
      subtitle: row.merchant.ownerName,
      cycle,
      currentBalance: row.dueForSettlement,
      balanceLabel: 'الرصيد الحالي المستحق للتاجر',
    });
  };

  const openCourierSettlementModal = (row: (typeof courierRows)[number]) => {
    const settleableBalance = row.dueToAdmin > 0 ? row.dueToAdmin : row.walletBalance;
    if (settleableBalance <= 0) return;
    setSettlementTarget({
      accountType: 'courier',
      accountId: row.courier.id,
      accountName: row.courier.name,
      subtitle: row.courier.phone,
      cycle: COURIER_SETTLEMENT_CYCLE,
      currentBalance: settleableBalance,
      balanceLabel:
        row.dueToAdmin > 0
          ? 'المبلغ المستحق للتسليم للإدارة الآن'
          : 'الرصيد الحالي المستحق للمندوب',
      courierWages: row.deliveryWagesTaken,
      deliveriesCount: row.deliveriesCount,
    });
  };

  const handleConfirmPartialSettlement = async (
    target: SettlementModalTarget,
    settledAmount: number
  ): Promise<AdminActionResult> => {
    if (target.accountType === 'merchant') {
      return await onSettleMerchantAccount(target.accountId, target.cycle, settledAmount);
    }
    return await onSettleCourierAccount(target.accountId, settledAmount);
  };

  const handleExportCSV = () => {
    const csvContent = buildAdminFinancialCSV(state);
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `shomali-mall-financial-report-${getTodayDateKey()}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    onExportSuccess('تم تنزيل تقرير الطلبات والحسابات المالية بصيغة CSV بنجاح');
  };

  return (
    <section
      aria-labelledby="admin-finance-heading"
      data-testid="admin-section-finance"
      className="space-y-5"
    >
      {/* Top Financial Header + Export CSV Action */}
      <div className="rounded-2xl bg-[#121722] border border-slate-800 p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 id="admin-finance-heading" className="text-base font-extrabold text-white">
              المحاسبة والتصفيات المالية
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              تصفية نقدية كلية أو جزئية بالدنانير مع ترحيل المتبقي تلقائياً، وضبط دورة كل تاجر وتصدير التقارير.
            </p>
          </div>

          <button
            type="button"
            data-testid="admin-export-csv-btn"
            onClick={handleExportCSV}
            className="h-10 px-4 rounded-xl bg-[#D4A243] hover:bg-[#E4B859] text-black text-xs font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Download className="w-4 h-4" aria-hidden="true" />
            <span>تصدير تقرير (CSV)</span>
          </button>
        </div>

        {/* 3 Compact Financial Totals */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="rounded-xl bg-[#0B0E14] border border-slate-800 p-3.5 space-y-1">
            <span className="text-xs font-bold text-slate-400">مستحقات التجار للتصفية الآن</span>
            <p
              data-testid="finance-total-merchants-due"
              className="text-lg font-extrabold text-[#F5D076] font-mono-num tabular-nums"
            >
              {formatIQD(totalMerchantsDue)}
            </p>
          </div>
          <div className="rounded-xl bg-[#0B0E14] border border-slate-800 p-3.5 space-y-1">
            <span className="text-xs font-bold text-slate-400">المبالغ المستحقة من المناديب</span>
            <p
              data-testid="finance-total-couriers-due"
              className="text-lg font-extrabold text-emerald-400 font-mono-num tabular-nums"
            >
              {formatIQD(totalCouriersDueToAdmin)}
            </p>
          </div>
          <div className="rounded-xl bg-[#0B0E14] border border-slate-800 p-3.5 space-y-1">
            <span className="text-xs font-bold text-slate-400">محفظة عمولات التطبيق</span>
            <p
              data-testid="finance-admin-wallet"
              className="text-lg font-extrabold text-white font-mono-num tabular-nums"
            >
              {formatIQD(actualCommissions.totalCommissions)}
            </p>
            <p className="text-[11px] text-slate-400 font-mono-num">
              {actualCommissions.totalCommissions > 0
                ? `نسبة المتاجر: ${formatIQD(actualCommissions.productCommissionsTotal)} · توصيل (20%): ${formatIQD(actualCommissions.deliveryCommissionsTotal)}`
                : 'نسبة المتاجر + 20% من أجرة التوصيل'}
            </p>
          </div>
        </div>

        {/* Sub-Tabs */}
        <div
          role="tablist"
          aria-label="أقسام المحاسبة والتصفيات"
          className="flex items-center gap-1.5 overflow-x-auto no-scrollbar"
        >
          {[
            { id: 'merchants' as const, label: 'حسابات التجار', icon: Store, count: merchantRows.length },
            { id: 'couriers' as const, label: 'حسابات المناديب', icon: Bike, count: courierRows.length },
            { id: 'history' as const, label: 'سجل التصفيات التاريخي', icon: History, count: settlementRecords.length },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                data-testid={`admin-finance-tab-${tab.id}`}
                onClick={() => setActiveTab(tab.id)}
                className={`h-9 px-3.5 rounded-xl text-xs font-extrabold inline-flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  active
                    ? 'bg-[#D4A243] text-black'
                    : 'bg-[#0B0E14] text-slate-300 border border-slate-800 hover:text-white'
                }`}
              >
                <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{tab.label}</span>
                <span className={`font-mono-num text-[11px] ${active ? 'text-black/75' : 'text-slate-500'}`}>
                  {tab.count}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Tab 1: Merchant Settlements */}
      {activeTab === 'merchants' && (
        <div className="space-y-4">
          {/* Settlement Cycle Filter Bar (All / Daily / Weekly) */}
          <div
            data-testid="finance-merchant-cycle-filter"
            className="rounded-2xl bg-[#121722] border border-slate-800 p-3.5 sm:p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3"
          >
            <div className="flex items-center gap-2">
              <CalendarDays className="w-4 h-4 text-[#D4A243] shrink-0" aria-hidden="true" />
              <div>
                <p className="text-xs font-extrabold text-white">تصفية حسابات التجار حسب الدورة</p>
                <p className="text-[11px] text-slate-400">
                  اضغط على «تصفية» لإدخال المبلغ المسلّم نقدًا بدقة وترحيل باقي الدنانير تلقائياً.
                </p>
              </div>
            </div>

            <div
              role="group"
              aria-label="فلترة التجار حسب دورة التصفية"
              className="flex flex-wrap items-center gap-2"
            >
              {(
                [
                  {
                    id: 'all' as const,
                    label: 'الكل',
                    count: cycleStats.allCount,
                    due: cycleStats.allDue,
                  },
                  {
                    id: 'daily' as const,
                    label: SETTLEMENT_CYCLE_LABELS.daily,
                    count: cycleStats.dailyCount,
                    due: cycleStats.dailyDue,
                  },
                  {
                    id: 'weekly' as const,
                    label: SETTLEMENT_CYCLE_LABELS.weekly,
                    count: cycleStats.weeklyCount,
                    due: cycleStats.weeklyDue,
                  },
                ] as const
              ).map((item) => {
                const active = cycleFilter === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-pressed={active}
                    data-testid={`finance-cycle-filter-${item.id}`}
                    onClick={() => setCycleFilter(item.id)}
                    className={`h-9 px-3 rounded-xl text-xs font-extrabold inline-flex items-center gap-2 cursor-pointer transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-[#2563EB] text-white border border-blue-400/50'
                        : 'bg-[#0B0E14] text-slate-300 border border-slate-800 hover:border-slate-700 hover:text-white'
                    }`}
                  >
                    <span>{item.label}</span>
                    <span
                      className={`font-mono-num text-[11px] px-1.5 py-0.5 rounded-md ${
                        active ? 'bg-white/15 text-white' : 'bg-slate-800 text-slate-400'
                      }`}
                    >
                      {item.count}
                    </span>
                    <span
                      className={`hidden sm:inline font-mono-num text-[11px] ${
                        active ? 'text-blue-100' : 'text-[#F5D076]'
                      }`}
                    >
                      {formatIQD(item.due)}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {filteredMerchantRows.length === 0 ? (
            <div className="rounded-2xl bg-[#121722] border border-slate-800 p-10 text-center space-y-2">
              <Store className="w-8 h-8 text-slate-600 mx-auto" aria-hidden="true" />
              <p className="text-sm font-bold text-white">
                لا يوجد تجار ضمن خيار «
                {cycleFilter === 'daily'
                  ? SETTLEMENT_CYCLE_LABELS.daily
                  : cycleFilter === 'weekly'
                    ? SETTLEMENT_CYCLE_LABELS.weekly
                    : 'الكل'}
                » حالياً
              </p>
              <p className="text-xs text-slate-400">
                اختر «الكل» لعرض جميع التجار وتغيير نظام تصفيتهم إلى يومي أو أسبوعي.
              </p>
            </div>
          ) : (
            <>
              {/* Desktop Merchant Settlements Table */}
              <div className="hidden md:block rounded-2xl bg-[#121722] border border-slate-800 overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-right text-xs">
                    <thead>
                      <tr className="border-b border-slate-800 bg-[#0F141F] text-slate-400">
                        <th className="py-3.5 px-4 font-bold">المتجر</th>
                        <th className="py-3.5 px-3 font-bold">نظام التصفية</th>
                        <th className="py-3.5 px-3 font-bold">مبيعات اليوم / الأسبوع</th>
                        <th className="py-3.5 px-3 font-bold">إجمالي المبالغ</th>
                        <th className="py-3.5 px-3 font-bold">عمولة التطبيق</th>
                        <th className="py-3.5 px-3 font-bold">المستحق للتصفية الآن</th>
                        <th className="py-3.5 px-4 font-bold">الإجراء</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/80">
                      {filteredMerchantRows.map((row) => {
                        const cycle = normalizeSettlementCycle(row.merchant.settlementCycle);
                        const isCycleBusy = busyCycleMerchantId === row.merchant.id;
                        const periodTotals = dailyWeeklyByMerchantId.get(row.merchant.id) ?? {
                          dailyTotal: 0,
                          weeklyTotal: 0,
                          dailyOrdersCount: 0,
                          weeklyOrdersCount: 0,
                        };
                        return (
                          <tr
                            key={row.merchant.id}
                            data-testid={`finance-merchant-row-${row.merchant.id}`}
                            className="hover:bg-slate-800/35 transition-colors"
                          >
                            <td className="py-3.5 px-4">
                              <div className="font-extrabold text-white">{row.merchant.storeName}</div>
                              <div className="text-[11px] text-slate-400 mt-0.5">
                                {row.merchant.ownerName} · {row.commissionRateLabel}
                              </div>
                              {row.merchant.lastSettledAt && (
                                <div className="text-[11px] text-slate-500 mt-1 inline-flex items-center gap-1 font-mono-num">
                                  <Clock className="w-3 h-3 shrink-0" aria-hidden="true" />
                                  <span>
                                    آخر تصفية: {formatSettlementTimestampArabic(row.merchant.lastSettledAt)}
                                  </span>
                                </div>
                              )}
                            </td>

                            <td className="py-3.5 px-3 whitespace-nowrap">
                              <div
                                role="radiogroup"
                                aria-label={`نظام تصفية حساب ${row.merchant.storeName}`}
                                className="inline-flex rounded-lg bg-[#0B0E14] border border-slate-700 p-0.5 gap-0.5"
                              >
                                {SETTLEMENT_CYCLE_OPTIONS.map((opt) => (
                                  <button
                                    key={opt}
                                    type="button"
                                    role="radio"
                                    aria-checked={cycle === opt}
                                    data-testid={`finance-merchant-cycle-${opt}-${row.merchant.id}`}
                                    disabled={isCycleBusy}
                                    onClick={() => {
                                      if (cycle !== opt) {
                                        void handleChangeCycle(row.merchant.id, opt);
                                      }
                                    }}
                                    className={`px-2.5 py-1 rounded-md text-[11px] font-extrabold cursor-pointer transition-colors whitespace-nowrap disabled:opacity-60 ${
                                      cycle === opt
                                        ? 'bg-[#2563EB] text-white'
                                        : 'text-slate-400 hover:text-white'
                                    }`}
                                  >
                                    {SETTLEMENT_CYCLE_SHORT_LABELS[opt]}
                                  </button>
                                ))}
                              </div>
                            </td>

                            <td className="py-3.5 px-3 whitespace-nowrap">
                              <div className="text-[11px] text-slate-300 font-mono-num tabular-nums">
                                <span className="text-slate-500">اليوم: </span>
                                <strong className="text-white">{formatIQD(periodTotals.dailyTotal)}</strong>
                              </div>
                              <div className="text-[11px] text-slate-400 font-mono-num tabular-nums mt-0.5">
                                <span className="text-slate-500">الأسبوع: </span>
                                <strong className="text-slate-200">{formatIQD(periodTotals.weeklyTotal)}</strong>
                              </div>
                            </td>

                            <td className="py-3.5 px-3 font-mono-num tabular-nums font-bold text-slate-200 whitespace-nowrap">
                              {formatIQD(row.grossSalesTotal)}
                            </td>

                            <td className="py-3.5 px-3 font-mono-num tabular-nums font-bold text-sky-400 whitespace-nowrap">
                              {formatIQD(row.appCommissionTotal)}
                            </td>

                            <td
                              data-testid={`finance-merchant-due-${row.merchant.id}`}
                              className="py-3.5 px-3 font-mono-num tabular-nums font-extrabold text-[#F5D076] whitespace-nowrap"
                            >
                              {formatIQD(row.dueForSettlement)}
                            </td>

                            <td className="py-3.5 px-4 whitespace-nowrap">
                              <button
                                type="button"
                                disabled={row.dueForSettlement <= 0 || isCycleBusy}
                                data-testid={`admin-settle-merchant-${row.merchant.id}`}
                                onClick={() => openMerchantSettlementModal(row, cycle)}
                                className="h-9 px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-35 disabled:cursor-not-allowed text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                                <span>تصفية الحساب</span>
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Mobile Merchant Settlements Cards */}
              <div className="md:hidden space-y-3">
                {filteredMerchantRows.map((row) => {
                  const cycle = normalizeSettlementCycle(row.merchant.settlementCycle);
                  const isCycleBusy = busyCycleMerchantId === row.merchant.id;
                  const periodTotals = dailyWeeklyByMerchantId.get(row.merchant.id) ?? {
                    dailyTotal: 0,
                    weeklyTotal: 0,
                    dailyOrdersCount: 0,
                    weeklyOrdersCount: 0,
                  };
                  return (
                    <article
                      key={row.merchant.id}
                      data-testid={`finance-merchant-mobile-card-${row.merchant.id}`}
                      className="rounded-2xl bg-[#121722] border border-slate-800 p-4 space-y-3"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <h3 className="text-sm font-extrabold text-white truncate">
                            {row.merchant.storeName}
                          </h3>
                          <p className="text-[11px] text-slate-400 mt-0.5">
                            {row.merchant.ownerName} · {row.commissionRateLabel}
                          </p>
                        </div>
                        <span
                          data-testid={`finance-merchant-mobile-due-${row.merchant.id}`}
                          className="font-mono-num tabular-nums text-sm font-extrabold text-[#F5D076] whitespace-nowrap"
                        >
                          {formatIQD(row.dueForSettlement)}
                        </span>
                      </div>

                      {/* Mobile Daily / Weekly Cycle Switcher */}
                      <div className="flex items-center justify-between gap-2 pt-2.5 border-t border-slate-800/80">
                        <span className="text-xs font-bold text-slate-300">نظام التصفية:</span>
                        <div
                          role="radiogroup"
                          aria-label={`نظام تصفية حساب ${row.merchant.storeName}`}
                          className="inline-flex rounded-lg bg-[#0B0E14] border border-slate-700 p-0.5 gap-0.5"
                        >
                          {SETTLEMENT_CYCLE_OPTIONS.map((opt) => (
                            <button
                              key={opt}
                              type="button"
                              role="radio"
                              aria-checked={cycle === opt}
                              data-testid={`finance-merchant-cycle-mobile-${opt}-${row.merchant.id}`}
                              disabled={isCycleBusy}
                              onClick={() => {
                                if (cycle !== opt) {
                                  void handleChangeCycle(row.merchant.id, opt);
                                }
                              }}
                              className={`px-3 py-1 rounded-md text-xs font-extrabold cursor-pointer transition-colors whitespace-nowrap disabled:opacity-60 ${
                                cycle === opt
                                  ? 'bg-[#2563EB] text-white'
                                  : 'text-slate-400 hover:text-white'
                              }`}
                            >
                              {SETTLEMENT_CYCLE_SHORT_LABELS[opt]}
                            </button>
                          ))}
                        </div>
                      </div>

                      {/* Daily / Weekly Sales + Totals */}
                      <div className="grid grid-cols-2 gap-2 rounded-xl bg-[#0B0E14] border border-slate-800/80 p-2.5 text-[11px]">
                        <div>
                          <span className="text-slate-500 block">مبيعات اليوم</span>
                          <strong className="font-mono-num tabular-nums text-white">
                            {formatIQD(periodTotals.dailyTotal)}
                          </strong>
                        </div>
                        <div>
                          <span className="text-slate-500 block">مبيعات الأسبوع</span>
                          <strong className="font-mono-num tabular-nums text-slate-200">
                            {formatIQD(periodTotals.weeklyTotal)}
                          </strong>
                        </div>
                        <div>
                          <span className="text-slate-500 block">إجمالي المبيعات</span>
                          <strong className="font-mono-num tabular-nums text-slate-200">
                            {formatIQD(row.grossSalesTotal)}
                          </strong>
                        </div>
                        <div>
                          <span className="text-slate-500 block">عمولة التطبيق</span>
                          <strong className="font-mono-num tabular-nums text-sky-400">
                            {formatIQD(row.appCommissionTotal)}
                          </strong>
                        </div>
                      </div>

                      {row.merchant.lastSettledAt && (
                        <div className="text-[11px] text-slate-400 inline-flex items-center gap-1.5 font-mono-num">
                          <Clock className="w-3.5 h-3.5 shrink-0 text-slate-500" aria-hidden="true" />
                          <span>
                            آخر تصفية: {formatSettlementTimestampArabic(row.merchant.lastSettledAt)}
                          </span>
                        </div>
                      )}

                      <button
                        type="button"
                        disabled={row.dueForSettlement <= 0 || isCycleBusy}
                        data-testid={`admin-settle-merchant-mobile-${row.merchant.id}`}
                        onClick={() => openMerchantSettlementModal(row, cycle)}
                        className="w-full min-h-[44px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-35 disabled:cursor-not-allowed text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                      >
                        <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                        <span>تصفية الحساب</span>
                      </button>
                    </article>
                  );
                })}
              </div>
            </>
          )}
        </div>
      )}

      {/* Tab 2: Courier Settlements */}
      {activeTab === 'couriers' && (
        <div className="space-y-3">
          {courierRows.length === 0 ? (
            <div className="rounded-2xl bg-[#121722] border border-slate-800 p-10 text-center space-y-2">
              <Bike className="w-8 h-8 text-slate-600 mx-auto" aria-hidden="true" />
              <p className="text-sm font-bold text-white">لا توجد حسابات مناديب مسجلة حالياً</p>
            </div>
          ) : (
            <>
              {/* Desktop Courier Settlements Table */}
              <div className="hidden md:block rounded-2xl bg-[#121722] border border-slate-800 overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-right text-xs">
                    <thead>
                      <tr className="border-b border-slate-800 bg-[#0F141F] text-slate-400">
                        <th className="py-3.5 px-4 font-bold">المندوب</th>
                        <th className="py-3.5 px-3 font-bold">التوصيلات</th>
                        <th className="py-3.5 px-3 font-bold">إجمالي المستحصل</th>
                        <th className="py-3.5 px-3 font-bold">أرباح المندوب (الأجور)</th>
                        <th className="py-3.5 px-3 font-bold">المستحق للإدارة الآن</th>
                        <th className="py-3.5 px-4 font-bold">الإجراء</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/80">
                      {courierRows.map((row) => {
                        const canSettle = row.dueToAdmin > 0 || row.walletBalance > 0;
                        return (
                          <tr
                            key={row.courier.id}
                            data-testid={`finance-courier-row-${row.courier.id}`}
                            className="hover:bg-slate-800/35 transition-colors"
                          >
                            <td className="py-3.5 px-4">
                              <div className="font-extrabold text-white">{row.courier.name}</div>
                              <div className="text-[11px] text-slate-400 font-mono-num mt-0.5">
                                {row.courier.phone}
                              </div>
                              {row.courier.lastSettledAt && (
                                <div className="text-[11px] text-slate-500 mt-1 inline-flex items-center gap-1 font-mono-num">
                                  <Clock className="w-3 h-3 shrink-0" aria-hidden="true" />
                                  <span>
                                    آخر تصفية: {formatSettlementTimestampArabic(row.courier.lastSettledAt)}
                                  </span>
                                </div>
                              )}
                            </td>
                            <td className="py-3.5 px-3 font-mono-num tabular-nums font-bold text-slate-200">
                              {row.deliveriesCount}
                            </td>
                            <td className="py-3.5 px-3 font-mono-num tabular-nums font-bold text-slate-200">
                              {formatIQD(row.collectedCashTotal)}
                            </td>
                            <td className="py-3.5 px-3 font-mono-num tabular-nums font-bold text-[#F5D076]">
                              {formatIQD(row.deliveryWagesTaken)}
                            </td>
                            <td
                              data-testid={`finance-courier-due-${row.courier.id}`}
                              className="py-3.5 px-3 font-mono-num tabular-nums font-extrabold text-emerald-400"
                            >
                              {formatIQD(row.dueToAdmin)}
                            </td>
                            <td className="py-3.5 px-4">
                              <button
                                type="button"
                                disabled={!canSettle}
                                data-testid={`admin-settle-courier-${row.courier.id}`}
                                onClick={() => openCourierSettlementModal(row)}
                                className="h-9 px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-35 disabled:cursor-not-allowed text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                                <span>تصفية الحساب</span>
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Mobile Courier Settlements Cards (Zero Horizontal Overflow) */}
              <div
                data-testid="finance-couriers-mobile-list"
                className="md:hidden space-y-3"
              >
                {courierRows.map((row) => {
                  const canSettle = row.dueToAdmin > 0 || row.walletBalance > 0;
                  return (
                    <article
                      key={row.courier.id}
                      data-testid={`finance-courier-mobile-card-${row.courier.id}`}
                      className="rounded-2xl bg-[#121722] border border-slate-800 p-4 space-y-3"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <h3 className="text-sm font-extrabold text-white truncate">
                            {row.courier.name}
                          </h3>
                          <p className="text-xs text-slate-400 font-mono-num mt-0.5 inline-flex items-center gap-1">
                            <Phone className="w-3 h-3 text-slate-500 shrink-0" aria-hidden="true" />
                            <span dir="ltr">{row.courier.phone}</span>
                          </p>
                        </div>
                        <div className="text-left shrink-0">
                          <span className="block text-[10px] font-bold text-slate-400">
                            المستحق للإدارة
                          </span>
                          <span
                            data-testid={`finance-courier-mobile-due-${row.courier.id}`}
                            className="font-mono-num tabular-nums text-sm font-extrabold text-emerald-400 whitespace-nowrap"
                          >
                            {formatIQD(row.dueToAdmin)}
                          </span>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-2 rounded-xl bg-[#0B0E14] border border-slate-800/80 p-3 text-xs">
                        <div>
                          <span className="text-[11px] text-slate-500 block">عدد التوصيلات</span>
                          <strong className="font-mono-num tabular-nums text-white">
                            {row.deliveriesCount} توصيلة
                          </strong>
                        </div>
                        <div>
                          <span className="text-[11px] text-slate-500 block">أرباح المندوب</span>
                          <strong className="font-mono-num tabular-nums text-[#F5D076]">
                            {formatIQD(row.deliveryWagesTaken)}
                          </strong>
                        </div>
                        <div>
                          <span className="text-[11px] text-slate-500 block">إجمالي المستحصل</span>
                          <strong className="font-mono-num tabular-nums text-slate-200">
                            {formatIQD(row.collectedCashTotal)}
                          </strong>
                        </div>
                        <div>
                          <span className="text-[11px] text-slate-500 block">المستحق للإدارة</span>
                          <strong className="font-mono-num tabular-nums text-emerald-400">
                            {formatIQD(row.dueToAdmin)}
                          </strong>
                        </div>
                      </div>

                      {row.courier.lastSettledAt && (
                        <div className="text-[11px] text-slate-400 inline-flex items-center gap-1.5 font-mono-num">
                          <Clock className="w-3.5 h-3.5 shrink-0 text-slate-500" aria-hidden="true" />
                          <span>
                            آخر تصفية: {formatSettlementTimestampArabic(row.courier.lastSettledAt)}
                          </span>
                        </div>
                      )}

                      <button
                        type="button"
                        disabled={!canSettle}
                        data-testid={`admin-settle-courier-mobile-${row.courier.id}`}
                        onClick={() => openCourierSettlementModal(row)}
                        className="w-full min-h-[44px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-35 disabled:cursor-not-allowed text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                      >
                        <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                        <span>تصفية الحساب</span>
                      </button>
                    </article>
                  );
                })}
              </div>
            </>
          )}
        </div>
      )}

      {/* Tab 3: Historical Settlements Log (Separated Merchants vs. Couriers) */}
      {activeTab === 'history' && (
        <div
          data-testid="admin-settlement-history-table"
          className="space-y-4"
        >
          {/* Separated Merchant / Courier History Switcher + Quick Name Search + Totals */}
          <div className="rounded-2xl bg-[#121722] border border-slate-800 p-4 space-y-3.5">
            {/* Two Separate Account-Type Sub-Tabs */}
            <div
              role="tablist"
              aria-label="فصل سجل التصفيات بين التجار والمناديب"
              className="grid grid-cols-2 gap-2"
            >
              <button
                type="button"
                role="tab"
                aria-selected={historyAccountTab === 'merchant'}
                data-testid="history-subtab-merchant"
                onClick={() => setHistoryAccountTab('merchant')}
                className={`rounded-xl p-2.5 sm:p-3 text-right transition-colors cursor-pointer border space-y-1.5 min-w-0 ${
                  historyAccountTab === 'merchant'
                    ? 'bg-[#D4A243]/15 border-[#D4A243] text-white'
                    : 'bg-[#0B0E14] border-slate-800 text-slate-300 hover:border-slate-700 hover:text-white'
                }`}
              >
                <div className="flex items-center justify-between gap-1.5">
                  <span className="inline-flex items-center gap-1 sm:gap-1.5 text-[11px] sm:text-sm font-extrabold whitespace-nowrap">
                    <Store
                      className={`w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0 ${
                        historyAccountTab === 'merchant' ? 'text-[#F5D076]' : 'text-slate-400'
                      }`}
                      aria-hidden="true"
                    />
                    <span>تصفيات التجار</span>
                  </span>
                  <span
                    data-testid="history-merchant-count"
                    className={`font-mono-num tabular-nums text-[11px] font-extrabold px-1.5 sm:px-2 py-0.5 rounded-md shrink-0 ${
                      historyAccountTab === 'merchant'
                        ? 'bg-[#D4A243] text-black'
                        : 'bg-slate-800 text-slate-300'
                    }`}
                  >
                    {historySummary.merchantCount}
                  </span>
                </div>
                <p
                  data-testid="history-merchant-total"
                  className="font-mono-num tabular-nums text-xs sm:text-sm font-extrabold text-[#F5D076]"
                >
                  {formatIQD(historySummary.merchantTotalSettled)}
                </p>
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={historyAccountTab === 'courier'}
                data-testid="history-subtab-courier"
                onClick={() => setHistoryAccountTab('courier')}
                className={`rounded-xl p-2.5 sm:p-3 text-right transition-colors cursor-pointer border space-y-1.5 min-w-0 ${
                  historyAccountTab === 'courier'
                    ? 'bg-emerald-500/15 border-emerald-500 text-white'
                    : 'bg-[#0B0E14] border-slate-800 text-slate-300 hover:border-slate-700 hover:text-white'
                }`}
              >
                <div className="flex items-center justify-between gap-1.5">
                  <span className="inline-flex items-center gap-1 sm:gap-1.5 text-[11px] sm:text-sm font-extrabold whitespace-nowrap">
                    <Bike
                      className={`w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0 ${
                        historyAccountTab === 'courier' ? 'text-emerald-400' : 'text-slate-400'
                      }`}
                      aria-hidden="true"
                    />
                    <span>تصفيات المناديب</span>
                  </span>
                  <span
                    data-testid="history-courier-count"
                    className={`font-mono-num tabular-nums text-[11px] font-extrabold px-1.5 sm:px-2 py-0.5 rounded-md shrink-0 ${
                      historyAccountTab === 'courier'
                        ? 'bg-emerald-500 text-black'
                        : 'bg-slate-800 text-slate-300'
                    }`}
                  >
                    {historySummary.courierCount}
                  </span>
                </div>
                <p
                  data-testid="history-courier-total"
                  className="font-mono-num tabular-nums text-xs sm:text-sm font-extrabold text-emerald-400"
                >
                  {formatIQD(historySummary.courierTotalSettled)}
                </p>
              </button>
            </div>

            {/* Quick Name Search + Active Section Summary */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
              <div className="relative flex-1">
                <label htmlFor="settlement-history-search" className="sr-only">
                  بحث سريع بالاسم في سجل التصفيات
                </label>
                <Search
                  className="pointer-events-none w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2"
                  aria-hidden="true"
                />
                <input
                  id="settlement-history-search"
                  data-testid="history-search-input"
                  type="search"
                  value={historySearchQuery}
                  onChange={(e) => setHistorySearchQuery(e.target.value)}
                  placeholder={
                    historyAccountTab === 'merchant'
                      ? 'ابحث سريعاً باسم المتجر أو التاجر...'
                      : 'ابحث سريعاً باسم المندوب...'
                  }
                  className="w-full h-10 rounded-xl bg-[#0B0E14] border border-slate-700 focus:border-[#D4A243] pr-10 pl-9 text-xs text-white placeholder:text-slate-500 focus:outline-none transition-colors"
                />
                {historySearchQuery.trim() !== '' && (
                  <button
                    type="button"
                    data-testid="history-search-clear-btn"
                    onClick={() => setHistorySearchQuery('')}
                    aria-label="مسح البحث"
                    className="absolute left-2.5 top-1/2 -translate-y-1/2 w-6 h-6 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 inline-flex items-center justify-center cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                )}
              </div>

              <div className="flex items-center justify-between sm:justify-end gap-2 rounded-xl bg-[#0B0E14] border border-slate-800 px-3.5 h-10 shrink-0 text-xs">
                <span className="text-slate-400 font-semibold">
                  {historySearchQuery.trim()
                    ? `إجمالي نتائج البحث (${filteredHistoryRecords.length}):`
                    : historyAccountTab === 'merchant'
                      ? 'إجمالي تصفيات التجار:'
                      : 'إجمالي تصفيات المناديب:'}
                </span>
                <strong
                  data-testid="history-active-total"
                  className={`font-mono-num tabular-nums font-extrabold ${
                    historyAccountTab === 'merchant' ? 'text-[#F5D076]' : 'text-emerald-400'
                  }`}
                >
                  {formatIQD(filteredHistoryTotal)}
                </strong>
              </div>
            </div>
          </div>

          {filteredHistoryRecords.length === 0 ? (
            <div className="rounded-2xl bg-[#121722] border border-slate-800 p-10 text-center space-y-2.5">
              <Wallet className="w-8 h-8 text-slate-600 mx-auto" aria-hidden="true" />
              {historySearchQuery.trim() !== '' ? (
                <>
                  <p className="text-sm font-bold text-white">
                    لا توجد نتائج مطابقة لـ «{historySearchQuery.trim()}» في{' '}
                    {historyAccountTab === 'merchant' ? 'تصفيات التجار' : 'تصفيات المناديب'}
                  </p>
                  <button
                    type="button"
                    onClick={() => setHistorySearchQuery('')}
                    className="h-9 px-4 rounded-xl bg-[#0B0E14] border border-slate-700 hover:border-slate-500 text-xs font-bold text-slate-200 cursor-pointer"
                  >
                    مسح البحث
                  </button>
                </>
              ) : (
                <>
                  <p className="text-sm font-bold text-white">
                    {historyAccountTab === 'merchant'
                      ? 'لا توجد عمليات تصفية مسجلة للتجار حالياً'
                      : 'لا توجد عمليات تصفية مسجلة للمناديب حالياً'}
                  </p>
                  <p className="text-xs text-slate-400">
                    {historyAccountTab === 'merchant'
                      ? 'عند تصفية حساب أي متجر أو تاجر سيظهر السجل هنا منفصلاً بالتاريخ والمبلغ المسلّم والمتبقي.'
                      : 'عند استلام وتصفية المبالغ من أي مندوب توصيل سيظهر السجل هنا منفصلاً بالتاريخ والمبلغ والمتبقي.'}
                  </p>
                </>
              )}
            </div>
          ) : (
            <>
              {/* Desktop Settlement History Table */}
              <div className="hidden md:block rounded-2xl bg-[#121722] border border-slate-800 overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-right text-xs">
                    <thead>
                      <tr className="border-b border-slate-800 bg-[#0F141F] text-slate-400">
                        <th className="py-3.5 px-4 font-bold">
                          {historyAccountTab === 'merchant' ? 'المتجر / التاجر' : 'اسم المندوب'}
                        </th>
                        <th className="py-3.5 px-3 font-bold">دورة التصفية</th>
                        <th className="py-3.5 px-3 font-bold">
                          {historyAccountTab === 'merchant'
                            ? 'المبلغ المسلّم نقدًا'
                            : 'المبلغ المسلّم للإدارة'}
                        </th>
                        <th className="py-3.5 px-3 font-bold">الرصيد المتبقي</th>
                        <th className="py-3.5 px-4 font-bold">التاريخ والوقت</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/80">
                      {filteredHistoryRecords.map((rec) => {
                        const settledCash = getSettlementRecordCashAmount(rec);
                        const remaining = rec.remainingBalance ?? 0;
                        return (
                          <tr
                            key={rec.id}
                            data-testid={`settlement-history-row-${rec.id}`}
                            className="hover:bg-slate-800/35"
                          >
                            <td className="py-3.5 px-4 font-extrabold text-white">
                              {rec.accountName}
                            </td>
                            <td className="py-3.5 px-3 text-slate-300">
                              {SETTLEMENT_CYCLE_LABELS[rec.cycle]}
                            </td>
                            <td className="py-3.5 px-3 font-mono-num tabular-nums font-extrabold text-emerald-400">
                              {formatIQD(settledCash)}
                            </td>
                            <td
                              className={`py-3.5 px-3 font-mono-num tabular-nums font-bold ${
                                remaining > 0 ? 'text-amber-300' : 'text-slate-400'
                              }`}
                            >
                              {formatIQD(remaining)}
                            </td>
                            <td className="py-3.5 px-4 font-mono-num text-slate-400">
                              {formatSettlementTimestampArabic(rec.settledAt)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Mobile Settlement History Cards */}
              <div className="md:hidden space-y-2.5">
                {filteredHistoryRecords.map((rec) => {
                  const settledCash = getSettlementRecordCashAmount(rec);
                  const remaining = rec.remainingBalance ?? 0;
                  return (
                    <article
                      key={rec.id}
                      data-testid={`settlement-history-mobile-card-${rec.id}`}
                      className="rounded-2xl bg-[#121722] border border-slate-800 p-4 space-y-2.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <h3 className="text-sm font-extrabold text-white truncate">
                            {rec.accountName}
                          </h3>
                          <p className="text-[11px] text-slate-400 mt-0.5">
                            {SETTLEMENT_CYCLE_LABELS[rec.cycle]}
                          </p>
                        </div>
                        <span className="text-[11px] font-mono-num text-slate-400 shrink-0">
                          {formatSettlementTimestampArabic(rec.settledAt)}
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-2 rounded-xl bg-[#0B0E14] border border-slate-800/80 p-2.5 text-xs">
                        <div>
                          <span className="text-[11px] text-slate-500 block">
                            {historyAccountTab === 'merchant' ? 'المبلغ المسلّم' : 'المسلّم للإدارة'}
                          </span>
                          <strong className="font-mono-num tabular-nums text-emerald-400">
                            {formatIQD(settledCash)}
                          </strong>
                        </div>
                        <div>
                          <span className="text-[11px] text-slate-500 block">الرصيد المتبقي</span>
                          <strong
                            className={`font-mono-num tabular-nums ${
                              remaining > 0 ? 'text-amber-300' : 'text-slate-300'
                            }`}
                          >
                            {formatIQD(remaining)}
                          </strong>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            </>
          )}
        </div>
      )}

      {/* Partial Cash Settlement Modal */}
      <AdminSettlementModal
        target={settlementTarget}
        onClose={() => setSettlementTarget(null)}
        onConfirm={handleConfirmPartialSettlement}
      />
    </section>
  );
}

