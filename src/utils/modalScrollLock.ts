export interface ScrollLockTarget {
  style: {
    overflow: string;
  };
}

export interface ScrollLockManager {
  lock: () => void;
  unlock: () => void;
  getLockCount: () => number;
}

/**
 * Ref-counted scroll lock manager so nested/stacked full-screen modals
 * never prematurely re-enable background page scrolling.
 */
export function createScrollLockManager(
  getTarget: () => ScrollLockTarget | null
): ScrollLockManager {
  let lockCount = 0;
  let savedOverflow = '';

  return {
    lock() {
      const target = getTarget();
      if (lockCount === 0 && target) {
        savedOverflow = target.style.overflow;
        target.style.overflow = 'hidden';
      }
      lockCount += 1;
    },
    unlock() {
      if (lockCount === 0) return;
      lockCount -= 1;
      if (lockCount === 0) {
        const target = getTarget();
        if (target) {
          target.style.overflow = savedOverflow;
        }
        savedOverflow = '';
      }
    },
    getLockCount() {
      return lockCount;
    },
  };
}

export const modalScrollLock = createScrollLockManager(() =>
  typeof document !== 'undefined' ? document.body : null
);
