import { normalizeDigits } from './cards';

export const CUSTOMER_AUTH_STORAGE_KEY = 'shomali_customer_session_phone_v1';

export const CUSTOMER_DELIVERY_TERMS_LABEL =
  'أوافق على شروط التوصيل (1,000 د.ع لأول 3 كم + 250 د.ع لكل كم إضافي وبسقف 5,000 د.ع ضمن 20 كم)';

export const CUSTOMER_LOGIN_HEADER_TITLE = 'تسجيل دخول الزبون';

export const CUSTOMER_LOGIN_HEADER_SUBTITLE =
  'أهلاً بعودتك! سجل دخولك لمتابعة طلباتك والتسوق بسهولة';

export const CUSTOMER_REGISTER_HEADER_TITLE = 'إنشاء حساب جديد';

export const CUSTOMER_REGISTER_HEADER_SUBTITLE =
  'أكمل بياناتك وعنوان التوصيل للتسوق السريع داخل الشوملي';

export const CUSTOMER_FORGOT_CODE_WHATSAPP_MESSAGE =
  'مرحباً فريق دعم شوملي مول، نسيت الرمز الخاص بحساب الزبون وأحتاج مساعدة لاستعادة الدخول.';

export function getCustomerAuthHeaderCopy(authMode: 'register' | 'login'): {
  title: string;
  subtitle: string;
} {
  return authMode === 'login'
    ? {
        title: CUSTOMER_LOGIN_HEADER_TITLE,
        subtitle: CUSTOMER_LOGIN_HEADER_SUBTITLE,
      }
    : {
        title: CUSTOMER_REGISTER_HEADER_TITLE,
        subtitle: CUSTOMER_REGISTER_HEADER_SUBTITLE,
      };
}

export function isValidCustomerPhone(phone: string): boolean {
  const digits = normalizeDigits(phone);
  return /^07\d{9}$/.test(digits);
}

export interface CustomerLoginValidationInput {
  phone: string;
  name: string;
  address: string;
  streetName: string;
  landmark: string;
  backupPhone: string;
  agreedDeliveryTerms: boolean;
  agreedPrivacyPolicy: boolean;
}

export function validateCustomerLoginForm(input: CustomerLoginValidationInput): {
  ok: boolean;
  error?: string;
} {
  if (!isValidCustomerPhone(input.phone)) {
    return {
      ok: false,
      error: 'رقم غير صحيح',
    };
  }

  if (input.name.trim().length < 2) {
    return {
      ok: false,
      error: 'يرجى إدخال اسمك الكامل',
    };
  }

  if (input.address.trim().length < 2) {
    return {
      ok: false,
      error: 'يرجى كتابة عنوان التوصيل داخل الشوملي',
    };
  }

  if (input.streetName.trim().length < 2) {
    return {
      ok: false,
      error: 'يرجى كتابة اسم الشارع / الفرع',
    };
  }

  if (input.landmark.trim().length < 3) {
    return {
      ok: false,
      error: 'يرجى كتابة علامة مميزة للبيت (إجباري لعدم وجود أرقام بيوت في الشوملي)',
    };
  }

  const backupDigits = normalizeDigits(input.backupPhone);
  if (backupDigits.length > 0 && !isValidCustomerPhone(backupDigits)) {
    return {
      ok: false,
      error: 'رقم غير صحيح في حقل الرقم الاحتياطي',
    };
  }

  if (!input.agreedDeliveryTerms) {
    return {
      ok: false,
      error: 'يرجى الموافقة على شروط التوصيل والأسعار المعتمدة ضمن نطاق الخدمة',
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

export function formatFullCustomerAddress(parts: {
  address: string;
  streetName?: string;
  landmark?: string;
}): string {
  const base = parts.address.trim();
  const street = parts.streetName?.trim();
  const landmark = parts.landmark?.trim();
  return [base, street, landmark ? `علامة مميزة: ${landmark}` : ''].filter(Boolean).join(' · ');
}

export function loadSavedCustomerAuthPhone(): string | null {
  try {
    const raw = window.localStorage.getItem(CUSTOMER_AUTH_STORAGE_KEY);
    if (!raw) return null;
    const digits = normalizeDigits(raw);
    return isValidCustomerPhone(digits) ? digits : null;
  } catch {
    return null;
  }
}

export function saveCustomerAuthPhone(phone: string | null): void {
  try {
    if (!phone) {
      window.localStorage.removeItem(CUSTOMER_AUTH_STORAGE_KEY);
      return;
    }
    const digits = normalizeDigits(phone);
    if (isValidCustomerPhone(digits)) {
      window.localStorage.setItem(CUSTOMER_AUTH_STORAGE_KEY, digits);
    }
  } catch {
    // Ignore storage errors in restricted environments
  }
}
