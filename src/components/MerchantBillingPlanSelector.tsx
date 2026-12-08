import { CalendarCheck2, CheckCircle2, Percent, ShieldCheck } from 'lucide-react';
import type {
  CategoryId,
  Merchant,
  MerchantBillingPlanType,
} from '../types/marketplace';
import { formatIQD } from '../utils/marketplace';
import {
  formatSubscriptionDate,
  getMerchantCategoryBillingTier,
  getMerchantSubscriptionState,
} from '../utils/merchantBillingPlan';

interface MerchantBillingPlanSelectorProps {
  value: MerchantBillingPlanType;
  onChange: (plan: MerchantBillingPlanType) => void;
  category: Exclude<CategoryId, 'all'>;
  storeType?: string;
  merchant?: Merchant;
  surface?: 'light' | 'dark';
  testIdPrefix?: string;
}

export function MerchantBillingPlanSelector({
  value,
  onChange,
  category,
  storeType,
  merchant,
  surface = 'light',
  testIdPrefix = 'billing-plan',
}: MerchantBillingPlanSelectorProps) {
  const tier = getMerchantCategoryBillingTier(category, storeType);
  const subscriptionStatus = merchant ? getMerchantSubscriptionState(merchant) : null;
  const isSubscriptionActive = subscriptionStatus === 'active';
  const isDarkSurface = surface === 'dark';

  const containerCls = isDarkSurface
    ? 'rounded-xl border border-slate-700/90 bg-[#0B0E14] p-3.5 space-y-3'
    : 'rounded-xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-900/70 p-3.5 space-y-3';

  const getOptionCardCls = (selected: boolean) => {
    if (isDarkSurface) {
      return selected
        ? 'border-[#D4A243] bg-[#D4A243]/12 text-white ring-1 ring-[#D4A243]/50'
        : 'border-slate-700/80 bg-[#121722] text-slate-300 hover:border-slate-600';
    }
    return selected
      ? 'border-[#1D63D8] dark:border-[#60A5FA] bg-blue-50/80 dark:bg-blue-950/40 text-slate-900 dark:text-white ring-2 ring-[#1D63D8]/15 dark:ring-[#60A5FA]/20'
      : 'border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-900/50 text-slate-700 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-600';
  };

  return (
    <div data-testid={`${testIdPrefix}-selector`} className={containerCls}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <ShieldCheck
            className={`w-4 h-4 shrink-0 ${
              isDarkSurface ? 'text-[#F5D076]' : 'text-[#1D63D8] dark:text-[#60A5FA]'
            }`}
            aria-hidden="true"
          />
          <span
            className={`text-xs font-extrabold ${
              isDarkSurface ? 'text-white' : 'text-slate-800 dark:text-slate-100'
            }`}
          >
            اختيار الباقة المالية للمتجر
          </span>
        </div>
        <span
          data-testid={`${testIdPrefix}-tier-label`}
          className={`text-[11px] font-bold px-2 py-0.5 rounded-md ${
            isDarkSurface
              ? 'bg-slate-800 text-[#F5D076]'
              : 'bg-blue-50 dark:bg-blue-950/60 text-[#1D63D8] dark:text-[#60A5FA]'
          }`}
        >
          {tier.tierLabel}
        </span>
      </div>

      <div
        role="radiogroup"
        aria-label="اختيار الباقة المالية للمتجر"
        className="grid grid-cols-1 sm:grid-cols-2 gap-2.5"
      >
        {/* Option 1: Fixed Monthly Subscription */}
        <button
          type="button"
          role="radio"
          aria-checked={value === 'subscription'}
          data-testid={`${testIdPrefix}-option-subscription`}
          onClick={() => onChange('subscription')}
          className={`w-full text-right rounded-xl border p-3 transition-all cursor-pointer space-y-1.5 ${getOptionCardCls(
            value === 'subscription'
          )}`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-extrabold">
              <CalendarCheck2
                className={`w-4 h-4 shrink-0 ${
                  isDarkSurface ? 'text-[#F5D076]' : 'text-[#1D63D8] dark:text-[#60A5FA]'
                }`}
                aria-hidden="true"
              />
              <span>اشتراك شهري ثابت</span>
            </span>
            {value === 'subscription' && (
              <CheckCircle2
                className={`w-4 h-4 shrink-0 ${
                  isDarkSurface ? 'text-[#F5D076]' : 'text-[#1D63D8] dark:text-[#60A5FA]'
                }`}
                aria-hidden="true"
              />
            )}
          </div>

          <p
            data-testid={`${testIdPrefix}-subscription-price`}
            className={`text-sm font-extrabold font-mono-num ${
              isDarkSurface ? 'text-[#F5D076]' : 'text-[#083B9C] dark:text-[#60A5FA]'
            }`}
          >
            {formatIQD(tier.monthlyFeeIqd)}{' '}
            <span className="text-[11px] font-bold opacity-80">/ شهرياً</span>
          </p>

          <p
            className={`text-[11px] font-semibold leading-relaxed ${
              isDarkSurface ? 'text-slate-300' : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            عمولة 0% على الطلبات بعد تفعيل الاشتراك من الإدارة لمدة 30 يوماً.
          </p>
        </button>

        {/* Option 2: Per-Order Commission */}
        <button
          type="button"
          role="radio"
          aria-checked={value === 'commission'}
          data-testid={`${testIdPrefix}-option-commission`}
          onClick={() => onChange('commission')}
          className={`w-full text-right rounded-xl border p-3 transition-all cursor-pointer space-y-1.5 ${getOptionCardCls(
            value === 'commission'
          )}`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-extrabold">
              <Percent
                className={`w-4 h-4 shrink-0 ${
                  isDarkSurface ? 'text-emerald-400' : 'text-emerald-600 dark:text-emerald-400'
                }`}
                aria-hidden="true"
              />
              <span>عمولة على كل طلب</span>
            </span>
            {value === 'commission' && (
              <CheckCircle2
                className={`w-4 h-4 shrink-0 ${
                  isDarkSurface ? 'text-[#F5D076]' : 'text-[#1D63D8] dark:text-[#60A5FA]'
                }`}
                aria-hidden="true"
              />
            )}
          </div>

          <p
            data-testid={`${testIdPrefix}-commission-rate`}
            className={`text-sm font-extrabold font-mono-num ${
              isDarkSurface ? 'text-emerald-400' : 'text-emerald-700 dark:text-emerald-400'
            }`}
          >
            عمولة {tier.commissionPercent}%{' '}
            <span className="text-[11px] font-bold opacity-80">· بدون رسوم شهرية</span>
          </p>

          <p
            className={`text-[11px] font-semibold leading-relaxed ${
              isDarkSurface ? 'text-slate-300' : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            تُحتسب على قيمة المنتجات فقط (دون أجرة التوصيل).
          </p>
        </button>
      </div>

      {merchant && value === 'subscription' && subscriptionStatus && (
        <div
          data-testid={`${testIdPrefix}-subscription-status`}
          className={`rounded-lg px-3 py-2 text-[11px] font-bold flex flex-wrap items-center justify-between gap-2 ${
            isSubscriptionActive
              ? isDarkSurface
                ? 'bg-emerald-950/50 border border-emerald-700/60 text-emerald-300'
                : 'bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300'
              : isDarkSurface
                ? 'bg-amber-950/50 border border-amber-700/60 text-amber-300'
                : 'bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300'
          }`}
        >
          <span>
            {isSubscriptionActive && merchant.subscriptionExpiresAt
              ? `اشتراكك الشهري ساري المفعول حتى ${formatSubscriptionDate(merchant.subscriptionExpiresAt)} (عمولة 0%)`
              : subscriptionStatus === 'expired'
                ? `انتهت صلاحية الاشتراك الشهري — تُطبّق عمولة ${tier.commissionPercent}% مؤقتاً حتى التجديد من الإدارة.`
                : `الاشتراك الشهري بانتظار التفعيل من الإدارة بعد الدفع — تُطبّق عمولة ${tier.commissionPercent}% مؤقتاً حتى التفعيل.`}
          </span>
        </div>
      )}
    </div>
  );
}
