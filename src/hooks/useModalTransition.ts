import { useCallback, useEffect, useRef, useState } from 'react';
import { modalScrollLock } from '../utils/modalScrollLock';

const CLOSE_ANIMATION_MS = 175;

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

interface UseModalTransitionOptions {
  isOpen?: boolean;
  onClose: () => void;
  lockScroll?: boolean;
  closeOnEscape?: boolean;
}

/**
 * Manages smooth slide-up / fade-out exit animation, Escape key closing,
 * and ref-counted body scroll locking for full-screen mobile modals.
 */
export function useModalTransition({
  isOpen = true,
  onClose,
  lockScroll = true,
  closeOnEscape = true,
}: UseModalTransitionOptions) {
  const [isClosing, setIsClosing] = useState(false);
  const timerRef = useRef<number | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (isOpen) {
      setIsClosing(false);
    }
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen || !lockScroll) return;
    modalScrollLock.lock();
    return () => {
      modalScrollLock.unlock();
    };
  }, [isOpen, lockScroll]);

  const requestClose = useCallback(() => {
    if (timerRef.current !== null) return;
    if (prefersReducedMotion()) {
      onCloseRef.current();
      return;
    }
    setIsClosing(true);
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      setIsClosing(false);
      onCloseRef.current();
    }, CLOSE_ANIMATION_MS);
  }, []);

  useEffect(() => {
    if (!isOpen || !closeOnEscape) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        requestClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, closeOnEscape, requestClose]);

  return {
    isClosing,
    requestClose,
    backdropClass: isClosing ? 'animate-modal-backdrop-out' : 'animate-modal-backdrop-in',
    sheetClass: isClosing ? 'animate-modal-sheet-out' : 'animate-modal-sheet-in',
  };
}
