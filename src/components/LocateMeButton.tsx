import { useState } from 'react';
import { Loader2, LocateFixed } from 'lucide-react';
import {
  requestBrowserGeolocation,
  resolveShomaliLocation,
  type ResolvedLocationResult,
} from '../utils/geolocation';

interface LocateMeButtonProps {
  onLocated: (result: ResolvedLocationResult) => void;
  label?: string;
  variant?: 'default' | 'compact';
  fullWidth?: boolean;
  className?: string;
}

export function LocateMeButton({
  onLocated,
  label = 'تحديد موقعي الآن',
  variant = 'default',
  fullWidth = false,
  className = '',
}: LocateMeButtonProps) {
  const [locating, setLocating] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const handleLocate = async () => {
    setErrorMsg('');
    setLocating(true);
    try {
      const coords = await requestBrowserGeolocation();
      const resolved = resolveShomaliLocation(coords);
      onLocated(resolved);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'تعذر تحديد موقعك، اختر الحي يدوياً'
      );
    } finally {
      setLocating(false);
    }
  };

  const sizeStyles =
    variant === 'compact'
      ? 'h-10 px-3 text-xs rounded-xl'
      : 'h-10 px-3.5 text-xs sm:text-sm rounded-xl';

  return (
    <div className={className}>
      <button
        type="button"
        onClick={handleLocate}
        disabled={locating}
        className={`${sizeStyles} ${fullWidth ? 'w-full' : ''} bg-blue-50/90 hover:bg-blue-100 active:bg-blue-200 text-[#083B9C] border border-blue-200/90 dark:bg-blue-950/60 dark:hover:bg-blue-900/70 dark:text-[#60A5FA] dark:border-blue-800/80 font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60 transition-colors whitespace-nowrap`}
      >
        {locating ? (
          <Loader2 className="w-4 h-4 animate-spin shrink-0" aria-hidden="true" />
        ) : (
          <LocateFixed className="w-4 h-4 shrink-0" aria-hidden="true" />
        )}
        <span>{locating ? 'جاري تحديد موقعك...' : label}</span>
      </button>

      {errorMsg && (
        <p
          role="alert"
          className="mt-1.5 shomali-subtext font-bold text-red-600 dark:text-red-400"
        >
          {errorMsg}
        </p>
      )}
    </div>
  );
}
