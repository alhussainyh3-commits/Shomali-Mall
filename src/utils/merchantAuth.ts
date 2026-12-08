import type { CategoryId, Merchant, SettlementCycle } from '../types/marketplace';
import { normalizeDigits } from './cards';

export const MERCHANT_STORE_TYPE_OPTIONS = [
  'خضرة',
  'سوبر ماركت',
  'لحوم',
  'مخبز',
  'حلويات',
  'مكتبة',
  'مطعم',
  'منزلي',
  'ملابس',
  'الإلكترونيات',
  'صيدلية',
  'غير ذلك',
] as const;

export type MerchantStoreTypeOption = (typeof MERCHANT_STORE_TYPE_OPTIONS)[number];

export function inferCategoryFromStoreType(
  storeType: string
): Exclude<CategoryId, 'all'> | null {
  switch (storeType) {
    case 'خضرة':
      return 'produce';
    case 'سوبر ماركت':
    case 'لحوم':
    case 'مخبز':
      return 'supermarket';
    case 'حلويات':
      return 'sweets';
    case 'مطعم':
      return 'restaurants';
    case 'منزلي':
      return 'homemade';
    case 'ملابس':
      return 'clothing';
    case 'الإلكترونيات':
    case 'إلكترونيات':
    case 'الكترونيات':
    case 'موبايلات':
    case 'الموبايلات':
      return 'mobiles';
    case 'صيدلية':
      return 'pharmacy';
    default:
      return null;
  }
}

export const MERCHANT_COMMISSION_TERMS_LABEL = 'اوافق على عمولة التطبيق واجور التوصيل';
export const MERCHANT_COMMISSION_LINK_LABEL = 'اضغط لقراءة العمولة';
export const MERCHANT_COMMISSION_MODAL_TITLE = 'عمولة التطبيق واجور التوصيل';
export const MERCHANT_COMMISSION_MODAL_BODY = `باقات التجار المعتمدة حسب قسم المتجر (اشتراك شهري بعمولة 0% أو عمولة نسبة مئوية على المنتجات فقط):
• البقالة، الماركت، المخبز، منزلي: اشتراك شهري 20,000 د.ع أو عمولة 2%
• الصيدلية، الحلويات، مكتبة: اشتراك شهري 25,000 د.ع أو عمولة 4%
• المطاعم، الكوزمتك، الملابس، الإلكترونيات: اشتراك شهري 30,000 د.ع أو عمولة 6%

أجور التوصيل على الزبون (ضمن نطاق 20 كم):
• من 0 إلى 3 كم: 1,000 د.ع ثابتة.
• بعد 3 كم: يُضاف 250 د.ع عن كل 1 كم إضافي، وبسقف أعلى 5,000 د.ع.`;
export const MERCHANT_SETTLEMENT_TERMS_LABEL =
  'اوافق على ان الدفع يكون كاش عند التوصيل، ويتم تصفية الحساب اسبوعياً';
export const MERCHANT_PENDING_REVIEW_MESSAGE =
  'تم استلام طلبك، حسابك قيد المراجعة، راح نتصل بيك خلال 24 ساعة';

export const MERCHANT_LOGIN_HEADER_TITLE = 'تسجيل دخول التاجر';
export const MERCHANT_LOGIN_HEADER_SUBTITLE =
  'أهلاً بعودتك! سجل دخولك لإدارة متجرك وطلباتك';

export const MERCHANT_REGISTER_HEADER_TITLE = 'انضم كتاجر في شوملي مول';
export const MERCHANT_REGISTER_HEADER_SUBTITLE =
  'أدخل بيانات متجرك وأرسل طلب التسجيل للمراجعة';

export const MERCHANT_FORGOT_CODE_WHATSAPP_MESSAGE =
  'مرحباً إدارة شوملي مول، نسيت الرمز الخاص بحساب التاجر وأحتاج المساعدة لاستعادته.';

export function getMerchantAuthHeaderCopy(authMode: 'register' | 'login'): {
  title: string;
  subtitle: string;
} {
  return authMode === 'login'
    ? {
        title: MERCHANT_LOGIN_HEADER_TITLE,
        subtitle: MERCHANT_LOGIN_HEADER_SUBTITLE,
      }
    : {
        title: MERCHANT_REGISTER_HEADER_TITLE,
        subtitle: MERCHANT_REGISTER_HEADER_SUBTITLE,
      };
}

const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

export function isValidMerchantPhone(phone: string): boolean {
  const digits = normalizeDigits(phone);
  return /^07\d{9}$/.test(digits);
}

export function normalizeStoreNameForMatch(name: string): string {
  return name.trim().replace(/\s+/g, ' ').toLowerCase();
}

export function isDuplicateStoreName(
  storeName: string,
  merchants: Array<Pick<Merchant, 'id' | 'phone' | 'storeName'> & Partial<Pick<Merchant, 'status'>>>,
  currentPhone?: string
): boolean {
  const target = normalizeStoreNameForMatch(storeName);
  if (!target) return false;
  const cleanCurrentPhone = currentPhone ? normalizeDigits(currentPhone) : '';

  return merchants.some((merchant) => {
    if (merchant.status === 'rejected') return false;
    const existingName = normalizeStoreNameForMatch(merchant.storeName);
    if (existingName !== target) return false;
    if (cleanCurrentPhone && normalizeDigits(merchant.phone) === cleanCurrentPhone) {
      return false;
    }
    return true;
  });
}

function escapeXmlText(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function buildDefaultStoreLogoDataUrl(storeName: string): string {
  const label = storeName.trim() || 'متجر في شوملي مول';
  const safeLabel = escapeXmlText(label.length > 26 ? `${label.slice(0, 25)}…` : label);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="220" viewBox="0 0 320 220" dir="rtl">
  <defs>
    <linearGradient id="sm-grad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#3A84E3"/>
      <stop offset="55%" stop-color="#1D63D8"/>
      <stop offset="100%" stop-color="#033DA0"/>
    </linearGradient>
    <linearGradient id="gold-grad" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="#C99535"/>
      <stop offset="50%" stop-color="#F5D076"/>
      <stop offset="100%" stop-color="#C99535"/>
    </linearGradient>
  </defs>
  <rect width="320" height="220" rx="22" fill="url(#sm-grad)"/>
  <rect x="8" y="8" width="304" height="204" rx="16" fill="none" stroke="url(#gold-grad)" stroke-width="2.5"/>
  <circle cx="160" cy="76" r="32" fill="#FFFFFF" fill-opacity="0.14" stroke="#F5D076" stroke-width="2"/>
  <path d="M142 70h36l-3 11a5 5 0 0 1-5 4h-20a5 5 0 0 1-5-4l-3-11zm4 15v13h28V85" fill="none" stroke="#F5D076" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>
  <text x="160" y="142" text-anchor="middle" fill="#FFFFFF" font-family="Tahoma, Arial, sans-serif" font-size="18" font-weight="700">${safeLabel}</text>
  <text x="160" y="170" text-anchor="middle" fill="#F5D076" font-family="Tahoma, Arial, sans-serif" font-size="12" font-weight="700">شوملي مول</text>
</svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

export interface MerchantRegistrationValidationInput {
  phone: string;
  storeName: string;
  ownerName: string;
  storeType: string;
  category: Exclude<CategoryId, 'all'> | '';
  address: string;
  bio: string;
  openTime: string;
  closeTime: string;
  agreedCommissionTerms: boolean;
  agreedSettlementTerms: boolean;
  agreedPrivacyPolicy: boolean;
  settlementCycle?: SettlementCycle;
  existingMerchants: Array<Pick<Merchant, 'id' | 'phone' | 'storeName'>>;
}

export interface MerchantRegistrationValidationResult {
  ok: boolean;
  error?: string;
}

export function validateMerchantRegistrationForm(
  input: MerchantRegistrationValidationInput
): MerchantRegistrationValidationResult {
  const cleanPhone = normalizeDigits(input.phone);

  if (!isValidMerchantPhone(cleanPhone)) {
    return { ok: false, error: 'رقم غير صحيح — يجب أن يبدأ بـ 07 ويكون 11 رقماً' };
  }

  if (input.storeName.trim().length < 2) {
    return { ok: false, error: 'يرجى إدخال اسم المتجر / المحل' };
  }

  if (isDuplicateStoreName(input.storeName, input.existingMerchants, cleanPhone)) {
    return { ok: false, error: 'اسم المتجر مستخدم مسبقاً، يرجى اختيار اسم آخر غير مكرر' };
  }

  if (!(MERCHANT_STORE_TYPE_OPTIONS as readonly string[]).includes(input.storeType)) {
    return { ok: false, error: 'يرجى اختيار نوع المتجر' };
  }

  if (!input.category) {
    return { ok: false, error: 'يرجى اختيار قسم المتجر (التصنيف الداخلي)' };
  }

  if (input.ownerName.trim().length < 2) {
    return { ok: false, error: 'يرجى إدخال اسم صاحب المحل' };
  }

  if (!input.bio.trim()) {
    return { ok: false, error: 'يرجى كتابة وصف مختصر للمتجر' };
  }

  if (!input.address.trim()) {
    return { ok: false, error: 'يرجى إدخال عنوان المحل في الشوملي' };
  }

  if (!TIME_PATTERN.test(input.openTime) || !TIME_PATTERN.test(input.closeTime)) {
    return { ok: false, error: 'يرجى تحديد ساعات عمل المتجر (من الساعة - إلى الساعة)' };
  }

  if (!input.agreedCommissionTerms) {
    return { ok: false, error: 'يرجى الموافقة على عمولة التطبيق واجور التوصيل' };
  }

  if (!input.agreedSettlementTerms) {
    const cycleWord = input.settlementCycle === 'daily' ? 'يومياً' : 'أسبوعياً';
    return {
      ok: false,
      error: `يرجى الموافقة على الدفع كاش عند التوصيل وتصفية الحساب ${cycleWord}`,
    };
  }

  if (!input.agreedPrivacyPolicy) {
    return { ok: false, error: 'يرجى الموافقة على سياسة الخصوصية وشروط التطبيق' };
  }

  return { ok: true };
}
