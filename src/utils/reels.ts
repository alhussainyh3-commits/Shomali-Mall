import type {
  AppState,
  Merchant,
  Product,
  ProductReel,
  ReelLike,
} from '../types/marketplace';

export const MAX_REEL_DURATION_SECONDS = 45;

export const REEL_DURATION_EXCEEDED_ERROR =
  'عذرًا، يجب ألا تتجاوز مدة الفيديو 45 ثانية';

export interface ReelDurationValidationResult {
  ok: boolean;
  durationSeconds?: number;
  error?: string;
}

export function validateReelDuration(
  durationSeconds: number,
  maxSeconds: number = MAX_REEL_DURATION_SECONDS
): ReelDurationValidationResult {
  if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) {
    return {
      ok: false,
      error: 'تعذر قراءة مدة الفيديو، يرجى اختيار ملف فيديو صالح.',
    };
  }
  if (durationSeconds > maxSeconds) {
    return {
      ok: false,
      error: REEL_DURATION_EXCEEDED_ERROR,
    };
  }
  return {
    ok: true,
    durationSeconds: Math.min(maxSeconds, Math.max(1, Math.round(durationSeconds))),
  };
}

export function buildReelLikeId(reelId: string, userId: string): string {
  return `${reelId}::${userId.trim()}`;
}

export function formatReelDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '0:00';
  const total = Math.max(0, Math.round(seconds));
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function validateReelSubmission(params: {
  merchantId: string;
  productId?: string | null;
  caption: string;
  durationSeconds: number;
  videoUrl: string;
  products: Product[];
}): { ok: boolean; error?: string; normalizedDuration?: number; product?: Product } {
  const durationCheck = validateReelDuration(params.durationSeconds);
  if (!durationCheck.ok || !durationCheck.durationSeconds) {
    return { ok: false, error: durationCheck.error };
  }

  if (!params.videoUrl.trim()) {
    return { ok: false, error: 'يرجى اختيار ملف فيديو قبل نشر الريلز.' };
  }

  const normalizedProductId = params.productId?.trim() || null;
  let product: Product | undefined;
  if (normalizedProductId) {
    product = params.products.find(
      (p) => p.id === normalizedProductId && p.merchantId === params.merchantId
    );
    if (!product) {
      return { ok: false, error: 'يرجى اختيار منتج صالح من منتجات متجرك.' };
    }
  }

  const caption = params.caption.trim();
  if (caption.length > 220) {
    return { ok: false, error: 'الوصف القصير يجب ألا يتجاوز 220 حرفاً.' };
  }

  return {
    ok: true,
    normalizedDuration: durationCheck.durationSeconds,
    product,
  };
}

export function createProductReelInState(
  state: AppState,
  payload: {
    id?: string;
    merchantId: string;
    productId?: string | null;
    videoUrl: string;
    posterUrl?: string;
    caption: string;
    durationSeconds: number;
  },
  nowMs: number = Date.now()
): { ok: boolean; error?: string; state: AppState; reel?: ProductReel } {
  const validation = validateReelSubmission({
    merchantId: payload.merchantId,
    productId: payload.productId,
    caption: payload.caption,
    durationSeconds: payload.durationSeconds,
    videoUrl: payload.videoUrl,
    products: state.products,
  });

  if (!validation.ok || !validation.normalizedDuration) {
    return { ok: false, error: validation.error, state };
  }

  const merchant = state.merchants.find((m) => m.id === payload.merchantId);
  const normalizedProductId = validation.product?.id ?? null;

  const reel: ProductReel = {
    id: payload.id ?? `reel-${nowMs}-${Math.floor(Math.random() * 1000)}`,
    merchantId: payload.merchantId,
    productId: normalizedProductId,
    videoUrl: payload.videoUrl.trim(),
    posterUrl: payload.posterUrl || validation.product?.image || merchant?.image,
    caption:
      payload.caption.trim() ||
      validation.product?.name ||
      merchant?.storeName ||
      'ريلز عام للمتجر',
    durationSeconds: validation.normalizedDuration,
    createdAt: nowMs,
  };

  return {
    ok: true,
    reel,
    state: {
      ...state,
      productReels: [reel, ...(state.productReels ?? [])],
    },
  };
}

export function deleteProductReelInState(
  state: AppState,
  reelId: string,
  merchantId: string
): AppState {
  const target = (state.productReels ?? []).find((r) => r.id === reelId);
  if (!target || target.merchantId !== merchantId) {
    return state;
  }
  return {
    ...state,
    productReels: (state.productReels ?? []).filter((r) => r.id !== reelId),
    reelLikes: (state.reelLikes ?? []).filter((l) => l.reelId !== reelId),
  };
}

export function updateProductReelInState(
  state: AppState,
  payload: {
    reelId: string;
    merchantId: string;
    productId?: string | null;
    caption: string;
  }
): { ok: boolean; error?: string; state: AppState; reel?: ProductReel } {
  const existing = (state.productReels ?? []).find((r) => r.id === payload.reelId);
  if (!existing || existing.merchantId !== payload.merchantId) {
    return {
      ok: false,
      error: 'تعذر العثور على الريلز أو لا تملك صلاحية تعديله.',
      state,
    };
  }

  const normalizedProductId = payload.productId?.trim() || null;
  let targetProduct: Product | undefined;
  if (normalizedProductId) {
    targetProduct = state.products.find(
      (p) => p.id === normalizedProductId && p.merchantId === payload.merchantId
    );
    if (!targetProduct) {
      return {
        ok: false,
        error: 'يرجى اختيار منتج صالح من منتجات متجرك.',
        state,
      };
    }
  }

  const trimmedCaption = payload.caption.trim();
  if (trimmedCaption.length > 220) {
    return {
      ok: false,
      error: 'الوصف القصير يجب ألا يتجاوز 220 حرفاً.',
      state,
    };
  }

  const merchant = state.merchants.find((m) => m.id === payload.merchantId);
  const nextProductId = targetProduct?.id ?? null;
  const productChanged = (existing.productId ?? null) !== nextProductId;
  const nextPosterUrl = productChanged
    ? targetProduct?.image || merchant?.image
    : existing.posterUrl || targetProduct?.image || merchant?.image;

  const updatedReel: ProductReel = {
    ...existing,
    productId: nextProductId,
    caption:
      trimmedCaption ||
      targetProduct?.name ||
      merchant?.storeName ||
      'ريلز عام للمتجر',
    posterUrl: nextPosterUrl,
  };

  return {
    ok: true,
    reel: updatedReel,
    state: {
      ...state,
      productReels: (state.productReels ?? []).map((r) =>
        r.id === updatedReel.id ? updatedReel : r
      ),
    },
  };
}

export function getMerchantReelsTotalLikes(
  reels: HydratedProductReel[],
  reelLikes: ReelLike[] | undefined
): number {
  let total = 0;
  for (const item of reels) {
    total += getReelLikeStats(reelLikes, item.reel.id, '').count;
  }
  return total;
}

export function toggleReelLikeInState(
  state: AppState,
  reelId: string,
  userId: string,
  nowMs: number = Date.now()
): { ok: boolean; liked: boolean; count: number; state: AppState } {
  const cleanUserId = userId.trim();
  if (!cleanUserId) {
    return { ok: false, liked: false, count: 0, state };
  }

  const reelExists = (state.productReels ?? []).some((r) => r.id === reelId);
  if (!reelExists) {
    return { ok: false, liked: false, count: 0, state };
  }

  const currentLikes = state.reelLikes ?? [];
  const alreadyLiked = currentLikes.some(
    (like) => like.reelId === reelId && like.userId === cleanUserId
  );

  let nextLikes: ReelLike[];
  if (alreadyLiked) {
    nextLikes = currentLikes.filter(
      (like) => !(like.reelId === reelId && like.userId === cleanUserId)
    );
  } else {
    const newLike: ReelLike = {
      id: buildReelLikeId(reelId, cleanUserId),
      reelId,
      userId: cleanUserId,
      createdAt: nowMs,
    };
    nextLikes = [newLike, ...currentLikes];
  }

  const count = nextLikes.filter((like) => like.reelId === reelId).length;
  return {
    ok: true,
    liked: !alreadyLiked,
    count,
    state: {
      ...state,
      reelLikes: nextLikes,
    },
  };
}

export function getReelLikeStats(
  reelLikes: ReelLike[] | undefined,
  reelId: string,
  userId: string
): { count: number; likedByCurrentUser: boolean } {
  const list = reelLikes ?? [];
  const cleanUserId = userId.trim();
  let count = 0;
  let likedByCurrentUser = false;

  // Deduplicate defensively by userId per reelId
  const seenUsers = new Set<string>();
  for (const like of list) {
    if (like.reelId !== reelId) continue;
    if (seenUsers.has(like.userId)) continue;
    seenUsers.add(like.userId);
    count += 1;
    if (cleanUserId && like.userId === cleanUserId) {
      likedByCurrentUser = true;
    }
  }

  return { count, likedByCurrentUser };
}

export interface HydratedProductReel {
  reel: ProductReel;
  merchant: Merchant;
  product: Product | null;
}

export function getVisibleProductReels(
  state: Pick<AppState, 'productReels' | 'merchants' | 'products'>,
  options?: { merchantId?: string }
): HydratedProductReel[] {
  const filterMerchantId = options?.merchantId?.trim();
  const merchantMap = new Map<string, Merchant>();
  for (const merchant of state.merchants) {
    if (merchant.status === 'approved') {
      merchantMap.set(merchant.id, merchant);
    }
  }

  const productMap = new Map<string, Product>();
  for (const product of state.products) {
    productMap.set(product.id, product);
  }

  return [...(state.productReels ?? [])]
    .sort((a, b) => b.createdAt - a.createdAt)
    .reduce<HydratedProductReel[]>((acc, reel) => {
      if (filterMerchantId && reel.merchantId !== filterMerchantId) return acc;
      const merchant = merchantMap.get(reel.merchantId);
      if (!merchant) return acc;
      if (reel.durationSeconds <= 0 || reel.durationSeconds > MAX_REEL_DURATION_SECONDS) {
        return acc;
      }
      const normalizedProductId = reel.productId?.trim() || null;
      const product = normalizedProductId ? (productMap.get(normalizedProductId) ?? null) : null;
      acc.push({ reel, merchant, product });
      return acc;
    }, []);
}

export type ReelPreloadMode = 'auto' | 'metadata';

/**
 * Instagram-style preloading strategy:
 * - Active reel (currently visible) and the immediate next reel use `preload="auto"`
 *   so swiping to the next video starts playback instantly.
 * - All distant reels (previous or 2+ ahead) use `preload="metadata"` to conserve
 *   bandwidth and keep the app responsive.
 */
export function getReelPreloadStrategy(
  index: number,
  activeIndex: number
): ReelPreloadMode {
  if (index === activeIndex || index === activeIndex + 1) {
    return 'auto';
  }
  return 'metadata';
}

/**
 * Resolves which reel slide should be considered active from IntersectionObserver ratios.
 * Picks the slide with the highest visibility ratio >= threshold; otherwise keeps fallbackIndex.
 */
export function resolveMostVisibleReelIndex(
  ratios: ReadonlyMap<number, number>,
  fallbackIndex: number,
  threshold: number = 0.55
): number {
  let bestIndex = fallbackIndex;
  let bestRatio = threshold;

  for (const [idx, ratio] of ratios.entries()) {
    if (ratio >= bestRatio) {
      bestRatio = ratio;
      bestIndex = idx;
    }
  }

  return bestIndex;
}

/**
 * Instagram double-tap behavior:
 * Always shows the floating heart burst, and dispatches a like toggle ONLY when
 * the reel is not already liked (double-tapping an already-liked reel never unlikes it).
 */
export function shouldTriggerDoubleTapLike(likedByCurrentUser: boolean): boolean {
  return !likedByCurrentUser;
}

/**
 * Appends a media-fragment timestamp (`#t=0.5`) to HTTP/HTTPS/relative/blob video URLs
 * so browsers decode and render a real video frame immediately when `preload="metadata"`
 * is used in Reel grid cards instead of showing a static store logo fallback.
 */
export function buildReelFirstFrameVideoSrc(
  videoUrl: string | null | undefined,
  timestampSeconds: number = 0.5
): string {
  const clean = (videoUrl ?? '').trim();
  if (!clean) return '';
  if (clean.startsWith('idb://') || clean.startsWith('data:')) {
    return clean;
  }
  const safeSeconds =
    Number.isFinite(timestampSeconds) && timestampSeconds >= 0 ? timestampSeconds : 0.5;
  const hashIndex = clean.indexOf('#');
  const baseUrl = hashIndex >= 0 ? clean.slice(0, hashIndex) : clean;
  const existingFragment = hashIndex >= 0 ? clean.slice(hashIndex + 1) : '';
  if (/(^|&)t=/.test(existingFragment)) {
    return clean;
  }
  return `${baseUrl}#t=${safeSeconds}`;
}


