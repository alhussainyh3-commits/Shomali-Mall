import type { AppState, GeoCoordinates, Merchant, Order } from '../types/marketplace';
import {
  generateUniqueOrderId,
  getTodayDateKey,
  isMerchantAcceptingOrders,
} from './marketplace';
import { MAX_DELIVERY_RANGE_KM, evaluateOrderDeliveryQuote } from './deliveryPricing';
import { normalizeMerchantBillingPlan } from './merchantBillingPlan';

export const PRODUCE_QUICK_ITEMS = [
  '1 كيلو طماطة',
  '1 كيلو خيار',
  '2 كيلو بتيته',
  '1 كيلو بصل',
  '1 كيلو باذنجان',
  'باقة معدنوس وكرفس',
  '1 كيلو برتقال',
  '1 كيلو تفاح',
] as const;

export function isProduceMerchant(merchant?: Pick<Merchant, 'category'> | null): boolean {
  return Boolean(merchant && merchant.category === 'produce');
}

export function isSupermarketMerchant(merchant?: Pick<Merchant, 'category'> | null): boolean {
  return Boolean(merchant && merchant.category === 'supermarket');
}

export function isShoppingListMerchant(merchant?: Pick<Merchant, 'category'> | null): boolean {
  return isProduceMerchant(merchant) || isSupermarketMerchant(merchant);
}

export interface GroceryListSubmissionInput {
  merchant?: Merchant | null;
  groceryListText: string;
  notes?: string;
  customerName: string;
  customerPhone: string;
  customerAddress: string;
  customerCoords?: GeoCoordinates;
}

function validateWrittenListSubmission(
  input: GroceryListSubmissionInput,
  mode: 'produce' | 'market',
  now: Date = new Date()
): { ok: boolean; error?: string } {
  const categoryMatches =
    mode === 'market' ? isSupermarketMerchant(input.merchant) : isProduceMerchant(input.merchant);
  if (!input.merchant || !categoryMatches) {
    return {
      ok: false,
      error:
        mode === 'market'
          ? 'خدمة كتابة قائمة المشتريات متاحة لمتاجر قسم الماركت فقط'
          : 'خدمة كتابة قائمة المسواك متاحة لمتاجر قسم البقالة فقط',
    };
  }

  const availability = isMerchantAcceptingOrders(input.merchant, now);
  if (!availability.open) {
    return { ok: false, error: availability.reason ?? 'هذا المتجر مغلق حالياً' };
  }

  if (input.groceryListText.trim().length < 3) {
    return {
      ok: false,
      error:
        mode === 'market'
          ? 'يرجى كتابة قائمة مشترياتك المطلوبة أولاً'
          : 'يرجى كتابة قائمة المسواك المطلوبة أولاً',
    };
  }

  if (input.customerName.trim().length < 2) {
    return { ok: false, error: 'يرجى إدخال اسم الزبون بشكل صحيح' };
  }

  if (!/^07\d{9}$/.test(input.customerPhone.replace(/\D/g, ''))) {
    return { ok: false, error: 'يرجى إدخال رقم هاتف عراقي صحيح مكون من 11 رقم' };
  }

  if (!input.customerAddress.trim()) {
    return { ok: false, error: 'يرجى تحديد عنوان التوصيل في الشوملي' };
  }

  return { ok: true };
}

export function validateGroceryListSubmission(
  input: GroceryListSubmissionInput,
  now: Date = new Date()
): { ok: boolean; error?: string } {
  return validateWrittenListSubmission(input, 'produce', now);
}

export function validateMarketListSubmission(
  input: GroceryListSubmissionInput,
  now: Date = new Date()
): { ok: boolean; error?: string } {
  return validateWrittenListSubmission(input, 'market', now);
}

function createWrittenListOrderInState(
  state: AppState,
  input: {
    merchant: Merchant;
    groceryListText: string;
    notes?: string;
    customerName: string;
    customerPhone: string;
    customerAddress: string;
    customerCoords?: GeoCoordinates;
    buyerMerchantId?: string;
    buyerCourierId?: string;
  },
  mode: 'produce' | 'market',
  nowMs: number = Date.now()
): { ok: boolean; error?: string; order?: Order; state: AppState } {
  if (state.settings.isAppPaused) {
    return {
      ok: false,
      error: 'التطبيق متوقف مؤقتاً من الإدارة ولا يمكن إرسال طلبات الآن',
      state,
    };
  }

  const validation = validateWrittenListSubmission(input, mode, new Date(nowMs));
  if (!validation.ok) {
    return { ok: false, error: validation.error, state };
  }

  const quote = evaluateOrderDeliveryQuote({
    merchant: input.merchant,
    customerCoords: input.customerCoords,
    customerAddress: input.customerAddress,
    settings: state.settings,
  });
  if (!quote.ok) {
    return { ok: false, error: quote.error, state };
  }

  const cleanList = input.groceryListText.trim();
  const cleanNotes = input.notes?.trim() || undefined;
  const orderId = generateUniqueOrderId(state.orders, nowMs);
  const orderType = mode === 'market' ? 'market_list' : 'grocery_list';
  const initialItemName =
    mode === 'market' ? 'قائمة مشتريات مرسلة للماركت' : 'قائمة مسواك مرسلة للمتجر';

  const newOrder: Order = {
    id: orderId,
    customerName: input.customerName.trim(),
    customerPhone: input.customerPhone.trim(),
    customerAddress: input.customerAddress.trim(),
    customerCoords: input.customerCoords,
    buyerMerchantId: input.buyerMerchantId,
    buyerCourierId: input.buyerCourierId,
    merchantId: input.merchant.id,
    merchantName: input.merchant.storeName,
    courierId: null,
    items: [
      {
        name: initialItemName,
        price: 0,
        quantity: 1,
        image: input.merchant.image,
      },
    ],
    subtotal: 0,
    deliveryFee: quote.deliveryFee,
    courierShare: quote.courierShare,
    appCommission: 0,
    deliveryAppCommission: quote.appDeliveryCommission,
    distanceKm: quote.distanceKm,
    merchantBillingPlan: normalizeMerchantBillingPlan(input.merchant.billingPlan),
    total: quote.deliveryFee,
    paymentMethod: 'cash',
    status: 'pending_courier',
    createdAt: nowMs,
    dateKey: getTodayDateKey(nowMs),
    merchantConfirmed: false,
    settled: false,
    orderType,
    groceryListText: cleanList,
    prescriptionNotes: cleanNotes,
    prescriptionApprovalStatus: 'pending_pricing',
  };

  const isPartnerBuyer = Boolean(input.buyerMerchantId || input.buyerCourierId);

  const nextState: AppState = isPartnerBuyer
    ? {
        ...state,
        orders: [newOrder, ...state.orders],
      }
    : {
        ...state,
        customerName: input.customerName.trim(),
        customerPhone: input.customerPhone.trim(),
        customerAddress: input.customerAddress.trim(),
        customerCoords: input.customerCoords ?? state.customerCoords,
        orders: [newOrder, ...state.orders],
      };

  return { ok: true, order: newOrder, state: nextState };
}

export function createGroceryListOrderInState(
  state: AppState,
  input: {
    merchant: Merchant;
    groceryListText: string;
    notes?: string;
    customerName: string;
    customerPhone: string;
    customerAddress: string;
    customerCoords?: GeoCoordinates;
    buyerMerchantId?: string;
    buyerCourierId?: string;
  },
  nowMs: number = Date.now()
): { ok: boolean; error?: string; order?: Order; state: AppState } {
  return createWrittenListOrderInState(state, input, 'produce', nowMs);
}

export function createMarketListOrderInState(
  state: AppState,
  input: {
    merchant: Merchant;
    groceryListText: string;
    notes?: string;
    customerName: string;
    customerPhone: string;
    customerAddress: string;
    customerCoords?: GeoCoordinates;
    buyerMerchantId?: string;
    buyerCourierId?: string;
  },
  nowMs: number = Date.now()
): { ok: boolean; error?: string; order?: Order; state: AppState } {
  return createWrittenListOrderInState(state, input, 'market', nowMs);
}
