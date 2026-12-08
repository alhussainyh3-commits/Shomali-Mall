import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  X,
  ChevronLeft,
  Film,
  Images,
  ShoppingCart,
  Star,
  BadgeCheck,
  Share2,
  Check,
  Loader2,
} from 'lucide-react';
import type { Merchant, Product, ProductReview } from '../types/marketplace';
import { CATEGORIES } from '../data/seedData';
import { formatProductCategoryWithSubLabel } from '../utils/clothingSubCategories';
import { formatIQD } from '../utils/marketplace';
import { computeProductRatingStats } from '../utils/productReviews';
import {
  formatGalleryPhotoCountArabic,
  formatImageCounterArabic,
  getProductMediaImages,
  resolveCarouselSlideIndex,
  resolveCarouselTargetAfterDrag,
} from '../utils/productPostMedia';
import { computeFloatingCloseVisibility, computeFloatingCloseFromTouchSwipe } from '../utils/floatingCloseVisibility';
import {
  buildProductSharePayload,
  executeSmartShare,
  prefetchShareImage,
} from '../utils/shareLinks';
import { useModalTransition } from '../hooks/useModalTransition';
import { ResilientImage } from './ResilientImage';
import { ShareFeedbackToast } from './ShareFeedbackToast';

interface ProductGalleryModalProps {
  product: Product;
  merchant?: Merchant | null;
  merchantName: string;
  productReviews?: ProductReview[];
  initialSlide?: 'video' | number;
  isStoreOpen?: boolean;
  storeStatusLabel?: string;
  closedReason?: string;
  browseOnly?: boolean;
  zIndexClass?: string;
  onClose: () => void;
  onVisitStore?: (merchantId: string) => void;
  onEditProduct?: (product: Product) => void;
  onOrderNow?: (product: Product) => void;
  onAddToCart?: (product: Product) => void;
}

export function ProductGalleryModal({
  product,
  merchant = null,
  merchantName,
  productReviews = [],
  initialSlide = 0,
  isStoreOpen = true,
  storeStatusLabel,
  closedReason,
  browseOnly = false,
  zIndexClass = 'z-[90]',
  onClose,
  onVisitStore,
  onEditProduct,
  onOrderNow,
  onAddToCart,
}: ProductGalleryModalProps) {
  const { requestClose, backdropClass, sheetClass } = useModalTransition({ onClose });
  const safeReviews = Array.isArray(productReviews) ? productReviews : [];
  const ratingStats = computeProductRatingStats(product.id, safeReviews);
  const allImages = getProductMediaImages(product);
  const displayMerchantName = merchant?.storeName || merchantName;
  const displayMerchantImage = merchant?.image || product.image;
  const displayStatusLabel = storeStatusLabel || (isStoreOpen ? 'مفتوح الآن' : 'مغلق حالياً');
  const categoryId = product.category ?? merchant?.category ?? 'supermarket';
  const baseCategoryLabel =
    CATEGORIES.find((c) => c.id === categoryId)?.label ?? categoryId;
  const categoryLabel = formatProductCategoryWithSubLabel(
    baseCategoryLabel,
    categoryId,
    product.subCategory
  );
  const targetMerchantId = merchant?.id ?? product.merchantId;

  const [showFloatingClose, setShowFloatingClose] = useState(true);
  const [isSharing, setIsSharing] = useState(false);
  const [justShared, setJustShared] = useState(false);
  const [shareToast, setShareToast] = useState<{
    message: string;
    isLoading?: boolean;
  } | null>(null);
  const shareTimerRef = useRef<number | null>(null);
  const lastScrollTopRef = useRef(0);

  const primaryShareImage = allImages[0] ?? product.image;

  useEffect(() => {
    if (primaryShareImage) {
      void prefetchShareImage(primaryShareImage, 'shomali-product', {
        watermark: { kind: 'product', storeName: displayMerchantName },
      });
    }
  }, [primaryShareImage, displayMerchantName]);

  useEffect(() => {
    return () => {
      if (shareTimerRef.current !== null) {
        window.clearTimeout(shareTimerRef.current);
      }
    };
  }, []);

  const handleShareProduct = async () => {
    if (isSharing) return;
    setIsSharing(true);
    try {
      const payload = buildProductSharePayload(product, displayMerchantName);
      const result = await executeSmartShare(payload, undefined, {
        onPreparingChange: (isPreparing) => {
          if (!isPreparing) {
            setShareToast((prev) => (prev?.isLoading ? null : prev));
          }
        },
      });
      if (result.outcome === 'copied' || result.outcome === 'shared') {
        setJustShared(true);
        if (result.message) {
          setShareToast({ message: result.message, isLoading: false });
        }
        if (shareTimerRef.current !== null) {
          window.clearTimeout(shareTimerRef.current);
        }
        shareTimerRef.current = window.setTimeout(() => {
          setJustShared(false);
          setShareToast(null);
        }, 2400);
      } else if (result.outcome === 'failed' && result.message) {
        setShareToast({ message: result.message, isLoading: false });
        if (shareTimerRef.current !== null) {
          window.clearTimeout(shareTimerRef.current);
        }
        shareTimerRef.current = window.setTimeout(() => {
          setShareToast(null);
        }, 2600);
      }
    } finally {
      setIsSharing(false);
      setShareToast((prev) => (prev?.isLoading ? null : prev));
    }
  };
  const touchStartYRef = useRef<number | null>(null);
  const carouselRef = useRef<HTMLDivElement | null>(null);
  const dragStateRef = useRef<{
    active: boolean;
    startX: number;
    startScrollLeft: number;
    startIndex: number;
  }>({
    active: false,
    startX: 0,
    startScrollLeft: 0,
    startIndex: 0,
  });
  const [isMouseDragging, setIsMouseDragging] = useState(false);

  const [activeSlide, setActiveSlide] = useState<'video' | number>(() => {
    if (initialSlide === 'video' && product.videoUrl) return 'video';
    if (typeof initialSlide === 'number' && initialSlide >= 0 && initialSlide < allImages.length) {
      return initialSlide;
    }
    return 0;
  });

  const safeImageIndex =
    typeof activeSlide === 'number'
      ? Math.min(Math.max(activeSlide, 0), Math.max(0, allImages.length - 1))
      : 0;

  const scrollToSlide = useCallback(
    (targetIndex: number, behavior: ScrollBehavior = 'smooth') => {
      const clamped = Math.min(Math.max(targetIndex, 0), Math.max(0, allImages.length - 1));
      setActiveSlide(clamped);
      const el = carouselRef.current;
      if (!el) return;
      const slideWidth = el.clientWidth;
      if (slideWidth <= 0) return;
      const isRtl =
        typeof window !== 'undefined' &&
        window.getComputedStyle(el).direction === 'rtl';
      el.scrollTo({
        left: isRtl ? -clamped * slideWidth : clamped * slideWidth,
        behavior,
      });
    },
    [allImages.length]
  );

  // Sync initial carousel scroll position when opening on slide > 0
  useEffect(() => {
    if (typeof initialSlide === 'number' && initialSlide > 0 && initialSlide < allImages.length) {
      scrollToSlide(initialSlide, 'auto');
    }
  }, [initialSlide, allImages.length, scrollToSlide]);

  const handleCarouselScroll = () => {
    const el = carouselRef.current;
    if (!el || dragStateRef.current.active || activeSlide === 'video') return;
    const nextIdx = resolveCarouselSlideIndex(el.scrollLeft, el.clientWidth, allImages.length);
    if (nextIdx !== safeImageIndex) {
      setActiveSlide(nextIdx);
    }
  };

  const handleCarouselMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.button !== 0 || allImages.length <= 1) return;
    const el = carouselRef.current;
    if (!el) return;
    dragStateRef.current = {
      active: true,
      startX: e.clientX,
      startScrollLeft: el.scrollLeft,
      startIndex: safeImageIndex,
    };
    setIsMouseDragging(true);
  };

  useEffect(() => {
    if (!isMouseDragging) return;

    const handleWindowMouseMove = (e: MouseEvent) => {
      const el = carouselRef.current;
      if (!el || !dragStateRef.current.active) return;
      const deltaX = e.clientX - dragStateRef.current.startX;
      el.scrollLeft = dragStateRef.current.startScrollLeft - deltaX;
    };

    const finishDrag = (e: MouseEvent) => {
      const el = carouselRef.current;
      const { active, startX, startIndex } = dragStateRef.current;
      dragStateRef.current.active = false;
      setIsMouseDragging(false);
      if (!active || !el) return;

      const deltaX = e.clientX - startX;
      const isRtl = window.getComputedStyle(el).direction === 'rtl';
      const targetIndex = resolveCarouselTargetAfterDrag({
        startIndex,
        deltaX,
        currentScrollLeft: el.scrollLeft,
        slideWidth: el.clientWidth,
        totalSlides: allImages.length,
        isRtl,
      });
      scrollToSlide(targetIndex, 'smooth');
    };

    window.addEventListener('mousemove', handleWindowMouseMove);
    window.addEventListener('mouseup', finishDrag);
    return () => {
      window.removeEventListener('mousemove', handleWindowMouseMove);
      window.removeEventListener('mouseup', finishDrag);
    };
  }, [isMouseDragging, allImages.length, scrollToSlide]);

  const handleVisitStore = () => {
    if (!onVisitStore || !targetMerchantId) return;
    onVisitStore(targetMerchantId);
  };

  const handleBodyScroll = (e: React.UIEvent<HTMLDivElement>) => {
    const el = e.currentTarget;
    const nextScrollTop = el.scrollTop;
    const prevScrollTop = lastScrollTopRef.current;

    if (Math.abs(nextScrollTop - prevScrollTop) >= 6 || nextScrollTop <= 12) {
      setShowFloatingClose((currentVisible) =>
        computeFloatingCloseVisibility({
          currentVisible,
          prevScrollTop,
          nextScrollTop,
        })
      );
      lastScrollTopRef.current = nextScrollTop;
    }
  };

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    touchStartYRef.current = e.touches[0]?.clientY ?? null;
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    if (touchStartYRef.current === null) return;
    const currentY = e.touches[0]?.clientY;
    if (typeof currentY !== 'number') return;
    const fingerDeltaY = currentY - touchStartYRef.current;
    if (Math.abs(fingerDeltaY) >= 14) {
      setShowFloatingClose((currentVisible) =>
        computeFloatingCloseFromTouchSwipe(currentVisible, fingerDeltaY)
      );
      touchStartYRef.current = currentY;
    }
  };

  const handleTouchEnd = () => {
    touchStartYRef.current = null;
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (e.deltaY >= 8) {
      setShowFloatingClose(false);
    } else if (e.deltaY <= -8) {
      setShowFloatingClose(true);
    }
  };

  const modalContent = (
    <div
      data-testid="product-gallery-modal"
      className={`fixed inset-0 ${zIndexClass} w-full h-[100dvh] bg-black/75 sm:backdrop-blur-sm flex items-stretch sm:items-center justify-center p-0 sm:p-4 ${backdropClass}`}
      role="dialog"
      aria-modal="true"
      aria-labelledby="product-gallery-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) requestClose();
      }}
    >
      <div
        data-testid="product-gallery-sheet"
        className={`relative bg-white dark:bg-[#11192C] rounded-none sm:rounded-3xl sm:max-w-xl w-full h-[100dvh] sm:h-auto sm:max-h-[92vh] overflow-hidden shadow-none sm:shadow-2xl border-0 sm:border sm:border-slate-200 sm:dark:border-slate-800 flex flex-col ${sheetClass}`}
      >
        {/* Floating Close Button (hides on swipe-up / scroll down, reappears on swipe-down / scroll up) */}
        <button
          type="button"
          data-testid="product-gallery-floating-close"
          data-visible={showFloatingClose ? 'true' : 'false'}
          onClick={requestClose}
          aria-label="إغلاق عرض المنتج"
          className={`absolute top-2.5 left-3 z-30 min-w-[44px] min-h-[44px] w-11 h-11 rounded-full bg-white/95 hover:bg-slate-100 dark:bg-slate-900/95 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100 border border-slate-200/90 dark:border-slate-700/90 shadow-md backdrop-blur-md flex items-center justify-center cursor-pointer transition-all duration-200 ease-out ${
            showFloatingClose
              ? 'opacity-100 translate-y-0 pointer-events-auto'
              : 'opacity-0 -translate-y-4 pointer-events-none'
          }`}
        >
          <X className="w-5 h-5" aria-hidden="true" />
        </button>

        {/* Scrollable Media & Product Details Body */}
        <div
          data-testid="product-gallery-body"
          onScroll={handleBodyScroll}
          onTouchStart={handleTouchStart}
          onTouchMove={handleTouchMove}
          onTouchEnd={handleTouchEnd}
          onWheel={handleWheel}
          className="flex-1 min-h-0 overflow-y-auto overscroll-contain pt-[60px] px-4 pb-5 sm:px-5 space-y-4"
        >
          {/* Interactive Clickable Store Bar */}
          {onVisitStore ? (
            <button
              type="button"
              data-testid="product-gallery-store-bar"
              onClick={handleVisitStore}
              aria-label={`زيارة متجر ${displayMerchantName}`}
              className="w-full rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/90 hover:bg-blue-50/75 dark:bg-slate-900/70 dark:hover:bg-slate-800/90 px-2.5 sm:px-3.5 py-2.5 flex items-center justify-between gap-2 sm:gap-3 transition-colors cursor-pointer text-right min-h-[58px] group"
            >
              <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1">
                <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-full overflow-hidden ring-2 ring-blue-100 dark:ring-blue-900/70 shrink-0 bg-white dark:bg-slate-800">
                  <ResilientImage
                    src={displayMerchantImage}
                    alt={displayMerchantName}
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="font-extrabold text-[13px] sm:text-sm text-slate-900 dark:text-white group-hover:text-[#1D63D8] dark:group-hover:text-[#60A5FA] leading-snug break-words transition-colors">
                    <span>{displayMerchantName}</span>
                    <BadgeCheck
                      className="inline-block w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#1D63D8] dark:text-[#60A5FA] mr-1 align-[-2px]"
                      aria-hidden="true"
                    />
                  </div>
                  <div className="shomali-subtext text-slate-500 dark:text-slate-400 flex items-center flex-wrap gap-x-1.5 gap-y-0.5">
                    <span
                      className={`inline-flex items-center gap-1 font-bold ${
                        isStoreOpen
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-red-600 dark:text-red-400'
                      }`}
                    >
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${
                          isStoreOpen ? 'bg-emerald-500' : 'bg-red-500'
                        }`}
                        aria-hidden="true"
                      />
                      <span>{displayStatusLabel}</span>
                    </span>
                    {categoryLabel && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{categoryLabel}</span>
                      </>
                    )}
                  </div>
                </div>
              </div>

              <span className="inline-flex items-center gap-0.5 px-2 sm:px-2.5 py-1.5 rounded-xl bg-white dark:bg-slate-800/90 border border-blue-100 dark:border-slate-700 text-[11px] sm:text-xs font-extrabold text-[#1D63D8] dark:text-[#60A5FA] shrink-0 whitespace-nowrap group-hover:border-blue-200 dark:group-hover:border-blue-700 transition-colors">
                <span>زيارة المتجر</span>
                <ChevronLeft
                  className="w-3.5 h-3.5 sm:w-4 sm:h-4 transition-transform group-hover:-translate-x-0.5"
                  aria-hidden="true"
                />
              </span>
            </button>
          ) : (
            <div
              data-testid="product-gallery-store-bar"
              className="w-full rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-900/70 px-2.5 sm:px-3.5 py-2.5 flex items-center gap-2 sm:gap-3 text-right"
            >
              <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-full overflow-hidden ring-2 ring-blue-100 dark:ring-blue-900/70 shrink-0 bg-white dark:bg-slate-800">
                <ResilientImage
                  src={displayMerchantImage}
                  alt={displayMerchantName}
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="min-w-0 flex-1 space-y-0.5">
                <div className="font-extrabold text-[13px] sm:text-sm text-slate-900 dark:text-white leading-snug break-words">
                  <span>{displayMerchantName}</span>
                  <BadgeCheck
                    className="inline-block w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#1D63D8] dark:text-[#60A5FA] mr-1 align-[-2px]"
                    aria-hidden="true"
                  />
                </div>
                <div className="shomali-subtext text-slate-500 dark:text-slate-400 flex items-center flex-wrap gap-x-1.5 gap-y-0.5">
                  <span
                    className={`inline-flex items-center gap-1 font-bold ${
                      isStoreOpen
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-red-600 dark:text-red-400'
                    }`}
                  >
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        isStoreOpen ? 'bg-emerald-500' : 'bg-red-500'
                      }`}
                      aria-hidden="true"
                    />
                    <span>{displayStatusLabel}</span>
                  </span>
                  {categoryLabel && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>{categoryLabel}</span>
                    </>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Instagram-Style Swipe Carousel (No Arrows, No Thumbnail Strip) */}
          <div className="space-y-2.5">
            <div
              data-testid="product-gallery-stage"
              className="relative w-full aspect-[4/3] bg-slate-100 dark:bg-slate-800/80 border border-slate-200/70 dark:border-slate-700/70 rounded-2xl overflow-hidden"
            >
              {activeSlide === 'video' && product.videoUrl ? (
                <video
                  src={product.videoUrl}
                  controls
                  playsInline
                  className="w-full h-full object-contain bg-black"
                />
              ) : (
                <div
                  ref={carouselRef}
                  data-testid="product-gallery-carousel"
                  onScroll={handleCarouselScroll}
                  onMouseDown={handleCarouselMouseDown}
                  className={`w-full h-full flex overflow-x-auto overscroll-x-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden select-none ${
                    isMouseDragging
                      ? 'snap-none cursor-grabbing'
                      : allImages.length > 1
                        ? 'snap-x snap-mandatory cursor-grab'
                        : ''
                  }`}
                >
                  {allImages.map((imgUrl, idx) => (
                    <div
                      key={`${imgUrl}-${idx}`}
                      data-testid={`product-gallery-slide-${idx}`}
                      className="w-full h-full shrink-0 snap-center snap-always flex items-center justify-center"
                    >
                      <ResilientImage
                        src={imgUrl}
                        alt={`${product.name} - صورة ${idx + 1}`}
                        className="w-full h-full object-contain pointer-events-none select-none"
                      />
                    </div>
                  ))}
                </div>
              )}

              {/* Unified RTL Arabic Slide Counter matching actual product images */}
              {activeSlide !== 'video' && allImages.length > 1 && (
                <span
                  data-testid="product-gallery-slide-counter"
                  className="absolute top-3 right-3 px-2.5 py-1 rounded-full bg-slate-900/75 text-white text-xs font-extrabold backdrop-blur-xs pointer-events-none tabular-nums"
                >
                  {formatImageCounterArabic(safeImageIndex + 1, allImages.length)}
                </span>
              )}

              {/* Compact Video Toggle Pill (only when product has an attached video) */}
              {product.videoUrl && (
                <button
                  type="button"
                  data-testid="product-gallery-video-toggle"
                  onClick={() => {
                    if (activeSlide === 'video') {
                      scrollToSlide(0, 'auto');
                    } else {
                      setActiveSlide('video');
                    }
                  }}
                  className="absolute bottom-3 left-3 px-3 py-1.5 rounded-full bg-slate-900/80 hover:bg-slate-900 text-white text-xs font-extrabold backdrop-blur-xs inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <Film className="w-3.5 h-3.5 text-[#60A5FA]" aria-hidden="true" />
                  <span>
                    {activeSlide === 'video'
                      ? 'عرض الصور'
                      : `فيديو${product.videoDurationSec ? ` (${Math.ceil(product.videoDurationSec)}ث)` : ''}`}
                  </span>
                </button>
              )}
            </div>

            {/* Clean Instagram-Style Pagination Dots (synced live with swipe scroll) */}
            {activeSlide !== 'video' && allImages.length > 1 && (
              <div
                data-testid="product-gallery-dots"
                role="tablist"
                aria-label="التنقل بين صور المنتج"
                className="flex items-center justify-center gap-1.5 pt-0.5"
              >
                {allImages.map((imgUrl, idx) => {
                  const isCurrent = idx === safeImageIndex;
                  return (
                    <button
                      key={`dot-${idx}-${imgUrl.slice(-8)}`}
                      type="button"
                      role="tab"
                      data-testid={`product-gallery-dot-${idx}`}
                      aria-selected={isCurrent}
                      aria-label={`الصورة ${idx + 1} من ${allImages.length}`}
                      onClick={() => scrollToSlide(idx, 'smooth')}
                      className={`h-1.5 rounded-full transition-all duration-200 cursor-pointer ${
                        isCurrent
                          ? 'w-5 bg-[#1D63D8] dark:bg-[#60A5FA]'
                          : 'w-1.5 bg-slate-300 dark:bg-slate-600 hover:bg-slate-400 dark:hover:bg-slate-500'
                      }`}
                    />
                  );
                })}
              </div>
            )}
          </div>

          {/* Product Details */}
          <div className="space-y-2.5 pb-2">
            <div className="flex items-start justify-between gap-2.5">
              <h2
                id="product-gallery-title"
                className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white leading-snug break-words flex-1 min-w-0"
              >
                {product.name}
              </h2>
              <button
                type="button"
                data-testid="product-gallery-share-btn"
                onClick={handleShareProduct}
                disabled={isSharing}
                aria-busy={isSharing}
                aria-label={`مشاركة ${product.name}`}
                className={`h-9 px-3 rounded-xl border text-xs font-extrabold inline-flex items-center gap-1.5 shrink-0 transition-colors whitespace-nowrap ${
                  isSharing
                    ? 'bg-blue-50 border-blue-200 text-[#1D63D8] dark:bg-blue-950/60 dark:border-blue-800 dark:text-[#60A5FA] cursor-wait'
                    : justShared
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-700 dark:bg-emerald-950/50 dark:border-emerald-800 dark:text-emerald-300 cursor-pointer'
                      : 'bg-blue-50 hover:bg-[#1D63D8] text-[#1D63D8] hover:text-white border-blue-200/80 dark:bg-blue-950/50 dark:hover:bg-[#1D63D8] dark:text-[#60A5FA] dark:hover:text-white dark:border-blue-800/70 cursor-pointer'
                }`}
              >
                {isSharing ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" aria-hidden="true" />
                    <span>جاري التجهيز...</span>
                  </>
                ) : justShared ? (
                  <>
                    <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>تمت المشاركة</span>
                  </>
                ) : (
                  <>
                    <Share2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>مشاركة</span>
                  </>
                )}
              </button>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-lg sm:text-xl font-extrabold text-[#1D63D8] dark:text-[#60A5FA] font-mono-num">
                {formatIQD(product.price)}
              </span>
              <span
                data-testid="product-gallery-media-count"
                className="text-xs font-bold text-slate-500 dark:text-slate-400 flex items-center gap-1.5 tabular-nums"
              >
                <Images className="w-4 h-4 text-slate-400" aria-hidden="true" />
                <span>{formatGalleryPhotoCountArabic(allImages.length, Boolean(product.videoUrl))}</span>
              </span>
            </div>
            {product.description && (
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                {product.description}
              </p>
            )}
            {ratingStats.reviewCount > 0 && (
              <div className="pt-2 space-y-2">
                <div className="flex items-center justify-between text-xs font-extrabold">
                  <span className="text-slate-800 dark:text-slate-200">
                    آراء الزبائن ({ratingStats.reviewCount})
                  </span>
                  <span className="inline-flex items-center gap-1 text-amber-700 dark:text-[#F5D076]">
                    <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-500" aria-hidden="true" />
                    {ratingStats.averageRating.toFixed(1)} / 5
                  </span>
                </div>
                <div className="space-y-2">
                  {ratingStats.reviews.slice(0, 5).map((rev) => (
                    <div
                      key={rev.id}
                      className="rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 p-3 text-xs space-y-1"
                    >
                      <div className="flex items-center justify-between font-bold">
                        <span className="text-slate-900 dark:text-white">{rev.customerName}</span>
                        <span className="text-amber-700 dark:text-[#F5D076]">{rev.rating} ★</span>
                      </div>
                      <p className="text-slate-600 dark:text-slate-300 leading-relaxed">{rev.comment}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Sticky Footer Actions */}
        <div
          data-testid="product-gallery-footer"
          className="sticky bottom-0 z-20 shrink-0 p-4 pb-[calc(1rem+env(safe-area-inset-bottom,0px))] border-t border-slate-100 dark:border-slate-800 bg-slate-50/95 dark:bg-slate-900/95 backdrop-blur-md space-y-2"
        >
          {browseOnly ? (
            <div className="flex items-center justify-between gap-2.5">
              {onEditProduct ? (
                <button
                  type="button"
                  data-testid="product-gallery-edit-btn"
                  onClick={() => {
                    onClose();
                    onEditProduct(product);
                  }}
                  className="flex-1 min-h-[44px] px-4 rounded-xl bg-gradient-to-r from-[#2B7AE4] to-[#083B9C] hover:brightness-110 text-white font-extrabold text-xs sm:text-sm cursor-pointer transition-all"
                >
                  تعديل المنتج
                </button>
              ) : (
                <p className="text-xs font-bold text-slate-600 dark:text-slate-300">
                  معاينة تفاصيل المنتج
                </p>
              )}
              <button
                type="button"
                data-testid="product-gallery-close-btn"
                onClick={requestClose}
                className={`min-h-[44px] px-4 rounded-xl font-extrabold text-xs sm:text-sm cursor-pointer shrink-0 transition-colors ${
                  onEditProduct
                    ? 'bg-slate-200 hover:bg-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200'
                    : 'bg-[#1D63D8] hover:bg-[#1552B8] text-white'
                }`}
              >
                إغلاق المعاينة
              </button>
            </div>
          ) : (
            <>
              {!isStoreOpen && (
                <p className="text-xs font-bold text-red-600 dark:text-red-400 text-center">
                  {closedReason ?? 'هذا المتجر مغلق حالياً ولا يستقبل طلبات'}
                </p>
              )}
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  disabled={!isStoreOpen}
                  onClick={() => {
                    onOrderNow?.(product);
                    onClose();
                  }}
                  className={`flex-1 min-h-[46px] rounded-xl font-extrabold text-sm ${
                    isStoreOpen
                      ? 'bg-gradient-to-r from-[#2B7AE4] to-[#083B9C] hover:brightness-110 text-white cursor-pointer shadow-xs'
                      : 'bg-slate-200 dark:bg-slate-800 text-slate-500 dark:text-slate-400 cursor-not-allowed'
                  }`}
                >
                  {isStoreOpen ? 'اطلب الآن' : 'المتجر مغلق حالياً'}
                </button>
                <button
                  type="button"
                  disabled={!isStoreOpen}
                  onClick={() => {
                    onAddToCart?.(product);
                    onClose();
                  }}
                  className={`min-h-[46px] px-4 rounded-xl border font-extrabold text-sm flex items-center gap-1.5 shrink-0 ${
                    isStoreOpen
                      ? 'bg-white hover:bg-blue-50 text-[#1D63D8] border-blue-200 dark:bg-slate-800 dark:hover:bg-slate-700 dark:text-[#60A5FA] dark:border-slate-700 cursor-pointer'
                      : 'bg-slate-100 dark:bg-slate-800/60 text-slate-400 dark:text-slate-500 border-slate-200 dark:border-slate-700 cursor-not-allowed'
                  }`}
                >
                  <ShoppingCart className="w-4 h-4" aria-hidden="true" />
                  <span>أضف للسلة</span>
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );

  if (typeof document === 'undefined') {
    return (
      <>
        {modalContent}
        <ShareFeedbackToast
          message={shareToast?.message ?? null}
          isLoading={shareToast?.isLoading}
        />
      </>
    );
  }

  return (
    <>
      {createPortal(modalContent, document.body)}
      <ShareFeedbackToast
        message={shareToast?.message ?? null}
        isLoading={shareToast?.isLoading}
      />
    </>
  );
}
