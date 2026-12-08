import test from 'node:test';
import assert from 'node:assert/strict';
import { createTestAppState as createInitialAppState } from './__fixtures__/marketplaceTestState';
import { authenticateMerchantWithCode } from './accountCode';
import {
  buildMerchantCredentialsShareMessage,
  buildMerchantWhatsAppCredentialsUrl,
  generateUniqueMerchantAccessCode,
  getEffectiveMerchantAccessCode,
  updateMerchantAccessCodeInState,
  updateMerchantAccessCodeInSupabase,
  validateAdminMerchantAccessCode,
} from './merchantCredentials';

test('generateUniqueMerchantAccessCode produces 8-char alphanumeric codes avoiding collisions', () => {
  const existing = [{ accessCode: 'A2B3C4D5' }, { accessCode: 'K9M8N7P6' }];
  let calls = 0;
  const stubGenerator = () => {
    calls += 1;
    if (calls === 1) return 'a2b3c4d5'; // duplicate
    return 'X4T7R2W9';
  };

  const unique = generateUniqueMerchantAccessCode(existing, stubGenerator);
  assert.equal(unique, 'X4T7R2W9');
  assert.equal(calls, 2);

  // Real random generator produces valid 8-char uppercase letters + digits
  const generated = generateUniqueMerchantAccessCode(existing);
  assert.match(generated, /^[A-Z0-9]{8}$/);
  assert.ok(/[A-Z]/.test(generated));
  assert.ok(/[0-9]/.test(generated));
});

test('validateAdminMerchantAccessCode normalizes Arabic digits and rejects empty or invalid codes', () => {
  const empty = validateAdminMerchantAccessCode('   ');
  assert.equal(empty.ok, false);

  const tooShort = validateAdminMerchantAccessCode('AB1');
  assert.equal(tooShort.ok, false);

  const invalidChars = validateAdminMerchantAccessCode('SH-1234!');
  assert.equal(invalidChars.ok, false);

  const validArabicDigits = validateAdminMerchantAccessCode('sh٢٠٢٦ab');
  assert.equal(validArabicDigits.ok, true);
  assert.equal(validArabicDigits.normalizedCode, 'SH2026AB');
});

test('buildMerchantCredentialsShareMessage and buildMerchantWhatsAppCredentialsUrl format Arabic message and Iraqi wa.me link', () => {
  const creds = {
    storeName: 'حلويات دجلة الشوملي',
    ownerName: 'علي حسين',
    phone: '07801234567',
    accessCode: 'k7m3r9p2',
  };

  const message = buildMerchantCredentialsShareMessage(creds);
  assert.ok(message.includes('علي حسين'));
  assert.ok(message.includes('حلويات دجلة الشوملي'));
  assert.ok(message.includes('07801234567'));
  assert.ok(message.includes('K7M3R9P2'));

  const url = buildMerchantWhatsAppCredentialsUrl(creds);
  assert.ok(url.startsWith('https://wa.me/9647801234567?text='));
  const decoded = decodeURIComponent(url.split('?text=')[1] ?? '');
  assert.ok(decoded.includes('K7M3R9P2'));
  assert.ok(decoded.includes('حلويات دجلة الشوملي'));
});

test('updateMerchantAccessCodeInState updates merchant secret code so merchant can immediately sign in with new code', () => {
  const initial = createInitialAppState();
  const target = initial.merchants.find((m) => m.status === 'approved');
  assert.ok(target);

  const oldCode = getEffectiveMerchantAccessCode(target);
  const res = updateMerchantAccessCodeInState(initial, target.id, 'NW998877');
  assert.equal(res.ok, true);
  assert.equal(res.accessCode, 'NW998877');

  // New code authenticates cleanly
  const loginNew = authenticateMerchantWithCode(
    res.state.merchants,
    target.phone,
    'nw998877'
  );
  assert.equal(loginNew.ok, true);
  if (loginNew.ok) {
    assert.equal(loginNew.status, 'approved');
    assert.equal(loginNew.merchant.id, target.id);
  }

  // Old code is rejected when different
  if (oldCode !== 'NW998877') {
    const loginOld = authenticateMerchantWithCode(
      res.state.merchants,
      target.phone,
      oldCode
    );
    assert.equal(loginOld.ok, false);
  }
});

test('updateMerchantAccessCodeInSupabase sends exact normalized access_code payload', async () => {
  const calls: Array<{ table: string; values: Record<string, unknown>; col: string; id: string }> = [];
  const fakeClient = {
    from: (table: string) => ({
      update: (values: Record<string, unknown>) => ({
        eq: async (col: string, id: string) => {
          calls.push({ table, values, col, id });
          return { error: null };
        },
      }),
    }),
  };

  const result = await updateMerchantAccessCodeInSupabase('m-999', 'ab١٢cd٣٤', fakeClient);
  assert.equal(result.synced, true);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].table, 'merchants');
  assert.equal(calls[0].col, 'id');
  assert.equal(calls[0].id, 'm-999');
  assert.equal(calls[0].values.access_code, 'AB12CD34');
});
