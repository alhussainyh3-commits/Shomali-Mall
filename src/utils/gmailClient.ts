export interface GmailMessageSummary {
  id: string;
  threadId: string;
  from: string;
  to: string;
  subject: string;
  date: string;
  snippet: string;
  bodyText: string;
  labelIds: string[];
  isUnread: boolean;
}

export interface GmailComposePayload {
  to: string;
  subject: string;
  body: string;
}

export interface GmailApiResult<T> {
  ok: boolean;
  data?: T;
  error?: string;
  authExpired?: boolean;
}

const GMAIL_API_BASE = 'https://gmail.googleapis.com/gmail/v1/users/me';

function bytesToBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(bytes).toString('base64');
  }
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array {
  if (typeof Buffer !== 'undefined') {
    return new Uint8Array(Buffer.from(b64, 'base64'));
  }
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function encodeUtf8Base64Url(input: string): string {
  const bytes = new TextEncoder().encode(input);
  return bytesToBase64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export function decodeUtf8Base64Url(input: string): string {
  const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (normalized.length % 4)) % 4;
  const padded = normalized + '='.repeat(padLen);
  try {
    const bytes = base64ToBytes(padded);
    return new TextDecoder('utf-8', { fatal: false }).decode(bytes);
  } catch {
    return '';
  }
}

export function sanitizeEmailHeaderValue(value: string): string {
  return value.replace(/[\r\n]+/g, ' ').trim();
}

export function isValidEmailRecipient(value: string): boolean {
  const clean = sanitizeEmailHeaderValue(value);
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean);
}

export function encodeMimeUtf8Subject(subject: string): string {
  const clean = sanitizeEmailHeaderValue(subject);
  if (!clean) return '';
  if (/^[\x20-\x7E]*$/.test(clean)) return clean;
  const b64 = bytesToBase64(new TextEncoder().encode(clean));
  return `=?UTF-8?B?${b64}?=`;
}

export function buildGmailRawMessage(payload: GmailComposePayload): string {
  const cleanTo = sanitizeEmailHeaderValue(payload.to);
  const encodedSubject = encodeMimeUtf8Subject(payload.subject);
  const cleanBody = payload.body.replace(/\r\n/g, '\n').replace(/\r/g, '\n');

  const rawLines = [
    `To: ${cleanTo}`,
    `Subject: ${encodedSubject}`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset="UTF-8"',
    'Content-Transfer-Encoding: base64',
    '',
    bytesToBase64(new TextEncoder().encode(cleanBody)),
  ];

  return encodeUtf8Base64Url(rawLines.join('\r\n'));
}

interface GmailHeader {
  name?: string;
  value?: string;
}

interface GmailPayloadPart {
  mimeType?: string;
  headers?: GmailHeader[];
  body?: { data?: string };
  parts?: GmailPayloadPart[];
}

export interface RawGmailMessageResponse {
  id?: string;
  threadId?: string;
  labelIds?: string[];
  snippet?: string;
  payload?: GmailPayloadPart;
}

function stripHtmlTagsToPlainText(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|tr|h[1-6])>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function extractBodyTextFromPart(part?: GmailPayloadPart): string {
  if (!part) return '';
  if (part.mimeType === 'text/plain' && part.body?.data) {
    return decodeUtf8Base64Url(part.body.data).trim();
  }
  if (Array.isArray(part.parts) && part.parts.length > 0) {
    for (const child of part.parts) {
      if (child.mimeType === 'text/plain' && child.body?.data) {
        const decoded = decodeUtf8Base64Url(child.body.data).trim();
        if (decoded) return decoded;
      }
    }
    for (const child of part.parts) {
      const nested = extractBodyTextFromPart(child);
      if (nested) return nested;
    }
  }
  if (part.mimeType === 'text/html' && part.body?.data) {
    return stripHtmlTagsToPlainText(decodeUtf8Base64Url(part.body.data));
  }
  if (part.body?.data) {
    return decodeUtf8Base64Url(part.body.data).trim();
  }
  return '';
}

export function parseGmailMessage(raw: RawGmailMessageResponse): GmailMessageSummary | null {
  const id = String(raw.id ?? '').trim();
  if (!id) return null;

  const headers = raw.payload?.headers ?? [];
  const getHeader = (name: string) => {
    const target = name.toLowerCase();
    return headers.find((h) => h.name?.toLowerCase() === target)?.value?.trim() ?? '';
  };

  const labelIds = Array.isArray(raw.labelIds)
    ? raw.labelIds.map((l) => String(l))
    : [];

  const bodyText = extractBodyTextFromPart(raw.payload) || String(raw.snippet ?? '').trim();

  return {
    id,
    threadId: String(raw.threadId ?? id),
    from: getHeader('From') || 'مرسل غير معروف',
    to: getHeader('To'),
    subject: getHeader('Subject') || '(بدون موضوع)',
    date: getHeader('Date'),
    snippet: String(raw.snippet ?? '').trim(),
    bodyText,
    labelIds,
    isUnread: labelIds.includes('UNREAD'),
  };
}

export async function listGmailMessages(
  accessToken: string,
  options?: {
    query?: string;
    labelId?: 'INBOX' | 'SENT' | 'ALL';
    maxResults?: number;
  },
  fetchImpl: typeof fetch = fetch
): Promise<GmailApiResult<GmailMessageSummary[]>> {
  if (!accessToken.trim()) {
    return { ok: false, authExpired: true, error: 'يرجى تسجيل الدخول بحساب Google أولاً.' };
  }

  const params = new URLSearchParams();
  params.set('maxResults', String(Math.min(25, Math.max(1, options?.maxResults ?? 15))));
  if (options?.query?.trim()) {
    params.set('q', options.query.trim());
  }
  if (options?.labelId && options.labelId !== 'ALL') {
    params.set('labelIds', options.labelId);
  }

  try {
    const listRes = await fetchImpl(`${GMAIL_API_BASE}/messages?${params.toString()}`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });

    if (listRes.status === 401) {
      return {
        ok: false,
        authExpired: true,
        error: 'انتهت صلاحية جلسة Gmail، يرجى إعادة تسجيل الدخول بحساب Google.',
      };
    }

    if (!listRes.ok) {
      return {
        ok: false,
        error: `تعذر جلب الرسائل من Gmail (رمز الحالة ${listRes.status}).`,
      };
    }

    const listData = (await listRes.json()) as {
      messages?: Array<{ id: string; threadId: string }>;
    };
    const refs = Array.isArray(listData.messages) ? listData.messages : [];
    if (refs.length === 0) {
      return { ok: true, data: [] };
    }

    const details = await Promise.all(
      refs.map(async (ref) => {
        const res = await fetchImpl(
          `${GMAIL_API_BASE}/messages/${encodeURIComponent(ref.id)}?format=full`,
          {
            headers: { Authorization: `Bearer ${accessToken}` },
          }
        );
        if (!res.ok) return null;
        const json = (await res.json()) as RawGmailMessageResponse;
        return parseGmailMessage(json);
      })
    );

    return {
      ok: true,
      data: details.filter((m): m is GmailMessageSummary => m !== null),
    };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? `تعذر الاتصال بخدمة Gmail: ${err.message}`
          : 'تعذر الاتصال بخدمة Gmail، تحقق من الاتصال بالإنترنت.',
    };
  }
}

export async function sendGmailMessage(
  accessToken: string,
  payload: GmailComposePayload,
  fetchImpl: typeof fetch = fetch
): Promise<GmailApiResult<{ id: string }>> {
  if (!accessToken.trim()) {
    return { ok: false, authExpired: true, error: 'يرجى تسجيل الدخول بحساب Google أولاً.' };
  }
  if (!isValidEmailRecipient(payload.to)) {
    return { ok: false, error: 'يرجى إدخال بريد إلكتروني صحيح للمستلم.' };
  }
  if (!payload.subject.trim()) {
    return { ok: false, error: 'يرجى كتابة موضوع الرسالة.' };
  }
  if (!payload.body.trim()) {
    return { ok: false, error: 'يرجى كتابة نص الرسالة قبل الإرسال.' };
  }

  try {
    const raw = buildGmailRawMessage(payload);
    const res = await fetchImpl(`${GMAIL_API_BASE}/messages/send`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ raw }),
    });

    if (res.status === 401) {
      return {
        ok: false,
        authExpired: true,
        error: 'انتهت صلاحية جلسة Gmail، يرجى إعادة تسجيل الدخول بحساب Google.',
      };
    }

    if (!res.ok) {
      return {
        ok: false,
        error: `تعذر إرسال الرسالة عبر Gmail (رمز الحالة ${res.status}).`,
      };
    }

    const json = (await res.json()) as { id?: string };
    return { ok: true, data: { id: String(json.id ?? '') } };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? `تعذر إرسال الرسالة: ${err.message}`
          : 'حدث خطأ أثناء إرسال الرسالة عبر Gmail.',
    };
  }
}

export async function trashGmailMessage(
  accessToken: string,
  messageId: string,
  fetchImpl: typeof fetch = fetch
): Promise<GmailApiResult<true>> {
  if (!accessToken.trim()) {
    return { ok: false, authExpired: true, error: 'يرجى تسجيل الدخول بحساب Google أولاً.' };
  }
  if (!messageId.trim()) {
    return { ok: false, error: 'معرف الرسالة غير صالح.' };
  }

  try {
    const res = await fetchImpl(
      `${GMAIL_API_BASE}/messages/${encodeURIComponent(messageId)}/trash`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${accessToken}` },
      }
    );

    if (res.status === 401) {
      return {
        ok: false,
        authExpired: true,
        error: 'انتهت صلاحية جلسة Gmail، يرجى إعادة تسجيل الدخول بحساب Google.',
      };
    }

    if (!res.ok) {
      return {
        ok: false,
        error: `تعذر نقل الرسالة إلى المهملات (رمز الحالة ${res.status}).`,
      };
    }

    return { ok: true, data: true };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? `تعذر نقل الرسالة إلى المهملات: ${err.message}`
          : 'تعذر نقل الرسالة إلى المهملات.',
    };
  }
}

export async function markGmailMessageAsRead(
  accessToken: string,
  messageId: string,
  fetchImpl: typeof fetch = fetch
): Promise<GmailApiResult<true>> {
  if (!accessToken.trim() || !messageId.trim()) {
    return { ok: false, error: 'بيانات غير مكتملة.' };
  }
  try {
    const res = await fetchImpl(
      `${GMAIL_API_BASE}/messages/${encodeURIComponent(messageId)}/modify`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ removeLabelIds: ['UNREAD'] }),
      }
    );
    if (res.status === 401) {
      return { ok: false, authExpired: true, error: 'انتهت صلاحية جلسة Gmail.' };
    }
    if (!res.ok) {
      return { ok: false, error: `تعذر تحديث حالة القراءة (${res.status}).` };
    }
    return { ok: true, data: true };
  } catch {
    return { ok: false, error: 'تعذر تحديث حالة القراءة.' };
  }
}
