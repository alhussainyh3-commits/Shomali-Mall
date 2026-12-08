import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Download, Link2, Loader2, Share2, X } from 'lucide-react';
import { modalScrollLock } from '../utils/modalScrollLock';
import { buildReelFirstFrameVideoSrc } from '../utils/reels';
import {
  clearReelVideoShareCaches,
  copySharePayloadToClipboard,
  executePreparedReelShare,
  triggerDirectFileDownload,
  type ShareExecutionResult,
  type SharePayload,
} from '../utils/shareLinks';
import {
  DEFAULT_WATERMARK_APP_NAME,
  prepareWatermarkedReelShareMedia,
  releaseCanvasMemory,
  type ReelWatermarkStage,
} from '../utils/shareWatermark';

export interface ReelShareWatermarkModalProps {
  reelId: string;
  storeName: string;
  productName?: string | null;
  videoUrl: string | null;
  posterUrl?: string | null;
  videoElement?: HTMLVideoElement | null;
  durationHintSec?: number;
  payload: SharePayload;
  onClose: () => void;
  onShareComplete: (result: ShareExecutionResult) => void;
}

function WhatsAppIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
      className={className}
    >
      <path d="M20.52 3.48A11.86 11.86 0 0 0 12.06 0C5.49 0 .15 5.34.15 11.91c0 2.1.55 4.15 1.6 5.95L0 24l6.33-1.66a11.85 11.85 0 0 0 5.73 1.46h.01c6.57 0 11.91-5.34 11.91-11.91 0-3.18-1.24-6.17-3.46-8.41Zm-8.46 18.3h-.01a9.87 9.87 0 0 1-5.04-1.38l-.36-.21-3.76.99 1-3.66-.24-.38a9.86 9.86 0 0 1-1.51-5.23c0-5.45 4.44-9.89 9.9-9.89 2.64 0 5.12 1.03 6.99 2.9a9.83 9.83 0 0 1 2.9 6.99c0 5.46-4.44 9.89-9.87 9.89Zm5.42-7.4c-.3-.15-1.76-.87-2.03-.97-.27-.1-.47-.15-.67.15-.2.3-.77.97-.94 1.17-.17.2-.35.22-.65.07-.3-.15-1.26-.46-2.4-1.48-.89-.79-1.49-1.77-1.66-2.07-.17-.3-.02-.46.13-.61.13-.13.3-.35.45-.52.15-.17.2-.3.3-.5.1-.2.05-.37-.02-.52-.07-.15-.67-1.61-.92-2.21-.24-.58-.49-.5-.67-.51h-.57c-.2 0-.52.07-.8.37-.27.3-1.04 1.02-1.04 2.48 0 1.46 1.07 2.88 1.22 3.08.15.2 2.1 3.2 5.08 4.49.71.31 1.26.49 1.69.63.71.23 1.36.2 1.87.12.57-.08 1.76-.72 2.01-1.41.25-.69.25-1.29.17-1.41-.07-.12-.27-.2-.57-.35Z" />
    </svg>
  );
}

function captureQuickVideoThumbDataUrl(videoEl?: HTMLVideoElement | null): string | null {
  if (
    typeof document === 'undefined' ||
    !videoEl ||
    videoEl.readyState < 2 ||
    !videoEl.videoWidth ||
    !videoEl.videoHeight
  ) {
    return null;
  }
  const canvas = document.createElement('canvas');
  try {
    const targetW = 144;
    const ratio = videoEl.videoHeight / videoEl.videoWidth;
    const targetH = Math.max(96, Math.min(240, Math.round(targetW * ratio)));
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(videoEl, 0, 0, targetW, targetH);
    return canvas.toDataURL('image/jpeg', 0.78);
  } catch {
    return null;
  } finally {
    releaseCanvasMemory(canvas);
  }
}

interface PreparedShareMeta {
  mediaKind: 'video' | 'image' | 'none';
  watermarked: boolean;
  usedFallbackCover: boolean;
  hasFile: boolean;
}

export function ReelShareWatermarkModal({
  reelId,
  storeName,
  productName,
  videoUrl,
  posterUrl,
  videoElement,
  durationHintSec,
  payload,
  onClose,
  onShareComplete,
}: ReelShareWatermarkModalProps) {
  const [stage, setStage] = useState<ReelWatermarkStage>('loading');
  const [progress, setProgress] = useState<number>(0);
  const [preparedMeta, setPreparedMeta] = useState<PreparedShareMeta | null>(null);
  const [isSending, setIsSending] = useState(false);
  const [justCopied, setJustCopied] = useState(false);
  const [inlineNotice, setInlineNotice] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const preparedFileRef = useRef<File | null>(null);
  const copyTimerRef = useRef<number | null>(null);

  const releaseExportedFileMemory = () => {
    preparedFileRef.current = null;
    clearReelVideoShareCaches();
  };

  const quickThumbDataUrl = useMemo(
    () => captureQuickVideoThumbDataUrl(videoElement),
    [videoElement]
  );

  const videoThumbSrc = useMemo(
    () => buildReelFirstFrameVideoSrc(videoUrl, 0.5),
    [videoUrl]
  );

  const displayMeta = useMemo(() => {
    const cleanStore = storeName.trim() || DEFAULT_WATERMARK_APP_NAME;
    const cleanProduct = productName?.trim();
    return cleanProduct ? `${cleanProduct} · ${cleanStore}` : cleanStore;
  }, [storeName, productName]);

  const whatsappDirectHref = useMemo(
    () => `https://wa.me/?text=${encodeURIComponent(payload.clipboardText)}`,
    [payload.clipboardText]
  );

  const canSharePreparedFileNatively = useMemo(() => {
    const readyFile = preparedFileRef.current;
    if (
      !preparedMeta?.hasFile ||
      !readyFile ||
      typeof navigator === 'undefined' ||
      typeof navigator.share !== 'function'
    ) {
      return false;
    }
    if (typeof navigator.canShare === 'function') {
      try {
        return navigator.canShare({ files: [readyFile] });
      } catch {
        return false;
      }
    }
    return true;
  }, [preparedMeta]);

  // Lock page scroll & close cleanly on Escape
  useEffect(() => {
    modalScrollLock.lock();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        abortRef.current?.abort();
        releaseExportedFileMemory();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      modalScrollLock.unlock();
      releaseExportedFileMemory();
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, [onClose]);

  // Run watermarked 720p video rendering (or fast first-frame cover fallback) on mount
  useEffect(() => {
    let active = true;
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    abortRef.current = controller;

    releaseExportedFileMemory();
    setStage('loading');
    setProgress(0);
    setPreparedMeta(null);
    setInlineNotice(null);
    setJustCopied(false);

    const watermarkOptions = {
      kind: 'reel' as const,
      storeName: storeName.trim() || DEFAULT_WATERMARK_APP_NAME,
      appName: DEFAULT_WATERMARK_APP_NAME,
      showPlayIcon: false,
    };

    void prepareWatermarkedReelShareMedia({
      videoUrl,
      posterUrl,
      videoElement,
      durationHintSec,
      watermark: watermarkOptions,
      signal: controller?.signal,
      onProgress: (update) => {
        if (!active) return;
        setStage(update.stage);
        setProgress((prev) => Math.max(prev, update.percent));
      },
    }).then((result) => {
      if (!active || controller?.signal.aborted) {
        return;
      }
      preparedFileRef.current = result.file;
      setPreparedMeta({
        mediaKind: result.mediaKind,
        watermarked: result.watermarked,
        usedFallbackCover: result.usedFallbackCover,
        hasFile: Boolean(result.file && result.file.size > 0),
      });
      setStage('ready');
      setProgress(100);
    });

    return () => {
      active = false;
      controller?.abort();
      releaseExportedFileMemory();
    };
  }, [reelId, videoUrl, posterUrl, videoElement, durationHintSec, storeName]);

  const handleClose = () => {
    abortRef.current?.abort();
    releaseExportedFileMemory();
    onClose();
  };

  // Fresh click gesture -> invokes navigator.share synchronously (zero await before share!)
  // Automatically falls back to `<a download>` on failure/size limits, then immediately frees file memory.
  const handleSendNow = () => {
    if (!preparedMeta || isSending) return;
    setIsSending(true);
    setInlineNotice(null);

    const fileToShare = preparedFileRef.current;
    const sharePromise = executePreparedReelShare(payload, {
      file: fileToShare,
      mediaKind: preparedMeta.mediaKind,
      watermarked: preparedMeta.watermarked,
    });
    void sharePromise
      .then((result) => {
        setIsSending(false);
        if (result.outcome === 'shared' || result.outcome === 'downloaded') {
          releaseExportedFileMemory();
          setPreparedMeta(null);
          onShareComplete(result);
          onClose();
        } else if (result.outcome === 'copied') {
          setJustCopied(true);
          setInlineNotice(result.message || 'تم نسخ رابط الريلز');
          onShareComplete(result);
        } else if (result.outcome === 'failed' && result.message) {
          setInlineNotice(result.message);
        }
      })
      .catch(() => {
        setIsSending(false);
      });
  };

  const handleDirectSaveFile = () => {
    const readyFile = preparedFileRef.current;
    if (!readyFile || !preparedMeta) return;
    const downloaded = triggerDirectFileDownload(readyFile);
    if (downloaded) {
      const msg =
        preparedMeta.mediaKind === 'video'
          ? 'تم تحميل الفيديو في جهازك للمشاركة'
          : 'تم حفظ الصورة في جهازك للمشاركة';
      releaseExportedFileMemory();
      setPreparedMeta(null);
      onShareComplete({
        outcome: 'downloaded',
        message: msg,
        sharedWithFile: true,
        mediaKind: preparedMeta.mediaKind === 'none' ? undefined : preparedMeta.mediaKind,
        watermarked: preparedMeta.watermarked,
      });
      onClose();
    } else {
      setInlineNotice('تعذر حفظ الملف، يرجى المحاولة مرة أخرى');
    }
  };

  const handleCopyLinkOnly = async () => {
    const result = await copySharePayloadToClipboard(payload);
    if (result.outcome === 'copied') {
      setJustCopied(true);
      setInlineNotice(result.message || 'تم نسخ رابط الريلز');
      onShareComplete(result);
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => {
        setJustCopied(false);
      }, 2200);
    } else if (result.message) {
      setInlineNotice(result.message);
    }
  };

  const isPreparing = stage !== 'ready' || !preparedMeta;
  const isVideoReady = !isPreparing && preparedMeta.mediaKind === 'video';

  const modalNode = (
    <div
      data-testid="reel-share-watermark-modal"
      data-reel-id={reelId}
      data-stage={stage}
      role="dialog"
      aria-modal="true"
      aria-labelledby="reel-share-modal-title"
      className="fixed inset-0 z-[95] w-full h-[100dvh] bg-black/55 backdrop-blur-md flex items-end justify-center p-0 sm:p-0 animate-modal-backdrop-in"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          handleClose();
        }
      }}
    >
      <div
        dir="rtl"
        data-testid="reel-share-bottom-sheet"
        className="w-full sm:max-w-md rounded-t-3xl bg-white/95 dark:bg-[#0F172A]/95 backdrop-blur-xl border-t border-x border-slate-200/80 dark:border-slate-800/90 shadow-2xl overflow-hidden text-right animate-bottom-sheet-in pb-[max(1.25rem,env(safe-area-inset-bottom))]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Drag Handle & Quiet Corner Close Button */}
        <div className="relative pt-3 pb-1 px-4 flex items-center justify-center">
          <div
            aria-hidden="true"
            className="w-10 h-1.5 rounded-full bg-slate-300/90 dark:bg-slate-700"
          />
          <button
            type="button"
            data-testid="reel-share-modal-close"
            onClick={handleClose}
            aria-label="إغلاق"
            className="absolute left-2 top-1 min-w-[44px] min-h-[44px] flex items-center justify-center text-slate-400 hover:text-slate-700 dark:text-slate-500 dark:hover:text-slate-200 transition-colors cursor-pointer"
          >
            <span className="w-8 h-8 rounded-full bg-slate-100/90 hover:bg-slate-200/90 dark:bg-slate-800/80 dark:hover:bg-slate-700 flex items-center justify-center transition-colors">
              <X className="w-4 h-4" aria-hidden="true" />
            </span>
          </button>
        </div>

        {/* Sheet Content */}
        <div className="px-5 pt-2 pb-1 space-y-5">
          {/* Compact Media Thumbnail + Status / Progress Row */}
          <div className="flex items-center gap-3.5">
            {/* Lightweight Static Media Thumbnail (never mounts a duplicate full-video decoder in RAM) */}
            <div className="relative w-14 h-[74px] rounded-2xl overflow-hidden bg-black shrink-0 ring-1 ring-black/10 dark:ring-white/10">
              {quickThumbDataUrl ? (
                <img
                  data-testid={isPreparing ? 'reel-share-preparing-thumb' : 'reel-share-preview-thumb'}
                  src={quickThumbDataUrl}
                  alt={displayMeta}
                  className="w-full h-full object-contain bg-black"
                />
              ) : posterUrl ? (
                <img
                  data-testid={isPreparing ? 'reel-share-preparing-thumb' : 'reel-share-preview-thumb'}
                  src={posterUrl}
                  alt={displayMeta}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-contain bg-black"
                />
              ) : videoThumbSrc ? (
                <video
                  data-testid={isPreparing ? 'reel-share-preparing-thumb' : 'reel-share-preview-thumb'}
                  src={videoThumbSrc}
                  muted
                  playsInline
                  preload="metadata"
                  className="w-full h-full object-contain bg-black pointer-events-none"
                />
              ) : (
                <div className="w-full h-full bg-gradient-to-b from-slate-800 to-slate-950" />
              )}

              {/* Subtle preparing veil over thumbnail */}
              {isPreparing && (
                <div className="absolute inset-0 bg-black/25 flex items-center justify-center">
                  <Loader2
                    className="w-4 h-4 text-white/90 animate-spin drop-shadow"
                    aria-hidden="true"
                  />
                </div>
              )}
            </div>

            {/* Right-aligned Title & Thin Progress Bar (or Ready Meta) */}
            <div className="flex-1 min-w-0 space-y-2">
              {isPreparing ? (
                <>
                  <div className="flex items-baseline justify-between gap-2">
                    <h2
                      id="reel-share-modal-title"
                      className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white truncate"
                    >
                      جاري تحضير الفيديو...
                    </h2>
                    <span
                      dir="ltr"
                      data-testid="reel-share-progress-percent"
                      className="text-xs font-bold font-mono-num tabular-nums text-slate-500 dark:text-slate-400 shrink-0"
                    >
                      {progress}%
                    </span>
                  </div>

                  {/* Thin Sleek Progress Bar */}
                  <div
                    role="progressbar"
                    aria-label="نسبة تحضير الفيديو"
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={progress}
                    data-testid="reel-share-progress-bar"
                    className="w-full h-1.5 rounded-full bg-slate-200/80 dark:bg-slate-800 overflow-hidden"
                  >
                    <div
                      className="h-full rounded-full bg-gradient-to-l from-[#2B7AE4] via-[#3A84E3] to-[#60A5FA] transition-[width] duration-150 ease-out"
                      style={{ width: `${progress}%` }}
                    />
                  </div>

                  <p className="text-xs font-medium text-slate-500 dark:text-slate-400 truncate">
                    {displayMeta}
                  </p>
                </>
              ) : (
                <div className="space-y-0.5">
                  <h2
                    id="reel-share-modal-title"
                    className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white truncate"
                  >
                    {isVideoReady ? 'الفيديو جاهز للمشاركة' : 'جاهز للمشاركة'}
                  </h2>
                  <p className="text-xs font-medium text-slate-500 dark:text-slate-400 truncate">
                    {displayMeta}
                  </p>
                  {preparedMeta.usedFallbackCover && (
                    <p
                      data-testid="reel-share-fallback-note"
                      className="text-[11px] font-medium text-slate-500 dark:text-slate-400 pt-0.5"
                    >
                      صورة غلاف بالعلامة المائية · مع الرابط المباشر
                    </p>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Ready State: Primary CTA + TikTok-style Circular Quick Actions */}
          {!isPreparing && (
            <div className="space-y-5 pt-0.5">
              {/* Primary Native Share CTA */}
              <button
                type="button"
                data-testid="reel-share-send-now-btn"
                disabled={isSending}
                onClick={handleSendNow}
                className="w-full min-h-[48px] h-12 px-5 rounded-2xl bg-gradient-to-r from-[#2B7AE4] to-[#083B9C] hover:brightness-110 active:scale-[0.985] disabled:opacity-70 text-white font-extrabold text-sm shadow-md shadow-[#1D63D8]/20 flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer transition-all"
              >
                {isSending ? (
                  <Loader2 className="w-4 h-4 animate-spin shrink-0" aria-hidden="true" />
                ) : (
                  <Share2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                )}
                <span>{isVideoReady ? 'مشاركة الفيديو الآن' : 'مشاركة الغلاف الآن'}</span>
              </button>

              {/* TikTok-Style Circular Quick Icons Row: WhatsApp · Copy Link · Save Video */}
              <div
                data-testid="reel-share-quick-actions"
                className="grid grid-cols-3 gap-3 pt-1 border-t border-slate-100 dark:border-slate-800/80"
              >
                {/* 1. WhatsApp Quick Share */}
                {canSharePreparedFileNatively ? (
                  <button
                    type="button"
                    data-testid="reel-share-whatsapp-btn"
                    disabled={isSending}
                    onClick={handleSendNow}
                    className="group flex flex-col items-center gap-1.5 py-2 cursor-pointer focus-visible:outline-none"
                  >
                    <span className="w-13 h-13 rounded-full bg-[#25D366] group-hover:bg-[#20BD5A] group-active:scale-95 text-white flex items-center justify-center shadow-sm shadow-[#25D366]/25 transition-all">
                      <WhatsAppIcon className="w-6 h-6" />
                    </span>
                    <span className="text-xs font-bold text-slate-700 dark:text-slate-200 whitespace-nowrap">
                      واتساب
                    </span>
                  </button>
                ) : (
                  <a
                    data-testid="reel-share-whatsapp-btn"
                    href={whatsappDirectHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="group flex flex-col items-center gap-1.5 py-2 cursor-pointer focus-visible:outline-none"
                  >
                    <span className="w-13 h-13 rounded-full bg-[#25D366] group-hover:bg-[#20BD5A] group-active:scale-95 text-white flex items-center justify-center shadow-sm shadow-[#25D366]/25 transition-all">
                      <WhatsAppIcon className="w-6 h-6" />
                    </span>
                    <span className="text-xs font-bold text-slate-700 dark:text-slate-200 whitespace-nowrap">
                      واتساب
                    </span>
                  </a>
                )}

                {/* 2. Copy Direct Link */}
                <button
                  type="button"
                  data-testid="reel-share-copy-link-btn"
                  onClick={() => void handleCopyLinkOnly()}
                  className="group flex flex-col items-center gap-1.5 py-2 cursor-pointer focus-visible:outline-none"
                >
                  <span
                    className={`w-13 h-13 rounded-full flex items-center justify-center group-active:scale-95 transition-all ${
                      justCopied
                        ? 'bg-emerald-500 text-white shadow-sm shadow-emerald-500/25'
                        : 'bg-slate-100 group-hover:bg-slate-200 dark:bg-slate-800 dark:group-hover:bg-slate-700 text-slate-800 dark:text-slate-100'
                    }`}
                  >
                    {justCopied ? (
                      <Check className="w-5 h-5" aria-hidden="true" />
                    ) : (
                      <Link2 className="w-5 h-5" aria-hidden="true" />
                    )}
                  </span>
                  <span className="text-xs font-bold text-slate-700 dark:text-slate-200 whitespace-nowrap">
                    {justCopied ? 'تم النسخ' : 'نسخ الرابط'}
                  </span>
                </button>

                {/* 3. Save Video / Cover to Device (creates short-lived ObjectURL on demand and immediately frees RAM) */}
                {preparedMeta.hasFile ? (
                  <button
                    type="button"
                    data-testid="reel-share-download-btn"
                    onClick={handleDirectSaveFile}
                    className="group flex flex-col items-center gap-1.5 py-2 cursor-pointer focus-visible:outline-none"
                  >
                    <span className="w-13 h-13 rounded-full bg-slate-100 group-hover:bg-slate-200 dark:bg-slate-800 dark:group-hover:bg-slate-700 text-slate-800 dark:text-slate-100 flex items-center justify-center group-active:scale-95 transition-all">
                      <Download className="w-5 h-5" aria-hidden="true" />
                    </span>
                    <span className="text-xs font-bold text-slate-700 dark:text-slate-200 whitespace-nowrap">
                      {isVideoReady ? 'حفظ الفيديو' : 'حفظ الصورة'}
                    </span>
                  </button>
                ) : (
                  <button
                    type="button"
                    data-testid="reel-share-download-btn"
                    disabled
                    className="flex flex-col items-center gap-1.5 py-2 opacity-45 cursor-not-allowed"
                  >
                    <span className="w-13 h-13 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-500 flex items-center justify-center">
                      <Download className="w-5 h-5" aria-hidden="true" />
                    </span>
                    <span className="text-xs font-bold text-slate-500 whitespace-nowrap">
                      حفظ الفيديو
                    </span>
                  </button>
                )}
              </div>

              {inlineNotice && (
                <p
                  role="status"
                  data-testid="reel-share-inline-notice"
                  className="text-xs font-bold text-emerald-600 dark:text-emerald-400 text-center"
                >
                  {inlineNotice}
                </p>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );

  if (typeof document === 'undefined') {
    return modalNode;
  }

  return createPortal(modalNode, document.body);
}
