import type { UserRole } from '../types/marketplace';
import { normalizeDigits } from './cards';

export type SupportAudience = 'partner' | 'customer';

export interface SupportWhatsAppLine {
  id: 'support-1' | 'support-2';
  label: string;
  roleLabel: string;
  audience: SupportAudience;
  displayPhone: string;
  internationalPhone: string;
}

export const SUPPORT_WHATSAPP_DEFAULT_MESSAGE = 'مرحباً دعم شوملي مول، أحتاج إلى مساعدة.';

export const PARTNER_SUPPORT_WHATSAPP_LINE: SupportWhatsAppLine = {
  id: 'support-1',
  label: 'الدعم 1',
  roleLabel: 'الدعم (التجار والمندوبون)',
  audience: 'partner',
  displayPhone: '07748061798',
  internationalPhone: '9647748061798',
};

export const CUSTOMER_SUPPORT_WHATSAPP_LINE: SupportWhatsAppLine = {
  id: 'support-2',
  label: 'الدعم 2',
  roleLabel: 'خدمة دعم الزبائن',
  audience: 'customer',
  displayPhone: '07712864979',
  internationalPhone: '9647712864979',
};

export const SUPPORT_WHATSAPP_NUMBERS: SupportWhatsAppLine[] = [
  PARTNER_SUPPORT_WHATSAPP_LINE,
  CUSTOMER_SUPPORT_WHATSAPP_LINE,
];

/**
 * Resolves which support line audience applies for the currently open portal/auth view:
 * - Merchant, Courier, and Admin views -> 'partner' (الدعم 1: 07748061798)
 * - Customer views (logged-in customer or guest shopper) -> 'customer' (الدعم 2: 07712864979)
 */
export function resolveSupportAudienceForContext(
  role: UserRole,
  authPromptRole?: 'customer' | 'merchant' | 'courier' | null
): SupportAudience {
  const effectiveRole: UserRole = authPromptRole ?? role;
  if (
    effectiveRole === 'merchant' ||
    effectiveRole === 'courier' ||
    effectiveRole === 'admin'
  ) {
    return 'partner';
  }
  return 'customer';
}

export function getSupportWhatsAppLineForAudience(
  audience: SupportAudience,
  settings?: { supportPhone1?: string; supportPhone2?: string } | null
): SupportWhatsAppLine {
  const baseLine =
    audience === 'partner'
      ? PARTNER_SUPPORT_WHATSAPP_LINE
      : CUSTOMER_SUPPORT_WHATSAPP_LINE;

  const overridePhone =
    audience === 'partner' ? settings?.supportPhone1?.trim() : settings?.supportPhone2?.trim();

  if (!overridePhone) {
    return baseLine;
  }

  const normalizedLocal = normalizeDigits(overridePhone).replace(/\s+/g, '');
  const internationalPhone = formatIraqiPhoneToWhatsApp(normalizedLocal);
  if (!internationalPhone) {
    return baseLine;
  }

  return {
    ...baseLine,
    displayPhone: normalizedLocal,
    internationalPhone,
  };
}

export function getSupportWhatsAppLineForRole(
  role: UserRole,
  authPromptRole?: 'customer' | 'merchant' | 'courier' | null,
  settings?: { supportPhone1?: string; supportPhone2?: string } | null
): SupportWhatsAppLine {
  return getSupportWhatsAppLineForAudience(
    resolveSupportAudienceForContext(role, authPromptRole),
    settings
  );
}

export function formatIraqiPhoneToWhatsApp(phone: string): string {
  const digitsOnly = normalizeDigits(phone).replace(/\D/g, '');
  if (!digitsOnly) return '';
  if (digitsOnly.startsWith('00')) {
    return digitsOnly.slice(2);
  }
  if (digitsOnly.startsWith('964')) {
    return digitsOnly;
  }
  if (digitsOnly.startsWith('0')) {
    return `964${digitsOnly.slice(1)}`;
  }
  return `964${digitsOnly}`;
}

export function buildWhatsAppSupportUrl(
  phone: string,
  message: string = SUPPORT_WHATSAPP_DEFAULT_MESSAGE
): string {
  const intl = formatIraqiPhoneToWhatsApp(phone);
  if (!intl) return 'https://wa.me/';
  const trimmed = message.trim();
  if (!trimmed) {
    return `https://wa.me/${intl}`;
  }
  return `https://wa.me/${intl}?text=${encodeURIComponent(trimmed)}`;
}
