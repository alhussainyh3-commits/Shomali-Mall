import type { Courier, CourierStatus, Order } from '../types/marketplace';
import { normalizeDigits } from './cards';
import { getTodayDateKey } from './marketplace';
import { isCustomQuoteOrder, isPrescriptionReadyForCourier } from './prescriptionOrder';

export const COURIER_VEHICLE_OPTIONS = [
  'دراجة نارية',
  'ستوتة',
  'سيارة',
  'دراجة هوائية',
] as const;

export type CourierVehicleOption = (typeof COURIER_VEHICLE_OPTIONS)[number];

export const COURIER_PENDING_REVIEW_MESSAGE =
  'تم استلام طلبك، حساب المندوب قيد المراجعة من الإدارة، سيتم التواصل معك خلال 24 ساعة';

export const COURIER_LOGIN_WELCOME_SUBTITLE =
  'أهلاً بعودتك! سجل دخولك للوصول إلى طلبات التوصيل';

export const COURIER_REGISTER_WELCOME_SUBTITLE =
  'أدخل رقم هاتفك وعنوان السكن والمستمسكات الرسمية وأرسل طلب التسجيل لمراجعة الإدارة';

export const COURIER_FORGOT_CODE_WHATSAPP_MESSAGE =
  'مرحباً إدارة شوملي مول، نسيت الرمز الخاص بحساب المندوب وأحتاج المساعدة لاستعادته.';

export function getCourierAuthHeaderSubtitle(authMode: 'register' | 'login'): string {
  return authMode === 'login'
    ? COURIER_LOGIN_WELCOME_SUBTITLE
    : COURIER_REGISTER_WELCOME_SUBTITLE;
}

export function getCourierStatus(courier: Pick<Courier, 'status' | 'isBlocked'>): CourierStatus {
  if (
    courier.status === 'pending' ||
    courier.status === 'rejected' ||
    courier.status === 'blocked' ||
    courier.status === 'approved'
  ) {
    return courier.status;
  }
  return courier.isBlocked ? 'blocked' : 'approved';
}

export function isValidCourierPhone(phone: string): boolean {
  const digits = normalizeDigits(phone);
  return /^07\d{9}$/.test(digits);
}

export function isValidCapturedImage(value?: string | null): boolean {
  if (!value) return false;
  const trimmed = value.trim();
  return (
    trimmed.startsWith('data:image/') ||
    trimmed.startsWith('blob:') ||
    trimmed.startsWith('http://') ||
    trimmed.startsWith('https://') ||
    trimmed.startsWith('/')
  );
}

export function countCompletedCourierDocuments(docs: {
  nationalIdFrontImage?: string | null;
  nationalIdBackImage?: string | null;
  residenceCardImage?: string | null;
  residenceCardBackImage?: string | null;
}): { completed: number; total: number; isComplete: boolean } {
  const entries = [
    docs.nationalIdFrontImage,
    docs.nationalIdBackImage,
    docs.residenceCardImage,
    docs.residenceCardBackImage,
  ];
  const completed = entries.filter((img) => isValidCapturedImage(img)).length;
  return {
    completed,
    total: 4,
    isComplete: completed === 4,
  };
}

export interface CourierLoginValidationInput {
  phone: string;
  name: string;
  vehicleInfo: string;
  plateNumber: string;
  residenceAddress: string;
  nationalIdFrontImage: string;
  nationalIdBackImage: string;
  residenceCardImage: string;
  residenceCardBackImage: string;
  agreedPrivacyPolicy: boolean;
}

export function validateCourierLoginForm(input: CourierLoginValidationInput): {
  ok: boolean;
  error?: string;
} {
  if (!isValidCourierPhone(input.phone)) {
    return {
      ok: false,
      error: 'رقم الهاتف يجب أن يبدأ بـ 07 ويكون 11 رقماً (مثال: 07804521900)',
    };
  }

  if (input.name.trim().length < 2) {
    return {
      ok: false,
      error: 'يرجى إدخال اسم المندوب الكامل',
    };
  }

  if (!COURIER_VEHICLE_OPTIONS.includes(input.vehicleInfo as CourierVehicleOption)) {
    return {
      ok: false,
      error: 'يرجى اختيار نوع المركبة / الدراجة من القائمة',
    };
  }

  if (input.vehicleInfo === 'سيارة' && input.plateNumber.trim().length < 2) {
    return {
      ok: false,
      error: 'يرجى إدخال رقم لوحة السيارة (إجباري عند اختيار سيارة، مثال: بابل 12345)',
    };
  }

  if (input.residenceAddress.trim().length < 3) {
    return {
      ok: false,
      error: 'يرجى كتابة عنوان السكن الكامل',
    };
  }

  if (!isValidCapturedImage(input.nationalIdFrontImage)) {
    return {
      ok: false,
      error: 'يرجى التقاط صورة لوجه الهوية الوطنية',
    };
  }

  if (!isValidCapturedImage(input.nationalIdBackImage)) {
    return {
      ok: false,
      error: 'يرجى التقاط صورة لظهر الهوية الوطنية',
    };
  }

  if (!isValidCapturedImage(input.residenceCardImage)) {
    return {
      ok: false,
      error: 'يرجى التقاط صورة لوجه بطاقة السكن',
    };
  }

  if (!isValidCapturedImage(input.residenceCardBackImage)) {
    return {
      ok: false,
      error: 'يرجى التقاط صورة لظهر بطاقة السكن',
    };
  }

  if (!input.agreedPrivacyPolicy) {
    return {
      ok: false,
      error: 'يرجى الموافقة على سياسة الخصوصية وشروط التطبيق',
    };
  }

  return { ok: true };
}

export function computeCourierEarningsSummary(
  orders: Order[],
  courierId?: string | null,
  nowMs: number = Date.now()
): { todayEarnings: number; weekEarnings: number } {
  if (!courierId) {
    return { todayEarnings: 0, weekEarnings: 0 };
  }

  const todayKey = getTodayDateKey(nowMs);
  const weekStartMs = nowMs - 6 * 86400000;
  const weekStartKey = getTodayDateKey(weekStartMs);

  let todayEarnings = 0;
  let weekEarnings = 0;

  for (const order of orders) {
    if (order.courierId !== courierId || order.status !== 'delivered') continue;
    const share = Math.round(order.courierShare);
    if (order.dateKey === todayKey) {
      todayEarnings += share;
    }
    if (order.dateKey >= weekStartKey && order.dateKey <= todayKey) {
      weekEarnings += share;
    }
  }

  return { todayEarnings, weekEarnings };
}

export function filterCourierAvailableOrders(
  orders: Order[],
  courier: Pick<Courier, 'isAvailable' | 'isBlocked' | 'status'> & { id?: string }
): Order[] {
  if (getCourierStatus(courier) !== 'approved' || courier.isAvailable === false) {
    return [];
  }
  return orders.filter(
    (o) =>
      o.status === 'pending_courier' &&
      (!isCustomQuoteOrder(o) || isPrescriptionReadyForCourier(o)) &&
      (!courier.id || o.buyerCourierId !== courier.id)
  );
}
