import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Bike, CheckCircle2, PackageCheck, X, XCircle } from 'lucide-react';
import {
  formatOrderToastDisplay,
  type OrderStatusNotification,
  type OrderToastVisualTone,
} from '../utils/orderNotifications';
import {
  ORDER_TOAST_AUTO_DISMISS_MS,
  ORDER_TOAST_EXIT_MS,
  getSingleActiveToast,
  shouldDismissToastOnSwipeUp,
} from '../utils/orderJourney';

interface OrderStatusToastProps {
  notifications: OrderStatusNotification[];
  activeOrderId?: string | null;
  onDismiss: (toastId: string) => void;
  onTrackOrder?: (orderId: string) => void;
  autoDismissMs?: number;
}

function getVisualToneStyle(
  tone: OrderToastVisualTone,
  nextStatus: OrderStatusNotification['nextStatus']
): {
  iconCircle: string;
  progressBar: string;
  Icon: typeof Bike;
} {
  switch (tone) {
    case 'danger':
      return {
        iconCircle:
          'bg-red-50 text-red-600 dark:bg-red-500/15 dark:text-red-400',
        progressBar: 'bg-red-500 dark:bg-red-400',
        Icon: XCircle,
      };
    case 'success':
      return {
        iconCircle:
          'bg-emerald-50 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-400',
        progressBar: 'bg-emerald-500 dark:bg-emerald-400',
        Icon: CheckCircle2,
      };
    case 'info':
    default:
      return {
        iconCircle:
          'bg-blue-50 text-[#1D63D8] dark:bg-blue-500/15 dark:text-[#60A5FA]',
        progressBar: 'bg-[#1D63D8] dark:bg-[#60A5FA]',
        Icon: nextStatus === 'on_the_way' ? Bike : PackageCheck,
      };
  }
}

function ToastItem({
  item,
  onDismiss,
  onTrackOrder,
  autoDismissMs,
}: {
  item: OrderStatusNotification;
  onDismiss: (toastId: string) => void;
  onTrackOrder?: (orderId: string) => void;
  autoDismissMs: number;
}) {
  const [isExiting, setIsExiting] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [dragOffsetY, setDragOffsetY] = useState(0);
  const [isDragging, setIsDragging] = useState(false);

  const dismissedRef = useRef(false);
  const remainingMsRef = useRef(autoDismissMs);
  const timerStartRef = useRef<number>(Date.now());
  const autoTimerRef = useRef<number | null>(null);
  const exitTimerRef = useRef<number | null>(null);

  const pointerStartYRef = useRef<number | null>(null);
  const pointerStartTimeRef = useRef<number>(0);
  const pointerIdRef = useRef<number | null>(null);
  const didSwipeDragRef = useRef(false);

  const clearAutoTimer = useCallback(() => {
    if (autoTimerRef.current !== null) {
      window.clearTimeout(autoTimerRef.current);
      autoTimerRef.current = null;
    }
  }, []);

  const triggerSmoothDismiss = useCallback(() => {
    if (dismissedRef.current) return;
    dismissedRef.current = true;
    clearAutoTimer();
    setIsDragging(false);
    setIsExiting(true);
    exitTimerRef.current = window.setTimeout(() => {
      onDismiss(item.id);
    }, ORDER_TOAST_EXIT_MS);
  }, [clearAutoTimer, item.id, onDismiss]);

  useEffect(() => {
    if (isExiting || isPaused) {
      clearAutoTimer();
      return;
    }

    timerStartRef.current = Date.now();
    autoTimerRef.current = window.setTimeout(() => {
      triggerSmoothDismiss();
    }, Math.max(0, remainingMsRef.current));

    return () => {
      clearAutoTimer();
    };
  }, [clearAutoTimer, isExiting, isPaused, triggerSmoothDismiss]);

  useEffect(() => {
    return () => {
      clearAutoTimer();
      if (exitTimerRef.current !== null) {
        window.clearTimeout(exitTimerRef.current);
      }
    };
  }, [clearAutoTimer]);

  const pauseCountdown = useCallback(() => {
    if (isExiting || isPaused) return;
    const elapsed = Date.now() - timerStartRef.current;
    remainingMsRef.current = Math.max(0, remainingMsRef.current - elapsed);
    setIsPaused(true);
  }, [isExiting, isPaused]);

  const resumeCountdown = useCallback(() => {
    if (isExiting || !isPaused) return;
    setIsPaused(false);
  }, [isExiting, isPaused]);

  const handlePointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (isExiting) return;
    const target = event.target as HTMLElement | null;
    if (target?.closest('[data-testid="order-toast-close-btn"]')) return;

    pointerStartYRef.current = event.clientY;
    pointerStartTimeRef.current = Date.now();
    pointerIdRef.current = event.pointerId;
    didSwipeDragRef.current = false;
    pauseCountdown();
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    if (pointerStartYRef.current === null || pointerIdRef.current !== event.pointerId) return;
    const rawDeltaY = event.clientY - pointerStartYRef.current;

    if (Math.abs(rawDeltaY) > 6) {
      didSwipeDragRef.current = true;
      if (!isDragging) {
        setIsDragging(true);
        try {
          event.currentTarget.setPointerCapture(event.pointerId);
        } catch {
          // Ignore pointer capture errors on synthetic events
        }
      }
    }

    if (didSwipeDragRef.current) {
      // Allow smooth upward drag and gentle downward rubberband resistance
      const clamped = rawDeltaY < 0 ? Math.max(rawDeltaY, -120) : Math.min(rawDeltaY * 0.2, 10);
      setDragOffsetY(clamped);
    }
  };

  const finishPointerInteraction = (event: React.PointerEvent<HTMLDivElement>) => {
    if (pointerStartYRef.current === null || pointerIdRef.current !== event.pointerId) return;

    const deltaY = event.clientY - pointerStartYRef.current;
    const elapsedMs = Math.max(Date.now() - pointerStartTimeRef.current, 16);
    const velocityY = deltaY / elapsedMs;

    pointerStartYRef.current = null;
    pointerIdRef.current = null;
    setIsDragging(false);

    if (didSwipeDragRef.current && shouldDismissToastOnSwipeUp(deltaY, velocityY)) {
      triggerSmoothDismiss();
      return;
    }

    setDragOffsetY(0);
    resumeCountdown();
  };

  const handleOpenOrder = () => {
    if (didSwipeDragRef.current) {
      didSwipeDragRef.current = false;
      return;
    }
    if (onTrackOrder) {
      onTrackOrder(item.orderId);
    }
    triggerSmoothDismiss();
  };

  const display = formatOrderToastDisplay(item);
  const style = getVisualToneStyle(display.visualTone, item.nextStatus);
  const Icon = style.Icon;

  const dragOpacity = isDragging ? Math.max(0.35, 1 + dragOffsetY / 110) : undefined;
  const dragTransform = isDragging ? `translate3d(0, ${dragOffsetY}px, 0)` : undefined;

  return (
    <div
      role="status"
      data-testid="order-status-toast"
      data-tone={display.visualTone}
      data-exiting={isExiting ? 'true' : 'false'}
      onMouseEnter={pauseCountdown}
      onMouseLeave={() => {
        if (!isDragging) resumeCountdown();
      }}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={finishPointerInteraction}
      onPointerCancel={finishPointerInteraction}
      style={
        isDragging
          ? {
              transform: dragTransform,
              opacity: dragOpacity,
            }
          : undefined
      }
      className={`pointer-events-auto relative overflow-hidden rounded-2xl bg-white/95 dark:bg-[#131C31]/95 backdrop-blur-md border border-slate-200/80 dark:border-slate-700/75 shadow-xl shadow-slate-900/10 dark:shadow-black/45 touch-pan-x select-none ${
        isExiting
          ? 'animate-toast-slide-out'
          : isDragging
            ? 'transition-none'
            : 'animate-toast-slide-in transition-transform duration-150'
      }`}
    >
      <div className="flex items-center gap-3 px-3.5 py-3">
        {/* Main clickable area: right circular status icon + clean 2-line text */}
        <button
          type="button"
          data-testid="order-toast-open-btn"
          onClick={handleOpenOrder}
          aria-label={`عرض تفاصيل الطلب ${display.orderCode || item.orderId}`}
          className="flex-1 min-w-0 flex items-center gap-3 text-right cursor-pointer rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D63D8] dark:focus-visible:ring-[#60A5FA]"
        >
          <span
            data-testid="order-toast-icon"
            className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 ${style.iconCircle}`}
          >
            <Icon className="w-5 h-5" aria-hidden="true" />
          </span>

          <span className="flex-1 min-w-0 block">
            <span
              data-testid="order-toast-title"
              className="block text-sm font-extrabold text-slate-900 dark:text-white leading-snug truncate"
            >
              {display.headline}
            </span>
            <span
              data-testid="order-toast-subtitle"
              className="mt-0.5 flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400 leading-snug truncate"
            >
              {display.merchantName && (
                <span className="truncate">{display.merchantName}</span>
              )}
              {display.merchantName && display.orderCode && (
                <span aria-hidden="true" className="text-slate-300 dark:text-slate-600 shrink-0">
                  •
                </span>
              )}
              {display.orderCode && (
                <span dir="ltr" className="font-mono-num shrink-0">
                  {display.orderCode}
                </span>
              )}
            </span>
          </span>
        </button>

        {/* Small elegant close button (×) in the left corner */}
        <button
          type="button"
          data-testid="order-toast-close-btn"
          onClick={(event) => {
            event.stopPropagation();
            triggerSmoothDismiss();
          }}
          aria-label="إغلاق الإشعار"
          className="w-8 h-8 min-w-[36px] min-h-[36px] -ml-1 rounded-full flex items-center justify-center shrink-0 text-slate-400 hover:text-slate-700 hover:bg-slate-100 dark:text-slate-400 dark:hover:text-slate-200 dark:hover:bg-slate-800/80 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D63D8] dark:focus-visible:ring-[#60A5FA]"
        >
          <X className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>

      {/* Ultra-thin auto-dismiss countdown progress bar */}
      <div
        aria-hidden="true"
        className="h-[3px] w-full bg-slate-100 dark:bg-slate-800/80 overflow-hidden"
      >
        <div
          data-testid="order-toast-progress"
          className={`h-full w-full animate-toast-progress ${style.progressBar}`}
          style={{
            animationDuration: `${autoDismissMs}ms`,
            animationPlayState: isPaused || isExiting ? 'paused' : 'running',
          }}
        />
      </div>
    </div>
  );
}

export function OrderStatusToast({
  notifications,
  onDismiss,
  onTrackOrder,
  autoDismissMs = ORDER_TOAST_AUTO_DISMISS_MS,
}: OrderStatusToastProps) {
  const activeItem = getSingleActiveToast(notifications);
  if (!activeItem) return null;

  return (
    <div
      aria-live="polite"
      aria-label="إشعارات حالة الطلبات"
      className="fixed top-3.5 sm:top-5 inset-x-3 sm:inset-x-auto sm:left-1/2 sm:-translate-x-1/2 sm:w-[400px] max-w-[420px] mx-auto z-[70] pointer-events-none"
    >
      <ToastItem
        key={activeItem.id}
        item={activeItem}
        onDismiss={onDismiss}
        onTrackOrder={onTrackOrder}
        autoDismissMs={autoDismissMs}
      />
    </div>
  );
}
