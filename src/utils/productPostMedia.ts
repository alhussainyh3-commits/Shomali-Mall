import type { Product } from '../types/marketplace';

export type FacebookCollageLayout = 'single' | 'double' | 'triple' | 'quad';

export interface FacebookMediaCollage {
  layout: FacebookCollageLayout;
  allImages: string[];
  visibleImages: string[];
  overflowCount: number;
  totalCount: number;
}

/**
 * Normalizes a product's actual images into a deduplicated, ordered array,
 * falling back to the primary cover `product.image` when `images` is empty.
 * Never duplicates URLs or injects unrelated media items.
 */
export function getProductMediaImages(
  product: Pick<Product, 'image' | 'images'>
): string[] {
  const raw =
    Array.isArray(product.images) && product.images.length > 0
      ? product.images
      : product.image
        ? [product.image]
        : [];

  const seen = new Set<string>();
  const cleaned: string[] = [];

  for (const item of raw) {
    const url = typeof item === 'string' ? item.trim() : '';
    if (!url || seen.has(url)) continue;
    seen.add(url);
    cleaned.push(url);
  }

  if (cleaned.length === 0 && typeof product.image === 'string' && product.image.trim()) {
    return [product.image.trim()];
  }
  return cleaned;
}

/**
 * Formats an RTL-safe Arabic counter label (e.g. "1 من 2", "2 من 10")
 * so numbers never appear visually flipped in right-to-left layouts.
 */
export function formatImageCounterArabic(current: number, total: number): string {
  const safeTotal = Math.max(0, Math.floor(total));
  const safeCurrent = Math.max(0, Math.floor(current));
  return `${safeCurrent} من ${safeTotal}`;
}

/**
 * Formats a product gallery photo count label aligned with the actual image count
 * (e.g. "صورة واحدة", "2 صور", "3 صور + فيديو").
 */
export function formatGalleryPhotoCountArabic(
  imageCount: number,
  hasVideo: boolean = false
): string {
  const safeCount = Math.max(1, Math.floor(imageCount));
  const photoPart = safeCount === 1 ? 'صورة واحدة' : `${safeCount} صور`;
  return hasVideo ? `${photoPart} + فيديو` : photoPart;
}

/**
 * Computes Facebook-style post photo collage metadata (1, 2, 3, or 4-tile grid
 * with `+N` overflow count on the 4th tile when more than 4 images exist).
 */
export function getFacebookCollageLayout(images: string[]): FacebookMediaCollage {
  const seen = new Set<string>();
  const valid: string[] = [];
  for (const u of images) {
    const trimmed = typeof u === 'string' ? u.trim() : '';
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    valid.push(trimmed);
  }
  const totalCount = valid.length;

  if (totalCount <= 1) {
    return {
      layout: 'single',
      allImages: valid,
      visibleImages: valid.slice(0, 1),
      overflowCount: 0,
      totalCount,
    };
  }
  if (totalCount === 2) {
    return {
      layout: 'double',
      allImages: valid,
      visibleImages: valid.slice(0, 2),
      overflowCount: 0,
      totalCount,
    };
  }
  if (totalCount === 3) {
    return {
      layout: 'triple',
      allImages: valid,
      visibleImages: valid.slice(0, 3),
      overflowCount: 0,
      totalCount,
    };
  }

  return {
    layout: 'quad',
    allImages: valid,
    visibleImages: valid.slice(0, 4),
    overflowCount: totalCount - 4,
    totalCount,
  };
}

/**
 * Formats a clean unboxed Arabic media summary (e.g. "4 صور · فيديو").
 */
export function formatMediaCountArabic(imageCount: number, hasVideo: boolean): string {
  const safeCount = Math.max(1, Math.floor(imageCount));
  const photoPart =
    safeCount === 1
      ? 'صورة واحدة'
      : safeCount === 2
        ? 'صورتان'
        : `${safeCount} صور`;
  return hasVideo ? `${photoPart} · فيديو` : photoPart;
}

/**
 * Resolves the active 0-based slide index from a horizontal scroll-snap carousel
 * in both RTL (negative scrollLeft in modern browsers) and LTR layouts.
 */
export function resolveCarouselSlideIndex(
  scrollLeft: number,
  slideWidth: number,
  totalSlides: number
): number {
  const safeTotal = Math.max(1, Math.floor(totalSlides));
  if (!Number.isFinite(slideWidth) || slideWidth <= 0 || !Number.isFinite(scrollLeft)) {
    return 0;
  }
  const rawIndex = Math.round(Math.abs(scrollLeft) / slideWidth);
  return Math.min(Math.max(rawIndex, 0), safeTotal - 1);
}

/**
 * Resolves the target slide index after a pointer/mouse drag gesture on a
 * horizontal swipe carousel, supporting both RTL and LTR swipe physics.
 */
export function resolveCarouselTargetAfterDrag(params: {
  startIndex: number;
  deltaX: number;
  currentScrollLeft: number;
  slideWidth: number;
  totalSlides: number;
  isRtl: boolean;
  thresholdPx?: number;
}): number {
  const {
    startIndex,
    deltaX,
    currentScrollLeft,
    slideWidth,
    totalSlides,
    isRtl,
    thresholdPx = 36,
  } = params;
  const safeTotal = Math.max(1, Math.floor(totalSlides));
  const clampedStart = Math.min(Math.max(Math.floor(startIndex), 0), safeTotal - 1);

  if (!Number.isFinite(slideWidth) || slideWidth <= 0 || safeTotal <= 1) {
    return 0;
  }

  // If the user dragged across more than half a slide, snap to the nearest slide by scroll position
  if (Math.abs(deltaX) > slideWidth * 0.55) {
    return resolveCarouselSlideIndex(currentScrollLeft, slideWidth, safeTotal);
  }

  // Short intentional flick advances or retreats one slide in the swipe direction
  if (Math.abs(deltaX) >= thresholdPx) {
    const step = isRtl ? (deltaX > 0 ? 1 : -1) : deltaX < 0 ? 1 : -1;
    return Math.min(Math.max(clampedStart + step, 0), safeTotal - 1);
  }

  return clampedStart;
}
