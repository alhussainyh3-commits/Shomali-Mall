import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BadgeCheck,
  Check,
  ChevronDown,
  ChevronUp,
  Clapperboard,
  Eye,
  Heart,
  Loader2,
  Pause,
  Play,
  PlusCircle,
  Share2,
  ShoppingBag,
  Store,
  Trash2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { AppState, Merchant, Product } from '../types/marketplace';
import { formatIQD, isMerchantAcceptingOrders } from '../utils/marketplace';
import {
  getReelLikeStats,
  getReelPreloadStrategy,
  getVisibleProductReels,
  resolveMostVisibleReelIndex,
  shouldTriggerDoubleTapLike,
  type HydratedProductReel,
  type ReelPreloadMode,
} from '../utils/reels';
import { resolveReelVideoUrl } from '../utils/reelsStorage';
import {
  buildReelSharePayload,
  captureVideoFirstFrameFile,
  getReelFirstFrameFile,
  prefetchShareImage,
  registerReelFirstFrameFile,
  type ShareExecutionResult,
  type SharePayload,
} from '../utils/shareLinks';
import { ResilientImage } from './ResilientImage';
import { PublishReelModal } from './PublishReelModal';
import { ReelShareWatermarkModal } from './ReelShareWatermarkModal';
import { ShareFeedbackToast } from './ShareFeedbackToast';

const DOUBLE_TAP_WINDOW_MS = 260;

interface ReelsViewProps {
  state: AppState;
  currentUserId: string;
  authenticatedMerchant: Merchant | null;
  /** When set (e.g. inside Merchant Portal or Store Page), restricts the Reels tab strictly to reels published by this merchant */
  filterMerchantId?: string;
  /** When true (Customer Reels tab), renders full-screen 100dvh Instagram-style snap viewport on mobile */
  immersiveFullScreen?: boolean;
  /** Hides the top embedded portal header card (e.g. inside StoreProfileView) */
  hideHeader?: boolean;
  /** Controls whether merchant publish CTA buttons are rendered */
  showPublishActions?: boolean;
  /** Optional custom title displayed on each reel slide header */
  slideHeaderTitle?: string;
  /** Optional custom empty-state heading */
  emptyTitle?: string;
  /** Optional custom empty-state description */
  emptyDescription?: string;
  /** Optional deep-link reel ID to jump directly to on mount/update */
  initialReelId?: string | null;
  onInitialReelHandled?: () => void;
  onToggleLike: (reelId: string, userId: string) => void;
  onViewProduct: (product: Product) => void;
  onOrderProductNow: (product: Product) => void;
  onOpenStore?: (merchantId: string) => void;
  onPublishReel?: (payload: {
    id: string;
    merchantId: string;
    productId: string | null;
    videoUrl: string;
    posterUrl?: string;
    caption: string;
    durationSeconds: number;
  }) => Promise<{ ok: boolean; error?: string }> | { ok: boolean; error?: string };
  onDeleteReel?: (reelId: string, merchantId: string) => void;
}

interface HeartBurst {
  id: number;
  xPct: number;
  yPct: number;
}

interface ReelSlideCardProps {
  item: HydratedProductReel;
  index: number;
  isActive: boolean;
  isTabHidden: boolean;
  preloadMode: ReelPreloadMode;
  isMuted: boolean;
  immersiveFullScreen: boolean;
  headerTitle: string;
  likeCount: number;
  likedByCurrentUser: boolean;
  isSharing: boolean;
  isJustShared: boolean;
  canDelete: boolean;
  onForceMute: () => void;
  onToggleMute: () => void;
  onToggleLike: () => void;
  onShare: (context: {
    videoElement: HTMLVideoElement | null;
    resolvedVideoUrl: string | null;
  }) => void;
  onViewProduct?: () => void;
  onOrderNow?: () => void;
  onOpenStore?: () => void;
  onDelete?: () => void;
}

function ReelSlideCard({
  item,
  index,
  isActive,
  isTabHidden,
  preloadMode,
  isMuted,
  immersiveFullScreen,
  headerTitle,
  likeCount,
  likedByCurrentUser,
  isSharing,
  isJustShared,
  canDelete,
  onForceMute,
  onToggleMute,
  onToggleLike,
  onShare,
  onViewProduct,
  onOrderNow,
  onOpenStore,
  onDelete,
}: ReelSlideCardProps) {
  const { reel, merchant, product } = item;
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const singleTapTimerRef = useRef<number | null>(null);
  const lastTapTimeRef = useRef<number>(0);
  const resumeFlashTimerRef = useRef<number | null>(null);

  const [resolvedSrc, setResolvedSrc] = useState<string | null>(() =>
    reel.videoUrl.startsWith('idb://') ? null : reel.videoUrl
  );
  const [isPaused, setIsPaused] = useState(false);
  const [showResumeFlash, setShowResumeFlash] = useState(false);
  const [isFirstFrameReady, setIsFirstFrameReady] = useState(false);
  const [hasVideoError, setHasVideoError] = useState(false);
  const [progressPct, setProgressPct] = useState(0);
  const [heartBursts, setHeartBursts] = useState<HeartBurst[]>([]);

  const availability = isMerchantAcceptingOrders(merchant);
  const posterSrc = reel.posterUrl || product?.image || merchant.image;
  const mediaAlt = product?.name || reel.caption || merchant.storeName;

  // Resolve IndexedDB or direct video URL
  useEffect(() => {
    let active = true;
    setIsFirstFrameReady(false);
    setHasVideoError(false);
    resolveReelVideoUrl(reel.videoUrl).then((url) => {
      if (active) setResolvedSrc(url);
    });
    return () => {
      active = false;
    };
  }, [reel.videoUrl]);

  // Lightweight poster cover pre-cache only (avoid hoarding full video Blobs in mobile RAM while swiping)
  useEffect(() => {
    if (!isActive || isTabHidden || !posterSrc) return;
    void prefetchShareImage(posterSrc, 'shomali-reel-preview', {
      watermark: {
        kind: 'reel',
        storeName: merchant.storeName,
        showPlayIcon: true,
      },
    });
  }, [isActive, isTabHidden, posterSrc, merchant.storeName]);

  // Capture HD first rendered video frame with Shomali Mall logo + ▶ play icon + store name watermark
  useEffect(() => {
    if (!isActive || !isFirstFrameReady || hasVideoError || !resolvedSrc) return;
    if (getReelFirstFrameFile(resolvedSrc)) return;
    const videoEl = videoRef.current;
    if (!videoEl) return;

    let cancelled = false;
    void captureVideoFirstFrameFile(videoEl, 'shomali-reel-cover.jpg', {
      kind: 'reel',
      storeName: merchant.storeName,
      showPlayIcon: true,
    }).then((frameFile) => {
      if (!cancelled && frameFile) {
        registerReelFirstFrameFile(resolvedSrc, frameFile, { watermarked: true });
      }
    });
    return () => {
      cancelled = true;
    };
  }, [isActive, isFirstFrameReady, hasVideoError, resolvedSrc, merchant.storeName]);

  // Clean up timers on unmount
  useEffect(() => {
    return () => {
      if (singleTapTimerRef.current !== null) {
        window.clearTimeout(singleTapTimerRef.current);
      }
      if (resumeFlashTimerRef.current !== null) {
        window.clearTimeout(resumeFlashTimerRef.current);
      }
    };
  }, []);

  // Reset manual pause when leaving viewport so returning auto-plays seamlessly
  useEffect(() => {
    if (!isActive) {
      setIsPaused(false);
      setShowResumeFlash(false);
    }
  }, [isActive]);

  // Smart Auto-Play / Immediate Pause tied strictly to IntersectionObserver active state
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !resolvedSrc) return;

    video.muted = isMuted;

    if (video.readyState >= 2) {
      setIsFirstFrameReady(true);
    }

    if (isActive && !isPaused && !isTabHidden) {
      const playPromise = video.play();
      if (playPromise && typeof playPromise.catch === 'function') {
        playPromise.catch(() => {
          // If browser blocks unmuted autoplay, gracefully fall back to muted autoplay
          if (!video.muted) {
            video.muted = true;
            onForceMute();
            const retry = video.play();
            if (retry && typeof retry.catch === 'function') {
              retry.catch(() => {});
            }
          }
        });
      }
    } else {
      video.pause();
    }
  }, [isActive, isPaused, isTabHidden, isMuted, resolvedSrc, onForceMute]);

  const togglePlayPause = useCallback(() => {
    const video = videoRef.current;
    if (!video) {
      setIsPaused((prev) => !prev);
      return;
    }

    if (video.paused || isPaused) {
      setIsPaused(false);
      setShowResumeFlash(true);
      if (resumeFlashTimerRef.current !== null) {
        window.clearTimeout(resumeFlashTimerRef.current);
      }
      resumeFlashTimerRef.current = window.setTimeout(() => {
        setShowResumeFlash(false);
      }, 420);

      const p = video.play();
      if (p && typeof p.catch === 'function') {
        p.catch(() => {});
      }
    } else {
      video.pause();
      setIsPaused(true);
      setShowResumeFlash(false);
    }
  }, [isPaused]);

  const spawnHeartBurst = useCallback((clientX?: number, clientY?: number, rect?: DOMRect) => {
    let xPct = 50;
    let yPct = 46;
    if (rect && typeof clientX === 'number' && typeof clientY === 'number' && rect.width > 0 && rect.height > 0) {
      xPct = Math.min(82, Math.max(18, ((clientX - rect.left) / rect.width) * 100));
      yPct = Math.min(72, Math.max(20, ((clientY - rect.top) / rect.height) * 100));
    }
    const burstId = Date.now() + Math.floor(Math.random() * 1000);
    setHeartBursts((prev) => [...prev.slice(-3), { id: burstId, xPct, yPct }]);
    window.setTimeout(() => {
      setHeartBursts((prev) => prev.filter((b) => b.id !== burstId));
    }, 900);
  }, []);

  // Unified Instagram tap handler: single tap pauses/resumes; double tap likes with heart animation
  const handleStageTap = (e: React.MouseEvent<HTMLDivElement>) => {
    const now = Date.now();
    const elapsed = now - lastTapTimeRef.current;
    const rect = e.currentTarget.getBoundingClientRect();

    if (elapsed > 0 && elapsed <= DOUBLE_TAP_WINDOW_MS) {
      // Double Tap -> cancel pending single-tap pause, pop heart, and like if not already liked
      lastTapTimeRef.current = 0;
      if (singleTapTimerRef.current !== null) {
        window.clearTimeout(singleTapTimerRef.current);
        singleTapTimerRef.current = null;
      }
      spawnHeartBurst(e.clientX, e.clientY, rect);
      if (shouldTriggerDoubleTapLike(likedByCurrentUser)) {
        onToggleLike();
      }
      return;
    }

    lastTapTimeRef.current = now;
    if (singleTapTimerRef.current !== null) {
      window.clearTimeout(singleTapTimerRef.current);
    }
    singleTapTimerRef.current = window.setTimeout(() => {
      singleTapTimerRef.current = null;
      togglePlayPause();
    }, DOUBLE_TAP_WINDOW_MS);
  };

  const slideHeightClass = immersiveFullScreen
    ? 'h-[100dvh] md:h-full'
    : 'h-full';

  const bottomContentOffsetClass = immersiveFullScreen
    ? 'bottom-[74px] md:bottom-4'
    : 'bottom-4';

  const sideRailOffsetClass = immersiveFullScreen
    ? 'bottom-[156px] md:bottom-[92px]'
    : 'bottom-[92px]';

  return (
    <article
      data-testid={`reel-card-${reel.id}`}
      data-reel-index={index}
      data-reel-active={isActive ? 'true' : 'false'}
      data-reel-paused={isPaused ? 'true' : 'false'}
      className={`snap-start snap-always shrink-0 relative w-full ${slideHeightClass} overflow-hidden bg-black select-none`}
    >
      {/* Interactive Tap Stage (Video + Smooth Poster Layer + Loader + Heart Bursts) */}
      <div
        data-testid={`reel-stage-${reel.id}`}
        onClick={handleStageTap}
        className="absolute inset-0 cursor-pointer bg-black"
      >
        {/* Crisp Poster Layer (disappears smoothly once the first video frame paints) */}
        <div
          aria-hidden={isFirstFrameReady}
          className={`absolute inset-0 z-[1] transition-opacity duration-200 pointer-events-none ${
            isFirstFrameReady && !hasVideoError ? 'opacity-0' : 'opacity-100'
          }`}
        >
          <ResilientImage
            src={posterSrc}
            alt={mediaAlt}
            loading={preloadMode === 'auto' ? 'eager' : 'lazy'}
            className="w-full h-full object-cover"
          />
        </div>

        {/* HTML5 Video Element with Smart Preloading */}
        {resolvedSrc && !hasVideoError && (
          <video
            ref={videoRef}
            data-testid={`reel-video-${reel.id}`}
            data-preload-mode={preloadMode}
            src={resolvedSrc}
            poster={posterSrc}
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

        {/* Lightweight First-Frame Loading Spinner (auto-hides immediately on first frame) */}
        {isActive && !isFirstFrameReady && !hasVideoError && (
          <div
            data-testid={`reel-loading-${reel.id}`}
            aria-label="جاري تحميل الفيديو"
            className="pointer-events-none absolute inset-0 z-[4] flex items-center justify-center bg-black/25"
          >
            <div className="w-12 h-12 rounded-full bg-black/60 backdrop-blur-md border border-white/20 flex items-center justify-center">
              <Loader2 className="w-6 h-6 text-white animate-spin" aria-hidden="true" />
            </div>
          </div>
        )}

        {/* Center Pause Indicator (when manually paused) or Brief Resume Flash */}
        {(isPaused || showResumeFlash) && (
          <div
            data-testid={`reel-pause-cue-${reel.id}`}
            className="pointer-events-none absolute inset-0 z-[12] flex items-center justify-center"
          >
            <div className="w-16 h-16 rounded-full bg-black/55 backdrop-blur-md border border-white/30 text-white flex items-center justify-center shadow-2xl">
              {isPaused ? (
                <Play className="w-8 h-8 fill-white translate-x-0.5" aria-hidden="true" />
              ) : (
                <Pause className="w-7 h-7" aria-hidden="true" />
              )}
            </div>
          </div>
        )}

        {/* Floating Double-Tap Heart Bursts */}
        {heartBursts.map((burst) => (
          <div
            key={burst.id}
            data-testid={`reel-double-tap-heart-${reel.id}`}
            style={{ left: `${burst.xPct}%`, top: `${burst.yPct}%` }}
            className="pointer-events-none absolute z-[15] animate-reel-heart-pop"
          >
            <Heart
              className="w-24 h-24 fill-rose-500 text-rose-500 drop-shadow-[0_8px_24px_rgba(244,63,94,0.65)]"
              aria-hidden="true"
            />
          </div>
        ))}
      </div>

      {/* Subtle Top Gradient Scrim + Clean Header Title */}
      <div className="pointer-events-none absolute inset-x-0 top-0 h-24 bg-gradient-to-b from-black/65 via-black/20 to-transparent z-[5]" />
      <div className="pointer-events-none absolute top-4 inset-x-4 z-10 flex items-center justify-between gap-2">
        <span className="text-sm font-extrabold text-white/95 drop-shadow">
          {headerTitle}
        </span>
      </div>

      {/* Left-Side Vertical Interaction Rail (RTL end edge, never overlaps bottom product details) */}
      <div
        className={`absolute left-3 ${sideRailOffsetClass} z-20 flex flex-col items-center gap-3.5`}
      >
        {/* Like Button + Count */}
        <div className="flex flex-col items-center gap-1">
          <button
            type="button"
            data-testid={`reel-like-btn-${reel.id}`}
            aria-pressed={likedByCurrentUser}
            aria-label={likedByCurrentUser ? 'إلغاء الإعجاب بالريلز' : 'إعجاب بالريلز'}
            onClick={(e) => {
              e.stopPropagation();
              onToggleLike();
            }}
            className={`w-12 h-12 rounded-full backdrop-blur-md border flex items-center justify-center cursor-pointer transition-transform active:scale-90 ${
              likedByCurrentUser
                ? 'bg-rose-500/25 border-rose-400/80 text-rose-500'
                : 'bg-black/45 hover:bg-black/65 border-white/20 text-white'
            }`}
          >
            <Heart
              className={`w-6 h-6 transition-transform ${
                likedByCurrentUser ? 'fill-rose-500 text-rose-500 scale-110' : 'text-white'
              }`}
              aria-hidden="true"
            />
          </button>
          <span
            data-testid={`reel-like-count-${reel.id}`}
            className="text-xs font-extrabold font-mono-num text-white drop-shadow"
          >
            {likeCount.toLocaleString('en-US')}
          </span>
        </div>

        {/* Circular Share Button directly below Like */}
        <div className="flex flex-col items-center gap-1">
          <button
            type="button"
            data-testid={`reel-share-btn-${reel.id}`}
            disabled={isSharing}
            aria-busy={isSharing}
            aria-label={product ? `مشاركة فيديو ${product.name}` : `مشاركة ريلز ${merchant.storeName}`}
            onClick={(e) => {
              e.stopPropagation();
              onShare({
                videoElement: videoRef.current,
                resolvedVideoUrl: resolvedSrc,
              });
            }}
            className={`w-11 h-11 rounded-full backdrop-blur-md border flex items-center justify-center transition-all active:scale-90 ${
              isSharing
                ? 'bg-[#1D63D8]/60 border-[#60A5FA]/80 text-white cursor-wait'
                : isJustShared
                  ? 'bg-emerald-500/30 border-emerald-400/80 text-emerald-300 cursor-pointer'
                  : 'bg-black/45 hover:bg-black/65 border-white/20 text-white cursor-pointer'
            }`}
          >
            {isSharing ? (
              <Loader2 className="w-5 h-5 animate-spin" aria-hidden="true" />
            ) : isJustShared ? (
              <Check className="w-5 h-5" aria-hidden="true" />
            ) : (
              <Share2 className="w-5 h-5" aria-hidden="true" />
            )}
          </button>
          <span className="text-[11px] font-bold text-white drop-shadow-[0_1px_4px_rgba(0,0,0,0.95)]">
            {isSharing ? 'تجهيز...' : isJustShared ? 'تم' : 'مشاركة'}
          </span>
        </div>

        {/* Clear Mute / Unmute Audio Toggle */}
        <div className="flex flex-col items-center gap-1">
          <button
            type="button"
            data-testid={`reel-mute-btn-${reel.id}`}
            aria-pressed={!isMuted}
            aria-label={isMuted ? 'تشغيل الصوت' : 'كتم الصوت'}
            onClick={(e) => {
              e.stopPropagation();
              onToggleMute();
            }}
            className="w-12 h-12 rounded-full bg-black/45 hover:bg-black/65 backdrop-blur-md border border-white/20 text-white flex items-center justify-center cursor-pointer transition-colors"
          >
            {isMuted ? (
              <VolumeX className="w-5 h-5" aria-hidden="true" />
            ) : (
              <Volume2 className="w-5 h-5 text-[#F5D076]" aria-hidden="true" />
            )}
          </button>
          <span className="text-[11px] font-bold text-white/90 drop-shadow">
            {isMuted ? 'مكتوم' : 'صوت'}
          </span>
        </div>

        {/* Store Shortcut */}
        {onOpenStore && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onOpenStore();
            }}
            aria-label={`زيارة متجر ${merchant.storeName}`}
            className="w-11 h-11 rounded-full bg-black/45 hover:bg-black/65 backdrop-blur-md border border-white/20 text-[#F5D076] flex items-center justify-center cursor-pointer transition-colors"
          >
            <Store className="w-5 h-5" aria-hidden="true" />
          </button>
        )}

        {/* Merchant Owner Delete */}
        {canDelete && onDelete && (
          <button
            type="button"
            data-testid={`reel-delete-btn-${reel.id}`}
            onClick={(e) => {
              e.stopPropagation();
              onDelete();
            }}
            aria-label="حذف الريلز"
            className="w-11 h-11 rounded-full bg-red-600/80 hover:bg-red-600 backdrop-blur-md border border-white/20 text-white flex items-center justify-center cursor-pointer transition-colors"
          >
            <Trash2 className="w-4 h-4" aria-hidden="true" />
          </button>
        )}
      </div>

      {/* Bottom Gradient Scrim + Clean Uncluttered Product Details & Action Buttons */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-72 bg-gradient-to-t from-black/90 via-black/55 to-transparent z-[5]" />

      <div
        className={`absolute inset-x-4 ${bottomContentOffsetClass} z-10 space-y-2.5`}
      >
        {/* Store + Product Info (padded on left in RTL so it never collides with side rail) */}
        <div className="pl-16 space-y-1.5 text-right">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onOpenStore?.();
            }}
            disabled={!onOpenStore}
            className="inline-flex items-center gap-2 max-w-full cursor-pointer group"
          >
            <ResilientImage
              src={merchant.image}
              alt={merchant.storeName}
              className="w-9 h-9 rounded-full object-cover ring-2 ring-white/80 shrink-0"
            />
            <div className="min-w-0 text-right">
              <div className="flex items-center gap-1 min-w-0">
                <span className="shomali-body font-extrabold text-white group-hover:underline truncate drop-shadow">
                  {merchant.storeName}
                </span>
                <BadgeCheck className="w-4 h-4 text-[#60A5FA] shrink-0" aria-hidden="true" />
              </div>
              <span
                className={`block text-xs font-bold drop-shadow ${
                  availability.open ? 'text-emerald-300' : 'text-red-300'
                }`}
              >
                {availability.open ? 'مفتوح الآن' : 'مغلق حالياً'}
              </span>
            </div>
          </button>

          {product ? (
            <>
              <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                <h3 className="shomali-card-title font-extrabold text-white line-clamp-1 drop-shadow">
                  {product.name}
                </h3>
                <span
                  data-testid={`reel-price-${reel.id}`}
                  className="shomali-price font-black text-[#F5D076] font-mono-num whitespace-nowrap drop-shadow"
                >
                  {formatIQD(product.price)}
                </span>
              </div>

              {reel.caption && (
                <p className="shomali-subtext text-white/85 line-clamp-2 drop-shadow leading-snug">
                  {reel.caption}
                </p>
              )}
            </>
          ) : (
            reel.caption && (
              <p
                data-testid={`reel-store-caption-${reel.id}`}
                className="shomali-card-title font-bold text-white/95 line-clamp-2 drop-shadow leading-snug"
              >
                {reel.caption}
              </p>
            )
          )}
        </div>

        {/* Bottom Action Buttons: Product Order/View OR General Store Visit */}
        {product ? (
          <div className="flex items-center gap-2 pt-0.5">
            <button
              type="button"
              data-testid={`reel-order-now-${reel.id}`}
              disabled={!availability.open || !onOrderNow}
              onClick={(e) => {
                e.stopPropagation();
                onOrderNow?.();
              }}
              className={`flex-1 h-11 px-3 rounded-xl font-extrabold shomali-btn whitespace-nowrap flex items-center justify-center gap-1.5 transition-all ${
                availability.open
                  ? 'bg-gradient-to-r from-[#2B7AE4] to-[#083B9C] hover:brightness-110 text-white cursor-pointer shadow-md'
                  : 'bg-slate-700/85 text-slate-300 cursor-not-allowed'
              }`}
            >
              <ShoppingBag className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{availability.open ? 'اطلب الآن' : 'المتجر مغلق'}</span>
            </button>

            <button
              type="button"
              data-testid={`reel-view-product-${reel.id}`}
              onClick={(e) => {
                e.stopPropagation();
                onViewProduct?.();
              }}
              className="h-11 px-4 rounded-xl bg-white/95 hover:bg-white text-slate-950 font-extrabold shomali-btn whitespace-nowrap flex items-center justify-center gap-1.5 cursor-pointer transition-colors shrink-0"
            >
              <Eye className="w-4 h-4 text-[#1D63D8] shrink-0" aria-hidden="true" />
              <span>عرض المنتج</span>
            </button>
          </div>
        ) : (
          onOpenStore && (
            <div className="flex items-center gap-2 pt-0.5">
              <button
                type="button"
                data-testid={`reel-visit-store-${reel.id}`}
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenStore();
                }}
                className="flex-1 h-11 px-4 rounded-xl bg-gradient-to-r from-[#2B7AE4] to-[#083B9C] hover:brightness-110 text-white font-extrabold shomali-btn whitespace-nowrap flex items-center justify-center gap-2 cursor-pointer shadow-md transition-all"
              >
                <Store className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>زيارة المتجر</span>
              </button>
            </div>
          )
        )}
      </div>

      {/* Ultra-Thin Playback Progress Bar */}
      <div
        className={`pointer-events-none absolute inset-x-0 ${
          immersiveFullScreen ? 'bottom-[62px] md:bottom-0' : 'bottom-0'
        } z-20 h-[3px] bg-white/20 overflow-hidden`}
      >
        <div
          className="h-full bg-gradient-to-r from-[#F5D076] to-[#3A84E3] transition-[width] duration-150"
          style={{ width: `${progressPct}%` }}
        />
      </div>
    </article>
  );
}

export function ReelsView({
  state,
  currentUserId,
  authenticatedMerchant,
  filterMerchantId,
  immersiveFullScreen = false,
  hideHeader = false,
  showPublishActions = true,
  slideHeaderTitle,
  emptyTitle,
  emptyDescription,
  initialReelId,
  onInitialReelHandled,
  onToggleLike,
  onViewProduct,
  onOrderProductNow,
  onOpenStore,
  onPublishReel,
  onDeleteReel,
}: ReelsViewProps) {
  const isMerchantScoped = Boolean(filterMerchantId);
  const visibleReels = useMemo(
    () =>
      getVisibleProductReels(
        state,
        filterMerchantId ? { merchantId: filterMerchantId } : undefined
      ),
    [state, filterMerchantId]
  );
  const [activeIndex, setActiveIndex] = useState(0);
  const [isMuted, setIsMuted] = useState(true);
  const [isTabHidden, setIsTabHidden] = useState(
    () => typeof document !== 'undefined' && document.visibilityState === 'hidden'
  );
  const [showPublishModal, setShowPublishModal] = useState(false);
  const [statusBanner, setStatusBanner] = useState('');
  const [shareModalTarget, setShareModalTarget] = useState<{
    item: HydratedProductReel;
    payload: SharePayload;
    videoElement: HTMLVideoElement | null;
    resolvedVideoUrl: string | null;
  } | null>(null);
  const [justSharedReelId, setJustSharedReelId] = useState<string | null>(null);
  const [shareToast, setShareToast] = useState<{
    message: string;
    isLoading?: boolean;
  } | null>(null);

  const feedRef = useRef<HTMLDivElement | null>(null);
  const ratiosRef = useRef<Map<number, number>>(new Map());
  const shareTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (shareTimerRef.current !== null) {
        window.clearTimeout(shareTimerRef.current);
      }
    };
  }, []);

  const handleShareReel = useCallback(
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

  const handleReelShareComplete = useCallback(
    (reelId: string, result: ShareExecutionResult) => {
      if (
        result.outcome === 'copied' ||
        result.outcome === 'shared' ||
        result.outcome === 'downloaded'
      ) {
        setJustSharedReelId(reelId);
        const toastMsg =
          result.message ||
          (result.outcome === 'shared' ? 'تمت مشاركة الريلز بالعلامة المائية بنجاح' : '');
        if (toastMsg) {
          setShareToast({ message: toastMsg, isLoading: false });
        }
        if (shareTimerRef.current !== null) {
          window.clearTimeout(shareTimerRef.current);
        }
        shareTimerRef.current = window.setTimeout(() => {
          setJustSharedReelId(null);
          setShareToast(null);
        }, 2600);
      }
    },
    []
  );

  const merchantProducts = useMemo(() => {
    if (!authenticatedMerchant) return [];
    return state.products.filter((p) => p.merchantId === authenticatedMerchant.id);
  }, [state.products, authenticatedMerchant]);

  const topReelId = visibleReels[0]?.reel.id ?? null;
  const prevTopReelIdRef = useRef<string | null>(topReelId);

  const handleForceMute = useCallback(() => {
    setIsMuted(true);
  }, []);

  // Pause videos automatically when browser tab goes into background
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const onVisibilityChange = () => {
      setIsTabHidden(document.visibilityState === 'hidden');
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => document.removeEventListener('visibilitychange', onVisibilityChange);
  }, []);

  useEffect(() => {
    if (activeIndex >= visibleReels.length && visibleReels.length > 0) {
      setActiveIndex(0);
    }
  }, [activeIndex, visibleReels.length]);

  useEffect(() => {
    if (topReelId && prevTopReelIdRef.current && topReelId !== prevTopReelIdRef.current && !initialReelId) {
      if (feedRef.current) {
        feedRef.current.scrollTop = 0;
      }
      setActiveIndex(0);
    }
    prevTopReelIdRef.current = topReelId;
  }, [topReelId, initialReelId]);

  // Deep-link jump to a specific reel ID (?reel=ID)
  useEffect(() => {
    if (!initialReelId || visibleReels.length === 0) return;
    const targetIdx = visibleReels.findIndex((item) => item.reel.id === initialReelId);
    if (targetIdx < 0) return;

    setActiveIndex(targetIdx);
    const frameId = window.requestAnimationFrame(() => {
      const container = feedRef.current;
      const child = container?.children[targetIdx] as HTMLElement | undefined;
      if (child) {
        child.scrollIntoView({ behavior: 'auto', block: 'start' });
      }
      onInitialReelHandled?.();
    });
    return () => window.cancelAnimationFrame(frameId);
  }, [initialReelId, visibleReels, onInitialReelHandled]);

  // IntersectionObserver for smart auto-play & instant off-screen pause
  useEffect(() => {
    const container = feedRef.current;
    if (!container || visibleReels.length === 0 || typeof IntersectionObserver === 'undefined') {
      return;
    }

    ratiosRef.current.clear();

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const idxAttr = (entry.target as HTMLElement).getAttribute('data-reel-index');
          if (idxAttr === null) continue;
          const idx = Number(idxAttr);
          if (!Number.isNaN(idx)) {
            ratiosRef.current.set(idx, entry.isIntersecting ? entry.intersectionRatio : 0);
          }
        }
        setActiveIndex((prev) => resolveMostVisibleReelIndex(ratiosRef.current, prev, 0.55));
      },
      {
        root: container,
        threshold: [0, 0.25, 0.55, 0.75, 0.92],
      }
    );

    const slides = Array.from(container.querySelectorAll<HTMLElement>('[data-reel-index]'));
    slides.forEach((slide) => observer.observe(slide));

    return () => observer.disconnect();
  }, [visibleReels]);

  const scrollToReelIndex = useCallback(
    (nextIdx: number) => {
      const clamped = Math.max(0, Math.min(visibleReels.length - 1, nextIdx));
      const container = feedRef.current;
      if (!container) {
        setActiveIndex(clamped);
        return;
      }
      const child = container.children[clamped] as HTMLElement | undefined;
      if (child) {
        child.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
      setActiveIndex(clamped);
    },
    [visibleReels.length]
  );

  // Keyboard ArrowUp / ArrowDown navigation on desktop
  useEffect(() => {
    if (visibleReels.length <= 1) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        scrollToReelIndex(activeIndex + 1);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        scrollToReelIndex(activeIndex - 1);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeIndex, visibleReels.length, scrollToReelIndex]);

  const emptyState = (
    <div
      data-testid="reels-empty-state"
      className="bg-white dark:bg-[#11192C] rounded-3xl border border-slate-200 dark:border-slate-800 p-8 sm:p-10 text-center space-y-3 my-auto mx-4"
    >
      <Clapperboard className="w-12 h-12 text-slate-400 mx-auto" aria-hidden="true" />
      <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
        {emptyTitle ??
          (isMerchantScoped
            ? 'لم تنشر أي فيديو ريلز لمتجرك بعد'
            : 'لا توجد فيديوهات ريلز منشورة حالياً')}
      </h2>
      <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
        {emptyDescription ??
          (isMerchantScoped
            ? 'انشر فيديو ريلز قصير (حتى 45 ثانية) لمنتجات متجرك ليظهر هنا ولجميع زبائن شوملي مول.'
            : authenticatedMerchant
              ? 'كن أول تاجر ينشر فيديو ريلز قصير (حتى 45 ثانية) لعرض منتجاتك للزبائن.'
              : 'سيقوم تجار قضاء الشوملي بنشر فيديوهات قصيرة لمنتجاتهم هنا قريباً.')}
      </p>
      {showPublishActions && isMerchantScoped && authenticatedMerchant && onPublishReel && (
        <div className="pt-1">
          <button
            type="button"
            data-testid="empty-state-publish-reel-btn"
            onClick={() => setShowPublishModal(true)}
            className="h-11 px-5 rounded-xl bg-gradient-to-r from-[#F5D076] to-[#C99535] hover:brightness-105 text-slate-950 font-extrabold shomali-btn inline-flex items-center justify-center gap-2 shadow-xs cursor-pointer"
          >
            <PlusCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>نشر أول ريلز لمتجرك</span>
          </button>
        </div>
      )}
    </div>
  );

  return (
    <section
      aria-label={isMerchantScoped ? 'ريلز متجري' : 'ريلز المنتجات'}
      data-testid="reels-feed-view"
      data-merchant-scoped={isMerchantScoped ? 'true' : 'false'}
      className={
        immersiveFullScreen
          ? 'fixed inset-0 z-30 bg-black md:static md:inset-auto md:z-auto md:bg-transparent'
          : 'space-y-4'
      }
    >
      {/* Embedded Portal Header (only in MerchantView embedded mode) */}
      {!immersiveFullScreen && !hideHeader && (
        <div
          data-testid="merchant-reels-header"
          className={`bg-white dark:bg-[#11192C] rounded-2xl border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 shadow-xs ${
            isMerchantScoped ? 'px-3 py-2' : 'p-4 flex-wrap gap-3'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            <div
              className={`${
                isMerchantScoped ? 'w-8 h-8 rounded-lg' : 'w-10 h-10 rounded-xl'
              } bg-gradient-to-br from-[#2B7AE4] to-[#083B9C] text-white flex items-center justify-center shrink-0`}
            >
              <Clapperboard
                className={isMerchantScoped ? 'w-4 h-4' : 'w-5 h-5'}
                aria-hidden="true"
              />
            </div>
            <div className="min-w-0">
              <h1
                className={`${
                  isMerchantScoped ? 'shomali-card-title' : 'shomali-section-title'
                } font-extrabold text-slate-900 dark:text-white truncate`}
              >
                {isMerchantScoped ? 'ريلز متجري' : 'ريلز المنتجات · شوملي مول'}
              </h1>
              {!isMerchantScoped && (
                <p className="shomali-subtext text-slate-600 dark:text-slate-400">
                  شاهد فيديوهات قصيرة للمنتجات وتفاعل بالإعجاب
                </p>
              )}
            </div>
          </div>

          {showPublishActions && authenticatedMerchant && onPublishReel && (
            <button
              type="button"
              data-testid="merchant-publish-reel-btn"
              onClick={() => setShowPublishModal(true)}
              className={`${
                isMerchantScoped ? 'h-9 px-3' : 'h-10 px-4'
              } rounded-xl bg-gradient-to-r from-[#F5D076] to-[#C99535] hover:brightness-105 text-slate-950 font-extrabold shomali-btn whitespace-nowrap flex items-center gap-1.5 shadow-xs cursor-pointer transition-all shrink-0`}
            >
              <PlusCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>نشر ريلز جديد</span>
            </button>
          )}
        </div>
      )}

      {/* Floating Merchant Publish CTA in Immersive Mode (only if logged in as merchant) */}
      {showPublishActions && immersiveFullScreen && authenticatedMerchant && onPublishReel && (
        <div className="fixed top-2.5 left-4 z-30 md:static md:mb-3 md:flex md:justify-end">
          <button
            type="button"
            data-testid="merchant-publish-reel-btn"
            onClick={() => setShowPublishModal(true)}
            className="h-9 px-3.5 rounded-full bg-gradient-to-r from-[#F5D076] to-[#C99535] hover:brightness-105 text-slate-950 font-extrabold shomali-btn whitespace-nowrap inline-flex items-center gap-1.5 shadow-md cursor-pointer"
          >
            <PlusCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>نشر ريلز</span>
          </button>
        </div>
      )}

      {statusBanner && (
        <div
          role="status"
          data-testid="reels-status-banner"
          className={
            immersiveFullScreen
              ? 'fixed top-14 inset-x-4 z-40 md:static md:mb-3 rounded-2xl bg-emerald-600 text-white px-4 py-2.5 text-xs sm:text-sm font-extrabold shadow-lg text-center'
              : 'rounded-2xl bg-emerald-600 text-white px-4 py-3 text-xs sm:text-sm font-extrabold shadow-xs'
          }
        >
          {statusBanner}
        </div>
      )}

      {/* Vertical 100dvh Snap Reels Stage */}
      {visibleReels.length === 0 ? (
        <div className={immersiveFullScreen ? 'h-[100dvh] md:h-auto flex items-center justify-center' : ''}>
          {emptyState}
        </div>
      ) : (
        <div className="relative w-full h-full flex items-center justify-center gap-4">
          <div
            ref={feedRef}
            data-testid="reels-vertical-scroller"
            className={
              immersiveFullScreen
                ? 'w-full h-[100dvh] md:w-[440px] md:h-[calc(100dvh-5.5rem)] md:max-h-[840px] md:rounded-3xl md:border md:border-slate-200 dark:md:border-slate-800 md:shadow-2xl overflow-y-scroll snap-y snap-mandatory no-scrollbar overscroll-y-contain bg-black'
                : 'w-full max-w-[440px] h-[82dvh] min-h-[540px] max-h-[820px] rounded-3xl border border-slate-200 dark:border-slate-800 shadow-lg overflow-y-scroll snap-y snap-mandatory no-scrollbar overscroll-y-contain bg-black'
            }
          >
            {visibleReels.map((item, idx) => {
              const likeStats = getReelLikeStats(
                state.reelLikes,
                item.reel.id,
                currentUserId
              );
              const isOwnerMerchant =
                authenticatedMerchant?.id === item.reel.merchantId;
              const preloadMode = getReelPreloadStrategy(idx, activeIndex);

              return (
                <ReelSlideCard
                  key={item.reel.id}
                  item={item}
                  index={idx}
                  isActive={idx === activeIndex}
                  isTabHidden={isTabHidden || Boolean(shareModalTarget)}
                  preloadMode={preloadMode}
                  isMuted={isMuted}
                  immersiveFullScreen={immersiveFullScreen}
                  headerTitle={
                    slideHeaderTitle ??
                    (isMerchantScoped ? 'ريلز متجري' : 'ريلز شوملي مول')
                  }
                  likeCount={likeStats.count}
                  likedByCurrentUser={likeStats.likedByCurrentUser}
                  isSharing={shareModalTarget?.item.reel.id === item.reel.id}
                  isJustShared={justSharedReelId === item.reel.id}
                  canDelete={Boolean(isOwnerMerchant && onDeleteReel)}
                  onForceMute={handleForceMute}
                  onToggleMute={() => setIsMuted((prev) => !prev)}
                  onToggleLike={() => onToggleLike(item.reel.id, currentUserId)}
                  onShare={(context) => handleShareReel(item, context)}
                  onViewProduct={
                    item.product ? () => onViewProduct(item.product!) : undefined
                  }
                  onOrderNow={
                    item.product ? () => onOrderProductNow(item.product!) : undefined
                  }
                  onOpenStore={
                    onOpenStore ? () => onOpenStore(item.merchant.id) : undefined
                  }
                  onDelete={
                    isOwnerMerchant && onDeleteReel
                      ? () => {
                          onDeleteReel(item.reel.id, item.merchant.id);
                          setStatusBanner('تم حذف الريلز من متجرك بنجاح.');
                          window.setTimeout(() => setStatusBanner(''), 3500);
                        }
                      : undefined
                  }
                />
              );
            })}
          </div>

          {/* Desktop Quick Next/Prev Vertical Controls */}
          {visibleReels.length > 1 && (
            <div className="hidden lg:flex flex-col items-center gap-2.5 shrink-0">
              <button
                type="button"
                data-testid="reels-prev-btn"
                disabled={activeIndex <= 0}
                onClick={() => scrollToReelIndex(activeIndex - 1)}
                aria-label="الريلز السابق"
                className="w-11 h-11 rounded-full bg-white dark:bg-[#11192C] border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-white hover:border-[#1D63D8] disabled:opacity-35 disabled:cursor-not-allowed flex items-center justify-center shadow-xs cursor-pointer transition-colors"
              >
                <ChevronUp className="w-5 h-5" aria-hidden="true" />
              </button>
              <button
                type="button"
                data-testid="reels-next-btn"
                disabled={activeIndex >= visibleReels.length - 1}
                onClick={() => scrollToReelIndex(activeIndex + 1)}
                aria-label="الريلز التالي"
                className="w-11 h-11 rounded-full bg-white dark:bg-[#11192C] border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-white hover:border-[#1D63D8] disabled:opacity-35 disabled:cursor-not-allowed flex items-center justify-center shadow-xs cursor-pointer transition-colors"
              >
                <ChevronDown className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>
          )}
        </div>
      )}

      {/* Merchant-Only Publish Reel Modal */}
      {showPublishModal && authenticatedMerchant && onPublishReel && (
        <PublishReelModal
          merchant={authenticatedMerchant}
          merchantProducts={merchantProducts}
          onClose={() => setShowPublishModal(false)}
          onPublishReel={async (payload) => {
            const res = await onPublishReel(payload);
            if (res.ok) {
              setActiveIndex(0);
              window.requestAnimationFrame(() => {
                window.requestAnimationFrame(() => {
                  if (feedRef.current) {
                    feedRef.current.scrollTo({ top: 0, behavior: 'auto' });
                  }
                  setActiveIndex(0);
                });
              });
              setStatusBanner('تم نشر الريلز الجديد بنجاح وسيظهر لجميع زبائن شوملي مول!');
              window.setTimeout(() => setStatusBanner(''), 4500);
            }
            return res;
          }}
        />
      )}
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
          onShareComplete={(result) =>
            handleReelShareComplete(shareModalTarget.item.reel.id, result)
          }
        />
      )}
      <ShareFeedbackToast
        message={shareToast?.message ?? null}
        isLoading={shareToast?.isLoading}
      />
    </section>
  );
}
