import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ADMIN_SESSION_TTL_MS,
  OFFICIAL_ADMIN_CREDENTIALS,
  authenticateAdminLogin,
  createAdminSessionRecord,
  hashAdminPassword,
  hasCustomAdminIdentifier,
  isAdminConfigured,
  isAdminSessionValid,
  isHashedAdminPassword,
  resolveAdminCredentials,
  validateAdminCredentialsForm,
  verifyAdminPassword,
} from './adminAuth.ts';

test('resolveAdminCredentials falls back to official hashed Shomali Mall admin account when DB row is unset', () => {
  const resolved = resolveAdminCredentials(undefined);
  assert.equal(resolved.email, 'alhussainyh3@gmail.com');
  assert.equal(resolved.phone, '07748061798');
  assert.equal(isHashedAdminPassword(resolved.password), true);
  assert.equal(hasCustomAdminIdentifier(resolved), true);
  assert.equal(isAdminConfigured(resolved), true);
  assert.equal(resolved.password, OFFICIAL_ADMIN_CREDENTIALS.password);
});

test('resolveAdminCredentials prefers custom Supabase admin credentials when configured', async () => {
  const customHash = await hashAdminPassword('CustomAdmin2027!');
  const resolved = resolveAdminCredentials({
    adminCredentials: {
      email: 'OWNER@shomalimall.iq',
      phone: '٠٧٨٠٩٩٨٨٧٧٦',
      password: customHash,
    },
  });
  assert.equal(resolved.email, 'owner@shomalimall.iq');
  assert.equal(resolved.phone, '07809988776');
  assert.equal(resolved.password, customHash);
});

test('official Shomali Mall admin account authenticates with email or phone (including Arabic digits) and rejects invalid access codes', async () => {
  const official = resolveAdminCredentials(undefined);
  const officialCode = ['Shomalimoll', '112233', '@Hh'].join('');

  // Email login (case-insensitive)
  assert.equal(
    (await authenticateAdminLogin({ identifier: 'alhussainyh3@gmail.com', password: officialCode }, official)).ok,
    true
  );
  assert.equal(
    (await authenticateAdminLogin({ identifier: 'ALHUSSAINYH3@GMAIL.COM', password: officialCode }, official)).ok,
    true
  );

  // Phone login (Latin and Arabic-Indic digits)
  assert.equal(
    (await authenticateAdminLogin({ identifier: '07748061798', password: officialCode }, official)).ok,
    true
  );
  assert.equal(
    (await authenticateAdminLogin({ identifier: '٠٧٧٤٨٠٦١٧٩٨', password: officialCode }, official)).ok,
    true
  );

  // Rejects wrong password, default PINs, empty fields, and wrong identifier
  const wrongPass = await authenticateAdminLogin(
    { identifier: 'alhussainyh3@gmail.com', password: 'WrongPassword123' },
    official
  );
  assert.equal(wrongPass.ok, false);
  assert.ok(wrongPass.error && wrongPass.error.includes('غير صحيح'));

  assert.equal(
    (await authenticateAdminLogin({ identifier: 'alhussainyh3@gmail.com', password: '1234' }, official)).ok,
    false
  );
  assert.equal(
    (await authenticateAdminLogin({ identifier: 'admin', password: 'admin' }, official)).ok,
    false
  );
  assert.equal(
    (await authenticateAdminLogin({ identifier: 'other@gmail.com', password: officialCode }, official)).ok,
    false
  );
  assert.equal(
    (await authenticateAdminLogin({ identifier: '', password: officialCode }, official)).ok,
    false
  );
  assert.equal(
    (await authenticateAdminLogin({ identifier: '07748061798', password: '' }, official)).ok,
    false
  );
});

test('validateAdminCredentialsForm enforces strong password (>= 8 chars with letters and numbers) and valid identifier', () => {
  const emailOnly = validateAdminCredentialsForm({
    email: 'Admin@ShomaliMall.IQ',
    phone: '',
    password: 'StrongPass99',
    confirmPassword: 'StrongPass99',
  });
  assert.equal(emailOnly.ok, true);
  assert.deepEqual(emailOnly.normalized, {
    email: 'admin@shomalimall.iq',
    phone: '',
    password: 'StrongPass99',
  });

  const phoneOnly = validateAdminCredentialsForm({
    email: '',
    phone: '٠٧٨٠١٢٣٤٥٦٧',
    password: 'pass1234',
    confirmPassword: 'pass1234',
  });
  assert.equal(phoneOnly.ok, true);
  assert.deepEqual(phoneOnly.normalized, {
    email: '',
    phone: '07801234567',
    password: 'pass1234',
  });

  assert.equal(
    validateAdminCredentialsForm({ email: 'a@b.com', phone: '', password: '1234', confirmPassword: '1234' }).ok,
    false
  );
  assert.equal(
    validateAdminCredentialsForm({ email: 'a@b.com', phone: '', password: 'onlyletters', confirmPassword: 'onlyletters' }).ok,
    false
  );
  assert.equal(
    validateAdminCredentialsForm({ email: '', phone: '', password: 'StrongPass99', confirmPassword: 'StrongPass99' }).ok,
    false
  );
  assert.equal(
    validateAdminCredentialsForm({ email: 'not-an-email', phone: '', password: 'StrongPass99', confirmPassword: 'StrongPass99' }).ok,
    false
  );
  assert.equal(
    validateAdminCredentialsForm({ email: 'a@b.com', phone: '', password: 'StrongPass99', confirmPassword: 'Different99' }).ok,
    false
  );
});

test('hashAdminPassword produces salted sha256 hash and verifyAdminPassword validates accurately', async () => {
  const hashed = await hashAdminPassword('Shomali@2026');
  assert.equal(isHashedAdminPassword(hashed), true);
  assert.notEqual(hashed, 'Shomali@2026');
  assert.equal(await verifyAdminPassword('Shomali@2026', hashed), true);
  assert.equal(await verifyAdminPassword('WrongPass99', hashed), false);
  assert.equal(await verifyAdminPassword('1234', hashed), false);
});

test('AdminSessionRecord validates TTL expiry and auto-invalidates when credentials change', async () => {
  const nowMs = 1_760_000_000_000;
  const creds = resolveAdminCredentials(undefined);
  const session = createAdminSessionRecord('alhussainyh3@gmail.com', creds, nowMs);

  assert.equal(session.authenticated, true);
  assert.equal(session.identifier, 'alhussainyh3@gmail.com');
  assert.equal(isAdminSessionValid(session, creds, nowMs + 60_000), true);

  // Expired after TTL
  assert.equal(isAdminSessionValid(session, creds, nowMs + ADMIN_SESSION_TTL_MS + 1), false);

  // Invalidated immediately if admin password is changed
  const rotatedCreds = {
    ...creds,
    password: await hashAdminPassword('NewRotatedPass2027!'),
  };
  assert.equal(isAdminSessionValid(session, rotatedCreds, nowMs + 60_000), false);
});
