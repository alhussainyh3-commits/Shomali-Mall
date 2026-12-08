import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  ChevronLeft,
  Clapperboard,
  Film,
  Loader2,
  Package,
  RefreshCw,
  Tag,
  X,
} from 'lucide-react';
import type { Merchant, Product } from '../types/marketplace';
import { MAX_REEL_DURATION_SECONDS, formatReelDuration } from '../utils/reels';
import { readReelVideoMetadata, saveReelVideoFile } from '../utils/reelsStorage';
import {
  type ReelPublishStage,
  advanceSavingStageProgress,
  advanceUploadStageProgress,
  buildReelProgressSnapshot,
} from '../utils/reelPublishProgress';
import { useModalTransition } from '../hooks/useModalTransition';
import { ReelProductPickerSheet } from './ReelProductPickerSheet';

interface PublishReelModalProps {
  merchant: Merchant;
  merchantProducts: Product[];
  onClose: () => void;
  onPublishReel: (payload: {
    id: string;
    merchantId: string;
    productId: string | null;
    videoUrl: string;
    posterUrl?: string;
    caption: string;
    durationSeconds: number;
  }) => Promise<{ ok: boolean; error?: string }> | { ok: boolean; error?: string };
}

export function PublishReelModal({
  merchant,
  merchantProducts,
  onClose,
  onPublishReel,
}: PublishReelModalProps) {
  const { requestClose, backdropClass, sheetClass } = useModalTransition({ onClose });
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [selectedProductId, setSelectedProductId] = useState<string>('');
  const [showProductPicker, setShowProductPicker] = useState(false);
  const [caption, setCaption] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [durationSeconds, setDurationSeconds] = useState<number | null>(null);
  const [checkingVideo, setCheckingVideo] = useState(false);
  const [submitStage, setSubmitStage] = useState<ReelPublishStage | null>(null);
  const [uploadPercent, setUploadPercent] = useState(0);
  const [selectedProductThumbFailed, setSelectedProductThumbFailed] = useState(false);
  const submitting = submitStage !== null;
  const [errorMsg, setErrorMsg] = useState('');

  const selectedProduct = selectedProductId
    ? merchantProducts.find((p) => p.id === selectedProductId)
    : undefined;

  useEffect(() => {
    setSelectedProductThumbFailed(false);
  }, [selectedProductId]);

  useEffect(() => {
    return () => {
      if (previewUrl) {
        URL.revokeObjectURL(previewUrl);
      }
    };
  }, [previewUrl]);

  useEffect(() => {
    if (!submitStage || submitStage === 'done') return;

    const timer = window.setInterval(() => {
      setUploadPercent((prev) =>
        submitStage === 'uploading'
          ? advanceUploadStageProgress(prev)
          : advanceSavingStageProgress(prev)
      );
    }, 240);

    return () => window.clearInterval(timer);
  }, [submitStage]);

  const clearSelectedVideo = () => {
    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
    }
    setSelectedFile(null);
    setPreviewUrl(null);
    setDurationSeconds(null);
  };

  const openVideoPicker = () => {
    if (submitting || checkingVideo) return;
    fileInputRef.current?.click();
  };

  const handleVideoFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setErrorMsg('');
    setCheckingVideo(true);

    const meta = await readReelVideoMetadata(file);
    setCheckingVideo(false);
    e.target.value = '';

    if (!meta.ok || !meta.durationSeconds) {
      clearSelectedVideo();
      setErrorMsg(meta.error ?? 'عذرًا، يجب ألا تتجاوز مدة الفيديو 45 ثانية');
      return;
    }

    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
    }
    setSelectedFile(file);
    setPreviewUrl(URL.createObjectURL(file));
    setDurationSeconds(meta.durationSeconds);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    if (!selectedFile || !durationSeconds) {
      setErrorMsg('يرجى اختيار فيديو قصير لا تتجاوز مدته 45 ثانية أولاً.');
      return;
    }

    if (durationSeconds > MAX_REEL_DURATION_SECONDS) {
      setErrorMsg('عذرًا، يجب ألا تتجاوز مدة الفيديو 45 ثانية');
      return;
    }

    if (selectedProductId && !selectedProduct) {
      setErrorMsg('يرجى اختيار منتج صالح من منتجات متجرك أو اختيار ريلز عام للمتجر.');
      return;
    }

    setSubmitStage('uploading');
    setUploadPercent(12);
    try {
      const reelId = `reel-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
      const storedVideoUri = await saveReelVideoFile(reelId, selectedFile);

      setSubmitStage('saving');
      setUploadPercent((prev) => Math.max(prev, 82));

      const res = await onPublishReel({
        id: reelId,
        merchantId: merchant.id,
        productId: selectedProduct?.id ?? null,
        videoUrl: storedVideoUri,
        posterUrl: selectedProduct?.image || merchant.image,
        caption: caption.trim() || selectedProduct?.name || merchant.storeName,
        durationSeconds,
      });

      if (!res.ok) {
        setErrorMsg(res.error ?? 'تعذر حفظ الريلز في قاعدة بيانات Supabase، يرجى المحاولة مرة أخرى.');
        setSubmitStage(null);
        setUploadPercent(0);
        return;
      }

      setSubmitStage('done');
      setUploadPercent(100);
      await new Promise((resolve) => window.setTimeout(resolve, 180));
      setSubmitStage(null);
      setUploadPercent(0);
      onClose();
    } catch (err) {
      const exactMessage = err instanceof Error ? err.message.trim() : '';
      setErrorMsg(
        exactMessage || 'حدث خطأ أثناء رفع الفيديو أو حفظه في Supabase، يرجى المحاولة مرة أخرى.'
      );
      setSubmitStage(null);
      setUploadPercent(0);
    }
  };

  const progressSnapshot = submitStage
    ? buildReelProgressSnapshot(submitStage, uploadPercent)
    : null;

  return (
    <div
      className={`fixed inset-0 z-[70] w-full h-[100dvh] bg-white dark:bg-[#0D1424] sm:bg-black/75 sm:backdrop-blur-sm flex items-stretch sm:items-center justify-center p-0 sm:p-4 ${backdropClass}`}
      role="dialog"
      aria-modal="true"
      aria-labelledby="publish-reel-modal-title"
      data-testid="publish-reel-modal"
      onClick={(e) => {
        if (!submitting && e.target === e.currentTarget) requestClose();
      }}
    >
      <div
        className={`bg-white dark:bg-[#11192C] rounded-none sm:rounded-3xl sm:max-w-md w-full h-[100dvh] sm:h-auto sm:max-h-[92vh] overflow-hidden shadow-none sm:shadow-2xl border-0 sm:border sm:border-slate-200/80 sm:dark:border-slate-800 flex flex-col ${sheetClass}`}
      >
        {/* Minimalist Top Bar */}
        <header className="sticky top-0 z-20 shrink-0 h-14 px-4 border-b border-slate-100 dark:border-slate-800/80 flex items-center justify-between gap-3 bg-white/95 dark:bg-[#11192C]/95 backdrop-blur-md">
          <div className="flex items-center gap-2.5 min-w-0">
            <h2
              id="publish-reel-modal-title"
              className="text-base font-extrabold text-slate-900 dark:text-white truncate"
            >
              نشر ريلز جديد
            </h2>
            <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
              ·
            </span>
            <span className="text-xs font-bold text-slate-500 dark:text-slate-400 truncate">
              {merchant.storeName}
            </span>
          </div>
          <button
            type="button"
            disabled={submitting}
            onClick={requestClose}
            aria-label="إغلاق نافذة نشر ريلز جديد"
            className="min-w-[40px] min-h-[40px] w-10 h-10 rounded-full bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center cursor-pointer shrink-0 transition-colors"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </header>

        {/* Hidden Single File Input (shared by empty state & corner "تغيير" trigger) */}
        <input
          ref={fileInputRef}
          id="reel-video-file-input"
          data-testid="reel-video-input"
          type="file"
          accept="video/*"
          onChange={handleVideoFileChange}
          className="sr-only"
        />

        {/* Composer Form */}
        <form onSubmit={handleSubmit} className="flex-1 min-h-0 flex flex-col">
          <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 sm:px-5 py-4 space-y-4">
            {/* 1. Vertical Video Stage (Upload Canvas OR Full-bleed Looping 3:4 Preview) */}
            <div className="flex flex-col items-center">
              {previewUrl && durationSeconds !== null ? (
                <div
                  data-testid="reel-video-preview-card"
                  className="relative w-[198px] sm:w-[214px] aspect-[3/4] rounded-2xl overflow-hidden bg-slate-900 shadow-lg ring-1 ring-black/10 dark:ring-white/10"
                >
                  <video
                    src={previewUrl}
                    autoPlay
                    muted
                    loop
                    playsInline
                    className="w-full h-full object-cover"
                  />

                  {/* Subtle top scrim for floating corner controls */}
                  <div
                    className="pointer-events-none absolute inset-x-0 top-0 h-16 bg-gradient-to-b from-black/65 via-black/25 to-transparent"
                    aria-hidden="true"
                  />

                  {/* Corner Duration Badge */}
                  <div
                    data-testid="reel-valid-duration-badge"
                    className="absolute top-2.5 right-2.5 px-2.5 py-1 rounded-full bg-black/60 backdrop-blur-md text-white text-xs font-extrabold font-mono-num inline-flex items-center gap-1 shadow-sm"
                  >
                    <span dir="ltr">{formatReelDuration(durationSeconds)}</span>
                    <Check
                      className="w-3.5 h-3.5 text-emerald-400 stroke-[3]"
                      aria-hidden="true"
                    />
                  </div>

                  {/* Corner Change Video Button */}
                  <button
                    type="button"
                    data-testid="reel-change-video-btn"
                    disabled={submitting || checkingVideo}
                    onClick={openVideoPicker}
                    aria-label="تغيير الفيديو"
                    className="absolute top-2.5 left-2.5 min-h-[32px] px-2.5 py-1 rounded-full bg-black/60 hover:bg-black/75 backdrop-blur-md text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed transition-colors"
                  >
                    <RefreshCw className="w-3 h-3" aria-hidden="true" />
                    <span>تغيير</span>
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  data-testid="reel-upload-trigger"
                  disabled={checkingVideo || submitting}
                  onClick={openVideoPicker}
                  className="w-[198px] sm:w-[214px] aspect-[3/4] rounded-2xl border-2 border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/90 dark:bg-slate-900/60 hover:border-[#1D63D8] dark:hover:border-[#60A5FA] hover:bg-blue-50/40 dark:hover:bg-blue-950/20 flex flex-col items-center justify-center gap-3 p-5 text-center cursor-pointer disabled:opacity-50 transition-colors"
                >
                  <div className="w-13 h-13 rounded-2xl bg-gradient-to-br from-[#2B7AE4] to-[#083B9C] text-white flex items-center justify-center shadow-md shadow-blue-900/20">
                    {checkingVideo ? (
                      <Loader2 className="w-6 h-6 animate-spin" aria-hidden="true" />
                    ) : (
                      <Film className="w-6 h-6" aria-hidden="true" />
                    )}
                  </div>
                  <div className="space-y-1">
                    <p className="text-sm font-extrabold text-slate-900 dark:text-white">
                      {checkingVideo ? 'جاري التحقق...' : 'اختر فيديو الريلز'}
                    </p>
                    <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                      حتى {MAX_REEL_DURATION_SECONDS} ثانية · 9:16
                    </p>
                  </div>
                </button>
              )}
            </div>

            {/* Real Validation / Supabase Error Alert */}
            {errorMsg && (
              <div
                role="alert"
                data-testid="reel-duration-error"
                className="rounded-2xl border border-red-200 dark:border-red-900/70 bg-red-50 dark:bg-red-950/40 p-3 flex items-start gap-2.5 text-xs font-bold text-red-700 dark:text-red-300 leading-relaxed"
              >
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span className="break-words">{errorMsg}</span>
              </div>
            )}

            {/* 2. Clean Caption Field */}
            <div className="pt-3 border-t border-slate-100 dark:border-slate-800/80">
              <label htmlFor="reel-caption-input" className="sr-only">
                وصف الريلز
              </label>
              <div className="relative rounded-2xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200/80 dark:border-slate-800 focus-within:border-[#1D63D8] dark:focus-within:border-[#60A5FA] transition-colors">
                <textarea
                  id="reel-caption-input"
                  data-testid="reel-caption-input"
                  rows={3}
                  maxLength={220}
                  disabled={submitting}
                  value={caption}
                  onChange={(e) => setCaption(e.target.value)}
                  placeholder="اكتب وصفاً قصيراً للريلز..."
                  className="w-full px-3.5 pt-3 pb-7 bg-transparent text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 text-sm leading-relaxed focus:outline-none resize-none disabled:opacity-60"
                />
                <span
                  dir="ltr"
                  className="pointer-events-none absolute bottom-2 left-3 text-[11px] font-bold text-slate-400 dark:text-slate-500 font-mono-num"
                >
                  {caption.length} / 220
                </span>
              </div>
            </div>

            {/* 3. Sleek Interactive Product Picker Row */}
            <div className="pt-1">
              <button
                type="button"
                data-testid="reel-product-picker-trigger"
                disabled={submitting}
                onClick={() => setShowProductPicker(true)}
                className="w-full min-h-[60px] px-3.5 py-2.5 rounded-2xl bg-slate-50 hover:bg-slate-100/90 dark:bg-slate-900/70 dark:hover:bg-slate-800/80 border border-slate-200/80 dark:border-slate-800 flex items-center justify-between gap-3 text-right cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 transition-colors ${
                      selectedProduct
                        ? 'bg-[#1D63D8]/12 dark:bg-[#60A5FA]/15 text-[#1D63D8] dark:text-[#60A5FA]'
                        : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200/70 dark:border-slate-700'
                    }`}
                  >
                    <Tag className="w-4 h-4" aria-hidden="true" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-extrabold text-slate-900 dark:text-white leading-tight">
                      ربط بمنتج (اختياري)
                    </p>
                    <div
                      data-testid="reel-selected-product-summary"
                      className="mt-1 flex items-center gap-1.5 min-w-0"
                    >
                      {selectedProduct ? (
                        <>
                          {selectedProduct.image?.trim() && !selectedProductThumbFailed ? (
                            <img
                              src={selectedProduct.image}
                              alt=""
                              referrerPolicy="no-referrer"
                              onError={() => setSelectedProductThumbFailed(true)}
                              className="w-4 h-4 rounded object-cover shrink-0"
                            />
                          ) : (
                            <Package
                              className="w-3.5 h-3.5 text-[#1D63D8] dark:text-[#60A5FA] shrink-0"
                              aria-hidden="true"
                            />
                          )}
                          <span className="text-xs font-bold text-[#1D63D8] dark:text-[#60A5FA] truncate">
                            {selectedProduct.name}
                          </span>
                        </>
                      ) : (
                        <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 truncate">
                          ريلز عام للمتجر
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <ChevronLeft
                  className="w-4 h-4 text-slate-400 dark:text-slate-500 shrink-0"
                  aria-hidden="true"
                />
              </button>
            </div>
          </div>

          {/* 4. Sticky Bottom Publish Bar + Live Upload Progress */}
          <div className="sticky bottom-0 z-20 shrink-0 px-4 sm:px-5 py-3.5 pb-[calc(0.875rem+env(safe-area-inset-bottom,0px))] border-t border-slate-100 dark:border-slate-800/80 bg-white/95 dark:bg-[#11192C]/95 backdrop-blur-md">
            {progressSnapshot ? (
              <div
                data-testid="reel-upload-progress"
                role="status"
                aria-live="polite"
                className="rounded-2xl bg-slate-50 dark:bg-slate-900/80 border border-slate-200/80 dark:border-slate-800 px-4 py-3 space-y-2.5"
              >
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-extrabold text-slate-900 dark:text-white inline-flex items-center gap-2">
                    <Loader2
                      className="w-3.5 h-3.5 text-[#1D63D8] dark:text-[#60A5FA] animate-spin"
                      aria-hidden="true"
                    />
                    <span>{progressSnapshot.label}</span>
                  </span>
                  <span
                    dir="ltr"
                    data-testid="reel-upload-progress-percent"
                    className="font-extrabold text-[#1D63D8] dark:text-[#60A5FA] font-mono-num"
                  >
                    {progressSnapshot.percent}%
                  </span>
                </div>
                <div className="h-2 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                  <div
                    className="h-full w-full rounded-full bg-gradient-to-l from-[#2B7AE4] to-[#083B9C] transition-transform duration-200 ease-out"
                    style={{
                      transform: `scaleX(${progressSnapshot.percent / 100})`,
                      transformOrigin: 'right center',
                    }}
                  />
                </div>
              </div>
            ) : (
              <button
                type="submit"
                data-testid="reel-submit-btn"
                disabled={!selectedFile || !durationSeconds || checkingVideo}
                className="w-full min-h-[50px] rounded-2xl bg-gradient-to-r from-[#2B7AE4] to-[#083B9C] hover:brightness-110 active:scale-[0.99] disabled:opacity-40 disabled:cursor-not-allowed text-white font-extrabold text-[15px] flex items-center justify-center gap-2 shadow-md shadow-blue-900/15 cursor-pointer transition-all"
              >
                <Clapperboard className="w-4 h-4" aria-hidden="true" />
                <span>نشر الريلز</span>
              </button>
            )}
          </div>
        </form>
      </div>

      {/* Bottom Sheet Product Picker */}
      {showProductPicker && (
        <ReelProductPickerSheet
          products={merchantProducts}
          selectedProductId={selectedProductId}
          onSelect={(productId) => setSelectedProductId(productId)}
          onClose={() => setShowProductPicker(false)}
        />
      )}
    </div>
  );
}
