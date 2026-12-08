import { createPortal } from 'react-dom';
import { CheckCircle2, Loader2 } from 'lucide-react';

interface ShareFeedbackToastProps {
  message: string | null;
  isLoading?: boolean;
}

export function ShareFeedbackToast({ message, isLoading = false }: ShareFeedbackToastProps) {
  if (!message) return null;

  const toast = (
    <div
      role="status"
      aria-live="polite"
      data-testid="share-feedback-toast"
      data-loading={isLoading ? 'true' : 'false'}
      className="fixed bottom-[76px] md:bottom-6 inset-x-4 sm:inset-x-auto sm:left-1/2 sm:-translate-x-1/2 z-[120] max-w-sm mx-auto pointer-events-none animate-toast-slide-in"
    >
      <div className="rounded-2xl bg-slate-950/95 dark:bg-[#131C31]/95 text-white border border-[#60A5FA]/35 shadow-xl shadow-slate-950/40 backdrop-blur-md px-4 py-3 flex items-center justify-center gap-2.5 text-xs sm:text-sm font-extrabold">
        {isLoading ? (
          <Loader2 className="w-4 h-4 text-[#60A5FA] animate-spin shrink-0" aria-hidden="true" />
        ) : (
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />
        )}
        <span>{message}</span>
      </div>
    </div>
  );

  if (typeof document === 'undefined') {
    return toast;
  }

  return createPortal(toast, document.body);
}
