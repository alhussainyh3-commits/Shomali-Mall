import type {
  AppState,
  GeoCoordinates,
  Merchant,
  Order,
  PrescriptionApprovalStatus,
} from '../types/marketplace';
import {
  generateUniqueOrderId,
  getTodayDateKey,
  isMerchantAcceptingOrders,
} from './marketplace';
import {
  MAX_DELIVERY_RANGE_KM,
  calculateDeliveryFeeSplit,
  evaluateOrderDeliveryQuote,
} from './deliveryPricing';
import {
  calculateMerchantProductCommission,
  normalizeMerchantBillingPlan,
} from './merchantBillingPlan';

export function isPharmacyMerchant(merchant?: Pick<Merchant, 'category'> | null): boolean {
  return Boolean(merchant && merchant.category === 'pharmacy');
}

export function isCustomQuoteOrder(
  order?: Pick<Order, 'orderType'> | null
): boolean {
  return (
    order?.orderType === 'prescription' ||
    order?.orderType === 'grocery_list' ||
    order?.orderType === 'market_list'
  );
}

export function getPrescriptionApprovalStatus(
  order?: Pick<Order, 'orderType' | 'merchantConfirmed' | 'status' | 'prescriptionApprovalStatus'> | null
): PrescriptionApprovalStatus | null {
  if (!order || !isCustomQuoteOrder(order)) {
    return null;
  }
  if (order.prescriptionApprovalStatus) {
    return order.prescriptionApprovalStatus;
  }
  if (order.status === 'cancelled') {
    return 'rejected';
  }
  return order.merchantConfirmed ? 'approved' : 'pending_pricing';
}

export function isPrescriptionReadyForCourier(
  order?: Pick<Order, 'orderType' | 'merchantConfirmed' | 'status' | 'prescriptionApprovalStatus'> | null
): boolean {
  if (!order || !isCustomQuoteOrder(order)) {
    return false;
  }
  return (
    order.status === 'pending_courier' &&
    Boolean(order.merchantConfirmed) &&
    getPrescriptionApprovalStatus(order) === 'approved'
  );
}

export function isMerchantOrderAwaitingAction(order: Order): boolean {
  if (order.status === 'cancelled' || order.status === 'delivered') {
    return false;
  }
  if (isCustomQuoteOrder(order)) {
    return getPrescriptionApprovalStatus(order) === 'pending_pricing';
  }
  return order.status === 'pending_courier' && !order.merchantConfirmed;
}

export function countMerchantActionableIncomingOrders(orders: Order[]): number {
  return orders.filter(isMerchantOrderAwaitingAction).length;
}

export function sortMerchantIncomingOrders(orders: Order[]): Order[] {
  const getPriority = (order: Order): number => {
    if (isMerchantOrderAwaitingAction(order)) return 0;
    if (order.status !== 'delivered' && order.status !== 'cancelled') return 1;
    return 2;
  };
  return [...orders].sort((a, b) => {
    const pDiff = getPriority(a) - getPriority(b);
    if (pDiff !== 0) return pDiff;
    return b.createdAt - a.createdAt;
  });
}

export interface PrescriptionSubmissionInput {
  merchant?: Merchant | null;
  prescriptionImage: string;
  prescriptionNotes?: string;
  customerName: string;
  customerPhone: string;
  customerAddress: string;
  customerCoords?: GeoCoordinates;
}

export function validatePrescriptionSubmission(
  input: PrescriptionSubmissionInput,
  now: Date = new Date()
): { ok: boolean; error?: string } {
  if (!input.merchant || !isPharmacyMerchant(input.merchant)) {
    return { ok: false, error: 'خدمة الوصفة الطبية متاحة للصيدليات فقط' };
  }

  const availability = isMerchantAcceptingOrders(input.merchant, now);
  if (!availability.open) {
    return { ok: false, error: availability.reason ?? 'هذه الصيدلية مغلقة حالياً' };
  }

  if (!input.prescriptionImage.trim()) {
    return { ok: false, error: 'يرجى تصوير أو إرفاق صورة الوصفة الطبية أولاً' };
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

export function createPrescriptionOrderInState(
  state: AppState,
  input: {
    merchant: Merchant;
    prescriptionImage: string;
    prescriptionNotes?: string;
    customerName: string;
    customerPhone: string;
    customerAddress: string;
    customerCoords?: GeoCoordinates;
    buyerMerchantId?: string;
    buyerCourierId?: string;
  },
  nowMs: number = Date.now()
): { ok: boolean; error?: string; order?: Order; state: AppState } {
  if (state.settings.isAppPaused) {
    return {
      ok: false,
      error: 'التطبيق متوقف مؤقتاً من الإدارة ولا يمكن إرسال طلبات الآن',
      state,
    };
  }

  const validation = validatePrescriptionSubmission(input, new Date(nowMs));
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

  const cleanImage = input.prescriptionImage.trim();
  const cleanNotes = input.prescriptionNotes?.trim() || undefined;
  const orderId = generateUniqueOrderId(state.orders, nowMs);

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
        name: 'وصفة طبية مرسلة للصيدلية',
        price: 0,
        quantity: 1,
        image: cleanImage,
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
    orderType: 'prescription',
    prescriptionImage: cleanImage,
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

export function preparePrescriptionOrderInState(
  state: AppState,
  orderId: string,
  medicineSubtotal: number
): { ok: boolean; error?: string; order?: Order; state: AppState } {
  const cleanSubtotal = Math.round(medicineSubtotal);
  if (!Number.isFinite(medicineSubtotal) || cleanSubtotal < 250) {
    return {
      ok: false,
      error: 'يرجى إدخال سعر أدوية الوصفة الطبية بشكل صحيح (250 د.ع فأكثر)',
      state,
    };
  }

  const target = state.orders.find((o) => o.id === orderId);
  if (!target) {
    return { ok: false, error: 'الطلب غير موجود', state };
  }

  if (!isCustomQuoteOrder(target)) {
    return { ok: false, error: 'هذا الطلب لا يدعم التسعير المخصص', state };
  }

  if (target.status === 'cancelled' || getPrescriptionApprovalStatus(target) === 'rejected') {
    return { ok: false, error: 'تم رفض هذا الطلب وإلغاؤه مسبقاً', state };
  }

  const merchant = state.merchants.find((m) => m.id === target.merchantId);
  const feeSplit = calculateDeliveryFeeSplit(target.deliveryFee);
  const commissionInfo = calculateMerchantProductCommission(cleanSubtotal, merchant);
  const itemLabel =
    target.orderType === 'market_list'
      ? 'قائمة مشتريات مجهزة حسب الطلب'
      : target.orderType === 'grocery_list'
        ? 'قائمة مسواك مجهزة حسب الطلب'
        : 'أدوية الوصفة الطبية المجهزة';

  const updatedOrder: Order = {
    ...target,
    subtotal: cleanSubtotal,
    deliveryFee: feeSplit.deliveryFee,
    courierShare: feeSplit.courierShare,
    deliveryAppCommission: feeSplit.appDeliveryCommission,
    appCommission: commissionInfo.commissionAmount,
    merchantBillingPlan: commissionInfo.appliedPlan,
    total: cleanSubtotal + feeSplit.deliveryFee,
    merchantConfirmed: true,
    prescriptionApprovalStatus: 'pending_customer',
    items: [
      {
        name: itemLabel,
        price: cleanSubtotal,
        quantity: 1,
        image: target.prescriptionImage ?? target.items[0]?.image ?? '',
      },
    ],
  };

  return {
    ok: true,
    order: updatedOrder,
    state: {
      ...state,
      orders: state.orders.map((o) => (o.id === orderId ? updatedOrder : o)),
    },
  };
}

export function approvePrescriptionQuoteInState(
  state: AppState,
  orderId: string
): { ok: boolean; error?: string; order?: Order; state: AppState } {
  const target = state.orders.find((o) => o.id === orderId);
  if (!target) {
    return { ok: false, error: 'الطلب غير موجود', state };
  }
  if (!isCustomQuoteOrder(target)) {
    return { ok: false, error: 'هذا الطلب لا يدعم الموافقة على التسعيرة', state };
  }
  if (target.status === 'cancelled' || getPrescriptionApprovalStatus(target) === 'rejected') {
    return { ok: false, error: 'تم إلغاء الطلب مسبقاً', state };
  }
  if (getPrescriptionApprovalStatus(target) !== 'pending_customer') {
    return { ok: false, error: 'هذا الطلب غير بانتظار موافقة الزبون حالياً', state };
  }

  const updatedOrder: Order = {
    ...target,
    prescriptionApprovalStatus: 'approved',
    status: 'pending_courier',
  };

  return {
    ok: true,
    order: updatedOrder,
    state: {
      ...state,
      orders: state.orders.map((o) => (o.id === orderId ? updatedOrder : o)),
    },
  };
}

export function rejectPrescriptionQuoteInState(
  state: AppState,
  orderId: string
): { ok: boolean; error?: string; order?: Order; state: AppState } {
  const target = state.orders.find((o) => o.id === orderId);
  if (!target) {
    return { ok: false, error: 'الطلب غير موجود', state };
  }
  if (!isCustomQuoteOrder(target)) {
    return { ok: false, error: 'هذا الطلب لا يدعم رفض التسعيرة', state };
  }
  if (target.status === 'delivered') {
    return { ok: false, error: 'لا يمكن رفض طلب تم تسليمه بالفعل', state };
  }
  if (target.status === 'cancelled' && getPrescriptionApprovalStatus(target) === 'rejected') {
    return { ok: true, order: target, state };
  }

  const updatedOrder: Order = {
    ...target,
    prescriptionApprovalStatus: 'rejected',
    status: 'cancelled',
    courierId: null,
  };

  return {
    ok: true,
    order: updatedOrder,
    state: {
      ...state,
      orders: state.orders.map((o) => (o.id === orderId ? updatedOrder : o)),
    },
  };
}

export const DEFAULT_PHARMACY_UNAVAILABLE_REASON =
  'الدواء غير متوفر حالياً في الصيدلية';

export function rejectPrescriptionByPharmacyInState(
  state: AppState,
  orderId: string,
  reason?: string,
  nowMs: number = Date.now()
): { ok: boolean; error?: string; order?: Order; state: AppState } {
  const target = state.orders.find((o) => o.id === orderId);
  if (!target) {
    return { ok: false, error: 'الطلب غير موجود', state };
  }
  if (target.orderType !== 'prescription') {
    return { ok: false, error: 'هذا الخيار مخصص لطلبات الوصفات الطبية فقط', state };
  }
  if (
    target.status === 'delivered' ||
    target.status === 'at_store' ||
    target.status === 'on_the_way'
  ) {
    return {
      ok: false,
      error: 'لا يمكن رفض الطلب بعد استلامه من المندوب أو تسليمه للزبون',
      state,
    };
  }
  if (target.status === 'cancelled' && getPrescriptionApprovalStatus(target) === 'rejected') {
    return { ok: true, order: target, state };
  }

  const cleanReason = reason?.trim() || DEFAULT_PHARMACY_UNAVAILABLE_REASON;
  const updatedOrder: Order = {
    ...target,
    prescriptionApprovalStatus: 'rejected',
    status: 'cancelled',
    merchantConfirmed: false,
    courierId: null,
    cancelledBy: 'merchant',
    cancelledAt: nowMs,
    cancellationReason: cleanReason,
  };

  return {
    ok: true,
    order: updatedOrder,
    state: {
      ...state,
      orders: state.orders.map((o) => (o.id === orderId ? updatedOrder : o)),
    },
  };
}
