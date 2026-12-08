import { useMemo } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { BarChart3, CalendarDays, TrendingUp, Award } from 'lucide-react';
import type { Merchant, Order } from '../types/marketplace';
import { formatIQD } from '../utils/marketplace';
import {
  buildMerchantSalesAnalytics,
  formatCompactIQD,
  type DailySalesPoint,
  type WeeklySalesPoint,
} from '../utils/merchantAnalytics';
import type { ThemeMode } from '../utils/theme';

interface MerchantSalesChartsProps {
  merchant: Merchant;
  orders: Order[];
  theme: ThemeMode;
  hideTopKpis?: boolean;
}

interface TooltipPayloadItem<T> {
  payload?: T;
}

function DailyChartTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: TooltipPayloadItem<DailySalesPoint>[];
}) {
  if (!active || !payload || payload.length === 0 || !payload[0]?.payload) {
    return null;
  }
  const point = payload[0].payload;
  return (
    <div
      dir="rtl"
      className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-700 rounded-2xl shadow-lg p-3 text-xs space-y-1.5 min-w-[170px]"
    >
      <div className="flex items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-1.5">
        <span className="font-extrabold text-slate-900 dark:text-white">
          {point.dayLabel}
        </span>
        <span className="font-mono-num shomali-subtext text-slate-500 dark:text-slate-400">
          {point.shortDate}
        </span>
      </div>
      <div className="flex items-center justify-between gap-3">
        <span className="text-slate-500 dark:text-slate-400 font-bold">عدد الطلبات</span>
        <span className="font-mono-num font-extrabold text-slate-900 dark:text-white">
          {point.ordersCount} طلب
        </span>
      </div>
      <div className="flex items-center justify-between gap-3 pt-1 border-t border-slate-100 dark:border-slate-800">
        <span className="font-extrabold text-[#1D63D8] dark:text-[#60A5FA]">إجمالي المبيعات</span>
        <span className="font-mono-num font-extrabold text-[#1D63D8] dark:text-[#60A5FA]">
          {formatIQD(point.totalSales)}
        </span>
      </div>
    </div>
  );
}

function WeeklyChartTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: TooltipPayloadItem<WeeklySalesPoint>[];
}) {
  if (!active || !payload || payload.length === 0 || !payload[0]?.payload) {
    return null;
  }
  const point = payload[0].payload;
  return (
    <div
      dir="rtl"
      className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-700 rounded-2xl shadow-lg p-3 text-xs space-y-1.5 min-w-[180px]"
    >
      <div className="flex items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-1.5">
        <span className="font-extrabold text-slate-900 dark:text-white">
          {point.weekLabel}
        </span>
        <span className="shomali-subtext font-bold text-slate-500 dark:text-slate-400">
          {point.ordersCount} طلب
        </span>
      </div>
      <div className="flex items-center justify-between gap-3 pt-0.5">
        <span className="font-extrabold text-[#1D63D8] dark:text-[#60A5FA]">مبيعات الأسبوع</span>
        <span className="font-mono-num font-extrabold text-[#1D63D8] dark:text-[#60A5FA]">
          {formatIQD(point.totalSales)}
        </span>
      </div>
    </div>
  );
}

export function MerchantSalesCharts({
  merchant,
  orders,
  theme,
  hideTopKpis = false,
}: MerchantSalesChartsProps) {
  const analytics = useMemo(
    () => buildMerchantSalesAnalytics({ merchant, orders }),
    [merchant, orders]
  );

  const isDark = theme === 'dark';
  const gridStroke = isDark ? '#1E293B' : '#E2E8F0';
  const axisTickColor = isDark ? '#94A3B8' : '#475569';
  const cashColor = isDark ? '#34D399' : '#10B981';
  const primaryBlue = isDark ? '#60A5FA' : '#1D63D8';

  return (
    <section
      aria-labelledby="merchant-analytics-heading"
      className="space-y-4"
    >
      {/* Section Header & Charts */}
      <div className="bg-white dark:bg-[#11192C] rounded-2xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-4">
        <div>
          <h3
            id="merchant-analytics-heading"
            className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white flex items-center gap-2"
          >
            <BarChart3
              className="w-4 h-4 text-[#1D63D8] dark:text-[#60A5FA] shrink-0"
              aria-hidden="true"
            />
            <span>الرسوم البيانية والأداء المالي</span>
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            المعدل اليومي: <strong className="font-mono-num text-slate-700 dark:text-slate-200">{formatIQD(analytics.dailyAverage)}</strong>
            {' · '}
            أعلى يوم: <strong className="text-slate-700 dark:text-slate-200">{analytics.bestDayLabel}</strong>
          </p>
        </div>

        {/* Optional 4 Financial KPI Summary Cards (hidden when unified card is shown above) */}
        {!hideTopKpis && (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="rounded-2xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 p-3.5 space-y-1">
              <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
                <span className="shomali-subtext font-bold">مبيعات آخر 7 أيام</span>
                <CalendarDays className="w-3.5 h-3.5 text-[#1D63D8] dark:text-[#60A5FA]" aria-hidden="true" />
              </div>
              <p className="shomali-price font-extrabold text-slate-900 dark:text-white font-mono-num">
                {formatIQD(analytics.total7DaysSales)}
              </p>
            </div>

            <div className="rounded-2xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 p-3.5 space-y-1">
              <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
                <span className="shomali-subtext font-bold">المعدل اليومي</span>
                <TrendingUp className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
              </div>
              <p className="shomali-price font-extrabold text-emerald-700 dark:text-emerald-400 font-mono-num">
                {formatIQD(analytics.dailyAverage)}
              </p>
            </div>

            <div className="rounded-2xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 p-3.5 space-y-1">
              <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
                <span className="shomali-subtext font-bold">مبيعات آخر 4 أسابيع</span>
                <BarChart3 className="w-3.5 h-3.5 text-[#1D63D8] dark:text-[#60A5FA]" aria-hidden="true" />
              </div>
              <p className="shomali-price font-extrabold text-[#1D63D8] dark:text-[#60A5FA] font-mono-num">
                {formatIQD(analytics.total4WeeksSales)}
              </p>
            </div>

            <div className="rounded-2xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 p-3.5 space-y-1">
              <div className="flex items-center justify-between text-[#8A5E10] dark:text-[#F5D076]">
                <span className="shomali-subtext font-bold">أعلى يوم مبيعاً</span>
                <Award className="w-3.5 h-3.5" aria-hidden="true" />
              </div>
              <p className="shomali-price font-extrabold text-slate-900 dark:text-white truncate">
                {analytics.bestDayLabel} ·{' '}
                <span className="font-mono-num">{formatCompactIQD(analytics.bestDaySales)}</span>
              </p>
            </div>
          </div>
        )}

        {analytics.total4WeeksSales === 0 && (
          <p className="text-xs font-bold text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-900/60 rounded-xl px-3.5 py-2.5">
            ستظهر بيانات المبيعات هنا تلقائياً بمجرد استقبال أول طلب لمتجرك.
          </p>
        )}

        {/* Dual Recharts Grid: Daily (7 days) & Weekly (4 weeks) */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-1">
          {/* Chart 1: Daily Sales BarChart */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/50 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h4 className="text-sm font-extrabold text-slate-900 dark:text-white">
                  المبيعات اليومية (آخر 7 أيام)
                </h4>
                <p className="shomali-subtext text-slate-500 dark:text-slate-400">
                  إجمالي المبيعات اليومية لمتجرك
                </p>
              </div>
              <span className="text-xs font-extrabold text-[#1D63D8] dark:text-[#60A5FA] font-mono-num">
                {formatIQD(analytics.total7DaysSales)}
              </span>
            </div>

            <div dir="ltr" className="w-full h-64 min-w-0">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={analytics.daily}
                  margin={{ top: 10, right: 8, left: -12, bottom: 4 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                  <XAxis
                    dataKey="shortDayLabel"
                    interval={0}
                    tickMargin={8}
                    tick={{ fill: axisTickColor, fontSize: 11, fontWeight: 700 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    tickFormatter={formatCompactIQD}
                    tick={{ fill: axisTickColor, fontSize: 10 }}
                    axisLine={false}
                    tickLine={false}
                    width={42}
                  />
                  <Tooltip
                    cursor={{ fill: isDark ? 'rgba(96, 165, 250, 0.08)' : 'rgba(29, 99, 216, 0.06)' }}
                    content={<DailyChartTooltip />}
                  />
                  <Bar
                    dataKey="cashSales"
                    name="المبيعات"
                    fill={cashColor}
                    radius={[6, 6, 0, 0]}
                    maxBarSize={30}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Chart 2: Weekly Sales AreaChart */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/50 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h4 className="text-sm font-extrabold text-slate-900 dark:text-white">
                  المبيعات الأسبوعية (آخر 4 أسابيع)
                </h4>
                <p className="shomali-subtext text-slate-500 dark:text-slate-400">
                  المتوسط الأسبوعي: {formatIQD(analytics.weeklyAverage)}
                </p>
              </div>
              <span className="text-xs font-extrabold text-[#1D63D8] dark:text-[#60A5FA] font-mono-num">
                {formatIQD(analytics.total4WeeksSales)}
              </span>
            </div>

            <div dir="ltr" className="w-full h-64 min-w-0">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart
                  data={analytics.weekly}
                  margin={{ top: 10, right: 16, left: -12, bottom: 4 }}
                >
                  <defs>
                    <linearGradient id={`weeklySalesGrad-${merchant.id}`} x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor={primaryBlue} stopOpacity={0.38} />
                      <stop offset="95%" stopColor={primaryBlue} stopOpacity={0.03} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                  <XAxis
                    dataKey="shortWeekLabel"
                    interval={0}
                    tickMargin={8}
                    padding={{ left: 16, right: 16 }}
                    tick={{ fill: axisTickColor, fontSize: 11, fontWeight: 700 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    tickFormatter={formatCompactIQD}
                    tick={{ fill: axisTickColor, fontSize: 10 }}
                    axisLine={false}
                    tickLine={false}
                    width={42}
                  />
                  <Tooltip content={<WeeklyChartTooltip />} />
                  <Area
                    type="monotone"
                    dataKey="totalSales"
                    name="إجمالي المبيعات"
                    stroke={primaryBlue}
                    strokeWidth={3}
                    fill={`url(#weeklySalesGrad-${merchant.id})`}
                    activeDot={{ r: 6, strokeWidth: 2, stroke: '#FFFFFF' }}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
