import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_ONESIGNAL_APP_ID,
  ONESIGNAL_ALLOWED_ORIGIN,
  ONESIGNAL_DEFAULT_CITY,
  buildOneSignalRoleTags,
  getConfiguredOneSignalAppId,
  getLastAppliedOneSignalTags,
  getLastLoggedInOneSignalUserId,
  initOneSignal,
  isIosNonStandaloneBrowser,
  isOneSignalOriginSupported,
  loginOneSignalUser,
  logoutOneSignalUser,
  requestPhoneNotificationsPermission,
  resetOneSignalTestState,
  resolveAuthenticatedUserId,
  shouldShowEnableNotificationsButton,
  type OneSignalSDKInstance,
} from './oneSignalPush';

test('getConfiguredOneSignalAppId rejects empty/placeholder overrides, falls back to configured App ID by default', () => {
  assert.equal(getConfiguredOneSignalAppId(''), null);
  assert.equal(getConfiguredOneSignalAppId('MY_ONESIGNAL_APP_ID'), null);
  assert.equal(getConfiguredOneSignalAppId(), DEFAULT_ONESIGNAL_APP_ID);
  assert.equal(DEFAULT_ONESIGNAL_APP_ID, 'dfb56285-bec6-455f-b74f-9593ca1fd188');
  assert.equal(
    getConfiguredOneSignalAppId('  12345678-aaaa-bbbb-cccc-1234567890ab  '),
    '12345678-aaaa-bbbb-cccc-1234567890ab'
  );
});

test('buildOneSignalRoleTags attaches city الشوملي alongside role segmentation', () => {
  assert.deepEqual(buildOneSignalRoleTags({ role: 'merchant' }), {
    role: 'merchant',
    city: ONESIGNAL_DEFAULT_CITY,
  });
  assert.deepEqual(buildOneSignalRoleTags({ role: 'courier' }), {
    role: 'courier',
    city: 'الشوملي',
  });
  assert.deepEqual(buildOneSignalRoleTags({ role: 'customer' }), {
    role: 'customer',
    city: 'الشوملي',
  });
});

test('isIosNonStandaloneBrowser detects iOS Safari non-PWA vs standalone and Android/Desktop', () => {
  const iosSafariUa =
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1';
  const androidChromeUa =
    'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/124.0.0.0 Mobile Safari/537.36';

  assert.equal(isIosNonStandaloneBrowser(iosSafariUa, false), true);
  assert.equal(isIosNonStandaloneBrowser(iosSafariUa, true), false);
  assert.equal(isIosNonStandaloneBrowser(androidChromeUa, false), false);
});

test('resolveAuthenticatedUserId maps merchant, courier, and customer accounts accurately', () => {
  const customers = [{ id: 'cust-101', phone: '07801122334' }];

  assert.deepEqual(
    resolveAuthenticatedUserId({
      role: 'merchant',
      authCustomerPhone: '07801122334',
      customers,
      approvedMerchantId: 'm-grill',
      approvedCourierId: 'd-ali',
    }),
    { userId: 'm-grill', userRole: 'merchant' }
  );

  assert.deepEqual(
    resolveAuthenticatedUserId({
      role: 'courier',
      authCustomerPhone: null,
      customers,
      approvedMerchantId: null,
      approvedCourierId: 'd-ali',
    }),
    { userId: 'd-ali', userRole: 'courier' }
  );

  assert.deepEqual(
    resolveAuthenticatedUserId({
      role: 'customer',
      authCustomerPhone: '07801122334',
      customers,
      approvedMerchantId: null,
      approvedCourierId: null,
    }),
    { userId: 'cust-101', userRole: 'customer' }
  );

  assert.deepEqual(
    resolveAuthenticatedUserId({
      role: 'customer',
      authCustomerPhone: '07719988221',
      customers,
      approvedMerchantId: null,
      approvedCourierId: null,
    }),
    { userId: 'customer:07719988221', userRole: 'customer' }
  );

  assert.equal(
    resolveAuthenticatedUserId({
      role: 'customer',
      authCustomerPhone: null,
      customers,
      approvedMerchantId: null,
      approvedCourierId: null,
    }),
    null
  );
});

test('shouldShowEnableNotificationsButton hides button after granted or when unsupported', () => {
  assert.equal(shouldShowEnableNotificationsButton('default'), true);
  assert.equal(shouldShowEnableNotificationsButton('denied'), true);
  assert.equal(shouldShowEnableNotificationsButton('granted'), false);
  assert.equal(shouldShowEnableNotificationsButton('unsupported'), false);
});

test('OneSignal init, login with role+city tags, logout, and permission request invoke SDK methods cleanly', async () => {
  resetOneSignalTestState();

  const calls: { method: string; args?: unknown }[] = [];
  let permissionGranted = false;

  const mockSDK: OneSignalSDKInstance = {
    init: async (options) => {
      calls.push({ method: 'init', args: options });
    },
    login: async (userId) => {
      calls.push({ method: 'login', args: userId });
    },
    logout: async () => {
      calls.push({ method: 'logout' });
    },
    Notifications: {
      get permission() {
        return permissionGranted;
      },
      requestPermission: async () => {
        permissionGranted = true;
        calls.push({ method: 'requestPermission' });
      },
      addEventListener: () => {},
    },
    User: {
      PushSubscription: {
        get optedIn() {
          return permissionGranted;
        },
        optIn: async () => {
          calls.push({ method: 'optIn' });
        },
      },
      addTags: async (tags) => {
        calls.push({ method: 'addTags', args: tags });
      },
    },
  };

  const deferredQueue: ((sdk: OneSignalSDKInstance) => Promise<void> | void)[] = [];
  const prevWindow = (globalThis as Record<string, unknown>).window;
  (globalThis as Record<string, unknown>).window = {
    OneSignalDeferred: deferredQueue,
    OneSignal: mockSDK,
    dispatchEvent: () => true,
    Notification: {
      permission: 'default',
      requestPermission: async () => 'granted',
    },
  };

  try {
    const appId = '11111111-2222-3333-4444-555555555555';
    assert.equal(initOneSignal(appId), true);
    assert.equal(loginOneSignalUser('m-grill', { role: 'merchant' }, appId), true);
    assert.equal(getLastLoggedInOneSignalUserId(), 'm-grill');
    assert.deepEqual(getLastAppliedOneSignalTags(), { role: 'merchant', city: 'الشوملي' });

    for (const task of deferredQueue.splice(0)) {
      await task(mockSDK);
    }

    const initCall = calls.find((c) => c.method === 'init');
    assert.ok(initCall);
    assert.equal((initCall.args as Record<string, unknown>).appId, appId);
    assert.equal(
      (initCall.args as Record<string, unknown>).serviceWorkerPath,
      '/OneSignalSDKWorker.js'
    );
    assert.ok(calls.some((c) => c.method === 'login' && c.args === 'm-grill'));
    assert.ok(
      calls.some(
        (c) =>
          c.method === 'addTags' &&
          (c.args as Record<string, string>).role === 'merchant' &&
          (c.args as Record<string, string>).city === 'الشوملي'
      )
    );

    const nextPerm = await requestPhoneNotificationsPermission('m-grill', appId);
    assert.equal(nextPerm, 'granted');
    assert.ok(calls.some((c) => c.method === 'requestPermission'));
    assert.ok(calls.some((c) => c.method === 'optIn'));

    assert.equal(logoutOneSignalUser(appId), true);
    assert.equal(getLastLoggedInOneSignalUserId(), null);
    for (const task of deferredQueue.splice(0)) {
      await task(mockSDK);
    }
    assert.ok(calls.some((c) => c.method === 'logout'));
  } finally {
    resetOneSignalTestState();
    if (prevWindow === undefined) {
      delete (globalThis as Record<string, unknown>).window;
    } else {
      (globalThis as Record<string, unknown>).window = prevWindow;
    }
  }
});

test('initOneSignal skips duplicate OneSignal.init when index.html already queued initialization', async () => {
  resetOneSignalTestState();

  let initCallCount = 0;
  const mockSDK: OneSignalSDKInstance = {
    init: async () => {
      initCallCount += 1;
    },
    login: async () => {},
    logout: async () => {},
    Notifications: {
      addEventListener: () => {},
    },
    User: {
      addTags: async () => {},
    },
  };

  const deferredQueue: ((sdk: OneSignalSDKInstance) => Promise<void> | void)[] = [];
  const prevWindow = (globalThis as Record<string, unknown>).window;
  (globalThis as Record<string, unknown>).window = {
    OneSignalDeferred: deferredQueue,
    OneSignal: mockSDK,
    __SHOMALI_ONESIGNAL_INIT_QUEUED__: true,
    dispatchEvent: () => true,
  };

  try {
    assert.equal(initOneSignal(), true);
    for (const task of deferredQueue.splice(0)) {
      await task(mockSDK);
    }
    assert.equal(initCallCount, 0);
  } finally {
    resetOneSignalTestState();
    if (prevWindow === undefined) {
      delete (globalThis as Record<string, unknown>).window;
    } else {
      (globalThis as Record<string, unknown>).window = prevWindow;
    }
  }
});

test('isOneSignalOriginSupported restricts default App ID to authorized production origin and skips preview/dev hosts', () => {
  assert.equal(ONESIGNAL_ALLOWED_ORIGIN, 'https://shomali-mall-1.ai.studio');
  assert.equal(
    isOneSignalOriginSupported(DEFAULT_ONESIGNAL_APP_ID, 'https://shomali-mall-1.ai.studio'),
    true
  );
  assert.equal(
    isOneSignalOriginSupported(
      DEFAULT_ONESIGNAL_APP_ID,
      'https://ais-dev-oqqijfyfwrsamdb2prqgoo-63272775105.europe-west3.run.app'
    ),
    false
  );
  assert.equal(
    isOneSignalOriginSupported(DEFAULT_ONESIGNAL_APP_ID, 'http://localhost:3000'),
    false
  );
  assert.equal(
    isOneSignalOriginSupported(DEFAULT_ONESIGNAL_APP_ID, 'https://example.com'),
    false
  );
  assert.equal(
    isOneSignalOriginSupported('11111111-2222-3333-4444-555555555555', 'https://shomalimall.iq'),
    true
  );
  assert.equal(
    isOneSignalOriginSupported(
      '11111111-2222-3333-4444-555555555555',
      'https://ais-dev-preview.run.app'
    ),
    false
  );
});

test('initOneSignal and loginOneSignalUser safely no-op on preview run.app origins without queuing SDK init', () => {
  resetOneSignalTestState();

  const deferredQueue: ((sdk: OneSignalSDKInstance) => Promise<void> | void)[] = [];
  const prevWindow = (globalThis as Record<string, unknown>).window;
  (globalThis as Record<string, unknown>).window = {
    location: {
      origin: 'https://ais-dev-oqqijfyfwrsamdb2prqgoo-63272775105.europe-west3.run.app',
      hostname: 'ais-dev-oqqijfyfwrsamdb2prqgoo-63272775105.europe-west3.run.app',
    },
    OneSignalDeferred: deferredQueue,
    dispatchEvent: () => true,
  };

  try {
    assert.equal(initOneSignal(), false);
    assert.equal(loginOneSignalUser('m-grill', { role: 'merchant' }), false);
    assert.equal(logoutOneSignalUser(), false);
    assert.equal(deferredQueue.length, 0);
  } finally {
    resetOneSignalTestState();
    if (prevWindow === undefined) {
      delete (globalThis as Record<string, unknown>).window;
    } else {
      (globalThis as Record<string, unknown>).window = prevWindow;
    }
  }
});
