import { useEffect, useRef, useState } from 'react';
import { Camera, Check, CheckCircle2, FileText, Images, Trash2, X } from 'lucide-react';
import { FullScreenModal } from './FullScreenModal';

interface DocumentCaptureFieldProps {
  id: string;
  label: string;
  hint?: string;
  value: string;
  onChange: (dataUrl: string) => void;
  testId?: string;
  variant?: 'default' | 'compact';
}

async function readAndCompressImageFile(file: File): Promise<string> {
  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('تعذر قراءة الصورة'));
      }
    };
    reader.onerror = () => reject(new Error('تعذر قراءة ملف الصورة'));
    reader.readAsDataURL(file);
  });

  // Skip canvas re-encoding for already tiny files (< 120KB)
  if (file.size < 120_000) {
    return rawDataUrl;
  }

  return await new Promise<string>((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const maxSide = 820;
        const scale = Math.min(1, maxSide / Math.max(img.width || maxSide, img.height || maxSide));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(rawDataUrl);
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', 0.72));
      } catch {
        resolve(rawDataUrl);
      }
    };
    img.onerror = () => resolve(rawDataUrl);
    img.src = rawDataUrl;
  });
}

export function CourierDocumentCaptureCard({
  id,
  label,
  hint = '',
  value,
  onChange,
  testId,
  variant = 'default',
}: DocumentCaptureFieldProps) {
  const [captureError, setCaptureError] = useState('');
  const [isCameraOpen, setIsCameraOpen] = useState(false);
  const [isStartingCamera, setIsStartingCamera] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cameraFallbackInputRef = useRef<HTMLInputElement | null>(null);

  const stopCameraStream = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      stopCameraStream();
    };
  }, []);

  const handleFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setCaptureError('');
    if (!file.type.startsWith('image/')) {
      setCaptureError('يرجى اختيار أو التقاط ملف صورة صالح');
      return;
    }
    try {
      const compressed = await readAndCompressImageFile(file);
      onChange(compressed);
    } catch {
      setCaptureError('تعذر معالجة الصورة، يرجى المحاولة مرة أخرى');
    } finally {
      e.target.value = '';
    }
  };

  const handleOpenLiveCamera = async () => {
    setCaptureError('');
    if (!navigator.mediaDevices?.getUserMedia) {
      // Fall back cleanly to native camera capture file input
      cameraFallbackInputRef.current?.click();
      return;
    }

    setIsStartingCamera(true);
    setIsCameraOpen(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => undefined);
      }
    } catch {
      stopCameraStream();
      setIsCameraOpen(false);
      setCaptureError('تعذر فتح الكاميرا المباشرة — استخدم زر "استوديو الصور" لاختيار الصورة.');
    } finally {
      setIsStartingCamera(false);
    }
  };

  const handleTakeSnapshot = () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) {
      setCaptureError('الكاميرا غير جاهزة بعد، انتظر لحظة وحاول مجدداً.');
      return;
    }
    const maxSide = 820;
    const scale = Math.min(1, maxSide / Math.max(video.videoWidth, video.videoHeight));
    const width = Math.max(1, Math.round(video.videoWidth * scale));
    const height = Math.max(1, Math.round(video.videoHeight * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.drawImage(video, 0, 0, width, height);
      onChange(canvas.toDataURL('image/jpeg', 0.75));
    }
    stopCameraStream();
    setIsCameraOpen(false);
  };

  const handleCloseCamera = () => {
    stopCameraStream();
    setIsCameraOpen(false);
  };

  const isCaptured = Boolean(value);

  const hiddenInputs = (
    <>
      <input
        ref={fileInputRef}
        id={id}
        data-testid={testId}
        type="file"
        accept="image/*"
        onChange={handleFileSelected}
        className="sr-only"
      />
      <input
        ref={cameraFallbackInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={handleFileSelected}
        aria-hidden="true"
        tabIndex={-1}
        className="sr-only"
      />
    </>
  );

  if (variant === 'compact') {
    return (
      <div
        data-testid={testId ? `${testId}-card` : undefined}
        className={`rounded-xl border p-3 transition-all duration-150 ${
          isCaptured
            ? 'bg-emerald-50/50 dark:bg-emerald-950/20 border-emerald-300/90 dark:border-emerald-800/80'
            : 'bg-white dark:bg-[#11192C] border-slate-200 dark:border-slate-700/80 hover:border-slate-300 dark:hover:border-slate-600'
        }`}
      >
        {hiddenInputs}

        <div className="flex items-center gap-3 sm:flex-col sm:items-stretch sm:gap-2.5">
          {/* Thumbnail/Icon + Title & Status */}
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            <div className="relative shrink-0">
              {isCaptured ? (
                <div className="relative w-11 h-11 rounded-xl overflow-hidden border border-emerald-300 dark:border-emerald-700 bg-slate-100 dark:bg-slate-900">
                  <img
                    src={value}
                    alt={label}
                    className="w-full h-full object-cover"
                  />
                  <button
                    type="button"
                    onClick={() => onChange('')}
                    aria-label={`حذف ${label}`}
                    className="absolute -top-0.5 -left-0.5 w-5 h-5 rounded-bl-lg bg-slate-900/80 hover:bg-red-600 text-white flex items-center justify-center cursor-pointer transition-colors"
                  >
                    <Trash2 className="w-3 h-3" aria-hidden="true" />
                  </button>
                </div>
              ) : (
                <div className="w-11 h-11 rounded-xl bg-slate-100 dark:bg-slate-800/90 border border-slate-200/80 dark:border-slate-700 text-slate-400 dark:text-slate-500 flex items-center justify-center">
                  <FileText className="w-5 h-5" aria-hidden="true" />
                </div>
              )}
            </div>

            <div className="min-w-0 flex-1 text-right">
              <label
                htmlFor={id}
                className="block text-xs font-extrabold text-slate-900 dark:text-white leading-snug cursor-pointer"
              >
                {label}
              </label>
              {isCaptured ? (
                <span
                  data-testid={testId ? `${testId}-status` : undefined}
                  className="mt-0.5 inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 dark:text-emerald-400"
                >
                  <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>تم الرفع</span>
                </span>
              ) : (
                <span className="mt-0.5 block text-[11px] font-medium text-slate-400 dark:text-slate-500">
                  بانتظار الإرفاق
                </span>
              )}
            </div>
          </div>

          {/* Two Compact Action Controls (Camera + Gallery) */}
          <div className="flex items-center gap-1.5 shrink-0 sm:grid sm:grid-cols-2 sm:w-full">
            <button
              type="button"
              onClick={handleOpenLiveCamera}
              aria-label={`التقاط ${label} بالكاميرا`}
              title="كاميرا"
              className="min-w-[40px] h-10 sm:h-9 px-2.5 rounded-xl bg-slate-100 hover:bg-blue-50 dark:bg-slate-800 dark:hover:bg-blue-950/60 text-slate-700 hover:text-[#1D63D8] dark:text-slate-200 dark:hover:text-[#60A5FA] border border-slate-200/80 dark:border-slate-700 inline-flex items-center justify-center gap-1.5 text-[11px] font-bold cursor-pointer transition-colors"
            >
              <Camera className="w-4 h-4 sm:w-3.5 sm:h-3.5 shrink-0" aria-hidden="true" />
              <span className="hidden sm:inline">كاميرا</span>
            </button>

            <label
              htmlFor={id}
              aria-label={`رفع ${label} من الاستوديو`}
              title="استوديو"
              className={`min-w-[40px] h-10 sm:h-9 px-2.5 rounded-xl inline-flex items-center justify-center gap-1.5 text-[11px] font-bold cursor-pointer transition-colors ${
                isCaptured
                  ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                  : 'bg-[#1D63D8] hover:bg-[#083B9C] text-white'
              }`}
            >
              <Images className="w-4 h-4 sm:w-3.5 sm:h-3.5 shrink-0" aria-hidden="true" />
              <span className="hidden sm:inline">استوديو</span>
            </label>
          </div>
        </div>

        {captureError && (
          <p role="alert" className="mt-2 text-[11px] font-bold text-red-600 dark:text-red-400">
            {captureError}
          </p>
        )}

        {isCameraOpen && (
          <FullScreenModal
            onClose={handleCloseCamera}
            ariaLabel={`كاميرا ${label}`}
            zIndexClass="z-[80]"
            maxWidthClass="sm:max-w-md"
          >
            {({ requestClose }) => (
              <>
                <div className="sticky top-0 z-20 shrink-0 bg-gradient-to-r from-[#2B7AE4] to-[#083B9C] text-white px-4 py-3.5 flex items-center justify-between gap-3">
                  <span className="text-sm font-extrabold leading-snug break-words">{label}</span>
                  <button
                    type="button"
                    onClick={requestClose}
                    aria-label="إغلاق الكاميرا"
                    className="min-w-[44px] min-h-[44px] w-11 h-11 rounded-xl bg-white/15 hover:bg-white/25 flex items-center justify-center cursor-pointer shrink-0 transition-colors"
                  >
                    <X className="w-5 h-5" aria-hidden="true" />
                  </button>
                </div>
                <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 flex items-center justify-center bg-slate-950 sm:bg-transparent">
                  <div className="rounded-2xl overflow-hidden bg-slate-900 aspect-[3/4] sm:aspect-video w-full flex items-center justify-center">
                    {isStartingCamera && (
                      <span className="text-xs font-bold text-slate-300">جاري تشغيل الكاميرا...</span>
                    )}
                    <video
                      ref={videoRef}
                      autoPlay
                      playsInline
                      muted
                      className="w-full h-full object-cover"
                    />
                  </div>
                </div>
                <div className="sticky bottom-0 z-20 shrink-0 px-4 pt-3.5 pb-[max(1rem,env(safe-area-inset-bottom))] sm:p-4 border-t border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#11192C]/95 backdrop-blur-md flex gap-2">
                  <button
                    type="button"
                    onClick={handleTakeSnapshot}
                    className="flex-1 h-12 rounded-xl bg-gradient-to-r from-[#2B7AE4] to-[#083B9C] text-white font-extrabold text-sm flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Camera className="w-4 h-4" aria-hidden="true" />
                    <span>التقاط الصورة الآن</span>
                  </button>
                  <button
                    type="button"
                    onClick={requestClose}
                    className="h-12 px-4 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-bold text-xs cursor-pointer"
                  >
                    إلغاء
                  </button>
                </div>
              </>
            )}
          </FullScreenModal>
        )}
      </div>
    );
  }

  return (
    <div
      className={`rounded-2xl border p-3.5 space-y-2.5 transition-colors ${
        isCaptured
          ? 'bg-emerald-50/70 dark:bg-emerald-950/25 border-emerald-300 dark:border-emerald-800'
          : 'bg-slate-50/90 dark:bg-slate-900/70 border-slate-300 dark:border-slate-700'
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <div>
          <label
            htmlFor={id}
            className="block text-xs font-extrabold text-slate-900 dark:text-white"
          >
            {label}
          </label>
          {hint && <p className="shomali-subtext text-slate-500 dark:text-slate-400">{hint}</p>}
        </div>
        {isCaptured ? (
          <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-emerald-100 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300 shomali-badge font-extrabold shrink-0">
            <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
            <span>تم الالتقاط</span>
          </span>
        ) : (
          <span className="px-2 py-1 rounded-lg bg-amber-100 dark:bg-amber-950/60 text-[#9A6F1E] dark:text-[#F5D076] shomali-badge font-extrabold shrink-0">
            إجباري
          </span>
        )}
      </div>

      {hiddenInputs}

      {isCaptured && (
        <div className="relative rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900">
          <img
            src={value}
            alt={label}
            className="w-full h-32 object-cover"
          />
          <button
            type="button"
            onClick={() => onChange('')}
            aria-label={`حذف ${label}`}
            className="absolute top-2 left-2 w-8 h-8 rounded-lg bg-slate-900/75 hover:bg-red-600 text-white flex items-center justify-center cursor-pointer transition-colors"
          >
            <Trash2 className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      )}

      <div className="grid grid-cols-2 gap-2">
        <label
          htmlFor={id}
          className="h-10 px-3 rounded-xl bg-gradient-to-r from-[#2B7AE4] to-[#083B9C] hover:brightness-110 text-white font-extrabold text-xs flex items-center justify-center gap-1.5 cursor-pointer shadow-xs text-center whitespace-nowrap"
        >
          <Images className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{isCaptured ? 'تغيير من الاستوديو' : 'استوديو الصور'}</span>
        </label>

        <button
          type="button"
          onClick={handleOpenLiveCamera}
          className="h-10 px-3 rounded-xl bg-white dark:bg-slate-800 border border-[#C99535]/60 hover:bg-amber-50 dark:hover:bg-slate-700 text-[#083B9C] dark:text-[#F5D076] font-extrabold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
        >
          <Camera className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>كاميرا مباشرة</span>
        </button>
      </div>

      {captureError && (
        <p role="alert" className="shomali-subtext font-bold text-red-600 dark:text-red-400">
          {captureError}
        </p>
      )}

      {isCameraOpen && (
        <FullScreenModal
          onClose={handleCloseCamera}
          ariaLabel={`كاميرا ${label}`}
          zIndexClass="z-[80]"
          maxWidthClass="sm:max-w-md"
        >
          {({ requestClose }) => (
            <>
              <div className="sticky top-0 z-20 shrink-0 bg-gradient-to-r from-[#2B7AE4] to-[#083B9C] text-white px-4 py-3.5 flex items-center justify-between gap-3">
                <span className="text-sm font-extrabold leading-snug break-words">{label}</span>
                <button
                  type="button"
                  onClick={requestClose}
                  aria-label="إغلاق الكاميرا"
                  className="min-w-[44px] min-h-[44px] w-11 h-11 rounded-xl bg-white/15 hover:bg-white/25 flex items-center justify-center cursor-pointer shrink-0 transition-colors"
                >
                  <X className="w-5 h-5" aria-hidden="true" />
                </button>
              </div>
              <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 flex items-center justify-center bg-slate-950 sm:bg-transparent">
                <div className="rounded-2xl overflow-hidden bg-slate-900 aspect-[3/4] sm:aspect-video w-full flex items-center justify-center">
                  {isStartingCamera && (
                    <span className="text-xs font-bold text-slate-300">جاري تشغيل الكاميرا...</span>
                  )}
                  <video
                    ref={videoRef}
                    autoPlay
                    playsInline
                    muted
                    className="w-full h-full object-cover"
                  />
                </div>
              </div>
              <div className="sticky bottom-0 z-20 shrink-0 px-4 pt-3.5 pb-[max(1rem,env(safe-area-inset-bottom))] sm:p-4 border-t border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#11192C]/95 backdrop-blur-md flex gap-2">
                <button
                  type="button"
                  onClick={handleTakeSnapshot}
                  className="flex-1 h-12 rounded-xl bg-gradient-to-r from-[#2B7AE4] to-[#083B9C] text-white font-extrabold text-sm flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Camera className="w-4 h-4" aria-hidden="true" />
                  <span>التقاط الصورة الآن</span>
                </button>
                <button
                  type="button"
                  onClick={requestClose}
                  className="h-12 px-4 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-bold text-xs cursor-pointer"
                >
                  إلغاء
                </button>
              </div>
            </>
          )}
        </FullScreenModal>
      )}
    </div>
  );
}
