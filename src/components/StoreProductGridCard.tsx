import { useEffect, useRef, useState } from 'react';
import { Check, Loader2, Pin, Play, Plus, Share2, Star } from 'lucide-react';
import type { Product, ProductReview } from '../types/marketplace';
import { formatIQD } from '../utils/marketplace';
import { computeProductRatingStats } from '../utils/productReviews';
import { getProductMediaImages } from '../utils/productPostMedia';
import {
  buildProductSharePayload,
  executeSmartShare,
  prefetchShareImage,
} from '../utils/shareLinks';
import { ResilientImage } from './ResilientImage';

interface StoreProductGridCardProps {
  product: Product;
  merchantName?: string;
  productReviews: ProductReview[];
  availabilityOpen: boolean;
  browseOnly?: boolean;
  onOpenDetails: (product: Product) => void;
  onQuickAdd?: (product: Product) => void;
  onShareFeedback?: (message: string) => void;
  onSharePreparingChange?: (isPreparing: boolean) => void;
}

export function StoreProductGridCard({
  product,
  merchantName = 'شوملي مول',
  productReviews,
  availabilityOpen,
  browseOnly = false,
  onOpenDetails,
  onQuickAdd,
  onShareFeedback,
  onSharePreparingChange,
}: StoreProductGridCardProps) {
  const [justAdded, setJustAdded] = useState(false);
  const [isSharing, setIsSharing] = useState(false);
  const [justShared, setJustShared] = useState(false);
  const cardRef = useRef<HTMLElement | null>(null);
  const timerRef = useRef<number | null>(null);
  const shareTimerRef = useRef<number | null>(null);

  const images = getProductMediaImages(product);
  const coverImage = images[0] ?? product.image;

  useEffect(() => {
    if (!coverImage) return;
    const triggerPrefetch = () => {
      void prefetchShareImage(coverImage, 'shomali-product', {
        watermark: { kind: 'product', storeName: merchantName },
      });
    };

    if (typeof IntersectionObserver === 'undefined') {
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
  }, [coverImage, merchantName]);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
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
      const payload = buildProductSharePayload(product, merchantName);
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

  const hasVideo = Boolean(product.videoUrl);
  const isProductAvailable = product.isAvailable !== false;
  const ratingStats = computeProductRatingStats(product.id, productReviews);
  const canQuickAdd = !browseOnly && availabilityOpen && isProductAvailable && Boolean(onQuickAdd);

  const handleQuickAddClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    if (!canQuickAdd || !onQuickAdd) return;
    onQuickAdd(product);
    setJustAdded(true);
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
    }
    timerRef.current = window.setTimeout(() => {
      setJustAdded(false);
    }, 900);
  };

  return (
    <article
      ref={cardRef}
      data-testid={`store-product-card-${product.id}`}
      className="group relative bg-white dark:bg-[#11192C] rounded-2xl border border-slate-200/85 dark:border-slate-800 shadow-xs hover:shadow-md hover:-translate-y-0.5 transition-all duration-150 overflow-hidden flex flex-col"
    >
      {/* Square Product Media Container */}
      <div className="relative aspect-square w-full bg-slate-100 dark:bg-slate-800/70 overflow-hidden">
        <button
          type="button"
          onClick={() => onOpenDetails(product)}
          aria-label={`عرض تفاصيل ${product.name}`}
          className="block w-full h-full cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#1D63D8]"
        >
          <ResilientImage
            src={coverImage}
            alt={product.name}
            className={`w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-200 ${
              isProductAvailable ? '' : 'opacity-60 grayscale-[35%]'
            }`}
          />
        </button>

        {/* Out of Stock Overlay Badge */}
        {!isProductAvailable && (
          <span className="pointer-events-none absolute bottom-2 right-2 px-2 py-0.5 rounded-lg bg-slate-900/80 text-white text-[10px] font-extrabold backdrop-blur-xs">
            نفذت الكمية
          </span>
        )}

        {/* Top-Right Status Badges: Pinned + Video (stacked cleanly without overlap) */}
        {(product.isPinned || hasVideo) && (
          <div className="pointer-events-none absolute top-2 right-2 flex flex-col items-end gap-1">
            {product.isPinned && (
              <span
                data-testid={`store-product-pinned-badge-${product.id}`}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-amber-500/95 text-white text-[10px] font-extrabold shadow-xs backdrop-blur-xs"
              >
                <Pin className="w-2.5 h-2.5 fill-current shrink-0" aria-hidden="true" />
                <span>مثبت</span>
              </span>
            )}
            {hasVideo && (
              <span
                data-testid={`store-product-video-badge-${product.id}`}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-slate-950/75 text-white text-[10px] font-bold backdrop-blur-xs"
              >
                <Play className="w-2.5 h-2.5 fill-current" aria-hidden="true" />
                <span>فيديو</span>
              </span>
            )}
          </div>
        )}

        {/* Compact Circular Share Button in Top-Left Corner */}
        <button
          type="button"
          data-testid={`store-grid-share-${product.id}`}
          onPointerEnter={() => {
            if (coverImage) {
              void prefetchShareImage(coverImage, 'shomali-product', {
                watermark: { kind: 'product', storeName: merchantName },
              });
            }
          }}
          onTouchStart={() => {
            if (coverImage) {
              void prefetchShareImage(coverImage, 'shomali-product', {
                watermark: { kind: 'product', storeName: merchantName },
              });
            }
          }}
          onClick={handleShareClick}
          disabled={isSharing}
          aria-busy={isSharing}
          aria-label={`مشاركة ${product.name}`}
          title={isSharing ? 'جاري تجهيز المشاركة...' : 'مشاركة المنتج'}
          className={`absolute top-2 left-2 w-8 h-8 rounded-full flex items-center justify-center shadow-xs border backdrop-blur-xs transition-all duration-150 active:scale-90 ${
            isSharing
              ? 'bg-[#1D63D8] text-white border-[#1D63D8] cursor-wait'
              : justShared
                ? 'bg-emerald-600 text-white border-emerald-500 cursor-pointer'
                : 'bg-white/90 dark:bg-slate-900/90 text-slate-700 dark:text-slate-200 border-slate-200/80 dark:border-slate-700 hover:bg-[#1D63D8] hover:text-white hover:border-[#1D63D8] cursor-pointer'
          }`}
        >
          {isSharing ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
          ) : justShared ? (
            <Check className="w-3.5 h-3.5" aria-hidden="true" />
          ) : (
            <Share2 className="w-3.5 h-3.5" aria-hidden="true" />
          )}
        </button>

        {/* Floating Circular Quick-Add (+) Button */}
        {canQuickAdd && (
          <button
            type="button"
            data-testid={`store-grid-quick-add-${product.id}`}
            onClick={handleQuickAddClick}
            aria-label={`إضافة ${product.name} إلى السلة`}
            className={`absolute bottom-2 left-2 w-9 h-9 rounded-full flex items-center justify-center shadow-md border transition-all duration-150 active:scale-90 cursor-pointer ${
              justAdded
                ? 'bg-emerald-600 text-white border-emerald-500'
                : 'bg-white/95 dark:bg-slate-900/95 text-[#1D63D8] dark:text-[#60A5FA] border-slate-200/90 dark:border-slate-700 hover:bg-[#1D63D8] hover:text-white hover:border-[#1D63D8]'
            }`}
          >
            {justAdded ? (
              <Check className="w-4 h-4 stroke-[2.75]" aria-hidden="true" />
            ) : (
              <Plus className="w-4 h-4 stroke-[2.75]" aria-hidden="true" />
            )}
          </button>
        )}
      </div>

      {/* Product Title, Optional Rating, and Bold Price */}
      <button
        type="button"
        onClick={() => onOpenDetails(product)}
        className="w-full flex-1 p-2.5 sm:p-3 text-right flex flex-col items-stretch justify-between gap-1.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#1D63D8]"
      >
        <div className="space-y-1 text-right">
          <h3 className="text-xs sm:text-[13px] font-bold text-slate-900 dark:text-white leading-snug line-clamp-2">
            {product.name}
          </h3>

          {ratingStats.reviewCount > 0 && (
            <div className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500 dark:text-slate-400 tabular-nums">
              <Star
                className="w-3 h-3 fill-amber-400 text-amber-500 shrink-0"
                aria-hidden="true"
              />
              <span className="font-bold text-slate-700 dark:text-slate-200">
                {ratingStats.averageRating.toFixed(1)}
              </span>
              <span>({ratingStats.reviewCount})</span>
            </div>
          )}
        </div>

        <p className="w-full text-right text-sm font-extrabold text-[#1D63D8] dark:text-[#60A5FA] tabular-nums pt-0.5">
          {formatIQD(product.price)}
        </p>
      </button>
    </article>
  );
}
