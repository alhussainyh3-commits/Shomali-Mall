import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildGmailRawMessage,
  decodeUtf8Base64Url,
  encodeUtf8Base64Url,
  isValidEmailRecipient,
  listGmailMessages,
  parseGmailMessage,
  sanitizeEmailHeaderValue,
  sendGmailMessage,
  trashGmailMessage,
} from './gmailClient';

test('UTF-8 Base64URL and Arabic MIME email builder encode safely and block CRLF header injection', () => {
  const sample = 'مرحباً بكم في شوملي مول - تأكيد المتجر #105';
  const encoded = encodeUtf8Base64Url(sample);
  assert.equal(decodeUtf8Base64Url(encoded), sample);

  assert.equal(sanitizeEmailHeaderValue('user@example.com\r\nBcc: attacker@evil.com'), 'user@example.com Bcc: attacker@evil.com');
  assert.equal(isValidEmailRecipient('alhussainyh3@gmail.com'), true);
  assert.equal(isValidEmailRecipient('invalid-email'), false);
  assert.equal(isValidEmailRecipient('a@b.com\r\nBcc: c@d.com'), false);

  const rawBase64Url = buildGmailRawMessage({
    to: 'merchant@shomalimall.iq',
    subject: 'قبول متجرك في شوملي مول',
    body: 'تمت الموافقة على متجرك بنجاح.',
  });
  const decodedRaw = decodeUtf8Base64Url(rawBase64Url);
  assert.ok(decodedRaw.includes('To: merchant@shomalimall.iq'));
  assert.ok(decodedRaw.includes('Subject: =?UTF-8?B?'));
  assert.ok(decodedRaw.includes('Content-Type: text/plain; charset="UTF-8"'));
});

test('parseGmailMessage extracts Arabic UTF-8 headers, plain text body, and unread state safely', () => {
  const plainBody = 'السلام عليكم، هذا طلب استفسار بخصوص تصفية الحساب الأسبوعية.';
  const parsed = parseGmailMessage({
    id: 'msg-123',
    threadId: 'thr-123',
    labelIds: ['INBOX', 'UNREAD'],
    snippet: 'السلام عليكم...',
    payload: {
      mimeType: 'multipart/alternative',
      headers: [
        { name: 'From', value: 'متجر النور <noor@example.com>' },
        { name: 'To', value: 'alhussainyh3@gmail.com' },
        { name: 'Subject', value: 'استفسار حول التصفية' },
        { name: 'Date', value: 'Sun, 22 Nov 2026 09:00:00 +0300' },
      ],
      parts: [
        {
          mimeType: 'text/plain',
          body: { data: encodeUtf8Base64Url(plainBody) },
        },
      ],
    },
  });

  assert.ok(parsed);
  assert.equal(parsed.id, 'msg-123');
  assert.equal(parsed.subject, 'استفسار حول التصفية');
  assert.equal(parsed.isUnread, true);
  assert.equal(parsed.bodyText, plainBody);
});

test('listGmailMessages, sendGmailMessage, and trashGmailMessage call Gmail v1 endpoints with Bearer auth and detect 401 expiry', async () => {
  const calls: Array<{ url: string; method: string; auth: string | null }> = [];

  const mockFetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = init?.method ?? 'GET';
    const headers = new Headers(init?.headers);
    calls.push({ url, method, auth: headers.get('Authorization') });

    if (headers.get('Authorization') === 'Bearer expired-token') {
      return new Response(JSON.stringify({ error: 'unauthorized' }), { status: 401 });
    }

    if (url.includes('/messages?')) {
      return new Response(
        JSON.stringify({ messages: [{ id: 'm1', threadId: 't1' }] }),
        { status: 200 }
      );
    }

    if (url.includes('/messages/m1?format=full')) {
      return new Response(
        JSON.stringify({
          id: 'm1',
          threadId: 't1',
          labelIds: ['INBOX'],
          snippet: 'رسالة اختبار',
          payload: {
            headers: [
              { name: 'From', value: 'sender@example.com' },
              { name: 'Subject', value: 'اختبار البريد' },
            ],
            mimeType: 'text/plain',
            body: { data: encodeUtf8Base64Url('محتوى الرسالة التجريبية') },
          },
        }),
        { status: 200 }
      );
    }

    if (url.endsWith('/messages/send') && method === 'POST') {
      return new Response(JSON.stringify({ id: 'sent-99' }), { status: 200 });
    }

    if (url.endsWith('/messages/m1/trash') && method === 'POST') {
      return new Response(JSON.stringify({ id: 'm1' }), { status: 200 });
    }

    return new Response('{}', { status: 404 });
  }) as typeof fetch;

  // Expired token returns authExpired: true
  const expired = await listGmailMessages('expired-token', { labelId: 'INBOX' }, mockFetch);
  assert.equal(expired.ok, false);
  assert.equal(expired.authExpired, true);

  // List messages
  const listed = await listGmailMessages('valid-token', { labelId: 'INBOX', query: 'شوملي' }, mockFetch);
  assert.equal(listed.ok, true);
  assert.equal(listed.data?.length, 1);
  assert.equal(listed.data?.[0].subject, 'اختبار البريد');

  // Send message
  const sent = await sendGmailMessage(
    'valid-token',
    { to: 'partner@example.com', subject: 'مرحباً', body: 'رسالة رسمية من شوملي مول' },
    mockFetch
  );
  assert.equal(sent.ok, true);
  assert.equal(sent.data?.id, 'sent-99');

  // Trash message
  const trashed = await trashGmailMessage('valid-token', 'm1', mockFetch);
  assert.equal(trashed.ok, true);

  assert.ok(calls.some((c) => c.auth === 'Bearer valid-token' && c.method === 'POST' && c.url.endsWith('/messages/send')));
  assert.ok(calls.some((c) => c.auth === 'Bearer valid-token' && c.method === 'POST' && c.url.endsWith('/messages/m1/trash')));
});
