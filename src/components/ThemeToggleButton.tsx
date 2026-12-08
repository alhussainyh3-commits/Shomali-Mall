import { Moon, Sun } from 'lucide-react';
import {
  getThemeShortLabel,
  getThemeToggleAriaLabel,
  type ThemeMode,
} from '../utils/theme';

interface ThemeToggleButtonProps {
  theme: ThemeMode;
  onToggle: () => void;
  variant?: 'default' | 'onBlue';
}

export function ThemeToggleButton({
  theme,
  onToggle,
  variant = 'default',
}: ThemeToggleButtonProps) {
  const isDark = theme === 'dark';
  const ariaLabel = getThemeToggleAriaLabel(theme);
  const shortLabel = getThemeShortLabel(theme);

  const styleClass =
    variant === 'onBlue'
      ? 'h-9 px-3 rounded-xl bg-white/15 hover:bg-white/25 text-white border border-white/20'
      : 'h-9 sm:h-10 px-2.5 sm:px-3 rounded-xl bg-slate-100 hover:bg-blue-50 text-slate-700 hover:text-[#1D63D8] border border-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 dark:text-[#F5D076] dark:border-slate-700';

  return (
    <button
      type="button"
      onClick={onToggle}
      aria-pressed={isDark}
      aria-label={ariaLabel}
      title={ariaLabel}
      className={`${styleClass} font-bold text-xs flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors shrink-0`}
    >
      {isDark ? (
        <Sun className="w-4 h-4 text-[#F5D076] shrink-0" aria-hidden="true" />
      ) : (
        <Moon
          className={`w-4 h-4 shrink-0 ${variant === 'onBlue' ? 'text-[#F5D076]' : 'text-[#1D63D8]'}`}
          aria-hidden="true"
        />
      )}
      <span className="hidden sm:inline">{shortLabel}</span>
    </button>
  );
}
