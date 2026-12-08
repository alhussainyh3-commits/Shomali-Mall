import type {
  AppState,
  Courier,
  Merchant,
  Order,
} from '../types/marketplace';
import { getSupabaseClient } from './supabaseNotifications';

export const DELETED_ACCOUNTS_REGISTRY_KEY = 'shomali_deleted_accounts_v1';

export interface DeletedAccountMarker {
  accountType: 'merchant' | 'courier';
  accountId: string;
  accountName: string;
  deletedAt: number;
}

export interface MerchantDeletionImpact {
  merchant: Merchant;
  activeOrdersCount: number;
  historicalOrdersCount: number;
  unsettledBalance: number;
  productsCount: number;
  reelsCount: number;
  hasRiskWarning: boolean;
}

export interface CourierDeletionImpact {
  courier: Courier;
  activeOrdersCount: number;
  completedDeliveriesCount: number;
  unsettledDueToAdmin: number;
  unsettledWalletBalance: number;
  pendingWithdrawalsCount: number;
  pendingWithdrawalsTotal: number;
  hasRiskWarning: boolean;
}

export interface DeleteMerchantStateResult {
  ok: boolean;
  state: AppState;
  deletedMerchant?: Merchant;
  deletedProductIds: string[];
  deletedReelIds: string[];
  preservedOrdersCount: number;
  error?: string;
}

export interface DeleteCourierStateResult {
  ok: boolean;
  state: AppState;
  deletedCourier?: Courier;
  reassignedActiveOrdersCount: number;
  preservedDeliveriesCount: number;
  rejectedWithdrawalsCount: number;
  error?: string;
}

export interface SupabaseDeleteMutationQuery {
  eq: (column: string, value: string) => PromiseLike<{ error: { message: string } | null }>;
}

export interface SupabaseDeleteTableClient {
  from: (table: string) => {
    delete: () => SupabaseDeleteMutationQuery;
    update: (values: Record<string, unknown>) => SupabaseDeleteMutationQuery;
  };
}

export interface SupabaseAccountDeletionSyncResult {
  synced: boolean;
  stepsExecuted: string[];
  errors: string[];
}

export function isActiveOrderStatus(status: Order['status']): boolean {
  return status !== 'delivered' && status !== 'cancelled';
}

export function computeCourierCashDueToAdmin(courier: Courier): number {
  const collected = Math.max(0, Math.round(courier.collectedCashTotal ?? 0));
  const wages = Math.max(0, Math.round(courier.deliveryWagesTaken ?? courier.walletBalance));
  return Math.max(0, Math.round(courier.cashDueToAdmin ?? Math.max(0, collected - wages)));
}

export function analyzeMerchantDeletionImpact(
  state: AppState,
  merchantId: string
): MerchantDeletionImpact | null {
  const merchant = state.merchants.find((m) => m.id === merchantId);
  if (!merchant) return null;

  const merchantOrders = state.orders.filter((o) => o.merchantId === merchantId);
  const activeOrdersCount = merchantOrders.filter((o) => isActiveOrderStatus(o.status)).length;
  const historicalOrdersCount = merchantOrders.length - activeOrdersCount;
  const unsettledBalance = Math.max(0, Math.round(merchant.walletBalance || 0));
  const productsCount = state.products.filter((p) => p.merchantId === merchantId).length;
  const reelsCount = (state.productReels ?? []).filter((r) => r.merchantId === merchantId).length;

  return {
    merchant,
    activeOrdersCount,
    historicalOrdersCount,
    unsettledBalance,
    productsCount,
    reelsCount,
    hasRiskWarning: activeOrdersCount > 0 || unsettledBalance > 0,
  };
}

export function analyzeCourierDeletionImpact(
  state: AppState,
  courierId: string
): CourierDeletionImpact | null {
  const courier = state.couriers.find((c) => c.id === courierId);
  if (!courier) return null;

  const courierOrders = state.orders.filter((o) => o.courierId === courierId);
  const activeOrdersCount = courierOrders.filter((o) => isActiveOrderStatus(o.status)).length;
  const completedDeliveriesCount = Math.max(
    courier.deliveriesCount || 0,
    courierOrders.filter((o) => o.status === 'delivered').length
  );
  const unsettledDueToAdmin = computeCourierCashDueToAdmin(courier);
  const unsettledWalletBalance = Math.max(0, Math.round(courier.walletBalance || 0));
  const pendingWithdrawals = (state.courierWithdrawalRequests ?? []).filter(
    (w) => w.courierId === courierId && w.status === 'pending'
  );
  const pendingWithdrawalsCount = pendingWithdrawals.length;
  const pendingWithdrawalsTotal = pendingWithdrawals.reduce(
    (sum, w) => sum + Math.max(0, Math.round(w.amount || 0)),
    0
  );

  return {
    courier,
    activeOrdersCount,
    completedDeliveriesCount,
    unsettledDueToAdmin,
    unsettledWalletBalance,
    pendingWithdrawalsCount,
    pendingWithdrawalsTotal,
    hasRiskWarning:
      activeOrdersCount > 0 ||
      unsettledDueToAdmin > 0 ||
      unsettledWalletBalance > 0 ||
      pendingWithdrawalsCount > 0,
  };
}

/**
 * Safely deletes a merchant account, its store profile, its products, and its reels
 * while preserving all historical orders (retaining merchantName as text) and all
 * accounting/settlement records so customer invoices and financial logs never break.
 */
export function deleteMerchantAccountInState(
  state: AppState,
  merchantId: string
): DeleteMerchantStateResult {
  const target = state.merchants.find((m) => m.id === merchantId);
  if (!target) {
    return {
      ok: false,
      state,
      deletedProductIds: [],
      deletedReelIds: [],
      preservedOrdersCount: 0,
      error: 'تعذر العثور على حساب التاجر المطلوب حذفه',
    };
  }

  const deletedProductIds = state.products
    .filter((p) => p.merchantId === merchantId)
    .map((p) => p.id);
  const deletedProductIdSet = new Set(deletedProductIds);

  const existingReels = state.productReels ?? [];
  const deletedReelIds = existingReels
    .filter(
      (r) =>
        r.merchantId === merchantId ||
        (r.productId !== null && deletedProductIdSet.has(r.productId))
    )
    .map((r) => r.id);
  const deletedReelIdSet = new Set(deletedReelIds);

  let preservedOrdersCount = 0;
  const nextOrders = state.orders.map((order) => {
    if (order.merchantId !== merchantId) return order;
    preservedOrdersCount += 1;
    return {
      ...order,
      merchantName: order.merchantName?.trim() || target.storeName,
    };
  });

  const nextState: AppState = {
    ...state,
    merchants: state.merchants.filter((m) => m.id !== merchantId),
    products: state.products.filter((p) => p.merchantId !== merchantId),
    productReels: existingReels.filter((r) => !deletedReelIdSet.has(r.id)),
    reelLikes: (state.reelLikes ?? []).filter((like) => !deletedReelIdSet.has(like.reelId)),
    productLikes: (state.productLikes ?? []).filter(
      (like) => !deletedProductIdSet.has(like.productId)
    ),
    orders: nextOrders,
  };

  return {
    ok: true,
    state: nextState,
    deletedMerchant: target,
    deletedProductIds,
    deletedReelIds,
    preservedOrdersCount,
  };
}

/**
 * Safely deletes a courier account & profile while preserving historical delivery records
 * in orders and financial settlements (snapshotting courierName on completed/cancelled orders)
 * and releasing any active assigned orders back to the dispatch queue.
 */
export function deleteCourierAccountInState(
  state: AppState,
  courierId: string,
  nowMs: number = Date.now()
): DeleteCourierStateResult {
  const target = state.couriers.find((c) => c.id === courierId);
  if (!target) {
    return {
      ok: false,
      state,
      reassignedActiveOrdersCount: 0,
      preservedDeliveriesCount: 0,
      rejectedWithdrawalsCount: 0,
      error: 'تعذر العثور على حساب المندوب المطلوب حذفه',
    };
  }

  let reassignedActiveOrdersCount = 0;
  let preservedDeliveriesCount = 0;

  const nextOrders = state.orders.map((order) => {
    if (order.courierId !== courierId) return order;
    if (isActiveOrderStatus(order.status)) {
      reassignedActiveOrdersCount += 1;
      return {
        ...order,
        courierId: null,
        status: 'pending_courier' as const,
      };
    }
    preservedDeliveriesCount += 1;
    return {
      ...order,
      courierId: null,
      courierName: order.courierName?.trim() || target.name,
    };
  });

  let rejectedWithdrawalsCount = 0;
  const nextWithdrawals = (state.courierWithdrawalRequests ?? []).map((req) => {
    if (req.courierId === courierId && req.status === 'pending') {
      rejectedWithdrawalsCount += 1;
      return {
        ...req,
        status: 'rejected' as const,
        processedAt: nowMs,
      };
    }
    return req;
  });

  const nextState: AppState = {
    ...state,
    couriers: state.couriers.filter((c) => c.id !== courierId),
    orders: nextOrders,
    courierWithdrawalRequests: nextWithdrawals,
  };

  return {
    ok: true,
    state: nextState,
    deletedCourier: target,
    reassignedActiveOrdersCount,
    preservedDeliveriesCount,
    rejectedWithdrawalsCount,
  };
}

/**
 * Remote Supabase cascade deletion for a merchant account.
 * Runs in FK-safe order: preserves merchant_name on historical orders -> deletes reels ->
 * deletes products -> deletes merchant row.
 */
export async function deleteMerchantInSupabase(params: {
  merchantId: string;
  storeName: string;
  client?: SupabaseDeleteTableClient | null;
}): Promise<SupabaseAccountDeletionSyncResult> {
  const client =
    params.client !== undefined
      ? params.client
      : (getSupabaseClient() as unknown as SupabaseDeleteTableClient | null);

  if (!client) {
    return { synced: false, stepsExecuted: [], errors: [] };
  }

  const stepsExecuted: string[] = [];
  const errors: string[] = [];

  const runStep = async (
    label: string,
    action: () => PromiseLike<{ error: { message: string } | null }>
  ) => {
    stepsExecuted.push(label);
    try {
      const res = await action();
      if (res?.error?.message) {
        errors.push(`${label}: ${res.error.message}`);
      }
    } catch (err) {
      errors.push(`${label}: ${err instanceof Error ? err.message : 'unknown error'}`);
    }
  };

  await runStep('orders.preserve_merchant_name', () =>
    client
      .from('orders')
      .update({ merchant_name: params.storeName })
      .eq('merchant_id', params.merchantId)
  );
  await runStep('product_reels.delete', () =>
    client.from('product_reels').delete().eq('merchant_id', params.merchantId)
  );
  await runStep('products.delete', () =>
    client.from('products').delete().eq('merchant_id', params.merchantId)
  );
  await runStep('merchants.delete', () =>
    client.from('merchants').delete().eq('id', params.merchantId)
  );

  return {
    synced: errors.length === 0,
    stepsExecuted,
    errors,
  };
}

/**
 * Remote Supabase cascade deletion for a courier account.
 * Preserves courier_name on historical orders and detaches courier_id before deleting the courier.
 */
export async function deleteCourierInSupabase(params: {
  courierId: string;
  courierName: string;
  client?: SupabaseDeleteTableClient | null;
}): Promise<SupabaseAccountDeletionSyncResult> {
  const client =
    params.client !== undefined
      ? params.client
      : (getSupabaseClient() as unknown as SupabaseDeleteTableClient | null);

  if (!client) {
    return { synced: false, stepsExecuted: [], errors: [] };
  }

  const stepsExecuted: string[] = [];
  const errors: string[] = [];

  const runStep = async (
    label: string,
    action: () => PromiseLike<{ error: { message: string } | null }>
  ) => {
    stepsExecuted.push(label);
    try {
      const res = await action();
      if (res?.error?.message) {
        errors.push(`${label}: ${res.error.message}`);
      }
    } catch (err) {
      errors.push(`${label}: ${err instanceof Error ? err.message : 'unknown error'}`);
    }
  };

  await runStep('orders.preserve_courier_name', () =>
    client
      .from('orders')
      .update({ courier_name: params.courierName, courier_id: null })
      .eq('courier_id', params.courierId)
  );
  await runStep('couriers.delete', () =>
    client.from('couriers').delete().eq('id', params.courierId)
  );

  return {
    synced: errors.length === 0,
    stepsExecuted,
    errors,
  };
}

export function loadDeletedAccountMarkers(): DeletedAccountMarker[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(DELETED_ACCOUNTS_REGISTRY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as DeletedAccountMarker[]) : [];
  } catch {
    return [];
  }
}

export function recordDeletedAccountMarker(
  accountType: 'merchant' | 'courier',
  accountId: string,
  accountName: string,
  nowMs: number = Date.now()
): DeletedAccountMarker[] {
  const existing = loadDeletedAccountMarkers().filter(
    (m) => !(m.accountType === accountType && m.accountId === accountId)
  );
  const next: DeletedAccountMarker[] = [
    { accountType, accountId, accountName, deletedAt: nowMs },
    ...existing,
  ].slice(0, 50);

  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(DELETED_ACCOUNTS_REGISTRY_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota errors
    }
  }
  return next;
}

export interface DeletedSessionLogoutDecision {
  logoutMerchant: boolean;
  logoutCourier: boolean;
  noticeMessage: string | null;
}

/**
 * Pure session guard that detects when the currently signed-in merchant or courier
 * account has been deleted by an administrator and produces the forced-logout directive
 * and clear Arabic notification copy.
 */
export function detectDeletedSessionLogout(input: {
  authMerchantId: string | null;
  authCourierId: string | null;
  merchants: Pick<Merchant, 'id'>[];
  couriers: Pick<Courier, 'id'>[];
  deletedMarkers?: DeletedAccountMarker[];
}): DeletedSessionLogoutDecision {
  const markers = input.deletedMarkers ?? [];

  const merchantMissing = Boolean(
    input.authMerchantId && !input.merchants.some((m) => m.id === input.authMerchantId)
  );
  const courierMissing = Boolean(
    input.authCourierId && !input.couriers.some((c) => c.id === input.authCourierId)
  );

  if (!merchantMissing && !courierMissing) {
    return { logoutMerchant: false, logoutCourier: false, noticeMessage: null };
  }

  const deletedMerchantMarker = merchantMissing
    ? markers.find(
        (m) => m.accountType === 'merchant' && m.accountId === input.authMerchantId
      )
    : undefined;
  const deletedCourierMarker = courierMissing
    ? markers.find(
        (m) => m.accountType === 'courier' && m.accountId === input.authCourierId
      )
    : undefined;

  let noticeMessage: string | null = null;
  if (merchantMissing && courierMissing) {
    noticeMessage = 'تم حذف الحساب المسجل من قبل الإدارة، وتم تسجيل خروجك تلقائياً.';
  } else if (merchantMissing) {
    noticeMessage = deletedMerchantMarker?.accountName
      ? `تم حذف حساب المتجر "${deletedMerchantMarker.accountName}" من قبل الإدارة، وتم تسجيل خروجك تلقائياً.`
      : 'تم حذف حساب التاجر الخاص بك من قبل الإدارة، وتم تسجيل خروجك تلقائياً.';
  } else if (courierMissing) {
    noticeMessage = deletedCourierMarker?.accountName
      ? `تم حذف حساب المندوب "${deletedCourierMarker.accountName}" من قبل الإدارة، وتم تسجيل خروجك تلقائياً.`
      : 'تم حذف حساب المندوب الخاص بك من قبل الإدارة، وتم تسجيل خروجك تلقائياً.';
  }

  return {
    logoutMerchant: merchantMissing,
    logoutCourier: courierMissing,
    noticeMessage,
  };
}
