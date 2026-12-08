import type {
  AppState,
  CategoryId,
  ClothingSubCategoryFilter,
  Merchant,
  Order,
  Product,
  ProductLike,
  ProductReel,
  ProductReview,
  ReelLike,
} from '../types/marketplace';
import { matchesClothingSubCategory } from './clothingSubCategories';
import { isMerchantAcceptingOrders } from './marketplace';

export const DEFAULT_FEED_BATCH_SIZE = 10;

export interface ProductFeedEntry {
  product: Product;
  merchant: Merchant;
  isStoreOpen: boolean;
  likesCount: number;
  ordersCount: number;
  reviewsCount: number;
  score: number;
}

export interface RankFeedParams {
  products: Product[];
  merchants: Merchant[];
  orders?: Order[];
  productLikes?: ProductLike[];
  productReels?: ProductReel[];
  reelLikes?: ReelLike[];
  productReviews?: ProductReview[];
  category?: CategoryId;
  subCategory?: ClothingSubCategoryFilter;
  query?: string;
  includeClosedStores?: boolean;
  nowMs?: number;
}

/**
 * Pure engagement & recency scoring + Round-Robin store interleaving
 * for the Instagram-style Market product feed:
 *
 * 1) Open stores ALWAYS come strictly before closed stores.
 * 2) Within each tier (open / closed), products are ranked by recency
 *    (newest `createdAt` first) + engagement (likes, orders, reviews).
 * 3) Products are interleaved across distinct stores via Round-Robin so
 *    two products from the same store never appear consecutively whenever
 *    another store still has remaining items.
 */
export function buildInstagramMarketFeed(params: RankFeedParams): ProductFeedEntry[] {
  const {
    products,
    merchants,
    orders = [],
    productLikes = [],
    productReels = [],
    reelLikes = [],
    productReviews = [],
    category = 'all',
    subCategory = 'all',
    query = '',
    includeClosedStores = true,
    nowMs = Date.now(),
  } = params;

  const normalizedQuery = query.trim().toLowerCase();
  const approvedMerchantMap = new Map<string, Merchant>();
  for (const merchant of merchants) {
    if (merchant.status === 'approved') {
      approvedMerchantMap.set(merchant.id, merchant);
    }
  }

  // Count likes per product (direct product likes + linked reel likes)
  const likesByProduct = new Map<string, number>();
  for (const like of productLikes) {
    likesByProduct.set(like.productId, (likesByProduct.get(like.productId) ?? 0) + 1);
  }
  const reelToProduct = new Map<string, string>();
  for (const reel of productReels) {
    if (reel.productId) {
      reelToProduct.set(reel.id, reel.productId);
    }
  }
  for (const rLike of reelLikes) {
    const pid = reelToProduct.get(rLike.reelId);
    if (pid) {
      likesByProduct.set(pid, (likesByProduct.get(pid) ?? 0) + 1);
    }
  }

  // Count orders per product (ignoring cancelled orders)
  const ordersByProduct = new Map<string, number>();
  for (const order of orders) {
    if (order.status === 'cancelled') continue;
    for (const item of order.items) {
      if (item.productId) {
        ordersByProduct.set(
          item.productId,
          (ordersByProduct.get(item.productId) ?? 0) + Math.max(1, item.quantity)
        );
      }
    }
  }

  // Count reviews per product
  const reviewsByProduct = new Map<string, number>();
  for (const rev of productReviews) {
    reviewsByProduct.set(rev.productId, (reviewsByProduct.get(rev.productId) ?? 0) + 1);
  }

  const nowDate = new Date(nowMs);
  const openEntries: ProductFeedEntry[] = [];
  const closedEntries: ProductFeedEntry[] = [];

  products.forEach((product, idx) => {
    const merchant = approvedMerchantMap.get(product.merchantId);
    if (!merchant) return;

    const availability = isMerchantAcceptingOrders(merchant, nowDate);
    if (!availability.open && !includeClosedStores) return;

    const matchesCategory = category === 'all' || product.category === category;
    if (!matchesCategory) return;

    if (!matchesClothingSubCategory(product, category, subCategory)) return;

    const matchesQuery =
      !normalizedQuery ||
      product.name.toLowerCase().includes(normalizedQuery) ||
      merchant.storeName.toLowerCase().includes(normalizedQuery) ||
      (product.description ?? '').toLowerCase().includes(normalizedQuery);
    if (!matchesQuery) return;

    const likesCount = likesByProduct.get(product.id) ?? 0;
    const ordersCount = ordersByProduct.get(product.id) ?? 0;
    const reviewsCount = reviewsByProduct.get(product.id) ?? 0;

    // Recency score: 0..60 points decaying over 7 days, with stable tie-breaking for newly prepended items
    const createdAt = typeof product.createdAt === 'number' ? product.createdAt : nowMs - (idx + 24) * 3600_000;
    const ageHours = Math.max(0, (nowMs - createdAt) / 3_600_000);
    const recencyScore = 60 / (1 + ageHours / 18);

    // Engagement score: orders carry strong commercial signal + likes + reviews + merchant quality
    const engagementScore =
      ordersCount * 14 + likesCount * 2.5 + reviewsCount * 4 + (merchant.rating ?? 4.5) * 1.5;

    const entry: ProductFeedEntry = {
      product,
      merchant,
      isStoreOpen: availability.open,
      likesCount,
      ordersCount,
      reviewsCount,
      score: Math.round((recencyScore + engagementScore) * 100) / 100,
    };

    if (availability.open) {
      openEntries.push(entry);
    } else {
      closedEntries.push(entry);
    }
  });

  return [...interleaveByMerchantRoundRobin(openEntries), ...interleaveByMerchantRoundRobin(closedEntries)];
}

/**
 * Groups entries by merchant, sorts each store's queue by highest score first,
 * and interleaves across stores (Round-Robin) so no two consecutive entries
 * belong to the same merchant whenever another merchant still has items.
 */
export function interleaveByMerchantRoundRobin(entries: ProductFeedEntry[]): ProductFeedEntry[] {
  if (entries.length <= 1) return [...entries];

  const buckets = new Map<string, ProductFeedEntry[]>();
  for (const entry of entries) {
    const list = buckets.get(entry.merchant.id);
    if (list) {
      list.push(entry);
    } else {
      buckets.set(entry.merchant.id, [entry]);
    }
  }

  // Sort each store's products by score desc, then recency desc
  for (const list of buckets.values()) {
    list.sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return (b.product.createdAt ?? 0) - (a.product.createdAt ?? 0);
    });
  }

  // Active merchant queues ordered by their strongest item's score descending
  const queues = Array.from(buckets.entries())
    .map(([merchantId, items]) => ({ merchantId, items, cursor: 0 }))
    .sort((a, b) => b.items[0].score - a.items[0].score);

  const result: ProductFeedEntry[] = [];
  let lastMerchantId: string | null = null;

  while (result.length < entries.length) {
    // Pass 1: Round-robin across merchants that still have remaining items, avoiding immediate repeat
    let pickedAnyInRound = false;
    // Re-sort active queues gently by their next available item's score at each round start
    const remainingQueues = queues
      .filter((q) => q.cursor < q.items.length)
      .sort((a, b) => b.items[b.cursor].score - a.items[a.cursor].score);

    // Build this round's order without repeating lastMerchantId at round boundary if avoidable
    const roundOrder = [...remainingQueues];
    if (roundOrder.length > 1 && roundOrder[0].merchantId === lastMerchantId) {
      const first = roundOrder.shift()!;
      roundOrder.push(first);
    }

    for (const q of roundOrder) {
      if (q.cursor < q.items.length) {
        const nextItem = q.items[q.cursor];
        q.cursor += 1;
        result.push(nextItem);
        lastMerchantId = q.merchantId;
        pickedAnyInRound = true;
      }
    }

    if (!pickedAnyInRound) break;
  }

  return result;
}

export function sliceFeedBatch<T>(
  items: T[],
  visibleCount: number,
  batchSize: number = DEFAULT_FEED_BATCH_SIZE
): {
  visibleItems: T[];
  hasMore: boolean;
  remainingCount: number;
  nextCount: number;
} {
  const safeBatch = Math.max(1, Math.floor(batchSize));
  const safeVisible = Math.max(safeBatch, Math.floor(visibleCount));
  const visibleItems = items.slice(0, safeVisible);
  const remainingCount = Math.max(0, items.length - visibleItems.length);
  return {
    visibleItems,
    hasMore: remainingCount > 0,
    remainingCount,
    nextCount: Math.min(items.length, visibleItems.length + safeBatch),
  };
}

export function isProductLikedByUser(
  productLikes: ProductLike[] | undefined,
  productId: string,
  userId: string
): boolean {
  if (!productLikes || !userId) return false;
  return productLikes.some((l) => l.productId === productId && l.userId === userId);
}

export function toggleProductLikeInState(
  state: AppState,
  productId: string,
  userId: string,
  nowMs: number = Date.now()
): AppState {
  if (!userId) return state;
  const existing = state.productLikes ?? [];
  const alreadyLiked = existing.some((l) => l.productId === productId && l.userId === userId);
  const nextLikes: ProductLike[] = alreadyLiked
    ? existing.filter((l) => !(l.productId === productId && l.userId === userId))
    : [
        {
          id: `${productId}::${userId}`,
          productId,
          userId,
          createdAt: nowMs,
        },
        ...existing,
      ];
  return {
    ...state,
    productLikes: nextLikes,
  };
}
