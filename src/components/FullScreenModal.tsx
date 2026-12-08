import type { ReactNode } from 'react';
import { useModalTransition } from '../hooks/useModalTransition';

interface FullScreenModalProps {
  onClose: () => void;
  ariaLabel?: string;
  ariaLabelledBy?: string;
  testId?: string;
  zIndexClass?: string;
  maxWidthClass?: string;
  surface?: 'default' | 'dark';
  children: (controls: { requestClose: () => void }) => ReactNode;
}

/**
 * Mobile full-screen (100dvh, edge-to-edge, rounded-none, no outer margins or dark backdrop)
 * modal shell that gracefully presents as a centered dialog on desktop (sm:+) with
 * smooth slide-up / fade-out open & close animations and ref-counted scroll locking.
 */
export function FullScreenModal({
  onClose,
  ariaLabel,
  ariaLabelledBy,
  testId,
  zIndexClass = 'z-[70]',
  maxWidthClass = 'sm:max-w-lg',
  surface = 'default',
  children,
}: FullScreenModalProps) {
  const { requestClose, backdropClass, sheetClass } = useModalTransition({ onClose });

  const mobileBg =
    surface === 'dark'
      ? 'bg-[#121216] sm:bg-black/75'
      : 'bg-white dark:bg-[#11192C] sm:bg-black/65';

  const sheetSurface =
    surface === 'dark'
      ? 'bg-[#121216] text-white border-0 sm:border sm:border-zinc-700'
      : 'bg-white dark:bg-[#11192C] border-0 sm:border sm:border-slate-200 sm:dark:border-slate-800';

  return (
    <div
      className={`fixed inset-0 ${zIndexClass} w-full h-[100dvh] ${mobileBg} sm:backdrop-blur-sm flex items-stretch sm:items-center justify-center p-0 sm:p-4 ${backdropClass}`}
      role="dialog"
      aria-modal="true"
      aria-label={ariaLabel}
      aria-labelledby={ariaLabelledBy}
      data-testid={testId}
      onClick={(e) => {
        if (e.target === e.currentTarget) requestClose();
      }}
    >
      <div
        className={`${sheetSurface} rounded-none sm:rounded-3xl w-full ${maxWidthClass} h-[100dvh] sm:h-auto sm:max-h-[92vh] overflow-hidden shadow-none sm:shadow-2xl flex flex-col ${sheetClass}`}
      >
        {children({ requestClose })}
      </div>
    </div>
  );
}
