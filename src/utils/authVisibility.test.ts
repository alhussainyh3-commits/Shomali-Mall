import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isAnyUserSignedIn,
  resolveAccountIconTarget,
  resolveInitialActiveRole,
  shouldShowSignInMenus,
} from './authVisibility';

test('shouldShowSignInMenus returns true only when no user is signed in', () => {
  assert.equal(
    isAnyUserSignedIn({
      isCustomerAuthenticated: false,
      authenticatedMerchantId: null,
      authenticatedCourierId: null,
    }),
    false
  );
  assert.equal(
    shouldShowSignInMenus({
      isCustomerAuthenticated: false,
      authenticatedMerchantId: null,
      authenticatedCourierId: null,
    }),
    true
  );
});

test('shouldShowSignInMenus returns false after signing in as customer, merchant, or courier', () => {
  assert.equal(
    shouldShowSignInMenus({
      isCustomerAuthenticated: true,
      authenticatedMerchantId: null,
      authenticatedCourierId: null,
    }),
    false
  );
  assert.equal(
    shouldShowSignInMenus({
      isCustomerAuthenticated: false,
      authenticatedMerchantId: 'm1',
      authenticatedCourierId: null,
    }),
    false
  );
  assert.equal(
    shouldShowSignInMenus({
      isCustomerAuthenticated: false,
      authenticatedMerchantId: null,
      authenticatedCourierId: 'd1',
    }),
    false
  );
  assert.equal(
    shouldShowSignInMenus({
      isCustomerAuthenticated: true,
      authenticatedMerchantId: 'm1',
      authenticatedCourierId: 'd1',
    }),
    false
  );
});

test('resolveInitialActiveRole restores merchant or courier dashboard only when approved', () => {
  assert.equal(
    resolveInitialActiveRole({
      savedRole: 'merchant',
      hasApprovedMerchant: true,
      hasApprovedCourier: false,
    }),
    'merchant'
  );
  assert.equal(
    resolveInitialActiveRole({
      savedRole: 'courier',
      hasApprovedMerchant: false,
      hasApprovedCourier: true,
    }),
    'courier'
  );
  assert.equal(
    resolveInitialActiveRole({
      savedRole: 'merchant',
      hasApprovedMerchant: false,
      hasApprovedCourier: false,
    }),
    'customer'
  );
  assert.equal(
    resolveInitialActiveRole({
      savedRole: 'customer',
      hasApprovedMerchant: true,
      hasApprovedCourier: true,
    }),
    'customer'
  );
});

test('resolveAccountIconTarget routes directly to Merchant, Courier, or Customer dashboard without intermediate screens', () => {
  assert.equal(
    resolveAccountIconTarget({
      isCustomerAuthenticated: false,
      authenticatedMerchantId: 'm-abu-ali',
      authenticatedCourierId: null,
    }),
    'merchant_dashboard'
  );
  assert.equal(
    resolveAccountIconTarget({
      isCustomerAuthenticated: false,
      authenticatedMerchantId: null,
      authenticatedCourierId: 'd-1',
    }),
    'courier_dashboard'
  );
  assert.equal(
    resolveAccountIconTarget({
      isCustomerAuthenticated: true,
      authenticatedMerchantId: null,
      authenticatedCourierId: null,
    }),
    'customer_account'
  );
  assert.equal(
    resolveAccountIconTarget({
      isCustomerAuthenticated: false,
      authenticatedMerchantId: null,
      authenticatedCourierId: null,
    }),
    'customer_account'
  );
});

test('shouldShowCustomerHeaderNotificationsBell shows bell only on Market tab for signed-in customers', async () => {
  const { shouldShowCustomerHeaderNotificationsBell } = await import('./authVisibility');

  // Guests never see the notifications bell on any tab
  assert.equal(
    shouldShowCustomerHeaderNotificationsBell({ activeTab: 'market', isCustomerAuthenticated: false }),
    false
  );
  assert.equal(
    shouldShowCustomerHeaderNotificationsBell({ activeTab: 'account', isCustomerAuthenticated: false }),
    false
  );
  assert.equal(
    shouldShowCustomerHeaderNotificationsBell({ activeTab: 'cart', isCustomerAuthenticated: false }),
    false
  );
  assert.equal(
    shouldShowCustomerHeaderNotificationsBell({ activeTab: 'reels', isCustomerAuthenticated: false }),
    false
  );

  // Signed-in customers see the bell ONLY on the Market tab, never on Account/Cart/Reels
  assert.equal(
    shouldShowCustomerHeaderNotificationsBell({ activeTab: 'market', isCustomerAuthenticated: true }),
    true
  );
  assert.equal(
    shouldShowCustomerHeaderNotificationsBell({ activeTab: 'account', isCustomerAuthenticated: true }),
    false
  );
  assert.equal(
    shouldShowCustomerHeaderNotificationsBell({ activeTab: 'cart', isCustomerAuthenticated: true }),
    false
  );
  assert.equal(
    shouldShowCustomerHeaderNotificationsBell({ activeTab: 'reels', isCustomerAuthenticated: true }),
    false
  );
});

