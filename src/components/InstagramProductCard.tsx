import { useEffect, useRef, useState } from 'react';
import {
  BadgeCheck,
  Check,
  ChevronLeft,
  ChevronRight,
  Heart,
  Loader2,
  Play,
  Plus,
  Share2,
  ShoppingBag,
  Star,
} from 'lucide-react';
import type { Merchant, Product } from '../types/marketplace';
import { CATEGORIES } from '../data/seedData';
import { formatProductCategoryWithSubLabel } from '../utils/clothingSubCategories';
import { formatIQD } from '../utils/marketplace';
import {
  formatImageCounterArabic,
  getProductMediaImages,
} from '../utils/productPostMedia';
import {
  buildProductSharePayload,
  executeSmartShare,
  prefetchShareImage,
} from '../utils/shareLinks';
import { ResilientImage } from './ResilientImage';

interface InstagramProductCardProps {
  product: Product;
  merchant: Merchant;
  isStoreOpen: boolean;
  likesCount: number;
  ordersCount?: number;
  isLiked: boolean;
  priority?: boolean;
  onToggleLike: (productId: string) => void;
  onOpenStore: (merchantId: string) => void;
  onOpenGallery: (product: Product, initialSlide?: 'video' | number) => void;
  onOrderProduct: (product: Product, goToCart: boolean) => void;
  onShareFeedback?: (message: string) => void;
  onSharePreparingChange?: (isPreparing: boolean) => void;
}

export function InstagramProductCard({
  product,
  merchant,
  isStoreOpen,
  likesCount,
  isLiked,
  priority = false,
  onToggleLike,
  onOpenStore,
  onOpenGallery,
  onOrderProduct,
  onShareFeedback,
  onSharePreparingChange,
}: InstagramProductCardProps) {
  const images = getProductMediaImages(product);
  const [activeSlide, setActiveSlide] = useState(0);
  const [isSharing, setIsSharing] = useState(false);
  const [justShared, setJustShared] = useState(false);
  const cardRef = useRef<HTMLElement | null>(null);
  const touchStartXRef = useRef<number | null>(null);
  const shareTimerRef = useRef<number | null>(null);

  const primaryImage = images[0] ?? product.image;

  useEffect(() => {
    if (!primaryImage) return;
    const triggerPrefetch = () => {
      void prefetchShareImage(primaryImage, 'shomali-product', {
        watermark: { kind: 'product', storeName: merchant.storeName },
      });
    };

    if (priority || typeof IntersectionObserver === 'undefined') {
      triggerPrefetch();
      return;
    }

    const node = cardRef.current;
    if (!node) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          triggerPrefetch();
          observer.disconnect();
        }
      },
      { rootMargin: '120px' }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [priority, primaryImage, merchant.storeName]);

  useEffect(() => {
    return () => {
      if (shareTimerRef.current !== null) {
        window.clearTimeout(shareTimerRef.current);
      }
    };
  }, []);

  const handleShareClick = async (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    if (isSharing) return;
    setIsSharing(true);
    try {
      const payload = buildProductSharePayload(product, merchant.storeName);
      const result = await executeSmartShare(payload, undefined, {
        onPreparingChange: onSharePreparingChange,
      });
      if (result.outcome === 'copied' || result.outcome === 'shared') {
        setJustShared(true);
        if (shareTimerRef.current !== null) {
          window.clearTimeout(shareTimerRef.current);
        }
        shareTimerRef.current = window.setTimeout(() => {
          setJustShared(false);
        }, 1800);
        if (result.message) {
          onShareFeedback?.(result.message);
        }
      } else if (result.outcome === 'failed' && result.message) {
        onShareFeedback?.(result.message);
      }
    } finally {
      setIsSharing(false);
      onSharePreparingChange?.(false);
    }
  };

  const safeSlide = activeSlide < images.length ? activeSlide : 0;
  const hasCarousel = images.length > 1;
  const hasVideo = Boolean(product.videoUrl);
  const effectiveCategory = product.category ?? merchant.category;
  const baseCategoryLabel =
    CATEGORIES.find((c) => c.id === effectiveCategory)?.label ?? effectiveCategory;
  const categoryLabel = formatProductCategoryWithSubLabel(
    baseCategoryLabel,
    effectiveCategory,
    product.subCategory
  );
  const storeRating =
    typeof merchant.rating === 'number' && Number.isFinite(merchant.rating) && merchant.rating > 0
      ? merchant.rating
      : null;

  const goNextSlide = () => {
    if (!hasCarousel) return;
    setActiveSlide((prev) => (prev + 1) % images.length);
  };

  const goPrevSlide = () => {
    if (!hasCarousel) return;
    setActiveSlide((prev) => (prev - 1 + images.length) % images.length);
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    if (!hasCarousel) return;
    touchStartXRef.current = e.touches[0]?.clientX ?? null;
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (!hasCarousel || touchStartXRef.current === null) return;
    const endX = e.changedTouches[0]?.clientX ?? touchStartXRef.current;
    const deltaX = endX - touchStartXRef.current;
    touchStartXRef.current = null;
    if (Math.abs(deltaX) < 36) return;
    // In RTL swipe: dragging right-to-left moves to next photo, left-to-right moves to previous
    if (deltaX < 0) {
      goNextSlide();
    } else {
      goPrevSlide();
    }
  };

  return (
    <article
      ref={cardRef}
      data-testid={`ig-product-card-${product.id}`}
      data-merchant-id={merchant.id}
      data-store-open={isStoreOpen ? 'true' : 'false'}
      className="h-full bg-white dark:bg-[#11192C] rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden flex flex-col min-w-0"
    >
      {/* 1. Instagram-Style Store Author Header */}
      <div className="px-3.5 py-3 flex items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={() => onOpenStore(merchant.id)}
            aria-label={`زيارة متجر ${merchant.storeName}`}
            className="w-10 h-10 rounded-full overflow-hidden ring-2 ring-blue-100 dark:ring-blue-900/70 shrink-0 cursor-pointer"
          >
            <ResilientImage
              src={merchant.image || product.image}
              alt={merchant.storeName}
              loading={priority ? 'eager' : 'lazy'}
              className="w-full h-full object-cover"
            />
          </button>

          <div className="min-w-0 text-right">
            <div className="flex items-center gap-1 min-w-0">
              <button
                type="button"
                onClick={() => onOpenStore(merchant.id)}
                className="font-extrabold shomali-body text-slate-900 dark:text-white hover:text-[#1D63D8] dark:hover:text-[#60A5FA] hover:underline truncate cursor-pointer text-right"
              >
                {merchant.storeName}
              </button>
              <BadgeCheck
                className="w-4 h-4 text-[#1D63D8] dark:text-[#60A5FA] shrink-0"
                aria-hidden="true"
              />
            </div>

            <p className="shomali-subtext text-slate-500 dark:text-slate-400 flex items-center gap-1.5 min-w-0">
              <span
                className={
                  isStoreOpen
                    ? 'font-bold text-emerald-700 dark:text-emerald-400 shrink-0'
                    : 'font-bold text-red-600 dark:text-red-400 shrink-0'
                }
              >
                {isStoreOpen ? 'مفتوح الآن' : 'مغلق حالياً'}
              </span>
              <span aria-hidden="true" className="shrink-0">·</span>
              <span className="truncate">{categoryLabel}</span>
              {storeRating !== null && (
                <>
                  <span aria-hidden="true" className="shrink-0">·</span>
                  <span
                    data-testid={`ig-store-rating-${product.id}`}
                    aria-label={`تقييم المتجر ${storeRating.toFixed(1)} من 5${merchant.ratingCount > 0 ? ` (${merchant.ratingCount} تقييم)` : ''}`}
                    className="inline-flex items-center gap-0.5 font-bold text-amber-600 dark:text-amber-400 font-mono-num shrink-0"
                  >
                    <Star
                      className="w-3.5 h-3.5 fill-amber-400 text-amber-500 shrink-0"
                      aria-hidden="true"
                    />
                    <span>{storeRating.toFixed(1)}</span>
                    {merchant.ratingCount > 0 && (
                      <span className="text-slate-400 dark:text-slate-500 font-semibold">
                        ({merchant.ratingCount})
                      </span>
                    )}
                  </span>
                </>
              )}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => onOpenStore(merchant.id)}
          className="shomali-subtext font-bold text-[#1D63D8] dark:text-[#60A5FA] hover:underline shrink-0 cursor-pointer px-1.5 py-1 rounded-lg"
        >
          المتجر
        </button>
      </div>

      {/* 2. Instagram-Style Media / Horizontal Photo Carousel */}
      <div
        className="relative w-full aspect-[4/3] bg-slate-100 dark:bg-slate-900 overflow-hidden select-none"
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
      >
        <button
          type="button"
          onClick={() => onOpenGallery(product, safeSlide)}
          aria-label={`عرض صور منتج ${product.name}`}
          className="w-full h-full block cursor-pointer group focus-visible:outline-2 focus-visible:outline-[#1D63D8]"
        >
          <ResilientImage
            src={images[safeSlide] ?? product.image}
            alt={`${product.name} - صورة ${safeSlide + 1}`}
            loading={priority ? 'eager' : 'lazy'}
            className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-300"
          />
        </button>

        {/* Carousel Slide Counter (Arabic RTL "1 من N") */}
        {hasCarousel && (
          <span
            data-testid={`ig-carousel-counter-${product.id}`}
            className="absolute top-2.5 left-2.5 px-2.5 py-0.5 rounded-full bg-slate-950/75 text-white text-xs font-bold tabular-nums pointer-events-none"
          >
            {formatImageCounterArabic(safeSlide + 1, images.length)}
          </span>
        )}

        {/* Carousel Prev / Next Controls */}
        {hasCarousel && (
          <>
            <button
              type="button"
              data-testid={`ig-carousel-prev-${product.id}`}
              onClick={(e) => {
                e.stopPropagation();
                goPrevSlide();
              }}
              aria-label="الصورة السابقة"
              className="absolute right-2 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-slate-950/55 hover:bg-slate-950/80 text-white flex items-center justify-center cursor-pointer transition-colors"
            >
              <ChevronRight className="w-5 h-5" aria-hidden="true" />
            </button>
            <button
              type="button"
              data-testid={`ig-carousel-next-${product.id}`}
              onClick={(e) => {
                e.stopPropagation();
                goNextSlide();
              }}
              aria-label="الصورة التالية"
              className="absolute left-2 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-slate-950/55 hover:bg-slate-950/80 text-white flex items-center justify-center cursor-pointer transition-colors"
            >
              <ChevronLeft className="w-5 h-5" aria-hidden="true" />
            </button>
          </>
        )}

        {/* Video Shortcut Overlay */}
        {hasVideo && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onOpenGallery(product, 'video');
            }}
            className="absolute bottom-2.5 left-2.5 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-slate-950/75 hover:bg-slate-950 text-white text-xs font-extrabold cursor-pointer transition-colors"
          >
            <Play className="w-3.5 h-3.5 fill-white" aria-hidden="true" />
            <span>فيديو</span>
          </button>
        )}
      </div>

      {/* Carousel Dots Row (only when multi-photo) */}
      {hasCarousel && (
        <div
          className="flex items-center justify-center gap-1.5 pt-2.5 px-3"
          role="tablist"
          aria-label="صور المنتج"
        >
          {images.map((imgUrl, idx) => {
            const isCurrent = idx === safeSlide;
            return (
              <button
                key={`${product.id}-dot-${idx}-${imgUrl.slice(-8)}`}
                type="button"
                role="tab"
                aria-selected={isCurrent}
                aria-label={`الصورة ${idx + 1} من ${images.length}`}
                onClick={() => setActiveSlide(idx)}
                className={`h-1.5 rounded-full transition-all cursor-pointer ${
                  isCurrent
                    ? 'w-5 bg-[#1D63D8] dark:bg-[#60A5FA]'
                    : 'w-1.5 bg-slate-300 dark:bg-slate-700 hover:bg-slate-400'
                }`}
              />
            );
          })}
        </div>
      )}

      {/* 3. Price, Engagement & Caption Block */}
      <div className="p-3.5 pt-3 flex-1 flex flex-col gap-2 min-w-0">
        {/* Price + Like Row */}
        <div className="flex items-center justify-between gap-2">
          <p
            data-testid={`ig-product-price-${product.id}`}
            className="shomali-price font-black text-[#1D63D8] dark:text-[#60A5FA] font-mono-num whitespace-nowrap"
          >
            {formatIQD(product.price)}
          </p>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              data-testid={`ig-like-btn-${product.id}`}
              aria-pressed={isLiked}
              aria-label={isLiked ? `إلغاء الإعجاب بـ ${product.name}` : `إعجاب بـ ${product.name}`}
              onClick={() => onToggleLike(product.id)}
              className={`min-h-[40px] px-2.5 rounded-xl inline-flex items-center gap-1.5 font-bold shomali-subtext transition-colors cursor-pointer ${
                isLiked
                  ? 'bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400'
                  : 'bg-slate-50 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 hover:bg-rose-50 dark:hover:bg-rose-950/40 hover:text-rose-600 dark:hover:text-rose-400'
              }`}
            >
              <Heart
                className={`w-4 h-4 transition-transform ${
                  isLiked ? 'fill-rose-500 text-rose-500 scale-110' : ''
                }`}
                aria-hidden="true"
              />
              <span
                data-testid={`ig-like-count-${product.id}`}
                className="font-mono-num"
              >
                {likesCount}
              </span>
            </button>

            <button
              type="button"
              data-testid={`ig-share-btn-${product.id}`}
              aria-label={`مشاركة ${product.name}`}
              aria-busy={isSharing}
              disabled={isSharing}
              title={isSharing ? 'جاري تجهيز المشاركة...' : 'مشاركة المنتج'}
              onPointerEnter={() => {
                if (primaryImage) {
                  void prefetchShareImage(primaryImage, 'shomali-product', {
                    watermark: { kind: 'product', storeName: merchant.storeName },
                  });
                }
              }}
              onTouchStart={() => {
                if (primaryImage) {
                  void prefetchShareImage(primaryImage, 'shomali-product', {
                    watermark: { kind: 'product', storeName: merchant.storeName },
                  });
                }
              }}
              onClick={handleShareClick}
              className={`min-h-[40px] min-w-[40px] w-10 h-10 rounded-xl inline-flex items-center justify-center transition-colors ${
                isSharing
                  ? 'bg-blue-50 dark:bg-blue-950/50 text-[#1D63D8] dark:text-[#60A5FA] cursor-wait'
                  : justShared
                    ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400 cursor-pointer'
                    : 'bg-slate-50 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 hover:bg-blue-50 dark:hover:bg-blue-950/50 hover:text-[#1D63D8] dark:hover:text-[#60A5FA] cursor-pointer'
              }`}
            >
              {isSharing ? (
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              ) : justShared ? (
                <Check className="w-4 h-4" aria-hidden="true" />
              ) : (
                <Share2 className="w-4 h-4" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>

        {/* Product Title */}
        <h3 className="shomali-card-title font-extrabold text-slate-900 dark:text-white line-clamp-2 min-h-[2.6em]">
          <button
            type="button"
            onClick={() => onOpenGallery(product, safeSlide)}
            className="text-right hover:text-[#1D63D8] dark:hover:text-[#60A5FA] transition-colors cursor-pointer w-full break-words"
          >
            {product.name}
          </button>
        </h3>

        {/* Short Description strictly clamped to 2 lines */}
        <p className="shomali-subtext text-slate-600 dark:text-slate-300 line-clamp-2 min-h-[2.8em] leading-relaxed">
          {product.description?.trim()
            ? product.description
            : `متوفر الآن لدى ${merchant.storeName} مع توصيل سريع داخل قضاء الشوملي.`}
        </p>

        {/* 4. Fast Action Buttons ("اطلب الآن" + "+ السلة") */}
        {(() => {
          const isProductAvailable = product.isAvailable !== false;
          const canOrder = isStoreOpen && isProductAvailable;
          return (
            <div className="pt-1.5 mt-auto flex items-center gap-2">
              <button
                type="button"
                data-testid={`ig-order-now-${product.id}`}
                disabled={!canOrder}
                onClick={() => onOrderProduct(product, true)}
                className={`flex-1 h-11 px-3 rounded-xl font-extrabold shomali-btn inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors ${
                  canOrder
                    ? 'bg-gradient-to-r from-[#2B7AE4] to-[#083B9C] hover:brightness-110 text-white shadow-xs cursor-pointer'
                    : 'bg-slate-200 dark:bg-slate-800 text-slate-500 dark:text-slate-400 cursor-not-allowed'
                }`}
              >
                <ShoppingBag className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>
                  {!isStoreOpen
                    ? 'المتجر مغلق حالياً'
                    : !isProductAvailable
                      ? 'نفذت الكمية'
                      : 'اطلب الآن'}
                </span>
              </button>

              <button
                type="button"
                data-testid={`ig-add-cart-${product.id}`}
                disabled={!canOrder}
                onClick={() => onOrderProduct(product, false)}
                aria-label={`إضافة ${product.name} إلى السلة`}
                className={`h-11 px-3.5 rounded-xl font-extrabold shomali-btn inline-flex items-center justify-center gap-1 whitespace-nowrap shrink-0 transition-colors ${
                  canOrder
                    ? 'bg-blue-50 hover:bg-[#1D63D8] text-[#1D63D8] hover:text-white border border-blue-200 dark:bg-blue-950/50 dark:hover:bg-[#1D63D8] dark:text-[#60A5FA] dark:hover:text-white dark:border-blue-800/80 cursor-pointer'
                    : 'bg-slate-100 dark:bg-slate-800/60 text-slate-400 dark:text-slate-500 border border-slate-200 dark:border-slate-700 cursor-not-allowed'
                }`}
              >
                <Plus className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>السلة</span>
              </button>
            </div>
          );
        })()}
      </div>
    </article>
  );
}

/**
 * Lightweight skeleton matching InstagramProductCard dimensions
 * for smooth progressive batch loading.
 */
export function InstagramProductCardSkeleton() {
  return (
    <div
      data-testid="ig-product-skeleton"
      aria-hidden="true"
      className="h-full bg-white dark:bg-[#11192C] rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden flex flex-col animate-pulse"
    >
      <div className="px-3.5 py-3 flex items-center gap-2.5">
        <div className="w-10 h-10 rounded-full bg-slate-200 dark:bg-slate-800 shrink-0" />
        <div className="flex-1 space-y-1.5">
          <div className="h-3.5 w-32 rounded-md bg-slate-200 dark:bg-slate-800" />
          <div className="h-2.5 w-24 rounded-md bg-slate-100 dark:bg-slate-800/70" />
        </div>
      </div>
      <div className="w-full aspect-[4/3] bg-slate-200 dark:bg-slate-800" />
      <div className="p-3.5 space-y-3 flex-1 flex flex-col">
        <div className="flex items-center justify-between">
          <div className="h-5 w-24 rounded-md bg-slate-200 dark:bg-slate-800" />
          <div className="h-8 w-14 rounded-xl bg-slate-100 dark:bg-slate-800/70" />
        </div>
        <div className="h-4 w-3/4 rounded-md bg-slate-200 dark:bg-slate-800" />
        <div className="space-y-1.5">
          <div className="h-3 w-full rounded-md bg-slate-100 dark:bg-slate-800/70" />
          <div className="h-3 w-4/5 rounded-md bg-slate-100 dark:bg-slate-800/70" />
        </div>
        <div className="pt-1 mt-auto flex items-center gap-2">
          <div className="flex-1 h-11 rounded-xl bg-slate-200 dark:bg-slate-800" />
          <div className="w-24 h-11 rounded-xl bg-slate-100 dark:bg-slate-800/70" />
        </div>
      </div>
    </div>
  );
}
