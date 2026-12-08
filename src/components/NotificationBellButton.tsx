import { PackageCheck } from 'lucide-react';

interface NotificationBellButtonProps {
  onClick: () => void;
  mode?: 'orders';
  activeOrdersCount?: number;
}

export function NotificationBellButton({
  onClick,
  activeOrdersCount = 0,
}: NotificationBellButtonProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      data-testid="notification-bell-button"
      aria-label={`طلباتي${activeOrdersCount > 0 ? ` (${activeOrdersCount} طلب نشط)` : ''}`}
      title="طلباتي — متابعة حالة الطلبات"
      className="relative h-9 sm:h-10 px-2.5 sm:px-3 rounded-xl bg-blue-50 hover:bg-blue-100 text-[#1D63D8] border border-blue-200 dark:bg-slate-800 dark:hover:bg-slate-700 dark:text-[#60A5FA] dark:border-slate-700 font-extrabold shomali-btn flex items-center gap-1.5 cursor-pointer shrink-0 transition-colors whitespace-nowrap"
    >
      <PackageCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
      <span>طلباتي</span>
      {activeOrdersCount > 0 && (
        <span
          data-testid="notification-bell-badge"
          className="min-w-[18px] h-[18px] px-1 rounded-md bg-[#1D63D8] text-white font-mono-num text-[11px] font-extrabold flex items-center justify-center leading-none shadow-xs"
        >
          {activeOrdersCount > 99 ? '99+' : activeOrdersCount}
        </span>
      )}
    </button>
  );
}
