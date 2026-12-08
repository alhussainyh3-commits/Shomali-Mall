import type { Merchant, Order, Product } from '../types/marketplace';
import { buildMerchantSalesAnalytics } from './merchantAnalytics';
import {
  getMerchantOrderNetProfitDisplay,
  getMerchantOrderStatusMeta,
  stripGpsCoordinatesFromAddress,
} from './merchantOrdersDisplay';
import { computeMerchantDailyWeeklyTotals } from './settlement';

export type MerchantOrderFilter = 'in_progress' | 'history' | 'all' | 'delivered';

export interface MerchantOrderFilterCounts {
  all: number;
  inProgress: number;
  delivered: number;
  cancelled: number;
  history: number;
}

export interface MerchantFinancialSummary {
  balanceDue: number;
  todaySales: number;
  weeklySales: number;
  totalCodSales: number;
  totalOrdersCount: number;
  deliveredOrdersCount: number;
  totalNetProfit: number;
  totalCommission: number;
}

export interface MerchantLedgerRowDisplay {
  orderId: string;
  customerName: string;
  cleanAddress: string;
  statusLabel: string;
  isDelivered: boolean;
  subtotal: number;
  netProfit: number;
  appCommission: number;
  netProfitFormatted: string;
  commissionFormatted: string;
}

/**
 * Masks the merchant access code by default (`••••••••`) and reveals the raw code on demand.
 */
export function maskMerchantAccessCode(code: string, isRevealed: boolean): string {
  const normalized = (code || '').trim();
  if (!normalized) return '••••••••';
  return isRevealed ? normalized : '••••••••';
}

/**
 * Determines whether a merchant order belongs to the "in_progress" (active) bucket.
 */
export function isMerchantOrderInProgress(order: Pick<Order, 'status'>): boolean {
  return (
    order.status === 'pending_courier' ||
    order.status === 'at_store' ||
    order.status === 'on_the_way'
  );
}

/**
 * Determines whether a merchant order belongs to the completed/cancelled history bucket.
 */
export function isMerchantOrderHistory(order: Pick<Order, 'status'>): boolean {
  return order.status === 'delivered' || order.status === 'cancelled';
}

/**
 * Filters merchant orders according to the active quick filter:
 * - in_progress: pending_courier, at_store, on_the_way
 * - history: delivered and cancelled orders
 * - delivered: delivered orders only
 * - all: every order for this merchant
 */
export function filterMerchantOrdersByStatus(
  orders: Order[],
  filter: MerchantOrderFilter
): Order[] {
  if (filter === 'in_progress') {
    return orders.filter((order) => isMerchantOrderInProgress(order));
  }
  if (filter === 'history') {
    return orders.filter((order) => isMerchantOrderHistory(order));
  }
  if (filter === 'delivered') {
    return orders.filter((order) => order.status === 'delivered');
  }
  return orders;
}

/**
 * Computes badge counts for the merchant incoming orders quick filter bar.
 */
export function computeMerchantOrderFilterCounts(
  orders: Order[]
): MerchantOrderFilterCounts {
  let inProgress = 0;
  let delivered = 0;
  let cancelled = 0;
  for (const order of orders) {
    if (isMerchantOrderInProgress(order)) {
      inProgress += 1;
    } else if (order.status === 'delivered') {
      delivered += 1;
    } else if (order.status === 'cancelled') {
      cancelled += 1;
    }
  }
  return {
    all: orders.length,
    inProgress,
    delivered,
    cancelled,
    history: delivered + cancelled,
  };
}

/**
 * Computes a single unified financial summary for the merchant Accounts tab,
 * eliminating duplicate balance/sales cards while preserving exact existing totals.
 */
export function computeMerchantFinancialSummary({
  merchant,
  orders,
}: {
  merchant: Merchant;
  orders: Order[];
}): MerchantFinancialSummary {
  const merchantOrders = orders.filter((o) => o.merchantId === merchant.id);
  const accountOrders = merchantOrders.filter((o) => o.status !== 'cancelled');
  const deliveredOrdersCount = accountOrders.filter((o) => o.status === 'delivered').length;

  const salesAnalytics = buildMerchantSalesAnalytics({ merchant, orders });
  const periodTotals = computeMerchantDailyWeeklyTotals(orders, merchant.id);

  const accountSubtotalSum = accountOrders.reduce((sum, o) => sum + o.subtotal, 0);
  const totalCodSales =
    accountOrders.length > 0 && accountSubtotalSum >= merchant.walletBalance
      ? accountSubtotalSum
      : salesAnalytics.totalCashSales;

  let totalNetProfit = 0;
  let totalCommission = 0;
  for (const order of accountOrders) {
    const fin = getMerchantOrderNetProfitDisplay(order, merchant);
    totalNetProfit += fin.netProfit;
    totalCommission += fin.appCommission;
  }

  return {
    balanceDue: Math.max(0, Math.round(merchant.walletBalance)),
    todaySales: Math.max(Math.round(merchant.todaySales), Math.round(periodTotals.dailyTotal)),
    weeklySales: Math.max(Math.round(merchant.walletBalance), Math.round(periodTotals.weeklyTotal)),
    totalCodSales: Math.max(0, Math.round(totalCodSales)),
    totalOrdersCount: accountOrders.length,
    deliveredOrdersCount,
    totalNetProfit,
    totalCommission,
  };
}

/**
 * Builds unified net profit + commission ledger row metadata for a merchant account order.
 */
export function getMerchantLedgerRowDisplay(
  order: Order,
  merchant?:
    | Pick<
        Merchant,
        'category' | 'storeType' | 'billingPlan' | 'subscriptionExpiresAt' | 'commissionRatePercent'
      >
    | null
): MerchantLedgerRowDisplay {
  const profit = getMerchantOrderNetProfitDisplay(order, merchant);
  const statusMeta = getMerchantOrderStatusMeta(order);
  return {
    orderId: order.id,
    customerName: order.customerName,
    cleanAddress: stripGpsCoordinatesFromAddress(order.customerAddress),
    statusLabel: order.status === 'delivered' ? 'تم التسليم والتسوية' : statusMeta.label,
    isDelivered: order.status === 'delivered',
    subtotal: order.subtotal,
    netProfit: profit.netProfit,
    appCommission: profit.appCommission,
    netProfitFormatted: profit.netProfitFormatted,
    commissionFormatted: profit.commissionFormatted,
  };
}

export type MerchantProductAvailabilityFilter = 'all' | 'available' | 'out_of_stock';

export interface MerchantProductFilterCounts {
  all: number;
  available: number;
  outOfStock: number;
}

/**
 * Computes counts for the Merchant Products tab quick availability filter bar.
 */
export function computeMerchantProductFilterCounts(
  products: Pick<Product, 'isAvailable'>[]
): MerchantProductFilterCounts {
  let available = 0;
  let outOfStock = 0;
  for (const product of products) {
    if (product.isAvailable === false) {
      outOfStock += 1;
    } else {
      available += 1;
    }
  }
  return {
    all: products.length,
    available,
    outOfStock,
  };
}

/**
 * Sorts products so pinned products always appear first, even when newer unpinned products exist.
 * Within each group (pinned / unpinned), newer products (`createdAt` desc) appear first while
 * preserving original order on equal timestamps.
 */
export function sortProductsWithPinnedFirst<
  T extends Pick<Product, 'isPinned' | 'createdAt'>
>(products: T[]): T[] {
  return products
    .map((product, index) => ({ product, index }))
    .sort((a, b) => {
      const aPinned = Boolean(a.product.isPinned);
      const bPinned = Boolean(b.product.isPinned);
      if (aPinned !== bPinned) return aPinned ? -1 : 1;
      const aCreated = a.product.createdAt ?? 0;
      const bCreated = b.product.createdAt ?? 0;
      if (bCreated !== aCreated) return bCreated - aCreated;
      return a.index - b.index;
    })
    .map((entry) => entry.product);
}

/**
 * Filters a merchant's products by name search query and availability filter,
 * keeping pinned products pinned at the very top.
 */
export function filterMerchantProducts<
  T extends Pick<Product, 'name' | 'description' | 'isAvailable' | 'isPinned' | 'createdAt'>
>(
  products: T[],
  query: string,
  filter: MerchantProductAvailabilityFilter
): T[] {
  const normalizedQuery = query.trim().toLowerCase();
  const filtered = products.filter((product) => {
    const isAvailable = product.isAvailable !== false;
    if (filter === 'available' && !isAvailable) return false;
    if (filter === 'out_of_stock' && isAvailable) return false;
    if (!normalizedQuery) return true;
    const nameMatch = product.name.toLowerCase().includes(normalizedQuery);
    const descMatch = (product.description ?? '').toLowerCase().includes(normalizedQuery);
    return nameMatch || descMatch;
  });
  return sortProductsWithPinnedFirst(filtered);
}

/**
 * Promotes the image at `targetIndex` to index 0 so it becomes the main cover image
 * displayed first to customers in the marketplace, preserving all other images cleanly.
 */
export function setProductCoverImage(images: string[], targetIndex: number): string[] {
  if (
    !Array.isArray(images) ||
    images.length <= 1 ||
    targetIndex <= 0 ||
    targetIndex >= images.length
  ) {
    return [...images];
  }
  const chosen = images[targetIndex];
  return [chosen, ...images.filter((_, idx) => idx !== targetIndex)];
}

