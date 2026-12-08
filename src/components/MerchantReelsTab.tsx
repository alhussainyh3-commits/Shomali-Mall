import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  Clapperboard,
  Eye,
  Heart,
  Loader2,
  Pause,
  Pencil,
  Play,
  PlusCircle,
  Share2,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { AppState, Merchant, Product } from '../types/marketplace';
import { formatIQD } from '../utils/marketplace';
import {
  buildReelFirstFrameVideoSrc,
  formatReelDuration,
  getMerchantReelsTotalLikes,
  getReelLikeStats,
  getReelPreloadStrategy,
  getVisibleProductReels,
  resolveMostVisibleReelIndex,
  type HydratedProductReel,
  type ReelPreloadMode,
} from '../utils/reels';
import { resolveReelVideoUrl } from '../utils/reelsStorage';
import { modalScrollLock } from '../utils/modalScrollLock';
import { buildReelSharePayload, type SharePayload } from '../utils/shareLinks';
import { ReelShareWatermarkModal } from './ReelShareWatermarkModal';

interface MerchantReelsTabProps {
  state: AppState;
  merchant: Merchant;
  merchantProducts: Product[];
  isProductModalOpen: boolean;
  onOpenPublishReel: () => void;
  onViewProduct: (product: Product) => void;
  onUpdateReel: (payload: {
    reelId: string;
    merchantId: string;
    productId: string | null;
    caption: string;
  }) => { ok: boolean; error?: string };
  onDeleteReel: (reelId: string, merchantId: string) => void;
  onNotify: (message: string) => void;
}

/**
 * Renders the real first video frame directly inside Merchant Reels grid cards
 * using `<video preload="metadata" muted playsInline />` with `#t=0.5`,
 * never displaying the store logo blue placeholder cover.
 */
function MerchantReelGridVideoThumb({
  reelId,
  videoUrl,
}: {
  reelId: string;
  videoUrl: string;
}) {
  const [resolvedUrl, setResolvedUrl] = useState<string | null>(() =>
    videoUrl && !videoUrl.startsWith('idb://') ? videoUrl : null
  );

  useEffect(() => {
    let mounted = true;
    if (!videoUrl) {
      setResolvedUrl(null);
      return;
    }
    if (!videoUrl.startsWith('idb://')) {
      setResolvedUrl(videoUrl);
    } else {
      setResolvedUrl(null);
    }
    resolveReelVideoUrl(videoUrl).then((url) => {
      if (mounted) setResolvedUrl(url);
    });
    return () => {
      mounted = false;
    };
  }, [videoUrl]);

  const previewSrc = buildReelFirstFrameVideoSrc(resolvedUrl, 0.5);

  if (!previewSrc) {
    return <div className="w-full h-full bg-slate-950" aria-hidden="true" />;
  }

  return (
    <video
      data-testid={`merchant-reel-grid-video-${reelId}`}
      src={previewSrc}
      preload="metadata"
      muted
      playsInline
      disablePictureInPicture
      onLoadedMetadata={(e) => {
        const videoEl = e.currentTarget;
        try {
          if (
            Number.isFinite(videoEl.duration) &&
            videoEl.duration > 0.6 &&
            videoEl.currentTime < 0.1
          ) {
            videoEl.currentTime = 0.5;
          }
        } catch {
          // Ignore seek restrictions on streams that don't allow immediate seek
        }
      }}
      className="w-full h-full object-cover bg-slate-950 transition-transform duration-300 group-hover:scale-[1.03] pointer-events-none"
    />
  );
}

interface MerchantReelSlideProps {
  item: HydratedProductReel;
  index: number;
  isActive: boolean;
  isOverlayActive: boolean;
  preloadMode: ReelPreloadMode;
  isMuted: boolean;
  likeCount: number;
  onForceMute: () => void;
  onViewProduct: (product: Product) => void;
  onShareReel: (
    item: HydratedProductReel,
    context: { videoElement: HTMLVideoElement | null; resolvedVideoUrl: string | null }
  ) => void;
  onOpenEdit: (item: HydratedProductReel) => void;
  onDeleteReel: (reelId: string) => void;
}

function MerchantReelSlide({
  item,
  index,
  isActive,
  isOverlayActive,
  preloadMode,
  isMuted,
  likeCount,
  onForceMute,
  onViewProduct,
  onShareReel,
  onOpenEdit,
  onDeleteReel,
}: MerchantReelSlideProps) {
  const { reel, merchant, product } = item;
  const displayTitle = product?.name || merchant.storeName;

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [resolvedSrc, setResolvedSrc] = useState<string | null>(() =>
    reel.videoUrl && !reel.videoUrl.startsWith('idb://') ? reel.videoUrl : null
  );
  const [isPaused, setIsPaused] = useState(false);
  const [isFirstFrameReady, setIsFirstFrameReady] = useState(false);
  const [hasVideoError, setHasVideoError] = useState(false);
  const [progressPct, setProgressPct] = useState(0);
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  // Resolve video URL (HTTPS or IndexedDB fallback)
  useEffect(() => {
    let mounted = true;
    setIsFirstFrameReady(false);
    setHasVideoError(false);
    const rawUrl = reel.videoUrl;
    if (!rawUrl.startsWith('idb://')) {
      setResolvedSrc(rawUrl);
    } else {
      setResolvedSrc(null);
    }
    resolveReelVideoUrl(rawUrl).then((url) => {
      if (mounted) setResolvedSrc(url);
    });
    return () => {
      mounted = false;
    };
  }, [reel.id, reel.videoUrl]);

  // Reset manual pause / delete confirm when slide leaves viewport
  useEffect(() => {
    if (!isActive) {
      setIsPaused(false);
      setConfirmingDelete(false);
      setProgressPct(0);
    }
  }, [isActive]);

  // Auto-play active visible slide and immediately pause all inactive slides
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !resolvedSrc) return;
    video.muted = isMuted;
    if (video.readyState >= 2) {
      setIsFirstFrameReady(true);
    }
    if (isActive && !isPaused && !isOverlayActive) {
      const p = video.play();
      if (p && typeof p.catch === 'function') {
        p.catch(() => {
          if (!video.muted) {
            video.muted = true;
            onForceMute();
            video.play().catch(() => {});
          }
        });
      }
    } else {
      video.pause();
      if (!isActive && video.currentTime > 0) {
        try {
          video.currentTime = 0;
        } catch {
          // Ignore seek errors on unbuffered streams
        }
      }
    }
  }, [isActive, isPaused, isOverlayActive, isMuted, resolvedSrc, onForceMute]);

  const togglePlayPause = useCallback(() => {
    if (!isActive) return;
    const video = videoRef.current;
    if (!video) {
      setIsPaused((prev) => !prev);
      return;
    }
    if (video.paused || isPaused) {
      setIsPaused(false);
      video.play().catch(() => {});
    } else {
      video.pause();
      setIsPaused(true);
    }
  }, [isActive, isPaused]);

  return (
    <div
      data-reel-slide-index={index}
      data-testid={`merchant-reel-slide-${reel.id}`}
      data-active={isActive ? 'true' : 'false'}
      className="relative w-full h-full shrink-0 snap-start snap-always overflow-hidden bg-black flex flex-col select-none"
    >
      {/* Interactive Fullscreen Video Stage (Direct Video — No Store Logo Cover) */}
      <div
        data-testid={`merchant-reel-stage-${reel.id}`}
        onClick={togglePlayPause}
        className="absolute inset-0 cursor-pointer bg-black"
      >
        {resolvedSrc && !hasVideoError && (
          <video
            ref={videoRef}
            data-testid={`merchant-reel-video-${reel.id}`}
            src={resolvedSrc}
            preload={preloadMode}
            playsInline
            loop
            muted={isMuted}
            onLoadedData={() => setIsFirstFrameReady(true)}
            onCanPlay={() => setIsFirstFrameReady(true)}
            onPlaying={() => setIsFirstFrameReady(true)}
            onError={() => setHasVideoError(true)}
            onTimeUpdate={(e) => {
              const vid = e.currentTarget;
              const dur = vid.duration || reel.durationSeconds || 1;
              setProgressPct(Math.min(100, (vid.currentTime / dur) * 100));
            }}
            className="absolute inset-0 w-full h-full object-cover bg-black"
          />
        )}

        {!isFirstFrameReady && !hasVideoError && (
          <div className="pointer-events-none absolute inset-0 z-[4] flex items-center justify-center bg-black/30">
            <div className="w-12 h-12 rounded-full bg-black/60 backdrop-blur-md border border-white/20 flex items-center justify-center">
              <Loader2 className="w-6 h-6 text-white animate-spin" aria-hidden="true" />
            </div>
          </div>
        )}

        {hasVideoError && (
          <div className="pointer-events-none absolute inset-0 z-[4] flex flex-col items-center justify-center gap-2 bg-slate-950 text-white/80 px-6 text-center">
            <AlertTriangle className="w-7 h-7 text-amber-400" aria-hidden="true" />
            <p className="text-xs font-bold">تعذر تشغيل الفيديو حالياً</p>
          </div>
        )}

        {isPaused && (
          <div className="pointer-events-none absolute inset-0 z-[10] flex items-center justify-center">
            <div className="w-16 h-16 rounded-full bg-black/55 backdrop-blur-md border border-white/25 text-white flex items-center justify-center shadow-xl">
              <Play className="w-8 h-8 fill-white translate-x-0.5" aria-hidden="true" />
            </div>
          </div>
        )}
      </div>

      {/* Top Scrim */}
      <div className="pointer-events-none absolute inset-x-0 top-0 h-24 bg-gradient-to-b from-black/70 via-black/25 to-transparent z-[5]" />

      {/* Bottom Scrim + Merchant Info & Actions */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-80 bg-gradient-to-t from-black/95 via-black/65 to-transparent z-[5]" />

      <div className="mt-auto relative z-20 px-4 pb-[max(1.1rem,env(safe-area-inset-bottom))] space-y-3">
        <div className="space-y-1.5 text-right">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-bold text-white/90">
              <span className="inline-flex items-center gap-1 font-mono-num">
                <Heart className="w-4 h-4 text-rose-400 fill-rose-400" aria-hidden="true" />
                <span>{likeCount.toLocaleString('en-US')}</span>
              </span>
              <span aria-hidden="true" className="text-white/40">
                ·
              </span>
              <span className="font-mono-num text-white/80">
                {formatReelDuration(reel.durationSeconds)}
              </span>
            </div>

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                togglePlayPause();
              }}
              aria-label={isPaused ? 'تشغيل الفيديو' : 'إيقاف مؤقت'}
              className="text-xs font-bold text-white/85 hover:text-white inline-flex items-center gap-1 cursor-pointer"
            >
              {isPaused ? (
                <>
                  <Play className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                  <span>تشغيل</span>
                </>
              ) : (
                <>
                  <Pause className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>إيقاف مؤقت</span>
                </>
              )}
            </button>
          </div>

          <div className="flex flex-wrap items-baseline justify-between gap-x-2.5 gap-y-0.5">
            <h3 className="text-sm sm:text-base font-extrabold text-white line-clamp-1 drop-shadow">
              {displayTitle}
            </h3>
            {product ? (
              <span className="text-sm sm:text-base font-black text-[#F5D076] font-mono-num whitespace-nowrap drop-shadow">
                {formatIQD(product.price)}
              </span>
            ) : (
              <span className="text-xs font-extrabold text-[#60A5FA] whitespace-nowrap drop-shadow">
                ريلز عام للمتجر
              </span>
            )}
          </div>

          {reel.caption && (
            <p
              data-testid="merchant-reel-preview-caption"
              className="text-xs sm:text-sm text-white/85 line-clamp-2 leading-relaxed drop-shadow"
            >
              {reel.caption}
            </p>
          )}
        </div>

        {/* Inline Delete Confirmation OR Merchant Action Row */}
        {confirmingDelete ? (
          <div
            data-testid="merchant-reel-preview-delete-confirm"
            className="rounded-2xl bg-red-950/90 border border-red-500/40 p-3 flex items-center justify-between gap-2 backdrop-blur-md"
          >
            <span className="text-xs font-extrabold text-white">
              تأكيد حذف هذا الريلز نهائياً؟
            </span>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                data-testid="merchant-reel-preview-confirm-delete-btn"
                onClick={(e) => {
                  e.stopPropagation();
                  onDeleteReel(reel.id);
                }}
                className="h-9 px-3 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-extrabold cursor-pointer transition-colors"
              >
                نعم، حذف
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setConfirmingDelete(false);
                }}
                className="h-9 px-3 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-bold cursor-pointer transition-colors"
              >
                إلغاء
              </button>
            </div>
          </div>
        ) : (
          <div className="flex items-center gap-2 pt-0.5">
            {product && (
              <button
                type="button"
                data-testid={`merchant-reel-view-product-${reel.id}`}
                onClick={(e) => {
                  e.stopPropagation();
                  onViewProduct(product);
                }}
                className="flex-1 min-h-[44px] h-11 px-3.5 rounded-xl bg-white hover:bg-slate-100 text-slate-950 font-extrabold text-xs sm:text-sm whitespace-nowrap flex items-center justify-center gap-1.5 cursor-pointer shadow-md transition-colors"
              >
                <Eye className="w-4 h-4 text-[#1D63D8] shrink-0" aria-hidden="true" />
                <span>عرض المنتج</span>
              </button>
            )}

            <button
              type="button"
              data-testid={`merchant-reel-share-btn-${reel.id}`}
              onClick={(e) => {
                e.stopPropagation();
                onShareReel(item, {
                  videoElement: videoRef.current,
                  resolvedVideoUrl: resolvedSrc,
                });
              }}
              aria-label="مشاركة الريلز بالعلامة المائية"
              title="مشاركة الريلز"
              className="min-w-[44px] min-h-[44px] w-11 h-11 rounded-xl bg-[#1D63D8]/90 hover:bg-[#1D63D8] backdrop-blur-md border border-[#60A5FA]/40 text-white flex items-center justify-center cursor-pointer transition-colors shrink-0"
            >
              <Share2 className="w-4 h-4" aria-hidden="true" />
            </button>

            <button
              type="button"
              data-testid={`merchant-reel-edit-btn-${reel.id}`}
              onClick={(e) => {
                e.stopPropagation();
                onOpenEdit(item);
              }}
              aria-label="تعديل وصف الريلز أو المنتج المرتبط"
              className={`${product ? 'shrink-0' : 'flex-1'} min-h-[44px] h-11 px-3.5 rounded-xl bg-white/15 hover:bg-white/25 backdrop-blur-md border border-white/20 text-white font-extrabold text-xs sm:text-sm whitespace-nowrap flex items-center justify-center gap-1.5 cursor-pointer transition-colors`}
            >
              <Pencil className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>تعديل</span>
            </button>

            <button
              type="button"
              data-testid={`merchant-reel-delete-btn-${reel.id}`}
              onClick={(e) => {
                e.stopPropagation();
                setConfirmingDelete(true);
              }}
              aria-label="حذف الريلز"
              className="min-w-[44px] min-h-[44px] w-11 h-11 rounded-xl bg-red-600/85 hover:bg-red-600 backdrop-blur-md border border-red-400/30 text-white flex items-center justify-center cursor-pointer transition-colors shrink-0"
            >
              <Trash2 className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        )}
      </div>

      {/* Ultra-Thin Playback Progress Bar */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 h-[3px] bg-white/20 overflow-hidden">
        <div
          className="h-full bg-gradient-to-r from-[#F5D076] to-[#3A84E3] transition-[width] duration-150"
          style={{ width: `${progressPct}%` }}
        />
      </div>
    </div>
  );
}

interface MerchantReelPreviewModalProps {
  items: HydratedProductReel[];
  initialReelId: string;
  state: AppState;
  isOverlayActive: boolean;
  onActiveReelChange: (reelId: string) => void;
  onClose: () => void;
  onViewProduct: (product: Product) => void;
  onShareReel: (
    item: HydratedProductReel,
    context: { videoElement: HTMLVideoElement | null; resolvedVideoUrl: string | null }
  ) => void;
  onOpenEdit: (item: HydratedProductReel) => void;
  onDeleteReel: (reelId: string) => void;
}

function MerchantReelPreviewModal({
  items,
  initialReelId,
  state,
  isOverlayActive,
  onActiveReelChange,
  onClose,
  onViewProduct,
  onShareReel,
  onOpenEdit,
  onDeleteReel,
}: MerchantReelPreviewModalProps) {
  const initialIndex = Math.max(
    0,
    items.findIndex((entry) => entry.reel.id === initialReelId)
  );
  const [activeIndex, setActiveIndex] = useState(initialIndex);
  const [isMuted, setIsMuted] = useState(true);
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const ratiosRef = useRef<Map<number, number>>(new Map());
  const hasScrolledInitialRef = useRef(false);

  const handleForceMute = useCallback(() => {
    setIsMuted(true);
  }, []);

  // Clamp activeIndex if items list shrinks (e.g. after deleting a reel)
  useEffect(() => {
    if (items.length > 0 && activeIndex >= items.length) {
      setActiveIndex(items.length - 1);
    }
  }, [activeIndex, items.length]);

  // Notify parent when active slide changes
  useEffect(() => {
    const activeItem = items[activeIndex];
    if (activeItem) {
      onActiveReelChange(activeItem.reel.id);
    }
  }, [activeIndex, items, onActiveReelChange]);

  // Lock background page scroll while fullscreen vertical preview is open
  useEffect(() => {
    modalScrollLock.lock();
    return () => {
      modalScrollLock.unlock();
    };
  }, []);

  // Jump immediately to the clicked grid card's slide on mount
  useEffect(() => {
    if (hasScrolledInitialRef.current) return;
    const container = scrollerRef.current;
    if (!container) return;
    hasScrolledInitialRef.current = true;
    const targetSlide = container.querySelector<HTMLElement>(
      `[data-reel-slide-index="${initialIndex}"]`
    );
    if (targetSlide) {
      targetSlide.scrollIntoView({ behavior: 'auto', block: 'start' });
    }
  }, [initialIndex]);

  // Vertical Snap Scroll active slide detection via IntersectionObserver + scroll fallback
  useEffect(() => {
    const container = scrollerRef.current;
    if (!container || items.length === 0) return;

    const handleScrollSync = () => {
      const slideHeight = container.clientHeight;
      if (slideHeight <= 0) return;
      const estimated = Math.round(container.scrollTop / slideHeight);
      const clamped = Math.max(0, Math.min(items.length - 1, estimated));
      setActiveIndex((prev) => (prev === clamped ? prev : clamped));
    };

    if (typeof IntersectionObserver === 'undefined') {
      container.addEventListener('scroll', handleScrollSync, { passive: true });
      return () => container.removeEventListener('scroll', handleScrollSync);
    }

    ratiosRef.current.clear();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const idxAttr = (entry.target as HTMLElement).dataset.reelSlideIndex;
          if (idxAttr === undefined) continue;
          const idx = Number(idxAttr);
          if (Number.isFinite(idx)) {
            ratiosRef.current.set(idx, entry.intersectionRatio);
          }
        }
        setActiveIndex((prev) =>
          resolveMostVisibleReelIndex(ratiosRef.current, prev, 0.55)
        );
      },
      {
        root: container,
        threshold: [0.15, 0.4, 0.55, 0.75, 0.9],
      }
    );

    const slideNodes = container.querySelectorAll<HTMLElement>('[data-reel-slide-index]');
    slideNodes.forEach((node) => observer.observe(node));
    container.addEventListener('scroll', handleScrollSync, { passive: true });

    return () => {
      observer.disconnect();
      container.removeEventListener('scroll', handleScrollSync);
    };
  }, [items.length]);

  const scrollToSlideIndex = useCallback(
    (nextIndex: number) => {
      const container = scrollerRef.current;
      if (!container || items.length === 0) return;
      const clamped = Math.max(0, Math.min(items.length - 1, nextIndex));
      const target = container.querySelector<HTMLElement>(
        `[data-reel-slide-index="${clamped}"]`
      );
      if (target) {
        target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
      setActiveIndex(clamped);
    },
    [items.length]
  );

  // Close on Escape; ArrowDown/ArrowUp smoothly navigate vertical snap stack
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (isOverlayActive) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (items.length > 1 && e.key === 'ArrowDown') {
        e.preventDefault();
        scrollToSlideIndex(activeIndex + 1);
      } else if (items.length > 1 && e.key === 'ArrowUp') {
        e.preventDefault();
        scrollToSlideIndex(activeIndex - 1);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeIndex, isOverlayActive, items.length, onClose, scrollToSlideIndex]);

  if (items.length === 0) {
    return null;
  }

  const activeItem = items[activeIndex] ?? items[0];
  const activeTitle = activeItem.product?.name || activeItem.merchant.storeName;

  const modalNode = (
    <div
      data-testid="merchant-reel-preview-modal"
      role="dialog"
      aria-modal="true"
      aria-label={`معاينة ريلز ${activeTitle}`}
      className="fixed inset-0 z-[75] w-full h-[100dvh] bg-black sm:bg-black/85 sm:backdrop-blur-md flex items-center justify-center p-0 sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isOverlayActive) {
          onClose();
        }
      }}
    >
      <div className="relative w-full h-[100dvh] sm:w-[420px] sm:h-[min(88dvh,780px)] sm:rounded-3xl overflow-hidden bg-black sm:border sm:border-white/15 shadow-2xl">
        {/* Clean Floating Top Controls (Close + Mute Only — No Prev/Next Arrow Buttons) */}
        <div className="pointer-events-none absolute top-0 inset-x-0 z-30 px-3.5 pt-[max(0.875rem,env(safe-area-inset-top))] flex items-center justify-between gap-2">
          <button
            type="button"
            data-testid="merchant-reel-preview-close"
            onClick={(e) => {
              e.stopPropagation();
              onClose();
            }}
            aria-label="إغلاق معاينة الريلز"
            className="pointer-events-auto min-w-[44px] min-h-[44px] w-11 h-11 rounded-full bg-black/50 hover:bg-black/75 backdrop-blur-md border border-white/20 text-white flex items-center justify-center cursor-pointer transition-colors"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>

          <button
            type="button"
            data-testid="merchant-reel-preview-mute"
            onClick={(e) => {
              e.stopPropagation();
              setIsMuted((prev) => !prev);
            }}
            aria-label={isMuted ? 'تشغيل الصوت' : 'كتم الصوت'}
            className="pointer-events-auto min-w-[44px] min-h-[44px] w-11 h-11 rounded-full bg-black/50 hover:bg-black/75 backdrop-blur-md border border-white/20 text-white flex items-center justify-center cursor-pointer transition-colors"
          >
            {isMuted ? (
              <VolumeX className="w-5 h-5" aria-hidden="true" />
            ) : (
              <Volume2 className="w-5 h-5 text-[#F5D076]" aria-hidden="true" />
            )}
          </button>
        </div>

        {/* Instagram/TikTok Vertical Snap Scroll Feed */}
        <div
          ref={scrollerRef}
          data-testid="merchant-reel-preview-scroller"
          className="w-full h-full overflow-y-scroll snap-y snap-mandatory no-scrollbar overscroll-y-contain bg-black"
        >
          {items.map((item, idx) => {
            const likeStats = getReelLikeStats(state.reelLikes, item.reel.id, '');
            const preloadMode = getReelPreloadStrategy(idx, activeIndex);
            return (
              <MerchantReelSlide
                key={item.reel.id}
                item={item}
                index={idx}
                isActive={idx === activeIndex}
                isOverlayActive={isOverlayActive}
                preloadMode={preloadMode}
                isMuted={isMuted}
                likeCount={likeStats.count}
                onForceMute={handleForceMute}
                onViewProduct={onViewProduct}
                onShareReel={onShareReel}
                onOpenEdit={onOpenEdit}
                onDeleteReel={onDeleteReel}
              />
            );
          })}
        </div>
      </div>
    </div>
  );

  if (typeof document === 'undefined') {
    return modalNode;
  }

  return createPortal(modalNode, document.body);
}

interface EditMerchantReelModalProps {
  item: HydratedProductReel;
  merchantProducts: Product[];
  onClose: () => void;
  onSave: (payload: { productId: string | null; caption: string }) => {
    ok: boolean;
    error?: string;
  };
}

function EditMerchantReelModal({
  item,
  merchantProducts,
  onClose,
  onSave,
}: EditMerchantReelModalProps) {
  const [selectedProductId, setSelectedProductId] = useState(item.reel.productId ?? '');
  const [caption, setCaption] = useState(item.reel.caption);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    modalScrollLock.lock();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      modalScrollLock.unlock();
    };
  }, [onClose]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    const res = onSave({
      productId: selectedProductId || null,
      caption,
    });
    if (!res.ok) {
      setErrorMsg(res.error ?? 'تعذر حفظ التعديلات');
      return;
    }
    onClose();
  };

  const modalNode = (
    <div
      data-testid="merchant-edit-reel-modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="merchant-edit-reel-title"
      className="fixed inset-0 z-[90] w-full h-[100dvh] bg-black/75 sm:backdrop-blur-sm flex items-stretch sm:items-center justify-center p-0 sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-white dark:bg-[#11192C] rounded-none sm:rounded-3xl sm:max-w-md w-full h-[100dvh] sm:h-auto sm:max-h-[90vh] overflow-hidden shadow-2xl border-0 sm:border sm:border-slate-200 sm:dark:border-slate-800 flex flex-col">
        <div className="sticky top-0 z-20 shrink-0 px-4 sm:px-5 py-4 border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#11192C]/95 backdrop-blur-md flex items-center justify-between gap-3">
          <h2
            id="merchant-edit-reel-title"
            className="text-base font-extrabold text-slate-900 dark:text-white flex items-center gap-2"
          >
            <Pencil className="w-4 h-4 text-[#1D63D8] dark:text-[#60A5FA]" aria-hidden="true" />
            <span>تعديل الريلز</span>
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق نافذة تعديل الريلز"
            className="min-w-[40px] min-h-[40px] w-10 h-10 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 flex items-center justify-center cursor-pointer transition-colors"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 min-h-0 flex flex-col">
          <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 sm:p-5 space-y-4">
            <div className="space-y-1.5">
              <label
                htmlFor="edit-reel-product"
                className="block text-xs font-extrabold text-slate-800 dark:text-slate-100"
              >
                اختيار المنتج المرتبط بالريلز (اختياري)
              </label>
              <select
                id="edit-reel-product"
                data-testid="edit-reel-product-select"
                value={selectedProductId}
                onChange={(e) => setSelectedProductId(e.target.value)}
                className="w-full h-11 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-sm font-bold focus:border-[#1D63D8] dark:focus:border-[#60A5FA] focus:outline-none"
              >
                <option value="">بدون ربط بمنتج (ريلز عام للمتجر)</option>
                {merchantProducts.map((prod) => (
                  <option key={prod.id} value={prod.id}>
                    {prod.name} — {formatIQD(prod.price)}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="edit-reel-caption"
                className="block text-xs font-extrabold text-slate-800 dark:text-slate-100"
              >
                وصف الريلز
              </label>
              <textarea
                id="edit-reel-caption"
                data-testid="edit-reel-caption-input"
                rows={3}
                maxLength={220}
                value={caption}
                onChange={(e) => setCaption(e.target.value)}
                placeholder="اكتب وصفاً قصيراً وجذاباً للمنتج..."
                className="w-full p-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-sm leading-relaxed focus:border-[#1D63D8] dark:focus:border-[#60A5FA] focus:outline-none resize-none"
              />
              <p
                dir="ltr"
                className="text-[11px] font-mono-num text-slate-500 dark:text-slate-400 text-left"
              >
                {caption.length} / 220
              </p>
            </div>

            {errorMsg && (
              <div
                role="alert"
                className="rounded-xl border border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/50 p-3 flex items-start gap-2 text-xs font-bold text-red-700 dark:text-red-300"
              >
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{errorMsg}</span>
              </div>
            )}
          </div>

          <div className="sticky bottom-0 z-20 shrink-0 px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] sm:px-5 sm:py-4 border-t border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#11192C]/95 flex items-center gap-2">
            <button
              type="submit"
              data-testid="edit-reel-save-btn"
              className="flex-1 h-11 rounded-xl bg-gradient-to-r from-[#2B7AE4] to-[#083B9C] hover:brightness-110 text-white font-extrabold text-sm cursor-pointer shadow-xs transition-all"
            >
              حفظ التعديلات
            </button>
            <button
              type="button"
              onClick={onClose}
              className="h-11 px-4 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold text-sm cursor-pointer transition-colors"
            >
              إلغاء
            </button>
          </div>
        </form>
      </div>
    </div>
  );

  if (typeof document === 'undefined') {
    return modalNode;
  }

  return createPortal(modalNode, document.body);
}

export function MerchantReelsTab({
  state,
  merchant,
  merchantProducts,
  isProductModalOpen,
  onOpenPublishReel,
  onViewProduct,
  onUpdateReel,
  onDeleteReel,
  onNotify,
}: MerchantReelsTabProps) {
  const visibleReels = useMemo(
    () => getVisibleProductReels(state, { merchantId: merchant.id }),
    [state, merchant.id]
  );

  const totalLikes = useMemo(
    () => getMerchantReelsTotalLikes(visibleReels, state.reelLikes),
    [visibleReels, state.reelLikes]
  );

  const [previewReelId, setPreviewReelId] = useState<string | null>(null);
  const [editingReelItem, setEditingReelItem] = useState<HydratedProductReel | null>(null);
  const [confirmDeleteTileId, setConfirmDeleteTileId] = useState<string | null>(null);
  const [shareModalTarget, setShareModalTarget] = useState<{
    item: HydratedProductReel;
    payload: SharePayload;
    videoElement: HTMLVideoElement | null;
    resolvedVideoUrl: string | null;
  } | null>(null);

  const handleOpenShareReel = useCallback(
    (
      item: HydratedProductReel,
      context: { videoElement: HTMLVideoElement | null; resolvedVideoUrl: string | null }
    ) => {
      const effectiveVideoUrl = context.resolvedVideoUrl || item.reel.videoUrl;
      const payload = buildReelSharePayload({
        reelId: item.reel.id,
        product: item.product,
        merchantName: item.merchant.storeName,
        caption: item.reel.caption,
        videoUrl: effectiveVideoUrl,
        posterUrl: item.reel.posterUrl || item.product?.image || item.merchant.image,
        merchantImage: item.merchant.image,
      });
      setShareModalTarget({
        item,
        payload,
        videoElement: context.videoElement,
        resolvedVideoUrl: effectiveVideoUrl,
      });
    },
    []
  );

  // Close fullscreen preview automatically if all reels are deleted
  useEffect(() => {
    if (previewReelId && visibleReels.length === 0) {
      setPreviewReelId(null);
    }
  }, [previewReelId, visibleReels.length]);

  const handleConfirmDelete = (reelId: string) => {
    onDeleteReel(reelId, merchant.id);
    setConfirmDeleteTileId((cur) => (cur === reelId ? null : cur));
    if (visibleReels.length <= 1) {
      setPreviewReelId(null);
    }
    onNotify('تم حذف الريلز من متجرك بنجاح');
  };

  return (
    <section
      aria-label="إدارة ريلز المتجر"
      data-testid="merchant-reels-tab"
      className="space-y-4"
    >
      {/* Compact Header & Primary Publish CTA */}
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white truncate">
            ريلز متجري ({visibleReels.length})
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 font-mono-num">
            إجمالي الإعجابات: {totalLikes.toLocaleString('en-US')}
          </p>
        </div>

        <button
          type="button"
          data-testid="merchant-publish-reel-btn"
          onClick={onOpenPublishReel}
          className="h-10 sm:h-11 px-3.5 sm:px-4 rounded-xl bg-gradient-to-r from-[#2B7AE4] to-[#083B9C] hover:brightness-110 text-white font-extrabold text-xs sm:text-sm inline-flex items-center justify-center gap-1.5 shadow-xs cursor-pointer whitespace-nowrap shrink-0 transition-all"
        >
          <PlusCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>نشر ريلز جديد</span>
        </button>
      </div>

      {/* Empty State OR Instagram-Style 2-Column Grid */}
      {visibleReels.length === 0 ? (
        <div
          data-testid="merchant-reels-empty-state"
          className="bg-white dark:bg-[#11192C] rounded-2xl border border-slate-200 dark:border-slate-800 p-8 sm:p-10 text-center space-y-3"
        >
          <Clapperboard className="w-11 h-11 text-slate-300 dark:text-slate-600 mx-auto" aria-hidden="true" />
          <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white">
            لم تنشر أي فيديو ريلز لمتجرك بعد
          </h3>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            انشر فيديو ريلز قصير (حتى 45 ثانية) لمنتجات متجرك ليظهر هنا في شبكة متجرك ولجميع زبائن شوملي مول.
          </p>
          <div className="pt-1">
            <button
              type="button"
              data-testid="empty-state-publish-reel-btn"
              onClick={onOpenPublishReel}
              className="h-11 px-5 rounded-xl bg-gradient-to-r from-[#2B7AE4] to-[#083B9C] hover:brightness-110 text-white font-extrabold text-xs sm:text-sm inline-flex items-center justify-center gap-2 shadow-xs cursor-pointer transition-all"
            >
              <PlusCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>نشر أول ريلز لمتجرك</span>
            </button>
          </div>
        </div>
      ) : (
        <div
          data-testid="merchant-reels-grid"
          className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4"
        >
          {visibleReels.map((item) => {
            const { reel, product } = item;
            const likeStats = getReelLikeStats(state.reelLikes, reel.id, '');
            const tileTitle = product?.name || reel.caption || merchant.storeName;
            const isConfirming = confirmDeleteTileId === reel.id;

            return (
              <article
                key={reel.id}
                data-testid={`merchant-reel-grid-card-${reel.id}`}
                className="group relative aspect-[9/14] rounded-2xl overflow-hidden bg-slate-950 border border-slate-200 dark:border-slate-800 shadow-xs"
              >
                {/* Full-Tile Preview Trigger (Real First Video Frame via #t=0.5) */}
                <button
                  type="button"
                  data-testid={`merchant-reel-grid-open-${reel.id}`}
                  onClick={() => {
                    if (!isConfirming) {
                      setPreviewReelId(reel.id);
                    }
                  }}
                  aria-label={`تشغيل ومعاينة ريلز ${tileTitle}`}
                  className="absolute inset-0 w-full h-full text-right cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#60A5FA]"
                >
                  <MerchantReelGridVideoThumb
                    reelId={reel.id}
                    videoUrl={reel.videoUrl}
                  />

                  {/* Subtle Center Play Cue */}
                  <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                    <span className="w-11 h-11 rounded-full bg-black/45 backdrop-blur-xs border border-white/25 text-white flex items-center justify-center shadow-lg transition-transform duration-200 group-hover:scale-110">
                      <Play className="w-5 h-5 fill-white translate-x-0.5" aria-hidden="true" />
                    </span>
                  </div>

                  {/* Top Subtle Gradient + Duration */}
                  <div className="pointer-events-none absolute inset-x-0 top-0 h-16 bg-gradient-to-b from-black/60 to-transparent" />
                  <span
                    dir="ltr"
                    className="pointer-events-none absolute top-2.5 right-2.5 text-[11px] font-bold font-mono-num text-white/95 drop-shadow"
                  >
                    {formatReelDuration(reel.durationSeconds)}
                  </span>

                  {/* Bottom Scrim + Title & Price/Store Badge */}
                  <div className="pointer-events-none absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-black/90 via-black/50 to-transparent" />
                  <div className="pointer-events-none absolute inset-x-2.5 bottom-2.5 space-y-1">
                    <h3 className="text-xs sm:text-sm font-extrabold text-white line-clamp-1 drop-shadow">
                      {tileTitle}
                    </h3>
                    <div className="flex items-center justify-between gap-1.5 text-[11px] sm:text-xs font-bold text-white/90">
                      <span
                        data-testid={`merchant-reel-grid-likes-${reel.id}`}
                        className="inline-flex items-center gap-1 font-mono-num"
                      >
                        <Heart className="w-3.5 h-3.5 text-rose-400" aria-hidden="true" />
                        <span>{likeStats.count.toLocaleString('en-US')}</span>
                      </span>
                      {product ? (
                        <span className="font-mono-num text-[#F5D076] truncate">
                          {formatIQD(product.price)}
                        </span>
                      ) : (
                        <span className="text-[#60A5FA] truncate">
                          ريلز عام للمتجر
                        </span>
                      )}
                    </div>
                  </div>
                </button>

                {/* Quick Delete Button (Top-Left in RTL) */}
                {!isConfirming && (
                  <button
                    type="button"
                    data-testid={`merchant-reel-grid-delete-${reel.id}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      setConfirmDeleteTileId(reel.id);
                    }}
                    aria-label={`حذف ريلز ${tileTitle}`}
                    title="حذف الريلز"
                    className="absolute top-2 left-2 z-10 w-9 h-9 rounded-full bg-black/55 hover:bg-red-600 backdrop-blur-md border border-white/20 text-white flex items-center justify-center cursor-pointer transition-colors"
                  >
                    <Trash2 className="w-4 h-4" aria-hidden="true" />
                  </button>
                )}

                {/* Inline Tile Delete Confirmation Overlay */}
                {isConfirming && (
                  <div
                    data-testid={`merchant-reel-grid-confirm-${reel.id}`}
                    className="absolute inset-0 z-20 bg-slate-950/90 backdrop-blur-xs p-3 flex flex-col items-center justify-center text-center gap-2.5"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <Trash2 className="w-6 h-6 text-red-400" aria-hidden="true" />
                    <p className="text-xs font-extrabold text-white leading-snug">
                      حذف هذا الريلز نهائياً؟
                    </p>
                    <div className="w-full flex flex-col gap-1.5">
                      <button
                        type="button"
                        data-testid={`merchant-reel-grid-confirm-yes-${reel.id}`}
                        onClick={() => handleConfirmDelete(reel.id)}
                        className="w-full h-9 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-extrabold cursor-pointer transition-colors"
                      >
                        تأكيد الحذف
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteTileId(null)}
                        className="w-full h-9 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-bold cursor-pointer transition-colors"
                      >
                        إلغاء
                      </button>
                    </div>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {/* Fullscreen Vertical Snap-Scroll Reel Preview Modal */}
      {previewReelId && visibleReels.length > 0 && (
        <MerchantReelPreviewModal
          items={visibleReels}
          initialReelId={previewReelId}
          state={state}
          isOverlayActive={
            isProductModalOpen || Boolean(editingReelItem) || Boolean(shareModalTarget)
          }
          onActiveReelChange={(id) => setPreviewReelId(id)}
          onClose={() => setPreviewReelId(null)}
          onViewProduct={onViewProduct}
          onShareReel={handleOpenShareReel}
          onOpenEdit={(item) => setEditingReelItem(item)}
          onDeleteReel={handleConfirmDelete}
        />
      )}

      {/* Watermarked Reel Share Modal */}
      {shareModalTarget && (
        <ReelShareWatermarkModal
          reelId={shareModalTarget.item.reel.id}
          storeName={shareModalTarget.item.merchant.storeName}
          productName={shareModalTarget.item.product?.name ?? null}
          videoUrl={shareModalTarget.resolvedVideoUrl}
          posterUrl={
            shareModalTarget.item.reel.posterUrl ||
            shareModalTarget.item.product?.image ||
            shareModalTarget.item.merchant.image
          }
          videoElement={shareModalTarget.videoElement}
          durationHintSec={shareModalTarget.item.reel.durationSeconds}
          payload={shareModalTarget.payload}
          onClose={() => setShareModalTarget(null)}
          onShareComplete={(result) => {
            if (result.outcome === 'shared') {
              onNotify('تمت مشاركة الريلز بالعلامة المائية بنجاح');
            } else if ((result.outcome === 'downloaded' || result.outcome === 'copied') && result.message) {
              onNotify(result.message);
            }
          }}
        />
      )}

      {/* Edit Reel Caption / Linked Product Modal */}
      {editingReelItem && (
        <EditMerchantReelModal
          item={editingReelItem}
          merchantProducts={merchantProducts}
          onClose={() => setEditingReelItem(null)}
          onSave={({ productId, caption }) => {
            const res = onUpdateReel({
              reelId: editingReelItem.reel.id,
              merchantId: merchant.id,
              productId,
              caption,
            });
            if (res.ok) {
              onNotify('تم تحديث بيانات الريلز بنجاح');
            }
            return res;
          }}
        />
      )}
    </section>
  );
}
