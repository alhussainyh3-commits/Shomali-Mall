import { Zap } from 'lucide-react';

interface AutoApproveMerchantsToggleCardProps {
  enabled: boolean;
  onToggle: (nextEnabled: boolean) => void;
  testIdPrefix?: string;
}

export function AutoApproveMerchantsToggleCard({
  enabled,
  onToggle,
  testIdPrefix = 'auto-approve-merchants',
}: AutoApproveMerchantsToggleCardProps) {
  return (
    <div
      data-testid={`${testIdPrefix}-card`}
      className={`rounded-2xl border px-3.5 py-3 sm:px-4 flex items-center justify-between gap-3 transition-colors ${
        enabled
          ? 'bg-emerald-950/20 border-emerald-700/50'
          : 'bg-[#121722] border-slate-800'
      }`}
    >
      <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
        <div
          className={`w-8 h-8 sm:w-9 sm:h-9 rounded-xl flex items-center justify-center shrink-0 border transition-colors ${
            enabled
              ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-400'
              : 'bg-slate-800/90 border-slate-700/80 text-[#F5D076]'
          }`}
        >
          <Zap className="w-4 h-4" aria-hidden="true" />
        </div>

        <div className="min-w-0">
          <h3 className="text-xs sm:text-sm font-extrabold text-white leading-snug">
            القبول التلقائي لطلبات المتاجر
          </h3>
          <p className="text-[11px] sm:text-xs text-slate-400 leading-snug mt-0.5">
            تفعيل المتجر الجديد تلقائيًا فور التسجيل
          </p>
        </div>
      </div>

      <button
        type="button"
        role="switch"
        aria-checked={enabled}
        aria-label="القبول التلقائي لطلبات المتاجر"
        data-testid={`${testIdPrefix}-switch`}
        onClick={() => onToggle(!enabled)}
        className={`relative shrink-0 inline-flex h-6 w-11 items-center rounded-full transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4A243] focus-visible:ring-offset-2 focus-visible:ring-offset-[#0B0E14] ${
          enabled ? 'bg-emerald-500' : 'bg-slate-700 hover:bg-slate-600'
        }`}
      >
        <span
          aria-hidden="true"
          className={`inline-block h-5 w-5 rounded-full bg-white shadow-sm transition-transform duration-200 ${
            enabled ? '-translate-x-[22px]' : '-translate-x-[2px]'
          }`}
        />
      </button>
    </div>
  );
}
