import type { Product } from '../types/marketplace';
import { formatIQD } from './marketplace';
import { getProductMediaImages } from './productPostMedia';
import {
  DEFAULT_WATERMARK_APP_NAME,
  DEFAULT_WATERMARK_CTA_TEXT,
  buildWatermarkCacheKey,
  createWatermarkedImageFileFromBlob,
  createWatermarkedReelFrameFile,
  createWatermarkedReelVideoFile,
  releaseCanvasMemory,
  type ShareWatermarkOptions,
} from './shareWatermark';

export type { ShareWatermarkOptions } from './shareWatermark';

export type DeepLinkTarget =
  | { type: 'product'; id: string }
  | { type: 'reel'; id: string };

export interface ShareMediaDescriptor {
  /** Reel video URL eligible for background pre-caching (never fetched synchronously on click) */
  videoUrl?: string;
  /** Optional ready-to-share watermarked video File already cached in memory */
  prefetchedWatermarkedVideoFile?: File;
  /** Optional ready-to-share video File already cached in memory */
  prefetchedVideoFile?: File;
  /** Product or Reel cover image URL eligible for background pre-fetching (never fetched synchronously on click) */
  imageUrl?: string;
  /** Optional ready-to-share watermarked image File already in memory */
  prefetchedWatermarkedImageFile?: File;
  /** Optional ready-to-share image File already in memory */
  prefetchedFile?: File;
  fileBaseName?: string;
  /** Brand watermark metadata (Shomali Mall logo + store name + CTA) */
  watermark?: ShareWatermarkOptions;
}

export interface SharePayload {
  title: string;
  text: string;
  url: string;
  clipboardText: string;
  copySuccessMessage: string;
  media?: ShareMediaDescriptor;
}

export interface ShareDataPayload {
  title?: string;
  text?: string;
  url?: string;
  files?: File[];
}

export interface ShareExecutionResult {
  outcome: 'shared' | 'downloaded' | 'copied' | 'cancelled' | 'failed';
  message: string;
  sharedWithFile?: boolean;
  mediaKind?: 'video' | 'image';
  watermarked?: boolean;
}

export interface ShareEnvironment {
  share?: (data: ShareDataPayload) => Promise<void>;
  canShare?: (data: ShareDataPayload) => boolean;
  fetchFn?: typeof fetch;
  writeClipboard?: (text: string) => Promise<void>;
  fallbackCopy?: (text: string) => boolean;
  downloadFile?: (file: File) => boolean;
  imageTimeoutMs?: number;
  videoTimeoutMs?: number;
  maxImageBytes?: number;
  maxVideoBytes?: number;
}

export interface ShareExecutionOptions {
  onPreparingChange?: (isPreparing: boolean) => void;
}

export const OFFICIAL_PUBLIC_APP_URL = 'https://shomali-mall.ai.studio/';
export const SHARE_PREPARING_MESSAGE = 'جاري تجهيز المشاركة...';
export const PRODUCT_LINK_COPIED_MESSAGE = 'تم نسخ رابط المنتج للمشاركة';
export const REEL_LINK_COPIED_MESSAGE = 'تم نسخ رابط الريلز للمشاركة';
export const SHARE_UNAVAILABLE_FALLBACK_MESSAGE = 'تعذر فتح المشاركة، يرجى المحاولة مرة أخرى';

/** Keep pre-fetched cover images compact so instant file sharing stays fast & lightweight */
export const MAX_PREFETCH_IMAGE_BYTES = 2 * 1024 * 1024; // 2 MB
export const DEFAULT_PREFETCH_TIMEOUT_MS = 5000;
const MAX_PREFETCH_CACHE_ENTRIES = 30;

/** Keep at most 1 pre-cached video in memory (<= 25 MB) to prevent mobile RAM exhaustion */
export const MAX_PREFETCH_VIDEO_BYTES = 25 * 1024 * 1024; // 25 MB
export const DEFAULT_VIDEO_PREFETCH_TIMEOUT_MS = 20000;
const MAX_PREFETCH_VIDEO_CACHE_ENTRIES = 1;

interface CachedReelFrameEntry {
  file: File;
  watermarked: boolean;
}

const prefetchedShareImageCache = new Map<string, File>();
const prefetchedWatermarkedImageCache = new Map<string, File>();
const inflightShareImagePrefetches = new Map<string, Promise<File | null>>();
const prefetchedShareVideoCache = new Map<string, File>();
const prefetchedWatermarkedVideoCache = new Map<string, File>();
const inflightShareVideoPrefetches = new Map<string, Promise<File | null>>();
const inflightWatermarkedVideoTasks = new Map<string, Promise<File | null>>();
const prefetchedReelFrameCache = new Map<string, CachedReelFrameEntry>();

export function clearPrefetchedShareImages(): void {
  prefetchedShareImageCache.clear();
  prefetchedWatermarkedImageCache.clear();
  inflightShareImagePrefetches.clear();
  prefetchedShareVideoCache.clear();
  prefetchedWatermarkedVideoCache.clear();
  inflightShareVideoPrefetches.clear();
  inflightWatermarkedVideoTasks.clear();
  prefetchedReelFrameCache.clear();
}

export function clearPrefetchedShareMedia(): void {
  clearPrefetchedShareImages();
}

/**
 * Releases any cached Reel video Blobs/Files and first-frame snapshots from memory
 * immediately after sharing completes or cancels so mobile RAM stays low.
 */
export function clearReelVideoShareCaches(): void {
  prefetchedShareVideoCache.clear();
  prefetchedWatermarkedVideoCache.clear();
  inflightShareVideoPrefetches.clear();
  inflightWatermarkedVideoTasks.clear();
  prefetchedReelFrameCache.clear();
}

export function isInternalPreviewOrigin(rawUrl: string): boolean {
  const trimmed = rawUrl.trim();
  if (!trimmed) return true;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return true;
    }
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '0.0.0.0' ||
      host === '::1' ||
      host === '[::1]'
    ) {
      return true;
    }
    if (/^ais-(dev|pre)-/i.test(host)) {
      return true;
    }
    if (
      host.endsWith('.local') ||
      host.endsWith('.webcontainer.io') ||
      host.endsWith('.stackblitz.io') ||
      host.endsWith('.csb.app')
    ) {
      return true;
    }
    return false;
  } catch {
    return true;
  }
}

function getConfiguredPublicAppUrl(): string | undefined {
  try {
    const metaEnv = (import.meta as unknown as { env?: Record<string, string | undefined> })?.env;
    const raw = metaEnv?.VITE_PUBLIC_APP_URL?.trim();
    return raw || undefined;
  } catch {
    return undefined;
  }
}

export function resolvePublicShareBaseUrl(baseHref?: string, envPublicUrl?: string): URL {
  if (baseHref && !isInternalPreviewOrigin(baseHref)) {
    try {
      return new URL(baseHref);
    } catch {
      // Fall through to official public URL
    }
  }

  const configured = envPublicUrl?.trim() || getConfiguredPublicAppUrl();
  if (configured && !isInternalPreviewOrigin(configured)) {
    try {
      return new URL(configured);
    } catch {
      // Fall through
    }
  }

  if (
    !baseHref &&
    typeof window !== 'undefined' &&
    window.location?.href &&
    !isInternalPreviewOrigin(window.location.href)
  ) {
    try {
      return new URL(window.location.href);
    } catch {
      // Fall through
    }
  }

  return new URL(OFFICIAL_PUBLIC_APP_URL);
}

export function buildProductDeepLink(
  productId: string,
  baseHref?: string,
  envPublicUrl?: string
): string {
  const url = resolvePublicShareBaseUrl(baseHref, envPublicUrl);
  url.searchParams.delete('reel');
  url.searchParams.set('product', productId.trim());
  url.hash = '';
  return url.toString();
}

export function buildReelDeepLink(
  reelId: string,
  baseHref?: string,
  envPublicUrl?: string
): string {
  const url = resolvePublicShareBaseUrl(baseHref, envPublicUrl);
  url.searchParams.delete('product');
  url.searchParams.set('reel', reelId.trim());
  url.hash = '';
  return url.toString();
}

export function parseDeepLinkTarget(search: string): DeepLinkTarget | null {
  if (!search) return null;
  try {
    const params = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
    const productId = params.get('product')?.trim();
    if (productId) {
      return { type: 'product', id: productId };
    }
    const reelId = params.get('reel')?.trim();
    if (reelId) {
      return { type: 'reel', id: reelId };
    }
  } catch {
    return null;
  }
  return null;
}

export function buildProductSharePayload(
  product: Pick<Product, 'id' | 'name' | 'price'> & Partial<Pick<Product, 'image' | 'images'>>,
  merchantName: string,
  baseHref?: string,
  envPublicUrl?: string
): SharePayload {
  const cleanStore = merchantName.trim() || DEFAULT_WATERMARK_APP_NAME;
  const formattedPrice = formatIQD(product.price);
  const url = buildProductDeepLink(product.id, baseHref, envPublicUrl);
  const title = `${product.name} — ${cleanStore} | شوملي مول`;
  const text = `${product.name}\nالسعر: ${formattedPrice}\nالمتجر: ${cleanStore}\nاطلب الآن من تطبيق شوملي مول:`;

  const mediaImages = getProductMediaImages({
    image: product.image ?? '',
    images: product.images,
  });
  const primaryImage = mediaImages[0]?.trim() || product.image?.trim() || undefined;
  const watermark: ShareWatermarkOptions = {
    kind: 'product',
    storeName: cleanStore,
    appName: DEFAULT_WATERMARK_APP_NAME,
    ctaText: DEFAULT_WATERMARK_CTA_TEXT,
    showPlayIcon: false,
  };

  return {
    title,
    text,
    url,
    clipboardText: `${text}\n${url}`,
    copySuccessMessage: PRODUCT_LINK_COPIED_MESSAGE,
    media: primaryImage
      ? {
          imageUrl: primaryImage,
          fileBaseName: 'shomali-product',
          watermark,
        }
      : undefined,
  };
}

export function buildReelSharePayload(
  input: {
    reelId: string;
    product?:
      | (Pick<Product, 'id' | 'name' | 'price'> & Partial<Pick<Product, 'image' | 'images'>>)
      | null;
    merchantName: string;
    caption?: string;
    videoUrl?: string;
    posterUrl?: string;
    merchantImage?: string;
  },
  baseHref?: string,
  envPublicUrl?: string
): SharePayload {
  const cleanStore = input.merchantName.trim() || DEFAULT_WATERMARK_APP_NAME;
  const cleanVideoUrl = input.videoUrl?.trim() || undefined;
  const url = buildReelDeepLink(input.reelId, baseHref, envPublicUrl);
  const watermark: ShareWatermarkOptions = {
    kind: 'reel',
    storeName: cleanStore,
    appName: DEFAULT_WATERMARK_APP_NAME,
    ctaText: DEFAULT_WATERMARK_CTA_TEXT,
    showPlayIcon: true,
  };

  if (input.product) {
    const formattedPrice = formatIQD(input.product.price);
    const title = `${input.product.name} — ${cleanStore} | ريلز شوملي مول`;
    const text = `شاهد فيديو ${input.product.name}\nالسعر: ${formattedPrice}\nالمتجر: ${cleanStore}\nاطلب الآن من تطبيق شوملي مول:`;

    const productImages = getProductMediaImages({
      image: input.product.image ?? '',
      images: input.product.images,
    });
    const coverImageUrl =
      input.posterUrl?.trim() ||
      productImages[0]?.trim() ||
      input.product.image?.trim() ||
      input.merchantImage?.trim() ||
      undefined;

    return {
      title,
      text,
      url,
      clipboardText: `${text}\n${url}`,
      copySuccessMessage: REEL_LINK_COPIED_MESSAGE,
      media:
        cleanVideoUrl || coverImageUrl
          ? {
              videoUrl: cleanVideoUrl,
              imageUrl: coverImageUrl,
              fileBaseName: 'shomali-reel-preview',
              watermark,
            }
          : undefined,
    };
  }

  const cleanCaption = input.caption?.trim() || '';
  const title = `${cleanStore} | ريلز شوملي مول`;
  const text = cleanCaption
    ? `شاهد ريلز ${cleanStore}\n${cleanCaption}\nاطلب الآن من تطبيق شوملي مول:`
    : `شاهد ريلز ${cleanStore}\nاطلب الآن من تطبيق شوملي مول:`;

  const coverImageUrl = input.posterUrl?.trim() || input.merchantImage?.trim() || undefined;

  return {
    title,
    text,
    url,
    clipboardText: `${text}\n${url}`,
    copySuccessMessage: REEL_LINK_COPIED_MESSAGE,
    media:
      cleanVideoUrl || coverImageUrl
        ? {
            videoUrl: cleanVideoUrl,
            imageUrl: coverImageUrl,
            fileBaseName: 'shomali-reel-preview',
            watermark,
          }
        : undefined,
  };
}

function inferImageMimeTypeFromUrl(url: string): string {
  const cleanPath = url.split('?')[0]?.split('#')[0]?.toLowerCase() ?? '';
  if (cleanPath.endsWith('.png')) return 'image/png';
  if (cleanPath.endsWith('.webp')) return 'image/webp';
  if (cleanPath.endsWith('.gif')) return 'image/gif';
  return 'image/jpeg';
}

function normalizeImageMimeType(rawMime: string | null | undefined, url: string): string | null {
  const cleaned = (rawMime ?? '').split(';')[0]?.trim().toLowerCase() ?? '';
  if (
    cleaned === 'text/html' ||
    cleaned === 'text/plain' ||
    cleaned === 'application/json' ||
    cleaned === 'image/svg+xml'
  ) {
    return null;
  }
  if (cleaned.startsWith('image/')) {
    return cleaned === 'image/jpg' ? 'image/jpeg' : cleaned;
  }
  if (!cleaned || cleaned === 'application/octet-stream') {
    return inferImageMimeTypeFromUrl(url);
  }
  return null;
}

function extensionForImageMime(mimeType: string): string {
  switch (mimeType) {
    case 'image/png':
      return 'png';
    case 'image/webp':
      return 'webp';
    case 'image/gif':
      return 'gif';
    default:
      return 'jpg';
  }
}

function dataUrlToImageFile(
  dataUrl: string,
  fileBaseName: string,
  maxBytes: number
): File | null {
  if (typeof File === 'undefined') return null;
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx < 0) return null;

  const header = dataUrl.slice(5, commaIdx);
  const payload = dataUrl.slice(commaIdx + 1);
  const isBase64 = header.includes(';base64');
  const rawMime = header.split(';')[0];
  const mimeType = normalizeImageMimeType(rawMime, dataUrl);
  if (!mimeType) return null;

  try {
    let bytes: Uint8Array<ArrayBuffer>;
    if (isBase64) {
      const binary = atob(payload);
      if (binary.length === 0 || binary.length > maxBytes) return null;
      bytes = new Uint8Array(new ArrayBuffer(binary.length));
      for (let i = 0; i < binary.length; i += 1) {
        bytes[i] = binary.charCodeAt(i);
      }
    } else {
      const decoded = decodeURIComponent(payload);
      const encoded = new TextEncoder().encode(decoded);
      if (encoded.byteLength === 0 || encoded.byteLength > maxBytes) return null;
      bytes = new Uint8Array(new ArrayBuffer(encoded.byteLength));
      bytes.set(encoded);
    }

    const ext = extensionForImageMime(mimeType);
    return new File([bytes], `${fileBaseName}.${ext}`, { type: mimeType });
  } catch {
    return null;
  }
}

function cachePrefetchedImage(cacheKey: string, file: File): void {
  if (prefetchedShareImageCache.has(cacheKey)) {
    prefetchedShareImageCache.delete(cacheKey);
  } else if (prefetchedShareImageCache.size >= MAX_PREFETCH_CACHE_ENTRIES) {
    const oldestKey = prefetchedShareImageCache.keys().next().value;
    if (oldestKey !== undefined) {
      prefetchedShareImageCache.delete(oldestKey);
    }
  }
  prefetchedShareImageCache.set(cacheKey, file);
}

function cacheWatermarkedImage(cacheKey: string, file: File): void {
  if (prefetchedWatermarkedImageCache.has(cacheKey)) {
    prefetchedWatermarkedImageCache.delete(cacheKey);
  } else if (prefetchedWatermarkedImageCache.size >= MAX_PREFETCH_CACHE_ENTRIES) {
    const oldestKey = prefetchedWatermarkedImageCache.keys().next().value;
    if (oldestKey !== undefined) {
      prefetchedWatermarkedImageCache.delete(oldestKey);
    }
  }
  prefetchedWatermarkedImageCache.set(cacheKey, file);
}

export function registerWatermarkedShareImage(
  imageUrl: string,
  watermark: ShareWatermarkOptions,
  file: File
): void {
  const trimmed = imageUrl.trim();
  if (!trimmed || file.size === 0) return;
  cacheWatermarkedImage(buildWatermarkCacheKey(trimmed, watermark), file);
}

export function getPrefetchedWatermarkedImage(
  imageUrl?: string,
  watermark?: ShareWatermarkOptions,
  maxBytes = MAX_PREFETCH_IMAGE_BYTES
): File | null {
  const trimmed = imageUrl?.trim();
  if (!trimmed || !watermark || trimmed.startsWith('idb://') || typeof File === 'undefined') {
    return null;
  }
  const key = buildWatermarkCacheKey(trimmed, watermark);
  const cached = prefetchedWatermarkedImageCache.get(key);
  if (cached && cached.size > 0 && cached.size <= maxBytes) {
    return cached;
  }
  return null;
}

/**
 * Synchronous O(1) lookup for a pre-fetched product/reel cover image File.
 * Prefers the watermarked version when `watermark` is provided; otherwise returns raw cached image.
 * Used directly inside click handlers so navigator.share() is called without
 * any async await that would expire transient user activation on mobile browsers.
 */
export function getPrefetchedShareImage(
  imageUrl?: string,
  fileBaseName = 'shomali-media',
  maxBytes = MAX_PREFETCH_IMAGE_BYTES,
  watermark?: ShareWatermarkOptions
): File | null {
  const trimmed = imageUrl?.trim();
  if (!trimmed || trimmed.startsWith('idb://') || typeof File === 'undefined') {
    return null;
  }

  if (watermark) {
    const watermarked = getPrefetchedWatermarkedImage(trimmed, watermark, maxBytes);
    if (watermarked) {
      return watermarked;
    }
  }

  const cached = prefetchedShareImageCache.get(trimmed);
  if (cached && cached.size > 0 && cached.size <= maxBytes) {
    return cached;
  }

  // Inline data: URLs can be converted synchronously without losing user activation
  if (trimmed.startsWith('data:')) {
    const file = dataUrlToImageFile(trimmed, fileBaseName, maxBytes);
    if (file) {
      cachePrefetchedImage(trimmed, file);
    }
    return file;
  }

  return null;
}

/**
 * Silently pre-fetches a product/reel cover image into memory in the background
 * BEFORE the user taps Share, and composites the Shomali Mall + Store Name watermark
 * via HTML5 Canvas when `options.watermark` is supplied.
 */
export async function prefetchShareImage(
  imageUrl?: string,
  fileBaseName = 'shomali-media',
  options?: {
    fetchFn?: typeof fetch;
    timeoutMs?: number;
    maxBytes?: number;
    watermark?: ShareWatermarkOptions;
  }
): Promise<File | null> {
  const trimmed = imageUrl?.trim();
  if (!trimmed || trimmed.startsWith('idb://') || typeof File === 'undefined') {
    return null;
  }

  const maxBytes = options?.maxBytes ?? MAX_PREFETCH_IMAGE_BYTES;
  const watermark = options?.watermark;

  if (watermark) {
    const existingWatermarked = getPrefetchedWatermarkedImage(trimmed, watermark, maxBytes);
    if (existingWatermarked) {
      return existingWatermarked;
    }
  } else {
    const existingRaw = getPrefetchedShareImage(trimmed, fileBaseName, maxBytes);
    if (existingRaw) {
      return existingRaw;
    }
  }

  const taskKey = watermark ? buildWatermarkCacheKey(trimmed, watermark) : trimmed;
  const inflight = inflightShareImagePrefetches.get(taskKey);
  if (inflight) {
    return inflight;
  }

  let task: Promise<File | null> | null = null;
  task = (async (): Promise<File | null> => {
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timeoutMs = options?.timeoutMs ?? DEFAULT_PREFETCH_TIMEOUT_MS;
    const timerId =
      controller !== null
        ? setTimeout(() => {
            controller.abort();
          }, timeoutMs)
        : null;

    try {
      let rawFile: File | null = prefetchedShareImageCache.get(trimmed) ?? null;

      if (!rawFile && trimmed.startsWith('data:')) {
        rawFile = dataUrlToImageFile(trimmed, fileBaseName, maxBytes);
        if (rawFile) {
          cachePrefetchedImage(trimmed, rawFile);
        }
      }

      if (!rawFile) {
        const fetchImpl = options?.fetchFn ?? (typeof fetch === 'function' ? fetch : undefined);
        if (!fetchImpl) return null;

        const response = await fetchImpl(
          trimmed,
          controller ? { signal: controller.signal } : undefined
        );
        if (!response.ok) return null;

        const contentLengthRaw = response.headers?.get?.('content-length');
        if (contentLengthRaw) {
          const declaredBytes = Number(contentLengthRaw);
          if (Number.isFinite(declaredBytes) && declaredBytes > maxBytes) {
            return null;
          }
        }

        const headerContentType = response.headers?.get?.('content-type');
        const blob = await response.blob();
        if (!blob || blob.size === 0 || blob.size > maxBytes) {
          return null;
        }

        const mimeType = normalizeImageMimeType(blob.type || headerContentType, trimmed);
        if (!mimeType) return null;

        const ext = extensionForImageMime(mimeType);
        rawFile = new File([blob], `${fileBaseName}.${ext}`, { type: mimeType });
        cachePrefetchedImage(trimmed, rawFile);
      }

      if (watermark) {
        const watermarkedFile = await createWatermarkedImageFileFromBlob(
          rawFile,
          watermark,
          fileBaseName,
          maxBytes
        );
        if (watermarkedFile) {
          cacheWatermarkedImage(taskKey, watermarkedFile);
          return watermarkedFile;
        }
      }

      return rawFile;
    } catch {
      return null;
    } finally {
      if (timerId !== null) {
        clearTimeout(timerId);
      }
      if (inflightShareImagePrefetches.get(taskKey) === task) {
        inflightShareImagePrefetches.delete(taskKey);
      }
    }
  })();

  inflightShareImagePrefetches.set(taskKey, task);
  return task;
}

function normalizeVideoMimeType(rawMime: string | null | undefined, url: string): string | null {
  const cleaned = (rawMime ?? '').split(';')[0]?.trim().toLowerCase() ?? '';
  if (
    cleaned === 'text/html' ||
    cleaned === 'text/plain' ||
    cleaned === 'application/json' ||
    cleaned.startsWith('image/')
  ) {
    return null;
  }
  if (cleaned === 'video/webm') return 'video/webm';
  if (cleaned === 'video/quicktime') return 'video/quicktime';
  if (cleaned === 'video/mp4' || cleaned.startsWith('video/')) {
    return 'video/mp4';
  }
  if (!cleaned || cleaned === 'application/octet-stream') {
    const cleanPath = url.split('?')[0]?.split('#')[0]?.toLowerCase() ?? '';
    if (cleanPath.endsWith('.webm')) return 'video/webm';
    if (cleanPath.endsWith('.mov')) return 'video/quicktime';
    return 'video/mp4';
  }
  return null;
}

function fileNameForVideoMime(mimeType: string): string {
  if (mimeType === 'video/webm') return 'reel.webm';
  if (mimeType === 'video/quicktime') return 'reel.mov';
  return 'reel.mp4';
}

function cachePrefetchedVideo(cacheKey: string, file: File): void {
  if (prefetchedShareVideoCache.has(cacheKey)) {
    prefetchedShareVideoCache.delete(cacheKey);
  } else if (prefetchedShareVideoCache.size >= MAX_PREFETCH_VIDEO_CACHE_ENTRIES) {
    const oldestKey = prefetchedShareVideoCache.keys().next().value;
    if (oldestKey !== undefined) {
      prefetchedShareVideoCache.delete(oldestKey);
    }
  }
  prefetchedShareVideoCache.set(cacheKey, file);
}

function cacheWatermarkedVideo(cacheKey: string, file: File): void {
  if (prefetchedWatermarkedVideoCache.has(cacheKey)) {
    prefetchedWatermarkedVideoCache.delete(cacheKey);
  } else if (prefetchedWatermarkedVideoCache.size >= MAX_PREFETCH_VIDEO_CACHE_ENTRIES) {
    const oldestKey = prefetchedWatermarkedVideoCache.keys().next().value;
    if (oldestKey !== undefined) {
      prefetchedWatermarkedVideoCache.delete(oldestKey);
    }
  }
  prefetchedWatermarkedVideoCache.set(cacheKey, file);
}

export function registerWatermarkedReelVideo(
  videoUrl: string,
  watermark: ShareWatermarkOptions,
  file: File
): void {
  const key = videoUrl.trim();
  if (!key || file.size === 0) return;
  const cacheKey = buildWatermarkCacheKey(key, { ...watermark, kind: 'reel', showPlayIcon: false });
  cacheWatermarkedVideo(cacheKey, file);
}

export function getPrefetchedWatermarkedVideo(
  videoUrl?: string,
  watermark?: ShareWatermarkOptions,
  maxBytes = MAX_PREFETCH_VIDEO_BYTES
): File | null {
  const trimmed = videoUrl?.trim();
  if (!trimmed || !watermark || trimmed.startsWith('idb://') || typeof File === 'undefined') {
    return null;
  }
  const cacheKey = buildWatermarkCacheKey(trimmed, {
    ...watermark,
    kind: 'reel',
    showPlayIcon: false,
  });
  const cached = prefetchedWatermarkedVideoCache.get(cacheKey);
  if (cached && cached.size > 0 && cached.size <= maxBytes) {
    return cached;
  }
  return null;
}

/**
 * Synchronous O(1) lookup for a pre-cached Reel video File (reel.mp4 / video/mp4).
 * Never awaits network inside click handlers so mobile Web Share user activation stays valid.
 */
export function getPrefetchedShareVideo(
  videoUrl?: string,
  maxBytes = MAX_PREFETCH_VIDEO_BYTES
): File | null {
  const trimmed = videoUrl?.trim();
  if (!trimmed || trimmed.startsWith('idb://') || typeof File === 'undefined') {
    return null;
  }

  const cached = prefetchedShareVideoCache.get(trimmed);
  if (cached && cached.size > 0 && cached.size <= maxBytes) {
    return cached;
  }

  return null;
}

function scheduleBackgroundVideoWatermark(
  videoUrl: string,
  rawVideoBlob: Blob,
  watermark: ShareWatermarkOptions,
  signal?: AbortSignal
): void {
  const normalizedWatermark: ShareWatermarkOptions = {
    ...watermark,
    kind: 'reel',
    showPlayIcon: false,
  };
  const cacheKey = buildWatermarkCacheKey(videoUrl, normalizedWatermark);
  if (prefetchedWatermarkedVideoCache.has(cacheKey) || inflightWatermarkedVideoTasks.has(cacheKey)) {
    return;
  }

  let task: Promise<File | null> | null = null;
  task = createWatermarkedReelVideoFile(rawVideoBlob, normalizedWatermark, { signal })
    .then((watermarkedVideo) => {
      if (watermarkedVideo) {
        cacheWatermarkedVideo(cacheKey, watermarkedVideo);
      }
      return watermarkedVideo;
    })
    .catch(() => null)
    .finally(() => {
      if (inflightWatermarkedVideoTasks.get(cacheKey) === task) {
        inflightWatermarkedVideoTasks.delete(cacheKey);
      }
    });

  inflightWatermarkedVideoTasks.set(cacheKey, task);
}

/**
 * Silently pre-caches the currently playing Reel video in memory in the background
 * as a File (`reel.mp4`, `video/mp4`) when its size is <= 25 MB so tapping Share
 * sends the actual video immediately with zero wait. When `options.watermark` is provided
 * and the device supports fast MP4 Canvas recording, also prepares a watermarked MP4 in the background.
 */
export async function prefetchShareVideo(
  videoUrl?: string,
  options?: {
    fetchFn?: typeof fetch;
    timeoutMs?: number;
    maxBytes?: number;
    signal?: AbortSignal;
    watermark?: ShareWatermarkOptions;
  }
): Promise<File | null> {
  const trimmed = videoUrl?.trim();
  if (!trimmed || trimmed.startsWith('idb://') || typeof File === 'undefined') {
    return null;
  }

  const maxBytes = options?.maxBytes ?? MAX_PREFETCH_VIDEO_BYTES;
  const existing = getPrefetchedShareVideo(trimmed, maxBytes);
  if (existing) {
    if (options?.watermark) {
      scheduleBackgroundVideoWatermark(trimmed, existing, options.watermark, options.signal);
    }
    return existing;
  }

  const inflight = inflightShareVideoPrefetches.get(trimmed);
  if (inflight) {
    return inflight;
  }

  const fetchImpl = options?.fetchFn ?? (typeof fetch === 'function' ? fetch : undefined);
  if (!fetchImpl) return null;

  const timeoutMs = options?.timeoutMs ?? DEFAULT_VIDEO_PREFETCH_TIMEOUT_MS;

  let task!: Promise<File | null>;
  task = (async (): Promise<File | null> => {
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const onExternalAbort = () => {
      if (inflightShareVideoPrefetches.get(trimmed) === task) {
        inflightShareVideoPrefetches.delete(trimmed);
      }
      controller?.abort();
    };
    if (options?.signal && controller) {
      if (options.signal.aborted) {
        return null;
      }
      options.signal.addEventListener('abort', onExternalAbort, { once: true });
    }

    const timerId =
      controller !== null
        ? setTimeout(() => {
            controller.abort();
          }, timeoutMs)
        : null;

    try {
      const response = await fetchImpl(
        trimmed,
        controller ? { signal: controller.signal } : undefined
      );
      if (!response.ok) return null;

      // Abort early before reading body if server reports size > 25 MB
      const contentLengthRaw = response.headers?.get?.('content-length');
      if (contentLengthRaw) {
        const declaredBytes = Number(contentLengthRaw);
        if (Number.isFinite(declaredBytes) && declaredBytes > maxBytes) {
          controller?.abort();
          return null;
        }
      }

      const headerContentType = response.headers?.get?.('content-type');
      const blob = await response.blob();
      if (!blob || blob.size === 0 || blob.size > maxBytes) {
        return null;
      }

      const mimeType = normalizeVideoMimeType(blob.type || headerContentType, trimmed);
      if (!mimeType) return null;

      const fileName = fileNameForVideoMime(mimeType);
      const file = new File([blob], fileName, { type: mimeType });
      cachePrefetchedVideo(trimmed, file);

      if (options?.watermark && !options.signal?.aborted) {
        scheduleBackgroundVideoWatermark(trimmed, blob, options.watermark, options.signal);
      }

      return file;
    } catch {
      return null;
    } finally {
      if (timerId !== null) {
        clearTimeout(timerId);
      }
      if (options?.signal) {
        options.signal.removeEventListener('abort', onExternalAbort);
      }
      if (inflightShareVideoPrefetches.get(trimmed) === task) {
        inflightShareVideoPrefetches.delete(trimmed);
      }
    }
  })();

  inflightShareVideoPrefetches.set(trimmed, task);
  return task;
}

export function registerReelFirstFrameFile(
  videoUrl: string,
  file: File,
  options?: { watermarked?: boolean }
): void {
  const key = videoUrl.trim();
  if (!key || file.size === 0) return;
  const entry: CachedReelFrameEntry = {
    file,
    watermarked: Boolean(options?.watermarked),
  };
  if (prefetchedReelFrameCache.has(key)) {
    prefetchedReelFrameCache.delete(key);
  } else if (prefetchedReelFrameCache.size >= MAX_PREFETCH_CACHE_ENTRIES) {
    const oldestKey = prefetchedReelFrameCache.keys().next().value;
    if (oldestKey !== undefined) {
      prefetchedReelFrameCache.delete(oldestKey);
    }
  }
  prefetchedReelFrameCache.set(key, entry);
}

export function getReelFirstFrameEntry(
  videoUrl?: string,
  maxBytes = MAX_PREFETCH_IMAGE_BYTES
): CachedReelFrameEntry | null {
  const key = videoUrl?.trim();
  if (!key) return null;
  const cached = prefetchedReelFrameCache.get(key);
  if (cached && cached.file.size > 0 && cached.file.size <= maxBytes) {
    return cached;
  }
  return null;
}

export function getReelFirstFrameFile(
  videoUrl?: string,
  maxBytes = MAX_PREFETCH_IMAGE_BYTES
): File | null {
  return getReelFirstFrameEntry(videoUrl, maxBytes)?.file ?? null;
}

/**
 * Captures a high-resolution JPEG snapshot from the first rendered frame of a playing <video>.
 * When `watermark` is supplied, renders the Shomali Mall logo + store name + CTA + centered ▶ play icon
 * directly onto the frame via HTML5 Canvas.
 */
export async function captureVideoFirstFrameFile(
  video: HTMLVideoElement,
  fileName = 'shomali-reel-frame.jpg',
  watermark?: ShareWatermarkOptions
): Promise<File | null> {
  if (watermark) {
    return createWatermarkedReelFrameFile(
      video,
      { ...watermark, kind: 'reel', showPlayIcon: watermark.showPlayIcon ?? true },
      fileName,
      MAX_PREFETCH_IMAGE_BYTES
    );
  }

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
    const maxDim = 960;
    const scale = Math.min(1, maxDim / Math.max(video.videoWidth, video.videoHeight));
    const width = Math.max(1, Math.round(video.videoWidth * scale));
    const height = Math.max(1, Math.round(video.videoHeight * scale));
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

      const blob = await new Promise<Blob | null>((resolve) => {
        try {
          canvas.toBlob((result) => resolve(result), 'image/jpeg', 0.88);
        } catch {
          resolve(null);
        }
      });
      if (!blob || blob.size === 0 || blob.size > MAX_PREFETCH_IMAGE_BYTES) {
        return null;
      }
      return new File([blob], fileName, { type: 'image/jpeg' });
    } finally {
      releaseCanvasMemory(canvas);
    }
  } catch {
    return null;
  }
}

function buildSupportedVideoShareData(
  file: File,
  payload: SharePayload,
  canShareFn: (data: ShareDataPayload) => boolean
): ShareDataPayload | null {
  // Embed the official URL directly inside `text` (WhatsApp and other social apps often ignore `url` when sharing video files)
  const videoWithTextLink: ShareDataPayload = {
    files: [file],
    title: payload.title,
    text: payload.clipboardText,
  };
  try {
    if (canShareFn(videoWithTextLink)) {
      return videoWithTextLink;
    }
  } catch {
    // Fall through
  }

  const videoFilesOnly: ShareDataPayload = {
    files: [file],
  };
  try {
    if (canShareFn(videoFilesOnly)) {
      return {
        files: [file],
        title: payload.title,
        text: payload.clipboardText,
      };
    }
  } catch {
    // Browser rejected video file share
  }

  return null;
}

function buildSupportedFileShareData(
  file: File,
  payload: SharePayload,
  canShareFn: (data: ShareDataPayload) => boolean
): ShareDataPayload | null {
  const withUrl: ShareDataPayload = {
    files: [file],
    title: payload.title,
    text: payload.clipboardText,
    url: payload.url,
  };
  try {
    if (canShareFn(withUrl)) {
      return withUrl;
    }
  } catch {
    // Try without url field below
  }

  const withoutUrl: ShareDataPayload = {
    files: [file],
    title: payload.title,
    text: payload.clipboardText,
  };
  try {
    if (canShareFn(withoutUrl)) {
      return withoutUrl;
    }
  } catch {
    // Browser rejected file share payload
  }

  return null;
}

function defaultLegacyCopy(text: string): boolean {
  if (typeof document === 'undefined' || !document.body) return false;
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    textarea.style.pointerEvents = 'none';
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    const ok = typeof document.execCommand === 'function' && document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

function isAbortError(error: unknown): boolean {
  const errorName =
    error && typeof error === 'object' && 'name' in error
      ? String((error as { name?: unknown }).name)
      : '';
  return errorName === 'AbortError';
}

/**
 * Executes smart sharing IMMEDIATELY inside the user's click gesture (zero network await
 * before invoking navigator.share) so mobile browsers never revoke transient user activation.
 *
 * 1. For Reels: if the actual video File (`reel.mp4`, <= 25 MB) is already pre-cached in memory
 *    and supported by `navigator.canShare({ files })`, shares it immediately with the official
 *    public link embedded directly inside `text` (for WhatsApp / Telegram / Instagram compatibility).
 * 2. Otherwise (if video is > 25 MB, still caching, or device doesn't support video files):
 *    attaches a ready first-frame or cover image File if cached and supported.
 * 3. Otherwise (or on any non-AbortError file rejection): invokes `navigator.share({ title, text, url })`.
 * 4. If Web Share API is unavailable or blocked: copies the full message + official public URL
 *    to the clipboard and returns a clear Arabic toast message so sharing never fails silently.
 */
export async function executeSmartShare(
  payload: SharePayload,
  env?: ShareEnvironment,
  options?: ShareExecutionOptions
): Promise<ShareExecutionResult> {
  const shareFn =
    env && 'share' in env
      ? env.share
      : typeof navigator !== 'undefined' && typeof navigator.share === 'function'
        ? (data: ShareDataPayload) => navigator.share(data as ShareData)
        : undefined;

  const canShareFn =
    env && 'canShare' in env
      ? env.canShare
      : typeof navigator !== 'undefined' && typeof navigator.canShare === 'function'
        ? (data: ShareDataPayload) => navigator.canShare(data as ShareData)
        : undefined;

  const maxImageBytes = env?.maxImageBytes ?? MAX_PREFETCH_IMAGE_BYTES;
  const maxVideoBytes = env?.maxVideoBytes ?? MAX_PREFETCH_VIDEO_BYTES;

  try {
    const watermark = payload.media?.watermark;

    // Synchronous O(1) cache lookups ONLY (never awaits network before navigator.share!)
    const readyWatermarkedVideo =
      payload.media?.prefetchedWatermarkedVideoFile &&
      payload.media.prefetchedWatermarkedVideoFile.size > 0 &&
      payload.media.prefetchedWatermarkedVideoFile.size <= maxVideoBytes
        ? payload.media.prefetchedWatermarkedVideoFile
        : payload.media?.videoUrl && watermark
          ? getPrefetchedWatermarkedVideo(payload.media.videoUrl, watermark, maxVideoBytes)
          : null;

    const readyRawVideo =
      payload.media?.prefetchedVideoFile &&
      payload.media.prefetchedVideoFile.size > 0 &&
      payload.media.prefetchedVideoFile.size <= maxVideoBytes
        ? payload.media.prefetchedVideoFile
        : payload.media?.videoUrl
          ? getPrefetchedShareVideo(payload.media.videoUrl, maxVideoBytes)
          : null;

    const reelFrameEntry = getReelFirstFrameEntry(payload.media?.videoUrl, maxImageBytes);
    const cachedWatermarkedImage =
      payload.media?.prefetchedWatermarkedImageFile &&
      payload.media.prefetchedWatermarkedImageFile.size > 0 &&
      payload.media.prefetchedWatermarkedImageFile.size <= maxImageBytes
        ? payload.media.prefetchedWatermarkedImageFile
        : reelFrameEntry?.watermarked
          ? reelFrameEntry.file
          : payload.media?.imageUrl && watermark
            ? getPrefetchedWatermarkedImage(payload.media.imageUrl, watermark, maxImageBytes)
            : null;

    const readyRawImage =
      payload.media?.prefetchedFile &&
      payload.media.prefetchedFile.size > 0 &&
      payload.media.prefetchedFile.size <= maxImageBytes
        ? payload.media.prefetchedFile
        : reelFrameEntry && !reelFrameEntry.watermarked
          ? reelFrameEntry.file
          : payload.media?.imageUrl
            ? getPrefetchedShareImage(
                payload.media.imageUrl,
                payload.media.fileBaseName || 'shomali-media',
                maxImageBytes
              )
            : null;

    // Warm background watermarked caches for subsequent taps without blocking this click
    if (!readyWatermarkedVideo && payload.media?.videoUrl && canShareFn) {
      void prefetchShareVideo(payload.media.videoUrl, {
        fetchFn: env?.fetchFn,
        timeoutMs: env?.videoTimeoutMs,
        maxBytes: maxVideoBytes,
        watermark,
      });
    }
    if (!cachedWatermarkedImage && payload.media?.imageUrl && canShareFn) {
      void prefetchShareImage(
        payload.media.imageUrl,
        payload.media.fileBaseName || 'shomali-media',
        {
          fetchFn: env?.fetchFn,
          timeoutMs: env?.imageTimeoutMs,
          maxBytes: maxImageBytes,
          watermark,
        }
      );
    }

    // 1. Priority 1: Watermarked Reel Video File (fast MP4 watermarked in background + direct link in `text`)
    if (shareFn && canShareFn && readyWatermarkedVideo) {
      const videoShareData = buildSupportedVideoShareData(readyWatermarkedVideo, payload, canShareFn);
      if (videoShareData) {
        try {
          await shareFn(videoShareData);
          return {
            outcome: 'shared',
            message: '',
            sharedWithFile: true,
            mediaKind: 'video',
            watermarked: true,
          };
        } catch (error) {
          if (isAbortError(error)) {
            return { outcome: 'cancelled', message: '' };
          }
        }
      }
    }

    // 2. Priority 2: Watermarked Product Image OR High-Res Watermarked Reel Cover (with ▶ Play icon + logo + store name)
    if (shareFn && canShareFn && cachedWatermarkedImage) {
      const fileShareData = buildSupportedFileShareData(cachedWatermarkedImage, payload, canShareFn);
      if (fileShareData) {
        try {
          await shareFn(fileShareData);
          return {
            outcome: 'shared',
            message: '',
            sharedWithFile: true,
            mediaKind: 'image',
            watermarked: true,
          };
        } catch (error) {
          if (isAbortError(error)) {
            return { outcome: 'cancelled', message: '' };
          }
        }
      }
    }

    // 3. Priority 3: Pre-cached Raw Reel Video File (`reel.mp4`, when watermarked video/cover isn't available)
    if (shareFn && canShareFn && readyRawVideo) {
      const videoShareData = buildSupportedVideoShareData(readyRawVideo, payload, canShareFn);
      if (videoShareData) {
        try {
          await shareFn(videoShareData);
          return {
            outcome: 'shared',
            message: '',
            sharedWithFile: true,
            mediaKind: 'video',
            watermarked: false,
          };
        } catch (error) {
          if (isAbortError(error)) {
            return { outcome: 'cancelled', message: '' };
          }
        }
      }
    }

    // 4. Priority 4: Raw Pre-fetched Cover Image Fallback
    if (shareFn && canShareFn && readyRawImage) {
      const fileShareData = buildSupportedFileShareData(readyRawImage, payload, canShareFn);
      if (fileShareData) {
        try {
          await shareFn(fileShareData);
          return {
            outcome: 'shared',
            message: '',
            sharedWithFile: true,
            mediaKind: 'image',
            watermarked: false,
          };
        } catch (error) {
          if (isAbortError(error)) {
            return { outcome: 'cancelled', message: '' };
          }
        }
      }
    }

    // 5. Instant Standard Web Share API (title + text + official public URL)
    if (shareFn) {
      try {
        await shareFn({
          title: payload.title,
          text: payload.text,
          url: payload.url,
        });
        return { outcome: 'shared', message: '', sharedWithFile: false, watermarked: false };
      } catch (error) {
        if (isAbortError(error)) {
          return { outcome: 'cancelled', message: '' };
        }
        // Fall through to guaranteed clipboard fallback
      }
    }

    // 6. Guaranteed Clipboard Fallback (copies full product/reel message + official public URL)
    const writeClipboardFn =
      env && 'writeClipboard' in env
        ? env.writeClipboard
        : typeof navigator !== 'undefined' && navigator.clipboard?.writeText
          ? (text: string) => navigator.clipboard.writeText(text)
          : undefined;

    if (writeClipboardFn) {
      try {
        await writeClipboardFn(payload.clipboardText);
        return { outcome: 'copied', message: payload.copySuccessMessage };
      } catch {
        // Fall through to legacy textarea copy
      }
    }

    const fallbackCopyFn = env?.fallbackCopy ?? defaultLegacyCopy;
    if (fallbackCopyFn(payload.clipboardText)) {
      return { outcome: 'copied', message: payload.copySuccessMessage };
    }

    return { outcome: 'failed', message: SHARE_UNAVAILABLE_FALLBACK_MESSAGE };
  } finally {
    // Guarantee any loading/preparing indicator is always cleared
    options?.onPreparingChange?.(false);
  }
}

/**
 * Copies the full Reel / Product share message + official public URL to the clipboard.
 */
export async function copySharePayloadToClipboard(
  payload: SharePayload,
  env?: Pick<ShareEnvironment, 'writeClipboard' | 'fallbackCopy'>
): Promise<ShareExecutionResult> {
  const writeClipboardFn =
    env && 'writeClipboard' in env
      ? env.writeClipboard
      : typeof navigator !== 'undefined' && navigator.clipboard?.writeText
        ? (text: string) => navigator.clipboard.writeText(text)
        : undefined;

  if (writeClipboardFn) {
    try {
      await writeClipboardFn(payload.clipboardText);
      return { outcome: 'copied', message: payload.copySuccessMessage };
    } catch {
      // Fall through to legacy textarea copy
    }
  }

  const fallbackCopyFn = env?.fallbackCopy ?? defaultLegacyCopy;
  if (fallbackCopyFn(payload.clipboardText)) {
    return { outcome: 'copied', message: payload.copySuccessMessage };
  }

  return { outcome: 'failed', message: SHARE_UNAVAILABLE_FALLBACK_MESSAGE };
}

/**
 * Triggers a direct browser file download using a temporary `<a download>` element
 * and immediately schedules `URL.revokeObjectURL` to free the temporary object URL.
 */
export function triggerDirectFileDownload(file: File): boolean {
  if (
    typeof document === 'undefined' ||
    !document.body ||
    typeof URL === 'undefined' ||
    typeof URL.createObjectURL !== 'function'
  ) {
    return false;
  }

  let objectUrl: string | null = null;
  try {
    objectUrl = URL.createObjectURL(file);
    const anchor = document.createElement('a');
    anchor.href = objectUrl;
    anchor.download = file.name || 'reel.mp4';
    anchor.rel = 'noopener noreferrer';
    anchor.style.position = 'fixed';
    anchor.style.left = '-9999px';
    anchor.style.opacity = '0';
    anchor.style.pointerEvents = 'none';
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);

    const urlToRevoke = objectUrl;
    if (typeof window !== 'undefined' && typeof window.setTimeout === 'function') {
      window.setTimeout(() => {
        try {
          URL.revokeObjectURL(urlToRevoke);
        } catch {
          // ignore
        }
      }, 1000);
    } else {
      URL.revokeObjectURL(urlToRevoke);
    }
    return true;
  } catch {
    if (objectUrl) {
      try {
        URL.revokeObjectURL(objectUrl);
      } catch {
        // ignore
      }
    }
    return false;
  }
}

/**
 * Shares an already-prepared watermarked Reel File (watermarked video OR watermarked first-frame cover)
 * SYNCHRONOUSLY inside a fresh button click gesture ("مشاركة الفيديو الآن") so mobile browsers never
 * reject `navigator.share` with NotAllowedError.
 *
 * - Passes `files: [prepared.file]` cleanly to `navigator.share` with store name & direct link in `text`.
 * - Automatically falls back to a direct `<a download>` link if Web Share API fails, is unavailable,
 *   or hits mobile file-size limits, so the user still receives the exported watermarked file cleanly.
 */
export async function executePreparedReelShare(
  payload: SharePayload,
  prepared: {
    file: File | null;
    mediaKind: 'video' | 'image' | 'none';
    watermarked: boolean;
  },
  env?: ShareEnvironment
): Promise<ShareExecutionResult> {
  const shareFn =
    env && 'share' in env
      ? env.share
      : typeof navigator !== 'undefined' && typeof navigator.share === 'function'
        ? (data: ShareDataPayload) => navigator.share(data as ShareData)
        : undefined;

  const canShareFn =
    env && 'canShare' in env
      ? env.canShare
      : typeof navigator !== 'undefined' && typeof navigator.canShare === 'function'
        ? (data: ShareDataPayload) => navigator.canShare(data as ShareData)
        : undefined;

  const downloadFileFn =
    env && 'downloadFile' in env ? env.downloadFile : triggerDirectFileDownload;

  const hasValidFile = Boolean(prepared.file && prepared.file.size > 0 && prepared.mediaKind !== 'none');

  if (shareFn && hasValidFile && prepared.file) {
    let shareData: ShareDataPayload | null = null;
    if (canShareFn) {
      shareData =
        prepared.mediaKind === 'video'
          ? buildSupportedVideoShareData(prepared.file, payload, canShareFn)
          : buildSupportedFileShareData(prepared.file, payload, canShareFn);
    } else {
      shareData = {
        files: [prepared.file],
        title: payload.title,
        text: payload.clipboardText,
        url: payload.url,
      };
    }

    if (shareData) {
      try {
        await shareFn(shareData);
        return {
          outcome: 'shared',
          message: '',
          sharedWithFile: true,
          mediaKind: prepared.mediaKind === 'none' ? undefined : prepared.mediaKind,
          watermarked: prepared.watermarked,
        };
      } catch (error) {
        if (isAbortError(error)) {
          return { outcome: 'cancelled', message: '' };
        }
        // Web Share API failed or hit mobile size limits -> fall through to direct download fallback
      }
    }
  }

  // Automatic fallback to direct `<a download>` when Web Share API fails, is unsupported, or hits size limits
  if (hasValidFile && prepared.file && downloadFileFn && downloadFileFn(prepared.file)) {
    // Also copy link silently when possible so the user has both the file and direct link
    void copySharePayloadToClipboard(payload, env).catch(() => {});
    return {
      outcome: 'downloaded',
      message:
        prepared.mediaKind === 'video'
          ? 'تم تحميل الفيديو في جهازك للمشاركة'
          : 'تم حفظ الصورة في جهازك للمشاركة',
      sharedWithFile: true,
      mediaKind: prepared.mediaKind === 'none' ? undefined : prepared.mediaKind,
      watermarked: prepared.watermarked,
    };
  }

  if (shareFn) {
    try {
      await shareFn({
        title: payload.title,
        text: payload.text,
        url: payload.url,
      });
      return {
        outcome: 'shared',
        message: '',
        sharedWithFile: false,
        watermarked: false,
      };
    } catch (error) {
      if (isAbortError(error)) {
        return { outcome: 'cancelled', message: '' };
      }
    }
  }

  return copySharePayloadToClipboard(payload, env);
}
