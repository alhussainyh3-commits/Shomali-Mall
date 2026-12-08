import test from 'node:test';
import assert from 'node:assert/strict';
import {
  resolveActivePortalScreenKey,
  scrollViewportToTop,
} from './scrollTop';

test('customer login transitions screen key from auth prompt to authenticated customer', () => {
  const before = resolveActivePortalScreenKey({
    role: 'customer',
    isAdminAuthenticated: false,
    authPromptRole: 'customer',
  });
  const after = resolveActivePortalScreenKey({
    role: 'customer',
    isAdminAuthenticated: false,
    authPromptRole: null,
    authCustomerPhone: '07701234567',
  });

  assert.equal(before, 'auth-prompt:customer:login');
  assert.equal(after, 'customer:07701234567');
  assert.notEqual(before, after);
});

test('merchant login transitions screen key from auth prompt or pending review to merchant portal', () => {
  const authScreen = resolveActivePortalScreenKey({
    role: 'customer',
    isAdminAuthenticated: false,
    authPromptRole: 'merchant',
  });
  const pendingScreen = resolveActivePortalScreenKey({
    role: 'merchant',
    isAdminAuthenticated: false,
    pendingApplicantRole: 'merchant',
    pendingApplicantAccountId: 'm-pharm-1',
  });
  const approvedPortal = resolveActivePortalScreenKey({
    role: 'merchant',
    isAdminAuthenticated: false,
    approvedMerchantId: 'm-pharm-1',
  });

  assert.equal(authScreen, 'auth-prompt:merchant:login');
  assert.equal(pendingScreen, 'merchant-auth:pending:m-pharm-1');
  assert.equal(approvedPortal, 'merchant:m-pharm-1');
  assert.notEqual(authScreen, approvedPortal);
  assert.notEqual(pendingScreen, approvedPortal);
});

test('courier login transitions screen key from auth prompt to courier portal', () => {
  const before = resolveActivePortalScreenKey({
    role: 'customer',
    isAdminAuthenticated: false,
    authPromptRole: 'courier',
  });
  const after = resolveActivePortalScreenKey({
    role: 'courier',
    isAdminAuthenticated: false,
    approvedCourierId: 'c-1',
  });

  assert.equal(before, 'auth-prompt:courier:login');
  assert.equal(after, 'courier:c-1');
  assert.notEqual(before, after);
});

test('admin login transitions screen key from customer view to admin dashboard', () => {
  const before = resolveActivePortalScreenKey({
    role: 'customer',
    isAdminAuthenticated: false,
  });
  const after = resolveActivePortalScreenKey({
    role: 'admin',
    isAdminAuthenticated: true,
    adminIdentifier: 'admin@shomalimall.iq',
  });

  assert.equal(before, 'customer:guest');
  assert.equal(after, 'admin:admin@shomalimall.iq');
  assert.notEqual(before, after);
});

test('merchant signing in during customer checkout still produces a distinct customer screen key', () => {
  const guest = resolveActivePortalScreenKey({
    role: 'customer',
    isAdminAuthenticated: false,
  });
  const merchantInMarket = resolveActivePortalScreenKey({
    role: 'customer',
    isAdminAuthenticated: false,
    approvedMerchantId: 'm-1',
  });

  assert.equal(guest, 'customer:guest');
  assert.equal(merchantInMarket, 'customer:merchant:m-1');
  assert.notEqual(guest, merchantInMarket);
});

test('logout transitions screen key back to customer:guest', () => {
  const loggedIn = resolveActivePortalScreenKey({
    role: 'customer',
    isAdminAuthenticated: false,
    authCustomerPhone: '07709998877',
  });
  const loggedOut = resolveActivePortalScreenKey({
    role: 'customer',
    isAdminAuthenticated: false,
  });

  assert.equal(loggedIn, 'customer:07709998877');
  assert.equal(loggedOut, 'customer:guest');
  assert.notEqual(loggedIn, loggedOut);
});

test('scrollViewportToTop safely no-ops in non-browser Node runtime and returns cleanup', () => {
  const cleanup = scrollViewportToTop({ blurActiveInput: true });
  assert.equal(typeof cleanup, 'function');
  assert.doesNotThrow(() => cleanup());
});
