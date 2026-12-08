import {
  REEL_EXPORT_MAX_LONG_SIDE,
  REEL_EXPORT_MAX_OUTPUT_BYTES,
  REEL_EXPORT_MAX_SHORT_SIDE,
  REEL_EXPORT_MAX_SOURCE_BYTES,
  REEL_EXPORT_TARGET_FPS,
  REEL_EXPORT_TIMESLICE_MS,
  REEL_EXPORT_VIDEO_BITRATE_BPS,
  computeReelExportDimensions,
  computeReelFrameIntervalMs,
  finalizeChunksAndRelease,
  releaseCanvasBuffer,
  releaseMediaRecorderAndStreams,
  releaseVideoElementBuffer,
} from './reelVideoProcessor';

export type ShareWatermarkKind = 'product' | 'reel';

export interface ShareWatermarkOptions {
  kind: ShareWatermarkKind;
  storeName: string;
  appName?: string;
  ctaText?: string;
  showPlayIcon?: boolean;
  logoSrc?: string;
}

export interface WatermarkBadgeGeometry {
  canvasWidth: number;
  canvasHeight: number;
  padding: number;
  cardX: number;
  cardY: number;
  cardWidth: number;
  cardHeight: number;
  cardRadius: number;
  accentBarWidth: number;
  logoSize: number;
  logoX: number;
  logoY: number;
  textRightX: number;
  textMaxWidth: number;
  appFontSize: number;
  storeFontSize: number;
  ctaFontSize: number;
  appNameY: number;
  storeNameY: number;
  ctaY: number;
  appName: string;
  storeName: string;
  ctaText: string;
  showPlayIcon: boolean;
  playCenterX: number;
  playCenterY: number;
  playRadius: number;
}

export const DEFAULT_WATERMARK_APP_NAME = 'شوملي مول';
export const DEFAULT_WATERMARK_CTA_TEXT = 'اطلب الآن من تطبيقنا';
export const DEFAULT_WATERMARK_LOGO_SRC = '/pwa-192x192.png';
export const MAX_WATERMARK_CANVAS_SIDE = 1080;
/** Mobile-safe 720p @ 30fps ceiling (720x1280 portrait or 1280x720 landscape) to prevent browser OOM */
export const MAX_WATERMARK_VIDEO_SHORT_SIDE = REEL_EXPORT_MAX_SHORT_SIDE;
export const MAX_WATERMARK_VIDEO_LONG_SIDE = REEL_EXPORT_MAX_LONG_SIDE;
export const MAX_WATERMARK_VIDEO_CANVAS_SIDE = MAX_WATERMARK_VIDEO_LONG_SIDE;
export const WATERMARK_VIDEO_TARGET_FPS = REEL_EXPORT_TARGET_FPS;
export const WATERMARK_VIDEO_BITRATE_BPS = REEL_EXPORT_VIDEO_BITRATE_BPS;
export const MAX_WATERMARK_VIDEO_BYTES = REEL_EXPORT_MAX_SOURCE_BYTES;
export const MAX_WATERMARK_OUTPUT_VIDEO_BYTES = REEL_EXPORT_MAX_OUTPUT_BYTES;
export const MAX_WATERMARK_VIDEO_DURATION_SEC = 180;

const ARABIC_FONT_STACK =
  '"Cairo", "Tajawal", "Noto Sans Arabic", system-ui, -apple-system, "Segoe UI", sans-serif';

let cachedLogoImage: HTMLImageElement | null = null;
let inflightLogoPromise: Promise<HTMLImageElement | null> | null = null;

export function normalizeWatermarkOptions(options: ShareWatermarkOptions): Required<ShareWatermarkOptions> {
  const cleanStore = options.storeName.trim() || DEFAULT_WATERMARK_APP_NAME;
  const cleanApp = options.appName?.trim() || DEFAULT_WATERMARK_APP_NAME;
  const cleanCta = options.ctaText?.trim() || DEFAULT_WATERMARK_CTA_TEXT;
  return {
    kind: options.kind,
    storeName: cleanStore,
    appName: cleanApp,
    ctaText: cleanCta,
    showPlayIcon: options.showPlayIcon ?? options.kind === 'reel',
    logoSrc: options.logoSrc?.trim() || DEFAULT_WATERMARK_LOGO_SRC,
  };
}

export function buildWatermarkCacheKey(
  mediaUrl: string,
  options: ShareWatermarkOptions
): string {
  const norm = normalizeWatermarkOptions(options);
  return `${mediaUrl.trim()}::wm::${norm.kind}::${norm.storeName}::${norm.ctaText}::${norm.showPlayIcon ? 'play' : 'noplay'}`;
}

export function clampWatermarkCanvasDimensions(
  sourceWidth: number,
  sourceHeight: number,
  maxSide = MAX_WATERMARK_CANVAS_SIDE
): { width: number; height: number } {
  const safeW = Math.max(1, Math.round(Number.isFinite(sourceWidth) ? sourceWidth : 800));
  const safeH = Math.max(1, Math.round(Number.isFinite(sourceHeight) ? sourceHeight : 600));
  const longest = Math.max(safeW, safeH);
  if (longest <= maxSide) {
    return { width: safeW, height: safeH };
  }
  const scale = maxSide / longest;
  return {
    width: Math.max(1, Math.round(safeW * scale)),
    height: Math.max(1, Math.round(safeH * scale)),
  };
}

/**
 * Releases a temporary HTMLCanvasElement's GPU/RAM backing store immediately so mobile browsers
 * reclaim frame buffers right after export instead of spiking toward Out of Memory.
 */
export function releaseCanvasMemory(canvas: HTMLCanvasElement | null | undefined): void {
  releaseCanvasBuffer(canvas);
}

/**
 * Resolves Canvas output dimensions for video watermarking capped at 720p (max 720x1280 portrait
 * or 1280x720 landscape) while preserving the exact original aspect ratio (zero cropping!) and
 * encoder-safe even dimensions. Never upscales smaller videos.
 */
export function resolveWatermarkVideoCanvasDimensions(
  videoWidth: number,
  videoHeight: number,
  maxLongSide = MAX_WATERMARK_VIDEO_LONG_SIDE,
  maxShortSide = MAX_WATERMARK_VIDEO_SHORT_SIDE
): { width: number; height: number } {
  return computeReelExportDimensions(videoWidth, videoHeight, maxLongSide, maxShortSide);
}

/**
 * Computes a full Contain draw rectangle inside the target Canvas so zero pixels from
 * any edge of the source video are ever cropped or stretched.
 */
export function computeContainDrawRect(
  sourceWidth: number,
  sourceHeight: number,
  canvasWidth: number,
  canvasHeight: number
): { dx: number; dy: number; dw: number; dh: number } {
  const safeSw = Math.max(1, sourceWidth);
  const safeSh = Math.max(1, sourceHeight);
  const safeCw = Math.max(1, canvasWidth);
  const safeCh = Math.max(1, canvasHeight);

  const scale = Math.min(safeCw / safeSw, safeCh / safeSh);
  const dw = safeSw * scale;
  const dh = safeSh * scale;
  const dx = (safeCw - dw) / 2;
  const dy = (safeCh - dh) / 2;
  return { dx, dy, dw, dh };
}

/**
 * Computes accurate 0..99% playback progress directly from video.currentTime / video.duration
 * (100% is emitted strictly once MediaRecorder finishes exporting after video.onended).
 */
export function computeReelPlaybackProgressPercent(
  currentTimeSec: number,
  durationSec: number
): number {
  if (!Number.isFinite(currentTimeSec) || currentTimeSec <= 0) {
    return 0;
  }
  if (!Number.isFinite(durationSec) || durationSec <= 0) {
    return 0;
  }
  const ratio = Math.max(0, Math.min(1, currentTimeSec / durationSec));
  return Math.min(99, Math.round(ratio * 100));
}

export function truncateWatermarkLabel(label: string, maxChars: number): string {
  const clean = label.trim().replace(/\s+/g, ' ');
  if (clean.length <= maxChars) return clean;
  if (maxChars <= 3) return clean.slice(0, maxChars);
  return `${clean.slice(0, maxChars - 1).trimEnd()}…`;
}

/**
 * Pure responsive geometry calculator for the bottom-right RTL Shomali Mall watermark badge
 * and optional centered Play button overlay for Reel cover images.
 */
export function computeWatermarkLayout(
  canvasWidth: number,
  canvasHeight: number,
  options: ShareWatermarkOptions
): WatermarkBadgeGeometry {
  const w = Math.max(120, Math.round(canvasWidth));
  const h = Math.max(120, Math.round(canvasHeight));
  const minSide = Math.min(w, h);
  const norm = normalizeWatermarkOptions(options);

  const padding = Math.max(12, Math.round(minSide * 0.032));
  const appFontSize = Math.max(11, Math.min(24, Math.round(minSide * 0.026)));
  const storeFontSize = Math.max(13, Math.min(28, Math.round(minSide * 0.032)));
  const ctaFontSize = Math.max(10, Math.min(20, Math.round(minSide * 0.022)));

  const logoSize = Math.max(36, Math.min(72, Math.round(minSide * 0.092)));
  const innerPadX = Math.max(12, Math.round(logoSize * 0.28));
  const innerPadY = Math.max(10, Math.round(logoSize * 0.22));
  const gapBetweenLogoAndText = Math.max(10, Math.round(logoSize * 0.24));
  const accentBarWidth = Math.max(4, Math.round(logoSize * 0.09));

  const cardHeight = Math.max(
    logoSize + innerPadY * 2,
    Math.round(appFontSize * 1.35 + storeFontSize * 1.45 + ctaFontSize * 1.35 + innerPadY * 2)
  );

  const maxAllowedCardWidth = Math.max(160, w - padding * 2);
  const idealCardWidth = Math.round(
    Math.min(maxAllowedCardWidth, Math.max(minSide * 0.56, logoSize + storeFontSize * 12.5))
  );
  const cardWidth = Math.min(maxAllowedCardWidth, Math.max(160, idealCardWidth));
  const cardRadius = Math.max(12, Math.round(cardHeight * 0.22));

  // Position cleanly in the bottom-right corner (natural RTL anchor)
  const cardX = Math.max(padding, w - padding - cardWidth);
  const cardY = Math.max(padding, h - padding - cardHeight);

  // Inside the badge (RTL): accent bar on right edge -> logo -> text aligned right
  const logoX = cardX + cardWidth - accentBarWidth - innerPadX - logoSize;
  const logoY = cardY + Math.round((cardHeight - logoSize) / 2);

  const textRightX = logoX - gapBetweenLogoAndText;
  const textMaxWidth = Math.max(60, textRightX - (cardX + innerPadX));

  const contentCenterY = cardY + cardHeight / 2;
  const lineSpacing = Math.round(storeFontSize * 1.24);
  const appNameY = Math.round(contentCenterY - lineSpacing * 0.92);
  const storeNameY = Math.round(contentCenterY + Math.round(storeFontSize * 0.06));
  const ctaY = Math.round(contentCenterY + lineSpacing * 0.96);

  const playRadius = Math.max(28, Math.min(68, Math.round(minSide * 0.11)));

  return {
    canvasWidth: w,
    canvasHeight: h,
    padding,
    cardX,
    cardY,
    cardWidth,
    cardHeight,
    cardRadius,
    accentBarWidth,
    logoSize,
    logoX,
    logoY,
    textRightX,
    textMaxWidth,
    appFontSize,
    storeFontSize,
    ctaFontSize,
    appNameY,
    storeNameY,
    ctaY,
    appName: truncateWatermarkLabel(norm.appName, 24),
    storeName: truncateWatermarkLabel(norm.storeName, 32),
    ctaText: truncateWatermarkLabel(norm.ctaText, 36),
    showPlayIcon: norm.showPlayIcon,
    playCenterX: Math.round(w / 2),
    playCenterY: Math.round(h * 0.45),
    playRadius,
  };
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number
): void {
  const r = Math.min(radius, width / 2, height / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + width - r, y);
  ctx.quadraticCurveTo(x + width, y, x + width, y + r);
  ctx.lineTo(x + width, y + height - r);
  ctx.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
  ctx.lineTo(x + r, y + height);
  ctx.quadraticCurveTo(x, y + height, x, y + height - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function fitCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let trimmed = text;
  while (trimmed.length > 3 && ctx.measureText(`${trimmed}…`).width > maxWidth) {
    trimmed = trimmed.slice(0, -1);
  }
  return `${trimmed.trimEnd()}…`;
}

function drawFallbackBrandMonogram(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number
): void {
  const grad = ctx.createLinearGradient(x, y, x + size, y + size);
  grad.addColorStop(0, '#2B7AE4');
  grad.addColorStop(1, '#083B9C');
  drawRoundedRectPath(ctx, x, y, size, size, Math.round(size * 0.24));
  ctx.fillStyle = grad;
  ctx.fill();

  ctx.save();
  ctx.fillStyle = '#F5D076';
  ctx.font = `900 ${Math.round(size * 0.54)}px ${ARABIC_FONT_STACK}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('ش', x + size / 2, y + size / 2 + 1);
  ctx.restore();
}

export async function preloadWatermarkLogo(
  logoSrc = DEFAULT_WATERMARK_LOGO_SRC
): Promise<HTMLImageElement | null> {
  if (typeof window === 'undefined' || typeof Image === 'undefined') {
    return null;
  }
  if (cachedLogoImage && cachedLogoImage.complete && cachedLogoImage.naturalWidth > 0) {
    return cachedLogoImage;
  }
  if (inflightLogoPromise) {
    return inflightLogoPromise;
  }

  inflightLogoPromise = new Promise<HTMLImageElement | null>((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    const timer = window.setTimeout(() => {
      resolve(null);
    }, 2500);

    img.onload = () => {
      window.clearTimeout(timer);
      if (img.naturalWidth > 0) {
        cachedLogoImage = img;
        resolve(img);
      } else {
        resolve(null);
      }
    };
    img.onerror = () => {
      window.clearTimeout(timer);
      resolve(null);
    };
    img.src = logoSrc;
  }).finally(() => {
    inflightLogoPromise = null;
  });

  return inflightLogoPromise;
}

/**
 * Draws the semi-transparent Shomali Mall + Store Name + CTA watermark overlay
 * (and optional centered ▶ Play badge for Reel cover snapshots) onto a 2D Canvas context.
 */
export function drawShareWatermarkOverlay(
  ctx: CanvasRenderingContext2D,
  canvasWidth: number,
  canvasHeight: number,
  options: ShareWatermarkOptions,
  logoImage?: HTMLImageElement | null
): WatermarkBadgeGeometry {
  const layout = computeWatermarkLayout(canvasWidth, canvasHeight, options);

  ctx.save();

  // 1. Soft bottom scrim gradient so the watermark remains legible on bright photos
  const scrimTop = Math.max(0, canvasHeight - Math.round(layout.cardHeight * 2.1));
  const scrimGrad = ctx.createLinearGradient(0, scrimTop, 0, canvasHeight);
  scrimGrad.addColorStop(0, 'rgba(6, 12, 26, 0)');
  scrimGrad.addColorStop(1, 'rgba(6, 12, 26, 0.56)');
  ctx.fillStyle = scrimGrad;
  ctx.fillRect(0, scrimTop, canvasWidth, canvasHeight - scrimTop);

  // 2. Optional centered translucent Play (▶) button for Reel cover shares
  if (layout.showPlayIcon) {
    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
    ctx.shadowBlur = Math.round(layout.playRadius * 0.45);
    ctx.shadowOffsetY = Math.round(layout.playRadius * 0.12);

    ctx.beginPath();
    ctx.arc(layout.playCenterX, layout.playCenterY, layout.playRadius, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(9, 17, 34, 0.62)';
    ctx.fill();

    ctx.lineWidth = Math.max(2.5, Math.round(layout.playRadius * 0.075));
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
    ctx.stroke();

    // Optically centered white Play triangle
    const triRadius = layout.playRadius * 0.44;
    const offsetX = layout.playRadius * 0.08;
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;
    ctx.beginPath();
    ctx.moveTo(layout.playCenterX + triRadius + offsetX, layout.playCenterY);
    ctx.lineTo(
      layout.playCenterX - triRadius * 0.72 + offsetX,
      layout.playCenterY - triRadius * 0.86
    );
    ctx.lineTo(
      layout.playCenterX - triRadius * 0.72 + offsetX,
      layout.playCenterY + triRadius * 0.86
    );
    ctx.closePath();
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.restore();
  }

  // 3. Semi-transparent dark brand badge in the bottom-right corner
  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.42)';
  ctx.shadowBlur = 18;
  ctx.shadowOffsetY = 6;
  drawRoundedRectPath(
    ctx,
    layout.cardX,
    layout.cardY,
    layout.cardWidth,
    layout.cardHeight,
    layout.cardRadius
  );
  const badgeGrad = ctx.createLinearGradient(
    layout.cardX,
    layout.cardY,
    layout.cardX + layout.cardWidth,
    layout.cardY + layout.cardHeight
  );
  badgeGrad.addColorStop(0, 'rgba(11, 20, 40, 0.76)');
  badgeGrad.addColorStop(1, 'rgba(8, 35, 92, 0.82)');
  ctx.fillStyle = badgeGrad;
  ctx.fill();
  ctx.restore();

  // Subtle translucent border around the badge
  drawRoundedRectPath(
    ctx,
    layout.cardX,
    layout.cardY,
    layout.cardWidth,
    layout.cardHeight,
    layout.cardRadius
  );
  ctx.lineWidth = Math.max(1.25, Math.round(layout.canvasWidth * 0.0018));
  ctx.strokeStyle = 'rgba(245, 208, 118, 0.48)';
  ctx.stroke();

  // Brand accent stripe on the right edge (clipped neatly inside badge)
  ctx.save();
  drawRoundedRectPath(
    ctx,
    layout.cardX,
    layout.cardY,
    layout.cardWidth,
    layout.cardHeight,
    layout.cardRadius
  );
  ctx.clip();
  const accentGrad = ctx.createLinearGradient(
    0,
    layout.cardY,
    0,
    layout.cardY + layout.cardHeight
  );
  accentGrad.addColorStop(0, '#F5D076');
  accentGrad.addColorStop(1, '#2B7AE4');
  ctx.fillStyle = accentGrad;
  ctx.fillRect(
    layout.cardX + layout.cardWidth - layout.accentBarWidth,
    layout.cardY,
    layout.accentBarWidth,
    layout.cardHeight
  );
  ctx.restore();

  // 4. Mini App Logo inside rounded tile
  const logoRadius = Math.round(layout.logoSize * 0.24);
  if (logoImage && logoImage.complete && logoImage.naturalWidth > 0) {
    ctx.save();
    drawRoundedRectPath(ctx, layout.logoX, layout.logoY, layout.logoSize, layout.logoSize, logoRadius);
    ctx.clip();
    ctx.fillStyle = '#0B1630';
    ctx.fillRect(layout.logoX, layout.logoY, layout.logoSize, layout.logoSize);
    ctx.drawImage(logoImage, layout.logoX, layout.logoY, layout.logoSize, layout.logoSize);
    ctx.restore();

    drawRoundedRectPath(ctx, layout.logoX, layout.logoY, layout.logoSize, layout.logoSize, logoRadius);
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = 'rgba(245, 208, 118, 0.72)';
    ctx.stroke();
  } else {
    drawFallbackBrandMonogram(ctx, layout.logoX, layout.logoY, layout.logoSize);
  }

  // 5. RTL Typography: App Name (gold), Store Name (bright white), CTA (soft icy blue)
  ctx.save();
  if ('direction' in ctx) {
    ctx.direction = 'rtl';
  }
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';

  // App Name
  ctx.font = `800 ${layout.appFontSize}px ${ARABIC_FONT_STACK}`;
  ctx.fillStyle = '#F5D076';
  const appText = fitCanvasText(ctx, layout.appName, layout.textMaxWidth);
  ctx.fillText(appText, layout.textRightX, layout.appNameY);

  // Store Name
  ctx.font = `900 ${layout.storeFontSize}px ${ARABIC_FONT_STACK}`;
  ctx.fillStyle = '#FFFFFF';
  const storeText = fitCanvasText(ctx, layout.storeName, layout.textMaxWidth);
  ctx.fillText(storeText, layout.textRightX, layout.storeNameY);

  // Call-to-action phrase
  ctx.font = `700 ${layout.ctaFontSize}px ${ARABIC_FONT_STACK}`;
  ctx.fillStyle = 'rgba(219, 234, 254, 0.94)';
  const ctaText = fitCanvasText(ctx, layout.ctaText, layout.textMaxWidth);
  ctx.fillText(ctaText, layout.textRightX, layout.ctaY);

  ctx.restore();
  ctx.restore();

  return layout;
}

function loadImageFromBlob(blob: Blob): Promise<HTMLImageElement | null> {
  if (typeof window === 'undefined' || typeof Image === 'undefined' || typeof URL === 'undefined') {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    const objectUrl = URL.createObjectURL(blob);
    const img = new Image();
    const cleanup = () => {
      try {
        URL.revokeObjectURL(objectUrl);
      } catch {
        // ignore
      }
    };
    const timer = window.setTimeout(() => {
      cleanup();
      resolve(null);
    }, 4500);

    img.onload = () => {
      window.clearTimeout(timer);
      cleanup();
      resolve(img.naturalWidth > 0 && img.naturalHeight > 0 ? img : null);
    };
    img.onerror = () => {
      window.clearTimeout(timer);
      cleanup();
      resolve(null);
    };
    img.src = objectUrl;
  });
}

function canvasToJpegFile(
  canvas: HTMLCanvasElement,
  fileBaseName: string,
  maxBytes: number,
  quality = 0.9
): Promise<File | null> {
  if (typeof File === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      canvas.toBlob(
        (blob) => {
          if (!blob || blob.size === 0 || blob.size > maxBytes) {
            resolve(null);
            return;
          }
          const cleanBase = fileBaseName.replace(/\.[a-z0-9]+$/i, '') || 'shomali-share';
          resolve(new File([blob], `${cleanBase}.jpg`, { type: 'image/jpeg' }));
        },
        'image/jpeg',
        quality
      );
    } catch {
      resolve(null);
    }
  });
}

/**
 * Composites the Shomali Mall + Store Name + CTA watermark onto an image Blob
 * using an offscreen HTML5 Canvas and returns a ready-to-share JPEG File.
 * Returns null safely in non-browser/SSR environments or on tainted/invalid images.
 */
export async function createWatermarkedImageFileFromBlob(
  sourceBlob: Blob,
  options: ShareWatermarkOptions,
  fileBaseName = 'shomali-product-share',
  maxBytes = 2 * 1024 * 1024
): Promise<File | null> {
  if (typeof document === 'undefined' || typeof File === 'undefined') {
    return null;
  }

  try {
    const [img, logo] = await Promise.all([
      loadImageFromBlob(sourceBlob),
      preloadWatermarkLogo(options.logoSrc),
    ]);
    if (!img) return null;

    const { width, height } = clampWatermarkCanvasDimensions(
      img.naturalWidth,
      img.naturalHeight
    );

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      releaseCanvasMemory(canvas);
      return null;
    }

    try {
      ctx.drawImage(img, 0, 0, width, height);
      drawShareWatermarkOverlay(ctx, width, height, options, logo);

      const primary = await canvasToJpegFile(canvas, fileBaseName, maxBytes, 0.9);
      if (primary) return primary;
      return await canvasToJpegFile(canvas, fileBaseName, maxBytes, 0.78);
    } finally {
      releaseCanvasMemory(canvas);
    }
  } catch {
    return null;
  }
}

/**
 * Captures an HD frame from an active <video> element and burns the Shomali Mall
 * Reel watermark (logo + store name + CTA + centered ▶ play icon) onto it via Canvas.
 */
export async function createWatermarkedReelFrameFile(
  video: HTMLVideoElement,
  options: ShareWatermarkOptions,
  fileBaseName = 'shomali-reel-cover',
  maxBytes = 2 * 1024 * 1024
): Promise<File | null> {
  if (
    typeof document === 'undefined' ||
    typeof File === 'undefined' ||
    video.readyState < 2 ||
    !video.videoWidth ||
    !video.videoHeight
  ) {
    return null;
  }

  try {
    const logo = await preloadWatermarkLogo(options.logoSrc);
    const { width, height } = clampWatermarkCanvasDimensions(
      video.videoWidth,
      video.videoHeight
    );

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      releaseCanvasMemory(canvas);
      return null;
    }

    try {
      ctx.drawImage(video, 0, 0, width, height);
      drawShareWatermarkOverlay(
        ctx,
        width,
        height,
        { ...options, kind: 'reel', showPlayIcon: options.showPlayIcon ?? true },
        logo
      );

      const primary = await canvasToJpegFile(canvas, fileBaseName, maxBytes, 0.9);
      if (primary) return primary;
      return await canvasToJpegFile(canvas, fileBaseName, maxBytes, 0.78);
    } finally {
      releaseCanvasMemory(canvas);
    }
  } catch {
    return null;
  }
}

export interface ReelRecorderMimeInfo {
  mimeType: string;
  fileExtension: 'mp4' | 'webm';
  normalizedType: 'video/mp4' | 'video/webm';
  fileName: 'reel.mp4' | 'reel.webm';
  supportsAudio: boolean;
}

export type ReelWatermarkStage = 'loading' | 'recording' | 'fallback' | 'ready';

export interface ReelWatermarkProgress {
  percent: number;
  stage: ReelWatermarkStage;
}

export interface PreparedReelShareMedia {
  file: File | null;
  mediaKind: 'video' | 'image' | 'none';
  watermarked: boolean;
  usedFallbackCover: boolean;
}

const REEL_RECORDER_AUDIO_VIDEO_CANDIDATES: ReadonlyArray<ReelRecorderMimeInfo> = [
  {
    mimeType: 'video/mp4;codecs=avc1,mp4a.40.2',
    fileExtension: 'mp4',
    normalizedType: 'video/mp4',
    fileName: 'reel.mp4',
    supportsAudio: true,
  },
  {
    mimeType: 'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
    fileExtension: 'mp4',
    normalizedType: 'video/mp4',
    fileName: 'reel.mp4',
    supportsAudio: true,
  },
  {
    mimeType: 'video/webm;codecs=vp8,opus',
    fileExtension: 'webm',
    normalizedType: 'video/webm',
    fileName: 'reel.webm',
    supportsAudio: true,
  },
  {
    mimeType: 'video/mp4;codecs=avc1,opus',
    fileExtension: 'mp4',
    normalizedType: 'video/mp4',
    fileName: 'reel.mp4',
    supportsAudio: true,
  },
  {
    mimeType: 'video/webm;codecs=vp9,opus',
    fileExtension: 'webm',
    normalizedType: 'video/webm',
    fileName: 'reel.webm',
    supportsAudio: true,
  },
  {
    mimeType: 'video/webm',
    fileExtension: 'webm',
    normalizedType: 'video/webm',
    fileName: 'reel.webm',
    supportsAudio: true,
  },
];

const REEL_RECORDER_VIDEO_ONLY_CANDIDATES: ReadonlyArray<ReelRecorderMimeInfo> = [
  {
    mimeType: 'video/webm;codecs=vp8',
    fileExtension: 'webm',
    normalizedType: 'video/webm',
    fileName: 'reel.webm',
    supportsAudio: false,
  },
  {
    mimeType: 'video/mp4;codecs=avc1',
    fileExtension: 'mp4',
    normalizedType: 'video/mp4',
    fileName: 'reel.mp4',
    supportsAudio: false,
  },
  {
    mimeType: 'video/mp4;codecs=avc1.42E01E',
    fileExtension: 'mp4',
    normalizedType: 'video/mp4',
    fileName: 'reel.mp4',
    supportsAudio: false,
  },
  {
    mimeType: 'video/mp4',
    fileExtension: 'mp4',
    normalizedType: 'video/mp4',
    fileName: 'reel.mp4',
    supportsAudio: false,
  },
  {
    mimeType: 'video/webm',
    fileExtension: 'webm',
    normalizedType: 'video/webm',
    fileName: 'reel.webm',
    supportsAudio: false,
  },
];

/**
 * Resolves the best lightweight native MediaRecorder MIME type (preferring hardware-accelerated
 * MP4/H.264 and lightweight VP8 over heavy software encoders), matching whether the source video
 * actually contains an audio track.
 */
export function resolveSupportedReelRecorderMime(
  isTypeSupportedFn?: (mime: string) => boolean,
  options?: { preferAudio?: boolean }
): ReelRecorderMimeInfo | null {
  const checker =
    isTypeSupportedFn ??
    (typeof MediaRecorder !== 'undefined' && typeof MediaRecorder.isTypeSupported === 'function'
      ? (mime: string) => MediaRecorder.isTypeSupported(mime)
      : null);

  if (!checker) {
    return null;
  }

  const preferAudio = options?.preferAudio ?? true;
  const candidates = preferAudio
    ? [...REEL_RECORDER_AUDIO_VIDEO_CANDIDATES, ...REEL_RECORDER_VIDEO_ONLY_CANDIDATES]
    : [...REEL_RECORDER_VIDEO_ONLY_CANDIDATES, ...REEL_RECORDER_AUDIO_VIDEO_CANDIDATES];

  for (const candidate of candidates) {
    try {
      if (checker(candidate.mimeType)) {
        return candidate;
      }
    } catch {
      // Ignore unsupported codec query exceptions
    }
  }
  return null;
}

/**
 * Non-destructively detects whether a loaded <video> element contains an audio track.
 * IMPORTANT: Never stops live video tracks on captureStream(), as stopping them freezes decoding.
 */
function detectVideoElementHasAudio(video: HTMLVideoElement): boolean {
  const extended = video as HTMLVideoElement & {
    mozHasAudio?: boolean;
    webkitAudioDecodedByteCount?: number;
    audioTracks?: { length: number };
    captureStream?: () => MediaStream;
    mozCaptureStream?: () => MediaStream;
  };

  if (typeof extended.mozHasAudio === 'boolean') {
    return extended.mozHasAudio;
  }
  if (extended.audioTracks && typeof extended.audioTracks.length === 'number') {
    return extended.audioTracks.length > 0;
  }
  if (typeof extended.webkitAudioDecodedByteCount === 'number' && extended.webkitAudioDecodedByteCount > 0) {
    return true;
  }
  try {
    const stream = extended.captureStream?.() ?? extended.mozCaptureStream?.();
    if (stream) {
      return stream.getAudioTracks().length > 0;
    }
  } catch {
    // Fallback to false if captureStream throws on unloaded element
  }
  return false;
}

/**
 * Returns true when the current browser supports Canvas captureStream + MediaRecorder
 * video recording so we can burn the Shomali Mall watermark directly onto the video file.
 */
export function isReelVideoWatermarkRecordingSupported(env?: {
  hasCanvasCaptureStream?: boolean;
  isTypeSupported?: (mime: string) => boolean;
}): boolean {
  const hasCaptureStream =
    env?.hasCanvasCaptureStream ??
    (typeof HTMLCanvasElement !== 'undefined' &&
      typeof HTMLCanvasElement.prototype.captureStream === 'function');
  if (!hasCaptureStream) {
    return false;
  }
  return resolveSupportedReelRecorderMime(env?.isTypeSupported) !== null;
}

/**
 * Plays a Reel video Blob off-screen from start (currentTime = 0) to natural end (onended),
 * preserving the full native video dimensions (no cropping, Contain scaling) and full duration
 * (no premature wall-clock cutoff), burning the Shomali Mall corner watermark onto every frame,
 * preserving audio silently when supported, and reporting accurate 0..100% progress.
 */
export async function createWatermarkedReelVideoFile(
  sourceVideoBlob: Blob,
  options: ShareWatermarkOptions,
  config?: {
    signal?: AbortSignal;
    maxBytes?: number;
    maxOutputBytes?: number;
    durationHintSec?: number;
    onProgress?: (percent: number) => void;
  }
): Promise<File | null> {
  if (
    typeof document === 'undefined' ||
    typeof window === 'undefined' ||
    typeof File === 'undefined' ||
    typeof URL === 'undefined' ||
    typeof HTMLCanvasElement === 'undefined' ||
    typeof HTMLCanvasElement.prototype.captureStream !== 'function'
  ) {
    return null;
  }

  const maxBytes = config?.maxBytes ?? MAX_WATERMARK_VIDEO_BYTES;
  const maxOutputBytes = config?.maxOutputBytes ?? MAX_WATERMARK_OUTPUT_VIDEO_BYTES;

  if (sourceVideoBlob.size === 0 || sourceVideoBlob.size > maxBytes) {
    return null;
  }

  const initialMimeCheck = resolveSupportedReelRecorderMime();
  if (!initialMimeCheck) {
    return null;
  }
  if (config?.signal?.aborted) {
    return null;
  }

  const logo = await preloadWatermarkLogo(options.logoSrc);
  if (config?.signal?.aborted) {
    return null;
  }

  const objectUrl = URL.createObjectURL(sourceVideoBlob);
  const video = document.createElement('video');
  video.muted = true;
  video.loop = false;
  video.playsInline = true;
  video.preload = 'auto';
  video.crossOrigin = 'anonymous';
  video.setAttribute('aria-hidden', 'true');
  // Mount invisibly INSIDE the viewport and ABOVE any modal backdrop (zIndex max, 1x1px,
  // opacity 0.005, pointer-events: none) so Chromium/WebKit compositor occlusion culling
  // never freezes video frame decoding on frame 0 while the share modal is open.
  video.style.position = 'fixed';
  video.style.left = '0px';
  video.style.top = '0px';
  video.style.width = '1px';
  video.style.height = '1px';
  video.style.opacity = '0.005';
  video.style.pointerEvents = 'none';
  video.style.zIndex = '2147483647';
  document.body?.appendChild(video);
  video.src = objectUrl;

  let rafId: number | null = null;
  let flushTimerId: number | null = null;
  let warmupIntervalId: number | null = null;
  let warmupTimeoutId: number | null = null;
  let recorder: MediaRecorder | null = null;
  let canvas: HTMLCanvasElement | null = null;
  let canvasStream: MediaStream | null = null;
  let audioContext: AudioContext | null = null;
  let audioDestStream: MediaStream | null = null;
  let lastReportedPct = -1;
  let objectUrlRevoked = false;

  const reportProgress = (pct: number) => {
    const clamped = Math.max(0, Math.min(100, Math.round(pct)));
    if (clamped > lastReportedPct) {
      lastReportedPct = clamped;
      config?.onProgress?.(clamped);
    }
  };

  const cleanup = () => {
    if (rafId !== null) {
      window.cancelAnimationFrame(rafId);
      rafId = null;
    }
    if (flushTimerId !== null) {
      window.clearTimeout(flushTimerId);
      flushTimerId = null;
    }
    if (warmupIntervalId !== null) {
      window.clearInterval(warmupIntervalId);
      warmupIntervalId = null;
    }
    if (warmupTimeoutId !== null) {
      window.clearTimeout(warmupTimeoutId);
      warmupTimeoutId = null;
    }
    releaseMediaRecorderAndStreams({
      recorder,
      streams: [canvasStream, audioDestStream],
      audioContext,
    });
    recorder = null;
    canvasStream = null;
    audioDestStream = null;
    audioContext = null;

    releaseVideoElementBuffer(video, !objectUrlRevoked ? objectUrl : null);
    objectUrlRevoked = true;

    releaseCanvasMemory(canvas);
    canvas = null;
  };

  try {
    // Wait for first frame / metadata to load so videoWidth & videoHeight are exact
    const videoReady = await new Promise<boolean>((resolve) => {
      let done = false;
      const finish = (ok: boolean) => {
        if (done) return;
        done = true;
        window.clearTimeout(loadTimeout);
        config?.signal?.removeEventListener('abort', onAbort);
        resolve(ok);
      };
      const loadTimeout = window.setTimeout(() => finish(video.videoWidth > 0 && video.videoHeight > 0), 10_000);
      const onAbort = () => finish(false);
      config?.signal?.addEventListener('abort', onAbort, { once: true });

      const checkReady = () => {
        if (video.videoWidth > 0 && video.videoHeight > 0 && video.readyState >= 2) {
          finish(true);
        }
      };

      video.onloadedmetadata = () => {
        if (video.readyState >= 2 && video.videoWidth > 0 && video.videoHeight > 0) {
          finish(true);
        }
      };
      video.onloadeddata = checkReady;
      video.oncanplay = checkReady;
      video.onerror = () => finish(false);
    });

    if (!videoReady || config?.signal?.aborted || !video.videoWidth || !video.videoHeight) {
      cleanup();
      return null;
    }

    // Ensure playback begins cleanly from 0.000s
    try {
      video.currentTime = 0;
    } catch {
      // ignore if already at start
    }

    const hasFiniteDuration = Number.isFinite(video.duration) && video.duration > 0;
    const hintDuration =
      config?.durationHintSec && Number.isFinite(config.durationHintSec) && config.durationHintSec > 0
        ? config.durationHintSec
        : 0;
    const progressDurationSec = hasFiniteDuration ? video.duration : hintDuration;

    reportProgress(0);

    // Cap output canvas to mobile-safe 720p (720x1280 portrait / 1280x720 landscape) while
    // preserving exact aspect ratio (Contain draw, zero cropping) and encoder-safe even dimensions.
    const { width, height } = resolveWatermarkVideoCanvasDimensions(
      video.videoWidth,
      video.videoHeight,
      MAX_WATERMARK_VIDEO_LONG_SIDE,
      MAX_WATERMARK_VIDEO_SHORT_SIDE
    );
    canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) {
      cleanup();
      return null;
    }

    const videoWatermarkOpts: ShareWatermarkOptions = {
      ...options,
      kind: 'reel',
      showPlayIcon: false,
    };

    const paintCurrentVideoFrame = () => {
      if (!canvas || video.readyState < 2 || !video.videoWidth || !video.videoHeight) {
        return;
      }
      const rect = computeContainDrawRect(video.videoWidth, video.videoHeight, width, height);
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, width, height);
      ctx.drawImage(
        video,
        0,
        0,
        video.videoWidth,
        video.videoHeight,
        rect.dx,
        rect.dy,
        rect.dw,
        rect.dh
      );
      drawShareWatermarkOverlay(ctx, width, height, videoWatermarkOpts, logo);
    };

    // Paint initial frame 0 before starting capture so output starts cleanly with zero black lead-in
    paintCurrentVideoFrame();

    canvasStream = canvas.captureStream(WATERMARK_VIDEO_TARGET_FPS);
    const outputTracks: MediaStreamTrack[] = [...canvasStream.getVideoTracks()];

    // Only attach an audio track if the source video genuinely contains audio.
    // Connecting a silent video to WebAudio creates an empty audio track that can stall MediaRecorder.
    const sourceHasAudio = detectVideoElementHasAudio(video);
    let hasAttachedAudio = false;
    let mimeInfo = resolveSupportedReelRecorderMime(undefined, { preferAudio: sourceHasAudio });
    if (!mimeInfo) {
      cleanup();
      return null;
    }

    if (sourceHasAudio && mimeInfo.supportsAudio) {
      try {
        const AudioCtxCtor =
          window.AudioContext ||
          (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (AudioCtxCtor) {
          const candidateCtx = new AudioCtxCtor();
          if (candidateCtx.state === 'suspended') {
            try {
              await Promise.race([
                candidateCtx.resume(),
                new Promise<void>((resolve) => window.setTimeout(resolve, 350)),
              ]);
            } catch {
              // ignore autoplay restriction
            }
          }
          if (candidateCtx.state === 'running') {
            audioContext = candidateCtx;
            const sourceNode = audioContext.createMediaElementSource(video);
            const destination = audioContext.createMediaStreamDestination();
            sourceNode.connect(destination);
            audioDestStream = destination.stream;
            const audioTracks = audioDestStream.getAudioTracks();
            if (audioTracks.length > 0) {
              audioTracks.forEach((track) => outputTracks.push(track));
              video.muted = false;
              hasAttachedAudio = true;
            }
          } else {
            try {
              void candidateCtx.close();
            } catch {
              // ignore
            }
          }
        }
      } catch {
        // Fall back to video.captureStream() or video-only below
      }

      if (!hasAttachedAudio) {
        try {
          const videoCaptureStream = (
            video as HTMLVideoElement & { captureStream?: () => MediaStream }
          ).captureStream?.();
          if (videoCaptureStream) {
            for (const audioTrack of videoCaptureStream.getAudioTracks()) {
              outputTracks.push(audioTrack);
              hasAttachedAudio = true;
            }
          }
        } catch {
          // Video-only stream fallback is fine
        }
      }

      // If we couldn't attach an audio track after all, pick the best video-only codec
      if (!hasAttachedAudio) {
        const videoOnlyMime = resolveSupportedReelRecorderMime(undefined, { preferAudio: false });
        if (videoOnlyMime) {
          mimeInfo = videoOnlyMime;
        }
      }
    }

    const combinedStream = new MediaStream(outputTracks);
    let chunks: BlobPart[] = [];
    let accumulatedBytes = 0;
    try {
      recorder = new MediaRecorder(combinedStream, {
        mimeType: mimeInfo.mimeType,
        videoBitsPerSecond: WATERMARK_VIDEO_BITRATE_BPS,
      });
    } catch {
      try {
        recorder = new MediaRecorder(canvasStream, {
          mimeType: mimeInfo.mimeType,
          videoBitsPerSecond: WATERMARK_VIDEO_BITRATE_BPS,
        });
      } catch {
        recorder = new MediaRecorder(canvasStream);
      }
    }

    const recordedFile = await new Promise<File | null>((resolve) => {
      let settled = false;
      let stoppingForEnd = false;
      let lastPaintTs = 0;
      const minFrameIntervalMs = computeReelFrameIntervalMs(WATERMARK_VIDEO_TARGET_FPS);

      const buildAndClearFile = (): File | null => {
        const file = finalizeChunksAndRelease(
          chunks,
          mimeInfo.fileName,
          mimeInfo.normalizedType,
          maxOutputBytes
        );
        chunks = [];
        return file;
      };

      const finish = (result: File | null) => {
        if (settled) return;
        settled = true;
        chunks.length = 0;
        chunks = [];
        config?.signal?.removeEventListener('abort', onAbort);
        resolve(result);
      };

      const onAbort = () => {
        finish(null);
      };
      config?.signal?.addEventListener('abort', onAbort, { once: true });

      if (!recorder) {
        finish(null);
        return;
      }

      const stopRecorderAfterEnd = () => {
        if (settled || stoppingForEnd) return;
        stoppingForEnd = true;

        // Paint the final frame and allow the native encoder a brief flush window
        // before calling recorder.stop() (which flushes remaining packets cleanly into ondataavailable).
        paintCurrentVideoFrame();
        reportProgress(99);

        flushTimerId = window.setTimeout(() => {
          flushTimerId = null;
          if (settled) return;
          paintCurrentVideoFrame();
          try {
            if (recorder && recorder.state !== 'inactive') {
              recorder.stop();
            } else {
              finish(buildAndClearFile());
            }
          } catch {
            finish(null);
          }
        }, 220);
      };

      recorder.ondataavailable = (ev) => {
        if (settled || !ev.data || ev.data.size === 0) return;
        accumulatedBytes += ev.data.size;
        if (accumulatedBytes > maxOutputBytes) {
          // Abort cleanly before RAM spikes over mobile output cap
          chunks.length = 0;
          finish(null);
          return;
        }
        chunks.push(ev.data);
      };

      recorder.onerror = () => {
        finish(null);
      };

      recorder.onstop = () => {
        if (config?.signal?.aborted || chunks.length === 0) {
          finish(null);
          return;
        }
        const finalFile = buildAndClearFile();
        if (finalFile) {
          reportProgress(100);
        }
        finish(finalFile);
      };

      const updateProgressFromVideo = () => {
        const dur =
          Number.isFinite(video.duration) && video.duration > 0
            ? video.duration
            : progressDurationSec;
        if (dur > 0) {
          reportProgress(computeReelPlaybackProgressPercent(video.currentTime, dur));
        }
      };

      video.ontimeupdate = updateProgressFromVideo;
      video.onerror = () => finish(null);
      video.onended = () => {
        stopRecorderAfterEnd();
      };

      const scheduleNextFrame = () => {
        if (settled || stoppingForEnd || config?.signal?.aborted) return;
        rafId = window.requestAnimationFrame(renderLoop);
      };

      const renderLoop = (now: number) => {
        if (settled || stoppingForEnd || config?.signal?.aborted) return;
        if (now - lastPaintTs >= minFrameIntervalMs) {
          lastPaintTs = now;
          paintCurrentVideoFrame();
          updateProgressFromVideo();
        }
        if (video.ended) {
          stopRecorderAfterEnd();
          return;
        }
        scheduleNextFrame();
      };

      const startPlayback = async () => {
        if (audioContext && audioContext.state === 'suspended') {
          try {
            await audioContext.resume();
          } catch {
            // ignore resume restriction
          }
        }
        video.loop = false;
        try {
          video.currentTime = 0;
        } catch {
          // ignore
        }
        paintCurrentVideoFrame();

        // Wait for MediaRecorder's native encoder to emit `onstart` BEFORE calling video.play()
        // so cold-start encoder initialization never drops the opening seconds or produces 0-byte clips.
        const encoderReady = await new Promise<boolean>((resolve) => {
          if (!recorder || settled || config?.signal?.aborted) {
            resolve(false);
            return;
          }
          let done = false;
          const finishWarmup = (ok: boolean) => {
            if (done) return;
            done = true;
            if (warmupIntervalId !== null) {
              window.clearInterval(warmupIntervalId);
              warmupIntervalId = null;
            }
            if (warmupTimeoutId !== null) {
              window.clearTimeout(warmupTimeoutId);
              warmupTimeoutId = null;
            }
            config?.signal?.removeEventListener('abort', onWarmupAbort);
            resolve(ok);
          };
          const onWarmupAbort = () => finishWarmup(false);
          config?.signal?.addEventListener('abort', onWarmupAbort, { once: true });

          recorder.onstart = () => finishWarmup(true);
          // Gently prime captureStream while the native encoder finishes cold-start init
          warmupIntervalId = window.setInterval(() => {
            if (!settled && !config?.signal?.aborted) {
              paintCurrentVideoFrame();
            }
          }, 300);
          warmupTimeoutId = window.setTimeout(() => {
            finishWarmup(Boolean(recorder && recorder.state === 'recording'));
          }, 4000);

          try {
            // Record in sequential 500ms chunks to keep mobile encoder buffers compact
            recorder.start(REEL_EXPORT_TIMESLICE_MS);
          } catch {
            finishWarmup(false);
          }
        });

        if (!encoderReady || settled || config?.signal?.aborted) {
          finish(null);
          return;
        }

        try {
          video.currentTime = 0;
        } catch {
          // ignore
        }
        paintCurrentVideoFrame();
        lastPaintTs = 0;

        try {
          await video.play();
          scheduleNextFrame();
        } catch {
          // If unmuted playback was blocked by browser autoplay policy, retry muted
          try {
            video.muted = true;
            await video.play();
            scheduleNextFrame();
          } catch {
            finish(null);
          }
        }
      };

      void startPlayback();
    });

    cleanup();
    return recordedFile;
  } catch {
    cleanup();
    return null;
  }
}

/**
 * Renders a branded vertical fallback cover image onto Canvas (app logo + app name + store name + ▶ play icon)
 * when video frame extraction and poster fetching are both unavailable or blocked by CORS.
 */
async function createBrandedReelPlaceholderCoverFile(
  options: ShareWatermarkOptions,
  fileBaseName = 'shomali-reel-cover',
  maxBytes = 5 * 1024 * 1024
): Promise<File | null> {
  if (typeof document === 'undefined' || typeof File === 'undefined') {
    return null;
  }
  try {
    const logo = await preloadWatermarkLogo(options.logoSrc);
    const width = 720;
    const height = 1280;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      releaseCanvasMemory(canvas);
      return null;
    }

    try {
      const bgGrad = ctx.createLinearGradient(0, 0, width, height);
      bgGrad.addColorStop(0, '#09152B');
      bgGrad.addColorStop(0.5, '#0F254A');
      bgGrad.addColorStop(1, '#050B18');
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, width, height);

      // Subtle radial spotlight behind centered play button
      const glow = ctx.createRadialGradient(
        width / 2,
        height * 0.46,
        10,
        width / 2,
        height * 0.46,
        width * 0.55
      );
      glow.addColorStop(0, 'rgba(43, 122, 228, 0.35)');
      glow.addColorStop(1, 'rgba(43, 122, 228, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, width, height);

      drawShareWatermarkOverlay(
        ctx,
        width,
        height,
        { ...options, kind: 'reel', showPlayIcon: true },
        logo
      );

      return await canvasToJpegFile(canvas, fileBaseName, maxBytes, 0.9);
    } finally {
      releaseCanvasMemory(canvas);
    }
  } catch {
    return null;
  }
}

/**
 * Extracts the first video frame from a Blob or URL using a hidden <video> element and burns
 * the Shomali Mall watermark (mini app logo + app name + store name + centered ▶ play icon).
 */
async function extractWatermarkedFirstFrameFromSource(
  source: Blob | string,
  options: ShareWatermarkOptions,
  fileBaseName = 'shomali-reel-cover',
  maxBytes = 5 * 1024 * 1024
): Promise<File | null> {
  if (typeof document === 'undefined' || typeof window === 'undefined' || typeof URL === 'undefined') {
    return null;
  }

  let objectUrl: string | null = null;
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';
  video.crossOrigin = 'anonymous';

  const cleanup = () => {
    releaseVideoElementBuffer(video, objectUrl);
    objectUrl = null;
  };

  try {
    if (typeof source === 'string') {
      video.src = source;
    } else {
      objectUrl = URL.createObjectURL(source);
      video.src = objectUrl;
    }

    const ready = await new Promise<boolean>((resolve) => {
      const timeout = window.setTimeout(() => resolve(false), 4500);
      const finish = (ok: boolean) => {
        window.clearTimeout(timeout);
        resolve(ok);
      };

      video.onloadeddata = () => {
        if (video.videoWidth > 0 && video.videoHeight > 0) {
          finish(true);
        }
      };
      video.onseeked = () => {
        if (video.videoWidth > 0 && video.videoHeight > 0) {
          finish(true);
        }
      };
      video.onloadedmetadata = () => {
        try {
          if (Number.isFinite(video.duration) && video.duration > 0.25) {
            video.currentTime = Math.min(0.15, video.duration * 0.1);
          }
        } catch {
          // Wait for onloadeddata
        }
      };
      video.onerror = () => finish(false);
    });

    if (!ready) {
      cleanup();
      return null;
    }

    const file = await createWatermarkedReelFrameFile(
      video,
      { ...options, kind: 'reel', showPlayIcon: true },
      fileBaseName,
      maxBytes
    );
    cleanup();
    return file;
  } catch {
    cleanup();
    return null;
  }
}

/**
 * Fast fallback cover generator for browsers without MediaRecorder video recording support
 * (e.g. older iOS Safari) or when recording fails.
 * Captures the video's first frame with the Shomali Mall watermark + centered ▶ play icon,
 * falling back to watermarking the poster image or rendering a crisp branded Reel cover card.
 */
export async function createWatermarkedReelCoverFallbackFile(params: {
  options: ShareWatermarkOptions;
  videoElement?: HTMLVideoElement | null;
  videoBlob?: Blob | null;
  videoUrl?: string | null;
  posterUrl?: string | null;
  fetchFn?: typeof fetch;
  fileBaseName?: string;
}): Promise<File | null> {
  const fileBaseName = params.fileBaseName || 'shomali-reel-cover';
  const coverOptions: ShareWatermarkOptions = {
    ...params.options,
    kind: 'reel',
    showPlayIcon: true,
  };

  // 1. Live playing/loaded <video> element (instantaneous, zero network)
  if (params.videoElement) {
    const fromLive = await createWatermarkedReelFrameFile(
      params.videoElement,
      coverOptions,
      fileBaseName
    );
    if (fromLive) return fromLive;
  }

  // 2. First frame from already-downloaded video Blob (always CORS-safe)
  if (params.videoBlob && params.videoBlob.size > 0) {
    const fromBlob = await extractWatermarkedFirstFrameFromSource(
      params.videoBlob,
      coverOptions,
      fileBaseName
    );
    if (fromBlob) return fromBlob;
  }

  // 3. First frame from remote video URL (if CORS allows canvas draw)
  if (params.videoUrl && !params.videoUrl.startsWith('idb://')) {
    const fromUrl = await extractWatermarkedFirstFrameFromSource(
      params.videoUrl,
      coverOptions,
      fileBaseName
    );
    if (fromUrl) return fromUrl;
  }

  // 4. Watermarked poster image (product or store cover)
  const fetchImpl = params.fetchFn ?? (typeof fetch === 'function' ? fetch : undefined);
  if (params.posterUrl && fetchImpl) {
    try {
      const response = await fetchImpl(params.posterUrl);
      if (response.ok) {
        const posterBlob = await response.blob();
        if (posterBlob.size > 0) {
          const fromPoster = await createWatermarkedImageFileFromBlob(
            posterBlob,
            coverOptions,
            fileBaseName
          );
          if (fromPoster) return fromPoster;
        }
      }
    } catch {
      // Fall through to branded card
    }
  }

  // 5. Guaranteed branded Reel cover card with logo + app name + store name + ▶ play icon
  return createBrandedReelPlaceholderCoverFile(coverOptions, fileBaseName);
}

export interface PrepareWatermarkedReelMediaDeps {
  isVideoRecordingSupported?: () => boolean;
  getCachedWatermarkedVideo?: (
    videoUrl: string,
    watermark: ShareWatermarkOptions
  ) => File | null;
  cacheWatermarkedVideo?: (
    videoUrl: string,
    watermark: ShareWatermarkOptions,
    file: File
  ) => void;
  getCachedRawVideo?: (videoUrl: string) => Blob | null;
  fetchVideoBlob?: (videoUrl: string, signal?: AbortSignal) => Promise<Blob | null>;
  recordWatermarkedVideo?: (
    sourceBlob: Blob,
    options: ShareWatermarkOptions,
    config: {
      signal?: AbortSignal;
      onProgress?: (percent: number) => void;
    }
  ) => Promise<File | null>;
  buildFallbackCover?: (videoBlob: Blob | null) => Promise<File | null>;
}

/**
 * End-to-end orchestrator for preparing a watermarked Reel share asset with live progress:
 * 1. Returns an already-cached watermarked video instantly if available.
 * 2. When MediaRecorder + Canvas captureStream is supported, downloads (or reuses cached) video
 *    and burns the Shomali Mall watermark directly onto the video file with live 0..100% progress.
 * 3. When MediaRecorder is unavailable (e.g. older iOS Safari) or recording fails, immediately
 *    produces a watermarked first-frame cover image (logo + app name + store name + ▶ play icon).
 */
export async function prepareWatermarkedReelShareMedia(params: {
  videoUrl?: string | null;
  posterUrl?: string | null;
  videoElement?: HTMLVideoElement | null;
  durationHintSec?: number;
  watermark: ShareWatermarkOptions;
  signal?: AbortSignal;
  onProgress?: (progress: ReelWatermarkProgress) => void;
  deps?: PrepareWatermarkedReelMediaDeps;
}): Promise<PreparedReelShareMedia> {
  const {
    videoUrl,
    posterUrl,
    videoElement,
    durationHintSec,
    watermark,
    signal,
    onProgress,
    deps,
  } = params;
  const trimmedUrl = videoUrl?.trim() || '';
  const videoWatermark: ShareWatermarkOptions = {
    ...watermark,
    kind: 'reel',
    showPlayIcon: false,
  };

  const emit = (percent: number, stage: ReelWatermarkStage) => {
    if (!signal?.aborted) {
      onProgress?.({ percent: Math.max(0, Math.min(100, Math.round(percent))), stage });
    }
  };

  // 1. Instant hit if watermarked video was already rendered for this Reel + Store
  if (trimmedUrl && deps?.getCachedWatermarkedVideo) {
    const cached = deps.getCachedWatermarkedVideo(trimmedUrl, videoWatermark);
    if (cached && cached.size > 0) {
      emit(100, 'ready');
      return {
        file: cached,
        mediaKind: 'video',
        watermarked: true,
        usedFallbackCover: false,
      };
    }
  }

  const checkSupported =
    deps?.isVideoRecordingSupported ?? (() => isReelVideoWatermarkRecordingSupported());
  const canRecordVideo = Boolean(trimmedUrl) && !trimmedUrl.startsWith('idb://') && checkSupported();

  let downloadedBlob: Blob | null =
    trimmedUrl && deps?.getCachedRawVideo ? deps.getCachedRawVideo(trimmedUrl) : null;

  if (canRecordVideo) {
    emit(0, 'loading');

    if (!downloadedBlob) {
      const fetchBlobImpl =
        deps?.fetchVideoBlob ??
        (async (url: string, abortSignal?: AbortSignal): Promise<Blob | null> => {
          if (typeof fetch !== 'function') return null;
          try {
            const res = await fetch(url, abortSignal ? { signal: abortSignal } : undefined);
            if (!res.ok) return null;
            const declaredLength = Number(res.headers?.get?.('content-length') ?? '');
            if (Number.isFinite(declaredLength) && declaredLength > MAX_WATERMARK_VIDEO_BYTES) {
              return null;
            }
            const blob = await res.blob();
            if (!blob || blob.size === 0 || blob.size > MAX_WATERMARK_VIDEO_BYTES) {
              return null;
            }
            return blob;
          } catch {
            return null;
          }
        });

      downloadedBlob = await fetchBlobImpl(trimmedUrl, signal);
    }

    if (signal?.aborted) {
      return { file: null, mediaKind: 'none', watermarked: false, usedFallbackCover: false };
    }

    if (downloadedBlob && downloadedBlob.size > 0 && downloadedBlob.size <= MAX_WATERMARK_VIDEO_BYTES) {
      emit(0, 'recording');

      const recordImpl =
        deps?.recordWatermarkedVideo ??
        ((blob, opts, cfg) =>
          createWatermarkedReelVideoFile(blob, opts, {
            ...cfg,
            durationHintSec,
          }));

      const watermarkedVideo = await recordImpl(downloadedBlob, videoWatermark, {
        signal,
        onProgress: (recPct) => {
          emit(Math.min(99, Math.max(0, Math.round(recPct))), 'recording');
        },
      });

      if (signal?.aborted) {
        return { file: null, mediaKind: 'none', watermarked: false, usedFallbackCover: false };
      }

      if (watermarkedVideo && watermarkedVideo.size > 0) {
        // Release source Blob reference immediately so GC can reclaim raw video memory
        downloadedBlob = null;
        deps?.cacheWatermarkedVideo?.(trimmedUrl, videoWatermark, watermarkedVideo);
        emit(100, 'ready');
        return {
          file: watermarkedVideo,
          mediaKind: 'video',
          watermarked: true,
          usedFallbackCover: false,
        };
      }
    }
  }

  if (signal?.aborted) {
    downloadedBlob = null;
    return { file: null, mediaKind: 'none', watermarked: false, usedFallbackCover: false };
  }

  // Fast fallback: first frame cover image with Shomali Mall logo + store name + ▶ play icon
  emit(68, 'fallback');

  const fallbackCover = deps?.buildFallbackCover
    ? await deps.buildFallbackCover(downloadedBlob)
    : await createWatermarkedReelCoverFallbackFile({
        options: { ...watermark, kind: 'reel', showPlayIcon: true },
        videoElement,
        videoBlob: downloadedBlob,
        videoUrl: trimmedUrl || null,
        posterUrl: posterUrl || null,
      });

  downloadedBlob = null;

  if (signal?.aborted) {
    return { file: null, mediaKind: 'none', watermarked: false, usedFallbackCover: false };
  }

  emit(100, 'ready');
  return {
    file: fallbackCover,
    mediaKind: fallbackCover ? 'image' : 'none',
    watermarked: Boolean(fallbackCover),
    usedFallbackCover: true,
  };
}
