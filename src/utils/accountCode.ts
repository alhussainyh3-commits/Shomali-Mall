import type { Courier, CustomerProfile, Merchant } from '../types/marketplace';
import { normalizeDigits } from './cards';
import { COURIER_PENDING_REVIEW_MESSAGE, getCourierStatus } from './courierAuth';
import { MERCHANT_PENDING_REVIEW_MESSAGE } from './merchantAuth';

export function normalizeAccessCode(raw?: string): string {
  return (raw ?? '')
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .trim()
    .toUpperCase();
}

export function isValidAccessCode(raw: string): boolean {
  const normalized = normalizeAccessCode(raw);
  return /^[A-Z0-9]{4,16}$/.test(normalized);
}

export interface NewAccessCodeValidationResult {
  ok: boolean;
  strength: 'empty' | 'weak' | 'strong';
  hasMinLength: boolean;
  hasLetter: boolean;
  hasDigit: boolean;
  error?: string;
}

export function validateNewAccessCode(raw?: string): NewAccessCodeValidationResult {
  const normalized = normalizeAccessCode(raw);
  const hasMinLength = normalized.length >= 8;
  const hasLetter = /[A-Z]/.test(normalized);
  const hasDigit = /[0-9]/.test(normalized);

  if (!normalized) {
    return {
      ok: false,
      strength: 'empty',
      hasMinLength: false,
      hasLetter: false,
      hasDigit: false,
      error: 'يرجى إنشاء الرمز الخاص (لا يقل عن 8 خانات ويحتوي على حروف وأرقام)',
    };
  }

  if (!/^[A-Z0-9]+$/.test(normalized)) {
    return {
      ok: false,
      strength: 'weak',
      hasMinLength,
      hasLetter,
      hasDigit,
      error: 'الرمز ضعيف: استخدم فقط حروفاً إنجليزية وأرقاماً بدون رموز أو مسافات',
    };
  }

  const ok = hasMinLength && hasLetter && hasDigit && normalized.length <= 16;
  if (!ok) {
    const missing: string[] = [];
    if (!hasMinLength) missing.push('لا يقل عن 8 خانات');
    if (!hasLetter) missing.push('يحتوي على حروف إنجليزية');
    if (!hasDigit) missing.push('يحتوي على أرقام');
    if (normalized.length > 16) missing.push('لا يزيد عن 16 خانة');

    return {
      ok: false,
      strength: 'weak',
      hasMinLength,
      hasLetter,
      hasDigit,
      error: `الرمز ضعيف: يجب أن ${missing.join(' و')}`,
    };
  }

  return {
    ok: true,
    strength: 'strong',
    hasMinLength,
    hasLetter,
    hasDigit,
  };
}

export function isStrongAccessCode(raw?: string): boolean {
  return validateNewAccessCode(raw).ok;
}

export function generatePrivateAccessCode(): string {
  const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const digits = '23456789';
  const chars: string[] = [];
  const randomBytes = new Uint8Array(8);
  if (globalThis.crypto?.getRandomValues) {
    globalThis.crypto.getRandomValues(randomBytes);
  } else {
    for (let i = 0; i < 8; i++) {
      randomBytes[i] = Math.floor(Math.random() * 256);
    }
  }
  for (let i = 0; i < 4; i++) {
    chars.push(letters[randomBytes[i * 2] % letters.length]);
    chars.push(digits[randomBytes[i * 2 + 1] % digits.length]);
  }
  return chars.join('');
}

export function authenticateCustomerWithCode(
  customers: CustomerProfile[],
  phone: string,
  accessCode: string
): { ok: true; customer: CustomerProfile } | { ok: false; error: string } {
  const cleanPhone = normalizeDigits(phone);
  const cleanCode = normalizeAccessCode(accessCode);

  if (!/^07\d{9}$/.test(cleanPhone)) {
    return { ok: false, error: 'رقم غير صحيح — يجب أن يبدأ بـ 07 ويكون 11 رقماً' };
  }
  if (!isValidAccessCode(cleanCode)) {
    return { ok: false, error: 'يرجى إدخال الرمز الخاص بالحساب (4 خانات على الأقل)' };
  }

  const found = customers.find((c) => normalizeDigits(c.phone) === cleanPhone);
  if (!found) {
    return { ok: false, error: 'لا يوجد حساب زبون مسجل بهذا الرقم، يمكنك التسجيل أولاً' };
  }

  const expectedCode = normalizeAccessCode(found.accessCode);
  if (!expectedCode || cleanCode !== expectedCode) {
    return { ok: false, error: 'الرمز الخاص غير صحيح، تأكد من الرمز وحاول مرة أخرى' };
  }

  return { ok: true, customer: found };
}

export function authenticateMerchantWithCode(
  merchants: Merchant[],
  phone: string,
  accessCode: string
):
  | {
      ok: true;
      status: 'approved' | 'pending' | 'rejected';
      merchant: Merchant;
      message?: string;
      rejectionReason?: string;
    }
  | { ok: false; error: string } {
  const cleanPhone = normalizeDigits(phone);
  const cleanCode = normalizeAccessCode(accessCode);

  if (!/^07\d{9}$/.test(cleanPhone)) {
    return { ok: false, error: 'رقم غير صحيح — يجب أن يبدأ بـ 07 ويكون 11 رقماً' };
  }
  if (!isValidAccessCode(cleanCode)) {
    return { ok: false, error: 'يرجى إدخال الرمز الخاص بالحساب (4 خانات على الأقل)' };
  }

  const found = merchants.find((m) => normalizeDigits(m.phone) === cleanPhone);
  if (!found) {
    return { ok: false, error: 'لا يوجد متجر مسجل بهذا الرقم، يمكنك إرسال طلب تسجيل جديد' };
  }

  const expectedCode = normalizeAccessCode(found.accessCode);
  if (!expectedCode || cleanCode !== expectedCode) {
    return { ok: false, error: 'الرمز الخاص غير صحيح، تأكد من الرمز وحاول مرة أخرى' };
  }

  if (found.status === 'blocked') {
    return { ok: false, error: 'هذا المتجر محظور من الإدارة ولا يمكنه الدخول.' };
  }

  if (found.status === 'rejected') {
    return {
      ok: true,
      status: 'rejected',
      merchant: found,
      rejectionReason: found.rejectionReason || 'لم تتم الموافقة على الطلب من قبل الإدارة.',
      message: found.rejectionReason || 'تم رفض طلب تسجيل المتجر من قبل الإدارة.',
    };
  }

  if (found.status === 'pending') {
    return {
      ok: true,
      status: 'pending',
      merchant: found,
      message: MERCHANT_PENDING_REVIEW_MESSAGE,
    };
  }

  return { ok: true, status: 'approved', merchant: found };
}

export function authenticateCourierWithCode(
  couriers: Courier[],
  phone: string,
  accessCode: string
):
  | {
      ok: true;
      status: 'approved' | 'pending' | 'rejected';
      courier: Courier;
      message?: string;
      rejectionReason?: string;
    }
  | { ok: false; error: string } {
  const cleanPhone = normalizeDigits(phone);
  const cleanCode = normalizeAccessCode(accessCode);

  if (!/^07\d{9}$/.test(cleanPhone)) {
    return { ok: false, error: 'رقم غير صحيح — يجب أن يبدأ بـ 07 ويكون 11 رقماً' };
  }
  if (!isValidAccessCode(cleanCode)) {
    return { ok: false, error: 'يرجى إدخال الرمز الخاص بالحساب (4 خانات على الأقل)' };
  }

  const found = couriers.find((c) => normalizeDigits(c.phone) === cleanPhone);
  if (!found) {
    return { ok: false, error: 'لا يوجد حساب مندوب مسجل بهذا الرقم، يمكنك التسجيل أولاً' };
  }

  const expectedCode = normalizeAccessCode(found.accessCode);
  if (!expectedCode || cleanCode !== expectedCode) {
    return { ok: false, error: 'الرمز الخاص غير صحيح، تأكد من الرمز وحاول مرة أخرى' };
  }

  const status = getCourierStatus(found);
  if (status === 'blocked') {
    return { ok: false, error: 'تم حظر حساب هذا المندوب من الإدارة ولا يمكنه الدخول.' };
  }

  if (status === 'rejected') {
    return {
      ok: true,
      status: 'rejected',
      courier: found,
      rejectionReason: found.rejectionReason || 'لم تتم الموافقة على طلب المندوب من قبل الإدارة.',
      message: found.rejectionReason || 'تم رفض طلب تسجيل المندوب من قبل الإدارة.',
    };
  }

  if (status === 'pending') {
    return {
      ok: true,
      status: 'pending',
      courier: found,
      message: COURIER_PENDING_REVIEW_MESSAGE,
    };
  }

  return { ok: true, status: 'approved', courier: found };
}
