export interface ScrollVisibilityInput {
  currentVisible: boolean;
  prevScrollTop: number;
  nextScrollTop: number;
  topThreshold?: number;
  deltaThreshold?: number;
}

/**
 * Pure state transition for the floating close (X) button inside full-screen modals:
 * - Always visible when returning to or near the top of the scroll container (<= topThreshold).
 * - Hides when swiping up (scrolling down into content, scrollTop increases).
 * - Reappears when swiping down (scrolling up toward top, scrollTop decreases).
 * - Preserves current state for tiny jitter movements below deltaThreshold.
 */
export function computeFloatingCloseVisibility({
  currentVisible,
  prevScrollTop,
  nextScrollTop,
  topThreshold = 12,
  deltaThreshold = 6,
}: ScrollVisibilityInput): boolean {
  const clampedNext = Math.max(0, nextScrollTop);
  const clampedPrev = Math.max(0, prevScrollTop);

  if (clampedNext <= topThreshold) {
    return true;
  }

  const delta = clampedNext - clampedPrev;
  if (delta >= deltaThreshold) {
    return false;
  }
  if (delta <= -deltaThreshold) {
    return true;
  }

  return currentVisible;
}

/**
 * Pure gesture helper for touch swipe (fingerDeltaY = currentY - startY):
 * - Swiping finger UP (fingerDeltaY <= -threshold) -> hides floating X (false)
 * - Swiping finger DOWN (fingerDeltaY >= threshold) -> shows floating X (true)
 */
export function computeFloatingCloseFromTouchSwipe(
  currentVisible: boolean,
  fingerDeltaY: number,
  threshold = 14
): boolean {
  if (fingerDeltaY <= -threshold) {
    return false;
  }
  if (fingerDeltaY >= threshold) {
    return true;
  }
  return currentVisible;
}
