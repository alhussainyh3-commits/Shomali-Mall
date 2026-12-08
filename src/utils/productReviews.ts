import type {
  AppState,
  Order,
  OrderItem,
  Product,
  ProductReview,
} from '../types/marketplace';

export interface ProductRatingStats {
  averageRating: number;
  reviewCount: number;
  reviews: ProductReview[];
}

export function validateProductReviewInput(
  rating: number,
  comment: string
): { ok: boolean; rating: number; comment: string; error?: string } {
  const normalizedRating = Math.round(rating);
  if (!Number.isFinite(rating) || normalizedRating < 1 || normalizedRating > 5) {
    return {
      ok: false,
      rating: 0,
      comment: '',
      error: 'يرجى اختيار تقييم من 1 إلى 5 نجوم',
    };
  }
  const trimmedComment = comment.trim().slice(0, 400);
  if (!trimmedComment) {
    return {
      ok: false,
      rating: normalizedRating,
      comment: '',
      error: 'يرجى كتابة تعليق نصي قصير عن تجربتك مع المنتج',
    };
  }
  return {
    ok: true,
    rating: normalizedRating,
    comment: trimmedComment,
  };
}

export function resolveOrderItemProductId(
  item: OrderItem,
  merchantId: string,
  products: Product[]
): string | null {
  if (item.productId) {
    return item.productId;
  }
  const normalizedName = item.name.trim();
  const exact = products.find(
    (p) => p.merchantId === merchantId && p.name.trim() === normalizedName
  );
  if (exact) return exact.id;
  const byName = products.find((p) => p.name.trim() === normalizedName);
  return byName?.id ?? null;
}

export function findReviewForOrderProduct(
  orderId: string,
  productId: string,
  reviews: ProductReview[]
): ProductReview | undefined {
  return reviews.find((r) => r.orderId === orderId && r.productId === productId);
}

export function canReviewOrderProduct(
  order: Order | undefined | null,
  productId: string | null,
  reviews: ProductReview[]
): { ok: boolean; reason?: string } {
  if (!order) {
    return { ok: false, reason: 'الطلب غير موجود' };
  }
  if (order.status !== 'delivered') {
    return { ok: false, reason: 'يمكن تقييم المنتج بعد استلام الطلب فقط' };
  }
  if (!productId) {
    return { ok: false, reason: 'تعذر تحديد المنتج للتقييم' };
  }
  if (findReviewForOrderProduct(order.id, productId, reviews)) {
    return { ok: false, reason: 'تم تقييم هذا المنتج مسبقاً لهذا الطلب' };
  }
  return { ok: true };
}

export function computeProductRatingStats(
  productId: string,
  reviews: ProductReview[]
): ProductRatingStats {
  const matching = reviews
    .filter((r) => r.productId === productId)
    .slice()
    .sort((a, b) => b.createdAt - a.createdAt);

  if (matching.length === 0) {
    return {
      averageRating: 0,
      reviewCount: 0,
      reviews: [],
    };
  }

  const sum = matching.reduce((acc, r) => acc + r.rating, 0);
  const averageRating = Number((sum / matching.length).toFixed(1));

  return {
    averageRating,
    reviewCount: matching.length,
    reviews: matching,
  };
}

export function addProductReviewToState(
  state: AppState,
  payload: {
    orderId: string;
    productId: string;
    rating: number;
    comment: string;
    nowMs?: number;
  }
): { ok: boolean; state: AppState; error?: string } {
  const nowMs = payload.nowMs ?? Date.now();
  const order = state.orders.find((o) => o.id === payload.orderId);
  const eligibility = canReviewOrderProduct(
    order,
    payload.productId,
    state.productReviews
  );
  if (!eligibility.ok || !order) {
    return {
      ok: false,
      state,
      error: eligibility.reason ?? 'غير مسموح بتقييم هذا المنتج حالياً',
    };
  }

  const inputCheck = validateProductReviewInput(payload.rating, payload.comment);
  if (!inputCheck.ok) {
    return {
      ok: false,
      state,
      error: inputCheck.error,
    };
  }

  const newReview: ProductReview = {
    id: `rev-${order.id}-${payload.productId}-${nowMs}`,
    productId: payload.productId,
    merchantId: order.merchantId,
    orderId: order.id,
    customerName: order.customerName || state.customerName,
    rating: inputCheck.rating,
    comment: inputCheck.comment,
    createdAt: nowMs,
  };

  return {
    ok: true,
    state: {
      ...state,
      productReviews: [newReview, ...state.productReviews],
    },
  };
}
