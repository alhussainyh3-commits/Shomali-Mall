import type { Order } from '../types/marketplace';
import { getPrescriptionApprovalStatus, isCustomQuoteOrder } from './prescriptionOrder';

export type CustomerOrderDisplayTone = 'active' | 'warning' | 'success' | 'danger' | 'neutral';

export interface CustomerOrderStatusDisplay {
  statusLabel: string;
  tone: CustomerOrderDisplayTone;
  typeBadge: string | null;
  isAwaitingPricing: boolean;
  isAwaitingApproval: boolean;
  isActive: boolean;
  actionLabel: string;
}

export function isCustomerOwnOrder(order: Pick<Order, 'buyerMerchantId' | 'buyerCourierId'>): boolean {
  return !order.buyerMerchantId && !order.buyerCourierId;
}

export function isOrderActiveForTracking(order: Pick<Order, 'status'>): boolean {
  return order.status !== 'delivered' && order.status !== 'cancelled';
}

export function getCustomerOrdersForDisplay(orders: Order[]): Order[] {
  return orders
    .filter(isCustomerOwnOrder)
    .sort((a, b) => {
      const aActive = isOrderActiveForTracking(a) ? 1 : 0;
      const bActive = isOrderActiveForTracking(b) ? 1 : 0;
      if (aActive !== bActive) {
        return bActive - aActive;
      }
      return b.createdAt - a.createdAt;
    });
}

export function getActiveCustomerOrdersCount(orders: Order[]): number {
  return orders.filter((order) => isCustomerOwnOrder(order) && isOrderActiveForTracking(order)).length;
}

export function getCustomerOrderStatusDisplay(order: Order): CustomerOrderStatusDisplay {
  const rxApproval = getPrescriptionApprovalStatus(order);
  const isCustomQuote = isCustomQuoteOrder(order);
  const isGroceryList = order.orderType === 'grocery_list';
  const isMarketList = order.orderType === 'market_list';
  const isWrittenList = isGroceryList || isMarketList;
  const isAwaitingPricing = isCustomQuote && rxApproval === 'pending_pricing';
  const isAwaitingApproval = isCustomQuote && rxApproval === 'pending_customer';
  const isActive = isOrderActiveForTracking(order);

  const typeBadge =
    order.orderType === 'prescription'
      ? 'وصفة طبية'
      : isGroceryList
        ? 'قائمة مسواك'
        : isMarketList
          ? 'قائمة مشتريات'
          : null;

  if (isAwaitingPricing) {
    return {
      statusLabel: isWrittenList ? 'بانتظار تسعير المتجر' : 'بانتظار تسعير الصيدلية',
      tone: 'warning',
      typeBadge,
      isAwaitingPricing: true,
      isAwaitingApproval: false,
      isActive,
      actionLabel: 'متابعة الطلب',
    };
  }

  if (isAwaitingApproval) {
    return {
      statusLabel: 'مسعرة — بانتظار موافقتك',
      tone: 'warning',
      typeBadge,
      isAwaitingPricing: false,
      isAwaitingApproval: true,
      isActive,
      actionLabel: 'مراجعة السعر',
    };
  }

  if (rxApproval === 'rejected' || order.status === 'cancelled') {
    return {
      statusLabel: rxApproval === 'rejected' ? 'مرفوضة — تم الإلغاء' : 'ملغي',
      tone: 'danger',
      typeBadge,
      isAwaitingPricing: false,
      isAwaitingApproval: false,
      isActive: false,
      actionLabel: 'عرض التفاصيل',
    };
  }

  switch (order.status) {
    case 'pending_courier':
      return {
        statusLabel: 'بانتظار المندوب',
        tone: 'neutral',
        typeBadge,
        isAwaitingPricing: false,
        isAwaitingApproval: false,
        isActive: true,
        actionLabel: 'تتبع الطلب',
      };
    case 'at_store':
      return {
        statusLabel: 'في المحل',
        tone: 'active',
        typeBadge,
        isAwaitingPricing: false,
        isAwaitingApproval: false,
        isActive: true,
        actionLabel: 'تتبع الطلب',
      };
    case 'on_the_way':
      return {
        statusLabel: 'في الطريق',
        tone: 'active',
        typeBadge,
        isAwaitingPricing: false,
        isAwaitingApproval: false,
        isActive: true,
        actionLabel: 'تتبع الطلب',
      };
    case 'delivered':
    default:
      return {
        statusLabel: 'وصل',
        tone: 'success',
        typeBadge,
        isAwaitingPricing: false,
        isAwaitingApproval: false,
        isActive: false,
        actionLabel: 'تقييم الطلب',
      };
  }
}
