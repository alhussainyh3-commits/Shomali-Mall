import type { AdminCredentials, AdminSettings } from '../types/marketplace';
import { normalizeDigits } from './cards';

const HASH_PREFIX = 'sha256$';

export const MIN_ADMIN_PASSWORD_LENGTH = 8;

export function normalizeAdminEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function isValidAdminEmail(email: string): boolean {
  const clean = normalizeAdminEmail(email);
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean);
}

export function isValidAdminPhone(phone: string): boolean {
  const digits = normalizeDigits(phone);
  return /^07\d{9}$/.test(digits);
}

export function isHashedAdminPassword(storedPassword: string): boolean {
  return storedPassword.startsWith(HASH_PREFIX) && storedPassword.split('$').length === 3;
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

async function sha256Hex(value: string): Promise<string> {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw new Error('Web Crypto API is unavailable in this environment.');
  }
  const encoded = new TextEncoder().encode(value);
  const digest = await subtle.digest('SHA-256', encoded);
  return bytesToHex(new Uint8Array(digest));
}

function generateSaltHex(byteLength: number = 16): string {
  const bytes = new Uint8Array(byteLength);
  if (globalThis.crypto?.getRandomValues) {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < byteLength; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  return bytesToHex(bytes);
}

/**
 * Hashes an admin password with a random cryptographic salt using SHA-256
 * so raw passwords are never stored in plaintext in Supabase.
 */
export async function hashAdminPassword(
  plainPassword: string,
  explicitSalt?: string
): Promise<string> {
  const clean = plainPassword.trim();
  if (isHashedAdminPassword(clean)) {
    return clean;
  }
  const salt = explicitSalt || generateSaltHex(16);
  const digest = await sha256Hex(`${salt}:${clean}`);
  return `${HASH_PREFIX}${salt}$${digest}`;
}

/**
 * Verifies a candidate plaintext admin password against a stored salted SHA-256 hash
 * (or legacy plaintext value if migrated from an older Supabase row).
 */
export async function verifyAdminPassword(
  plainPassword: string,
  storedPassword: string
): Promise<boolean> {
  const candidate = plainPassword.trim();
  const stored = storedPassword.trim();
  if (!candidate || !stored) return false;

  if (isHashedAdminPassword(stored)) {
    const [, salt, expectedHex] = stored.split('$');
    if (!salt || !expectedHex) return false;
    const candidateHex = await sha256Hex(`${salt}:${candidate}`);
    return constantTimeEqual(candidateHex, expectedHex);
  }

  return constantTimeEqual(candidate, stored);
}

export const ADMIN_SESSION_STORAGE_KEY = 'shomali_admin_session_v1';
export const ADMIN_SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours

/**
 * Official pre-provisioned Shomali Mall admin account.
 * Stores ONLY the salted SHA-256 cryptographic hash — never plaintext.
 */
export const OFFICIAL_ADMIN_CREDENTIALS: Readonly<AdminCredentials> = Object.freeze({
  email: 'alhussainyh3@gmail.com',
  phone: '07748061798',
  password:
    'sha256$dc74d5bd0ad360f19bd16552eb2d996b$450644d0800e4f38fdec0ed4279efa57695ea1442d00b0a92fa69e890280ed99',
});

export interface AdminSessionRecord {
  authenticated: true;
  identifier: string;
  loggedInAt: number;
  expiresAt: number;
  credentialFingerprint: string;
}

export function resolveAdminCredentials(
  settings?: Pick<AdminSettings, 'adminCredentials'>
): AdminCredentials {
  const raw = settings?.adminCredentials;
  const email = normalizeAdminEmail(raw?.email ?? '');
  const phone = normalizeDigits(raw?.phone ?? '');
  const password = (raw?.password ?? '').trim();
  if ((email || phone) && password.length > 0) {
    return { email, phone, password };
  }
  return { ...OFFICIAL_ADMIN_CREDENTIALS };
}

export function hasCustomAdminIdentifier(credentials: AdminCredentials): boolean {
  return Boolean(credentials.email.trim() || credentials.phone.trim());
}

export function isAdminConfigured(credentials: AdminCredentials): boolean {
  return Boolean(hasCustomAdminIdentifier(credentials) && credentials.password.trim().length > 0);
}

/**
 * Computes a non-sensitive deterministic fingerprint of the active admin credentials
 * so any password/identifier change automatically invalidates older browser sessions.
 */
export function computeAdminCredentialFingerprint(credentials: AdminCredentials): string {
  const pwd = credentials.password.trim();
  const hashTail = pwd.slice(-12);
  return `${normalizeAdminEmail(credentials.email)}|${normalizeDigits(credentials.phone)}|${pwd.length}|${hashTail}`;
}

export function createAdminSessionRecord(
  identifier: string,
  credentials: AdminCredentials,
  nowMs: number = Date.now()
): AdminSessionRecord {
  const displayIdentifier =
    identifier.trim() || credentials.email || credentials.phone || 'admin';
  return {
    authenticated: true,
    identifier: displayIdentifier,
    loggedInAt: nowMs,
    expiresAt: nowMs + ADMIN_SESSION_TTL_MS,
    credentialFingerprint: computeAdminCredentialFingerprint(credentials),
  };
}

export function isAdminSessionValid(
  session: AdminSessionRecord | null | undefined,
  credentials: AdminCredentials,
  nowMs: number = Date.now()
): boolean {
  if (!session || session.authenticated !== true) return false;
  if (!isAdminConfigured(credentials)) return false;
  if (typeof session.expiresAt !== 'number' || session.expiresAt <= nowMs) return false;
  const expectedFingerprint = computeAdminCredentialFingerprint(credentials);
  return constantTimeEqual(session.credentialFingerprint ?? '', expectedFingerprint);
}

export function loadSavedAdminSession(
  credentials: AdminCredentials,
  nowMs: number = Date.now()
): AdminSessionRecord | null {
  try {
    const raw = window.sessionStorage.getItem(ADMIN_SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as AdminSessionRecord;
    if (!isAdminSessionValid(parsed, credentials, nowMs)) {
      window.sessionStorage.removeItem(ADMIN_SESSION_STORAGE_KEY);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function saveAdminSession(session: AdminSessionRecord | null): void {
  try {
    if (!session) {
      window.sessionStorage.removeItem(ADMIN_SESSION_STORAGE_KEY);
      return;
    }
    window.sessionStorage.setItem(ADMIN_SESSION_STORAGE_KEY, JSON.stringify(session));
  } catch {
    // Ignore restricted storage environments
  }
}

export function clearAdminSession(): void {
  saveAdminSession(null);
}

export interface AdminCredentialsFormValidation {
  ok: boolean;
  error?: string;
  normalized?: AdminCredentials;
}

export function validateAdminCredentialsForm(input: {
  email: string;
  phone: string;
  password: string;
  confirmPassword?: string;
}): AdminCredentialsFormValidation {
  const email = normalizeAdminEmail(input.email);
  const phone = normalizeDigits(input.phone);
  const password = input.password.trim();

  if (!email && !phone) {
    return {
      ok: false,
      error: 'يرجى إدخال البريد الإلكتروني أو رقم الهاتف للدخول إلى لوحة التحكم على الأقل',
    };
  }

  if (email && !isValidAdminEmail(email)) {
    return {
      ok: false,
      error: 'صيغة البريد الإلكتروني غير صحيحة (مثال: admin@shomalimall.iq)',
    };
  }

  if (phone && !isValidAdminPhone(phone)) {
    return {
      ok: false,
      error: 'رقم الهاتف غير صحيح (يجب أن يبدأ بـ 07 ويتكون من 11 رقم)',
    };
  }

  if (!isHashedAdminPassword(password)) {
    if (password.length < MIN_ADMIN_PASSWORD_LENGTH) {
      return {
        ok: false,
        error: `كلمة المرور يجب أن تتكون من ${MIN_ADMIN_PASSWORD_LENGTH} خانات على الأقل وتحتوي على حروف وأرقام`,
      };
    }

    if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
      return {
        ok: false,
        error: 'كلمة المرور ضعيفة: يجب أن تحتوي على حروف إنجليزية وأرقام معاً',
      };
    }
  }

  if (input.confirmPassword !== undefined && input.confirmPassword.trim() !== password) {
    return {
      ok: false,
      error: 'كلمة المرور وتأكيد كلمة المرور غير متطابقتين',
    };
  }

  return {
    ok: true,
    normalized: {
      email,
      phone,
      password,
    },
  };
}

/**
 * Strict production admin login verification (async to support salted SHA-256 verification).
 * Zero default weak PINs or backdoors are permitted.
 */
export async function authenticateAdminLogin(
  input: { identifier: string; password: string },
  credentials: AdminCredentials
): Promise<{ ok: boolean; error?: string }> {
  if (!isAdminConfigured(credentials)) {
    return {
      ok: false,
      error: 'لم يتم إعداد حساب الإدارة في قاعدة البيانات بعد. يرجى إكمال الإعداد الأولي.',
    };
  }

  const cleanIdentifier = input.identifier.trim();
  const cleanPassword = input.password.trim();

  if (!cleanIdentifier) {
    return {
      ok: false,
      error: 'يرجى إدخال البريد الإلكتروني أو رقم الهاتف الخاص بالإدارة',
    };
  }

  if (!cleanPassword) {
    return {
      ok: false,
      error: 'يرجى إدخال رمز الدخول الخاص بلوحة التحكم',
    };
  }

  const emailMatches = Boolean(
    credentials.email && normalizeAdminEmail(cleanIdentifier) === credentials.email
  );
  const phoneMatches = Boolean(
    credentials.phone && normalizeDigits(cleanIdentifier) === credentials.phone
  );

  if (!emailMatches && !phoneMatches) {
    return {
      ok: false,
      error: 'رمز الدخول أو البريد الإلكتروني / رقم الهاتف غير صحيح، يرجى المحاولة مرة أخرى',
    };
  }

  const passwordMatches = await verifyAdminPassword(cleanPassword, credentials.password);
  if (!passwordMatches) {
    return {
      ok: false,
      error: 'رمز الدخول أو البريد الإلكتروني / رقم الهاتف غير صحيح، يرجى المحاولة مرة أخرى',
    };
  }

  return { ok: true };
}
