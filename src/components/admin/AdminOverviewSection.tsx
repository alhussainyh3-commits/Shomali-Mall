import { useMemo, useState } from 'react';
import {
  Area,
  Bar,
  CartesianGrid,
  ComposedChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertTriangle,
  ArrowUpLeft,
  Bike,
  CheckCircle2,
  ClipboardList,
  Clock,
  Store,
  TrendingUp,
  UserCheck,
  Wallet,
} from 'lucide-react';
import type { AppState } from '../../types/marketplace';
import { formatIQD } from '../../utils/marketplace';
import { formatCompactIQD } from '../../utils/merchantAnalytics';
import { getCourierStatus } from '../../utils/courierAuth';
import {
  buildAdminSalesGrowthSeries,
  computeAdminDashboardKPIs,
  getDelayedOrders,
  type AdminDashboardSection,
  type AdminGrowthPoint,
} from '../../utils/adminDashboard';

interface AdminOverviewSectionProps {
  state: AppState;
  onNavigateSection: (section: AdminDashboardSection, focusOrderId?: string) => void;
  onAssignCourierToOrder: (orderId: string, courierId: string) => unknown | Promise<unknown>;
}

interface GrowthTooltipProps {
  active?: boolean;
  payload?: Array<{ payload?: AdminGrowthPoint }>;
}

function AdminGrowthTooltip({ active, payload }: GrowthTooltipProps) {
  if (!active || !payload || payload.length === 0 || !payload[0]?.payload) {
    return null;
  }
  const point = payload[0].payload;
  return (
    <div
      dir="rtl"
      className="bg-[#0F141F] border border-slate-700 rounded-xl shadow-xl p-3 text-xs space-y-1.5 min-w-[190px]"
    >
      <div className="flex items-center justify-between gap-3 border-b border-slate-800 pb-1.5">
        <span className="font-extrabold text-white">{point.label}</span>
        <span className="font-mono-num text-slate-400">{point.subLabel}</span>
      </div>
      <div className="flex items-center justify-between gap-3">
        <span className="text-slate-300 font-semibold">المبيعات</span>
        <span className="font-mono-num font-extrabold text-[#F5D076]">
          {formatIQD(point.salesTotal)}
        </span>
      </div>
      <div className="flex items-center justify-between gap-3">
        <span className="text-slate-300 font-semibold">عدد الطلبات</span>
        <span className="font-mono-num font-extrabold text-[#60A5FA]">
          {point.ordersCount.toLocaleString('en-US')} طلب
        </span>
      </div>
      <div className="flex items-center justify-between gap-3 pt-1 border-t border-slate-800">
        <span className="text-slate-400 font-semibold">عمولات التطبيق</span>
        <span className="font-mono-num font-bold text-emerald-400">
          {formatIQD(point.commissionTotal)}
        </span>
      </div>
    </div>
  );
}

export function AdminOverviewSection({
  state,
  onNavigateSection,
  onAssignCourierToOrder,
}: AdminOverviewSectionProps) {
  const [chartPeriod, setChartPeriod] = useState<'daily' | 'weekly'>('daily');
  const [quickAssignCourierMap, setQuickAssignCourierMap] = useState<Record<string, string>>({});

  const nowMs = Date.now();
  const kpis = useMemo(() => computeAdminDashboardKPIs(state, nowMs), [state, nowMs]);
  const delayedAlerts = useMemo(() => getDelayedOrders(state.orders, nowMs, 10), [state.orders, nowMs]);
  const growthSeries = useMemo(
    () => buildAdminSalesGrowthSeries(state, chartPeriod, nowMs),
    [state, chartPeriod, nowMs]
  );

  const availableCouriers = useMemo(
    () =>
      state.couriers.filter(
        (c) => getCourierStatus(c) === 'approved' && c.isAvailable !== false
      ),
    [state.couriers]
  );

  const totalSeriesSales = growthSeries.reduce((sum, p) => sum + p.salesTotal, 0);
  const totalSeriesOrders = growthSeries.reduce((sum, p) => sum + p.ordersCount, 0);

  const totalPendingOnboarding = kpis.pendingMerchantsCount + kpis.pendingCouriersCount;

  return (
    <section
      aria-labelledby="admin-overview-heading"
      data-testid="admin-section-overview"
      className="space-y-6"
    >
      {/* Live Onboarding Applications Alert Banner */}
      {totalPendingOnboarding > 0 && (
        <div
          data-testid="admin-overview-pending-onboarding-banner"
          className="rounded-2xl bg-[#1D1215] border border-red-500/40 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
        >
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="relative w-11 h-11 rounded-xl bg-red-600/20 border border-red-500/40 text-red-400 flex items-center justify-center shrink-0">
              <UserCheck className="w-5 h-5" aria-hidden="true" />
              <span
                data-testid="admin-overview-pending-badge"
                className="absolute -top-1.5 -left-1.5 min-w-[22px] h-[22px] px-1.5 rounded-full bg-red-600 text-white text-[11px] font-extrabold font-mono-num inline-flex items-center justify-center"
              >
                {totalPendingOnboarding}
              </span>
            </div>

            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-extrabold text-white">
                طلبات انضمام جديدة بانتظار المراجعة ({totalPendingOnboarding})
              </h2>
              <p className="text-xs text-slate-300 mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                {kpis.pendingMerchantsCount > 0 && (
                  <span>
                    تجار بانتظار القبول:{' '}
                    <strong className="font-mono-num text-[#F5D076]">
                      {kpis.pendingMerchantsCount}
                    </strong>
                  </span>
                )}
                {kpis.pendingMerchantsCount > 0 && kpis.pendingCouriersCount > 0 && (
                  <span className="text-slate-600" aria-hidden="true">·</span>
                )}
                {kpis.pendingCouriersCount > 0 && (
                  <span>
                    مناديب بانتظار التوثيق:{' '}
                    <strong className="font-mono-num text-sky-400">
                      {kpis.pendingCouriersCount}
                    </strong>
                  </span>
                )}
              </p>
            </div>
          </div>

          <button
            type="button"
            data-testid="admin-overview-review-applications-btn"
            onClick={() => onNavigateSection('approvals')}
            className="h-10 px-4 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 transition-colors"
          >
            <span>مراجعة طلبات الانضمام</span>
            <ArrowUpLeft className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Smart Live Alerts Banner for Delayed Orders (>10 min) */}
      <div
        data-testid="admin-delayed-alerts-panel"
        className={`rounded-2xl border p-4 sm:p-5 transition-colors ${
          delayedAlerts.length > 0
            ? 'bg-[#1B1312] border-amber-500/40'
            : 'bg-[#121722] border-slate-800'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div
              className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                delayedAlerts.length > 0
                  ? 'bg-amber-500/15 text-amber-400 border border-amber-500/30'
                  : 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
              }`}
            >
              {delayedAlerts.length > 0 ? (
                <AlertTriangle className="w-5 h-5" aria-hidden="true" />
              ) : (
                <CheckCircle2 className="w-5 h-5" aria-hidden="true" />
              )}
            </div>
            <div className="min-w-0">
              <h2
                id="admin-overview-heading"
                className="text-sm sm:text-base font-extrabold text-white"
              >
                {delayedAlerts.length > 0
                  ? `تنبيهات التدخل السريع (${delayedAlerts.length} ${delayedAlerts.length === 1 ? 'طلب متأخر' : 'طلبات متأخرة'})`
                  : 'سير العمليات منتظم حالياً'}
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                {delayedAlerts.length > 0
                  ? 'الطلبات التي تجاوزت 10 دقائق دون قبول مندوب أو تأكيد المتجر تظهر هنا للمعالجة الفورية.'
                  : 'لا توجد طلبات متأخرة أكثر من 10 دقائق في الوقت الحالي.'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onNavigateSection('orders')}
            className="h-9 px-3.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-100 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
          >
            <span>غرفة العمليات الحية</span>
            <ArrowUpLeft className="w-3.5 h-3.5 text-[#F5D076]" aria-hidden="true" />
          </button>
        </div>

        {delayedAlerts.length > 0 && (
          <div className="mt-4 divide-y divide-slate-800/80 border-t border-amber-500/20 pt-2">
            {delayedAlerts.map((alert) => {
              const selectedCourierId =
                quickAssignCourierMap[alert.order.id] ?? availableCouriers[0]?.id ?? '';
              return (
                <div
                  key={alert.order.id}
                  data-testid={`delayed-order-alert-${alert.order.id}`}
                  className="py-3 flex flex-col lg:flex-row lg:items-center justify-between gap-3"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs sm:text-sm">
                      <span className="font-mono-num font-extrabold text-[#F5D076]">
                        {alert.order.id}
                      </span>
                      <span className="text-slate-600" aria-hidden="true">·</span>
                      <span className="font-bold text-white">{alert.order.merchantName}</span>
                      <span className="text-slate-600" aria-hidden="true">·</span>
                      <span className="text-slate-300">{alert.order.customerName}</span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-amber-300 font-semibold">
                      <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span>متأخر منذ {alert.elapsedMinutes} دقيقة</span>
                      <span className="text-slate-600" aria-hidden="true">·</span>
                      <span>{alert.reasonLabel}</span>
                      <span className="text-slate-600" aria-hidden="true">·</span>
                      <span className="font-mono-num text-slate-300">
                        {formatIQD(alert.order.total)}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {!alert.order.courierId && availableCouriers.length > 0 && (
                      <div className="flex items-center gap-1.5">
                        <label htmlFor={`quick-courier-${alert.order.id}`} className="sr-only">
                          اختر مندوباً للطلب {alert.order.id}
                        </label>
                        <select
                          id={`quick-courier-${alert.order.id}`}
                          value={selectedCourierId}
                          onChange={(e) =>
                            setQuickAssignCourierMap((prev) => ({
                              ...prev,
                              [alert.order.id]: e.target.value,
                            }))
                          }
                          className="h-9 px-2.5 rounded-lg bg-[#0B0E14] border border-slate-700 text-slate-100 text-xs font-semibold focus:border-[#D4A243] focus:outline-none"
                        >
                          {availableCouriers.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.name}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          data-testid={`quick-assign-btn-${alert.order.id}`}
                          onClick={() => {
                            if (selectedCourierId) {
                              onAssignCourierToOrder(alert.order.id, selectedCourierId);
                            }
                          }}
                          className="h-9 px-3 rounded-lg bg-[#D4A243] hover:bg-[#E4B859] text-black text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                        >
                          <UserCheck className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>تعيين فوري</span>
                        </button>
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={() => onNavigateSection('orders', alert.order.id)}
                      className="h-9 px-3 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold cursor-pointer whitespace-nowrap"
                    >
                      إدارة الطلب
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* 5 Instant KPI Cards */}
      <div
        data-testid="admin-kpi-grid"
        className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-5 gap-3 sm:gap-4"
      >
        <div className="rounded-2xl bg-[#121722] border border-slate-800 p-4 space-y-2">
          <div className="flex items-center justify-between gap-2 text-slate-400">
            <span className="text-xs font-bold">الطلبات النشطة الآن</span>
            <ClipboardList className="w-4 h-4 text-[#60A5FA] shrink-0" aria-hidden="true" />
          </div>
          <p
            data-testid="kpi-active-orders"
            className="text-xl sm:text-2xl font-extrabold text-white font-mono-num"
          >
            {kpis.activeOrdersCount.toLocaleString('en-US')}
          </p>
          <p className="text-xs text-slate-400 font-mono-num">
            إجمالي اليوم: {kpis.todayOrdersCount} طلب
          </p>
        </div>

        <div className="rounded-2xl bg-[#121722] border border-slate-800 p-4 space-y-2">
          <div className="flex items-center justify-between gap-2 text-slate-400">
            <span className="text-xs font-bold">مبيعات اليوم</span>
            <TrendingUp className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />
          </div>
          <p
            data-testid="kpi-today-sales"
            className="flex items-baseline gap-1 font-mono-num whitespace-nowrap"
          >
            <span className="text-lg xl:text-xl font-extrabold text-white">
              {kpis.todaySalesTotal.toLocaleString('en-US')}
            </span>
            <span className="text-xs font-bold text-slate-400">د.ع</span>
          </p>
          <p className="text-xs text-emerald-400 font-semibold whitespace-nowrap">
            الدفع النقدي المباشر
          </p>
        </div>

        <div className="rounded-2xl bg-[#17140D] border border-[#D4A243]/40 p-4 space-y-2">
          <div className="flex items-center justify-between gap-2 text-[#F5D076]">
            <span className="text-xs font-bold">أرباح وعمولات التطبيق</span>
            <Wallet className="w-4 h-4 text-[#F5D076] shrink-0" aria-hidden="true" />
          </div>
          <p
            data-testid="kpi-app-commissions"
            className="flex items-baseline gap-1 font-mono-num whitespace-nowrap"
          >
            <span className="text-lg xl:text-xl font-extrabold text-[#F5D076]">
              {kpis.totalAdminWallet.toLocaleString('en-US')}
            </span>
            <span className="text-xs font-bold text-[#F5D076]/80">د.ع</span>
          </p>
          <p className="text-[11px] sm:text-xs text-slate-300 font-mono-num whitespace-nowrap">
            اليوم: {formatIQD(kpis.todayCommissionTotal)}
          </p>
        </div>

        <div className="rounded-2xl bg-[#121722] border border-slate-800 p-4 space-y-2">
          <div className="flex items-center justify-between gap-2 text-slate-400">
            <span className="text-xs font-bold">التجار المفتوحون</span>
            <Store className="w-4 h-4 text-[#60A5FA] shrink-0" aria-hidden="true" />
          </div>
          <p
            data-testid="kpi-open-merchants"
            className="text-xl sm:text-2xl font-extrabold text-white font-mono-num"
          >
            {kpis.openMerchantsCount}
            <span className="text-sm font-bold text-slate-500">
              {' '}
              / {kpis.approvedMerchantsCount}
            </span>
          </p>
          <p className="text-xs text-slate-400">
            {kpis.pendingMerchantsCount > 0
              ? `${kpis.pendingMerchantsCount} بانتظار التفعيل`
              : 'جميع المتاجر مراجعة'}
          </p>
        </div>

        <div className="rounded-2xl bg-[#121722] border border-slate-800 p-4 space-y-2 col-span-2 sm:col-span-1">
          <div className="flex items-center justify-between gap-2 text-slate-400">
            <span className="text-xs font-bold">المناديب المتاحون</span>
            <Bike className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />
          </div>
          <p
            data-testid="kpi-available-couriers"
            className="text-xl sm:text-2xl font-extrabold text-white font-mono-num"
          >
            {kpis.availableCouriersCount}
            <span className="text-sm font-bold text-slate-500">
              {' '}
              / {kpis.approvedCouriersCount}
            </span>
          </p>
          <p className="text-xs text-slate-400">
            {kpis.pendingCouriersCount > 0
              ? `${kpis.pendingCouriersCount} بانتظار التوثيق`
              : 'جاهزون للاستلام'}
          </p>
        </div>
      </div>

      {/* Growth Chart (Orders & Sales — Daily / Weekly) */}
      <div
        data-testid="admin-growth-chart-panel"
        className="rounded-2xl bg-[#121722] border border-slate-800 p-4 sm:p-6 space-y-5"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h3 className="text-base font-extrabold text-white">
              نمو الطلبات والمبيعات
            </h3>
            <p className="text-xs text-slate-400 mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
              <span>
                إجمالي الفترة:{' '}
                <strong className="font-mono-num text-[#F5D076]">
                  {formatIQD(totalSeriesSales)}
                </strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                عدد الطلبات:{' '}
                <strong className="font-mono-num text-[#60A5FA]">
                  {totalSeriesOrders.toLocaleString('en-US')} طلب
                </strong>
              </span>
            </p>
          </div>

          <div className="flex items-center justify-between sm:justify-end gap-3">
            <div className="hidden md:flex items-center gap-4 text-xs text-slate-400">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-[#F5D076]" aria-hidden="true" />
                المبيعات (د.ع)
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-[#3B82F6]" aria-hidden="true" />
                الطلبات
              </span>
            </div>

            <div
              role="group"
              aria-label="الفترة الزمنية للرسم البياني"
              className="inline-flex items-center rounded-xl bg-[#0B0E14] border border-slate-800 p-1 gap-1"
            >
              <button
                type="button"
                data-testid="admin-chart-toggle-daily"
                aria-pressed={chartPeriod === 'daily'}
                onClick={() => setChartPeriod('daily')}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-extrabold transition-colors cursor-pointer whitespace-nowrap ${
                  chartPeriod === 'daily'
                    ? 'bg-[#D4A243] text-black'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                يومي (7 أيام)
              </button>
              <button
                type="button"
                data-testid="admin-chart-toggle-weekly"
                aria-pressed={chartPeriod === 'weekly'}
                onClick={() => setChartPeriod('weekly')}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-extrabold transition-colors cursor-pointer whitespace-nowrap ${
                  chartPeriod === 'weekly'
                    ? 'bg-[#D4A243] text-black'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                أسبوعي (4 أسابيع)
              </button>
            </div>
          </div>
        </div>

        <div dir="ltr" className="w-full h-72 min-w-0">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart
              data={growthSeries}
              margin={{ top: 10, right: 8, left: -8, bottom: 6 }}
            >
              <defs>
                <linearGradient id="adminSalesAreaGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#F5D076" stopOpacity={0.34} />
                  <stop offset="95%" stopColor="#F5D076" stopOpacity={0.02} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" vertical={false} />
              <XAxis
                dataKey="shortLabel"
                interval={0}
                angle={-28}
                textAnchor="end"
                height={48}
                dy={6}
                padding={{ left: 10, right: 10 }}
                tick={{ fill: '#94A3B8', fontSize: 11, fontWeight: 700 }}
                axisLine={false}
                tickLine={false}
              />
              <YAxis
                yAxisId="sales"
                tickFormatter={formatCompactIQD}
                tick={{ fill: '#94A3B8', fontSize: 10 }}
                axisLine={false}
                tickLine={false}
                width={48}
              />
              <YAxis
                yAxisId="orders"
                orientation="right"
                allowDecimals={false}
                tick={{ fill: '#60A5FA', fontSize: 10 }}
                axisLine={false}
                tickLine={false}
                width={32}
              />
              <Tooltip
                cursor={{ fill: 'rgba(148, 163, 184, 0.08)' }}
                content={<AdminGrowthTooltip />}
              />
              <Bar
                yAxisId="orders"
                dataKey="ordersCount"
                name="عدد الطلبات"
                fill="#3B82F6"
                radius={[6, 6, 0, 0]}
                maxBarSize={28}
                isAnimationActive={false}
              />
              <Area
                yAxisId="sales"
                type="monotone"
                dataKey="salesTotal"
                name="المبيعات"
                stroke="#F5D076"
                strokeWidth={2.5}
                fill="url(#adminSalesAreaGrad)"
                activeDot={{ r: 5, strokeWidth: 2, stroke: '#0B0E14' }}
                isAnimationActive={false}
              />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </div>
    </section>
  );
}
