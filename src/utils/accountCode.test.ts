import test from 'node:test';
import assert from 'node:assert/strict';
import { createTestAppState as createInitialAppState } from './__fixtures__/marketplaceTestState';
import {
  authenticateCourierWithCode,
  authenticateCustomerWithCode,
  authenticateMerchantWithCode,
  generatePrivateAccessCode,
  isStrongAccessCode,
  isValidAccessCode,
  normalizeAccessCode,
  validateNewAccessCode,
} from './accountCode';

test('normalizeAccessCode and isValidAccessCode normalize Arabic digits and enforce 4-16 alphanumeric chars for login', () => {
  assert.equal(normalizeAccessCode(' ١٢٣٤ '), '1234');
  assert.equal(normalizeAccessCode('sh9988'), 'SH9988');
  assert.equal(isValidAccessCode('1234'), true);
  assert.equal(isValidAccessCode('١٢٣٤'), true);
  assert.equal(isValidAccessCode('SH4829'), true);
  assert.equal(isValidAccessCode('SH4829AB'), true);
  assert.equal(isValidAccessCode('123'), false);
  assert.equal(isValidAccessCode(''), false);

  const generated = generatePrivateAccessCode();
  assert.equal(isValidAccessCode(generated), true);
  assert.equal(isStrongAccessCode(generated), true);
  assert.equal(generated.length, 8);
});

test('validateNewAccessCode requires at least 8 chars with both letters and numbers and flags weak codes', () => {
  const emptyRes = validateNewAccessCode('');
  assert.equal(emptyRes.ok, false);
  assert.equal(emptyRes.strength, 'empty');

  const shortRes = validateNewAccessCode('ab12');
  assert.equal(shortRes.ok, false);
  assert.equal(shortRes.strength, 'weak');
  assert.equal(shortRes.hasMinLength, false);
  assert.match(shortRes.error ?? '', /الرمز ضعيف/);

  const digitsOnly = validateNewAccessCode('12345678');
  assert.equal(digitsOnly.ok, false);
  assert.equal(digitsOnly.strength, 'weak');
  assert.equal(digitsOnly.hasLetter, false);
  assert.match(digitsOnly.error ?? '', /حروف/);

  const lettersOnly = validateNewAccessCode('ABCDEFGH');
  assert.equal(lettersOnly.ok, false);
  assert.equal(lettersOnly.strength, 'weak');
  assert.equal(lettersOnly.hasDigit, false);
  assert.match(lettersOnly.error ?? '', /أرقام/);

  const strongArabicNums = validateNewAccessCode('sh١٢٣٤٥٦');
  assert.equal(strongArabicNums.ok, true);
  assert.equal(strongArabicNums.strength, 'strong');
  assert.equal(strongArabicNums.hasMinLength, true);
  assert.equal(strongArabicNums.hasLetter, true);
  assert.equal(strongArabicNums.hasDigit, true);
});

test('authenticateCustomerWithCode authenticates matching customer and rejects wrong code', () => {
  const seed = createInitialAppState();
  const cust = seed.customers[0];

  const okRes = authenticateCustomerWithCode(seed.customers, cust.phone, cust.accessCode!);
  assert.equal(okRes.ok, true);
  if (okRes.ok) {
    assert.equal(okRes.customer.id, cust.id);
  }

  const badCode = authenticateCustomerWithCode(seed.customers, cust.phone, '9999');
  assert.equal(badCode.ok, false);

  const unknownPhone = authenticateCustomerWithCode(seed.customers, '07899998888', '1122');
  assert.equal(unknownPhone.ok, false);
});

test('authenticateMerchantWithCode handles approved, pending, blocked, and invalid code', () => {
  const seed = createInitialAppState();
  const approved = seed.merchants.find((m) => m.status === 'approved')!;
  const pending = seed.merchants.find((m) => m.status === 'pending')!;

  const okApproved = authenticateMerchantWithCode(seed.merchants, approved.phone, approved.accessCode!);
  assert.equal(okApproved.ok, true);
  if (okApproved.ok) {
    assert.equal(okApproved.status, 'approved');
    assert.equal(okApproved.merchant.id, approved.id);
  }

  const okPending = authenticateMerchantWithCode(seed.merchants, pending.phone, pending.accessCode!);
  assert.equal(okPending.ok, true);
  if (okPending.ok) {
    assert.equal(okPending.status, 'pending');
  }

  const blockedList = seed.merchants.map((m) =>
    m.id === approved.id ? { ...m, status: 'blocked' as const } : m
  );
  const blockedRes = authenticateMerchantWithCode(blockedList, approved.phone, approved.accessCode!);
  assert.equal(blockedRes.ok, false);

  const wrongRes = authenticateMerchantWithCode(seed.merchants, approved.phone, '0000');
  assert.equal(wrongRes.ok, false);
});

test('authenticateCourierWithCode handles approved, pending, blocked, and invalid code', () => {
  const seed = createInitialAppState();
  const courier = seed.couriers[0];

  const okRes = authenticateCourierWithCode(seed.couriers, courier.phone, courier.accessCode!);
  assert.equal(okRes.ok, true);
  if (okRes.ok) {
    assert.equal(okRes.status, 'approved');
    assert.equal(okRes.courier.id, courier.id);
  }

  const pendingCouriers = seed.couriers.map((c) =>
    c.id === courier.id ? { ...c, status: 'pending' as const, isBlocked: false } : c
  );
  const pendingRes = authenticateCourierWithCode(
    pendingCouriers,
    courier.phone,
    courier.accessCode!
  );
  assert.equal(pendingRes.ok, true);
  if (pendingRes.ok) {
    assert.equal(pendingRes.status, 'pending');
    assert.ok(pendingRes.message?.includes('24 ساعة'));
  }

  const wrongCode = authenticateCourierWithCode(seed.couriers, courier.phone, '0000');
  assert.equal(wrongCode.ok, false);

  const blockedCouriers = seed.couriers.map((c) =>
    c.id === courier.id ? { ...c, status: 'blocked' as const, isBlocked: true } : c
  );
  const blockedRes = authenticateCourierWithCode(
    blockedCouriers,
    courier.phone,
    courier.accessCode!
  );
  assert.equal(blockedRes.ok, false);
});
