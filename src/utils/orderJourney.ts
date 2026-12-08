import type { OrderItem, OrderTrackingStep, Product, ProductReview } from '../types/marketplace';
import type { OrderStatusNotification } from './orderNotifications';
import { findReviewForOrderProduct, resolveOrderItemProductId } from './productReviews';

export const ORDER_TOAST_AUTO_DISMISS_MS = 5000;
export const ORDER_TOAST_EXIT_MS = 220;

export function shouldDismissToastOnSwipeUp(
  deltaY: number,
  velocityY: number = 0
): boolean {
  if (deltaY <= -32) return true;
  if (deltaY <= -16 && velocityY <= -0.35) return true;
  return false;
}

export function getSingleActiveToast<T extends Pick<OrderStatusNotification, 'id'>>(
  notifications: T[]
): T | null {
  if (!notifications || notifications.length === 0) return null;
  return notifications[0] ?? null;
}

export type TrackingStepperKey = 'at_store' | 'on_the_way' | 'delivered';

export interface TrackingStepNode {
  key: TrackingStepperKey;
  label: string;
  completed: boolean;
  current: boolean;
}

export interface TrackingStepperState {
  steps: TrackingStepNode[];
  connectorProgressPercent: number;
}

export function getTrackingStepperState(status: OrderTrackingStep): TrackingStepperState {
  const isAtStoreDone =
    status === 'at_store' || status === 'on_the_way' || status === 'delivered';
  const isOnTheWayDone = status === 'on_the_way' || status === 'delivered';
  const isDeliveredDone = status === 'delivered';

  const connectorProgressPercent =
    status === 'delivered'
      ? 100
      : status === 'on_the_way'
        ? 50
        : status === 'at_store'
          ? 15
          : 0;

  return {
    steps: [
      {
        key: 'at_store',
        label: 'في المحل',
        completed: isAtStoreDone,
        current: status === 'pending_courier' || status === 'at_store',
      },
      {
        key: 'on_the_way',
        label: 'في الطريق',
        completed: isOnTheWayDone,
        current: status === 'on_the_way',
      },
      {
        key: 'delivered',
        label: 'وصل',
        completed: isDeliveredDone,
        current: status === 'delivered',
      },
    ],
    connectorProgressPercent,
  };
}

export interface ProductRatingDraft {
  rating: number;
  comment: string;
  error?: string;
}

export interface UnifiedRatingPlan {
  shouldRateOrder: boolean;
  productSubmissions: Array<{
    draftKey: string;
    productId: string;
    rating: number;
    comment: string;
  }>;
  missingCommentError?: string;
}

export function buildUnifiedRatingPlan(params: {
  orderId: string;
  merchantId: string;
  items: OrderItem[];
  products: Product[];
  productReviews: ProductReview[];
  isOrderRated: boolean;
  productDrafts: Record<string, ProductRatingDraft>;
}): UnifiedRatingPlan {
  const {
    orderId,
    merchantId,
    items,
    products,
    productReviews,
    isOrderRated,
    productDrafts,
  } = params;

  const productSubmissions: UnifiedRatingPlan['productSubmissions'] = [];
  const seenProductIds = new Set<string>();
  let unreviewedRateableCount = 0;

  items.forEach((item, idx) => {
    const productId = resolveOrderItemProductId(item, merchantId, products);
    if (!productId || seenProductIds.has(productId)) return;
    seenProductIds.add(productId);

    const existing = findReviewForOrderProduct(orderId, productId, productReviews);
    if (existing) return;

    unreviewedRateableCount += 1;
    const draftKey = productId ?? `item-${idx}`;
    const draft = productDrafts[draftKey] ?? { rating: 5, comment: '' };
    const trimmed = draft.comment.trim();
    if (trimmed.length > 0) {
      productSubmissions.push({
        draftKey,
        productId,
        rating: draft.rating,
        comment: trimmed,
      });
    }
  });

  const shouldRateOrder = !isOrderRated;
  const missingCommentError =
    !shouldRateOrder && unreviewedRateableCount > 0 && productSubmissions.length === 0
      ? 'يرجى كتابة تعليق قصير لأحد المنتجات قبل إرسال التقييم'
      : undefined;

  return {
    shouldRateOrder,
    productSubmissions,
    missingCommentError,
  };
}
