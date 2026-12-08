import test from 'node:test';
import assert from 'node:assert/strict';
import type { Order } from '../types/marketplace';
import { getTodayDateKey } from './marketplace';
import {
  COURIER_PENDING_REVIEW_MESSAGE,
  COURIER_VEHICLE_OPTIONS,
  computeCourierEarningsSummary,
  countCompletedCourierDocuments,
  filterCourierAvailableOrders,
  getCourierAuthHeaderSubtitle,
  getCourierStatus,
  isValidCapturedImage,
  isValidCourierPhone,
  validateCourierLoginForm,
} from './courierAuth';

const SAMPLE_DATA_IMAGE =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

test('COURIER_VEHICLE_OPTIONS exposes exact required vehicle options', () => {
  assert.deepEqual([...COURIER_VEHICLE_OPTIONS], [
    'دراجة نارية',
    'ستوتة',
    'سيارة',
    'دراجة هوائية',
  ]);
});

test('getCourierAuthHeaderSubtitle switches subtitle dynamically between login and register', () => {
  assert.equal(
    getCourierAuthHeaderSubtitle('login'),
    'أهلاً بعودتك! سجل دخولك للوصول إلى طلبات التوصيل'
  );
  assert.equal(
    getCourierAuthHeaderSubtitle('register'),
    'أدخل رقم هاتفك وعنوان السكن والمستمسكات الرسمية وأرسل طلب التسجيل لمراجعة الإدارة'
  );
});

test('isValidCourierPhone enforces starting with 07 and exact 11 digits', () => {
  assert.equal(isValidCourierPhone('07804521900'), true);
  assert.equal(isValidCourierPhone('0771-334-5566'), true);
  assert.equal(isValidCourierPhone('07012345678'), true);
  assert.equal(isValidCourierPhone('0780452190'), false);
  assert.equal(isValidCourierPhone('078045219001'), false);
  assert.equal(isValidCourierPhone('06804521900'), false);
  assert.equal(isValidCourierPhone('17804521900'), false);
});

test('isValidCapturedImage validates data/blob/http image sources', () => {
  assert.equal(isValidCapturedImage(SAMPLE_DATA_IMAGE), true);
  assert.equal(isValidCapturedImage(''), false);
  assert.equal(isValidCapturedImage('   '), false);
  assert.equal(isValidCapturedImage('invalid-text'), false);
});

test('countCompletedCourierDocuments tracks 0 to 4 completed KYC images accurately', () => {
  assert.deepEqual(
    countCompletedCourierDocuments({
      nationalIdFrontImage: '',
      nationalIdBackImage: '',
      residenceCardImage: '',
      residenceCardBackImage: '',
    }),
    { completed: 0, total: 4, isComplete: false }
  );
  assert.deepEqual(
    countCompletedCourierDocuments({
      nationalIdFrontImage: SAMPLE_DATA_IMAGE,
      nationalIdBackImage: SAMPLE_DATA_IMAGE,
      residenceCardImage: 'invalid',
      residenceCardBackImage: '',
    }),
    { completed: 2, total: 4, isComplete: false }
  );
  assert.deepEqual(
    countCompletedCourierDocuments({
      nationalIdFrontImage: SAMPLE_DATA_IMAGE,
      nationalIdBackImage: SAMPLE_DATA_IMAGE,
      residenceCardImage: SAMPLE_DATA_IMAGE,
      residenceCardBackImage: SAMPLE_DATA_IMAGE,
    }),
    { completed: 4, total: 4, isComplete: true }
  );
});

test('validateCourierLoginForm enforces plateNumber only for سيارة and allows empty for other vehicles', () => {
  const validPayload = {
    phone: '07814455661',
    name: 'علي كريم الجبوري',
    vehicleInfo: 'سيارة',
    plateNumber: 'بابل 12345',
    residenceAddress: 'الشوملي - حي الحسين - قرب الجامع الكبير',
    nationalIdFrontImage: SAMPLE_DATA_IMAGE,
    nationalIdBackImage: SAMPLE_DATA_IMAGE,
    residenceCardImage: SAMPLE_DATA_IMAGE,
    residenceCardBackImage: SAMPLE_DATA_IMAGE,
    agreedPrivacyPolicy: true,
  };

  assert.equal(validateCourierLoginForm(validPayload).ok, true);
  assert.equal(validateCourierLoginForm({ ...validPayload, plateNumber: '' }).ok, false);
  assert.equal(
    validateCourierLoginForm({ ...validPayload, vehicleInfo: 'دراجة نارية', plateNumber: '' }).ok,
    true
  );
  assert.equal(
    validateCourierLoginForm({ ...validPayload, vehicleInfo: 'ستوتة', plateNumber: '' }).ok,
    true
  );
  assert.equal(
    validateCourierLoginForm({ ...validPayload, vehicleInfo: 'دراجة هوائية', plateNumber: '' }).ok,
    true
  );
  assert.equal(validateCourierLoginForm({ ...validPayload, phone: '078144' }).ok, false);
  assert.equal(validateCourierLoginForm({ ...validPayload, name: '' }).ok, false);
  assert.equal(validateCourierLoginForm({ ...validPayload, vehicleInfo: 'طائرة' }).ok, false);
  assert.equal(validateCourierLoginForm({ ...validPayload, residenceAddress: '' }).ok, false);
  assert.equal(validateCourierLoginForm({ ...validPayload, nationalIdFrontImage: '' }).ok, false);
  assert.equal(validateCourierLoginForm({ ...validPayload, nationalIdBackImage: '' }).ok, false);
  assert.equal(validateCourierLoginForm({ ...validPayload, residenceCardImage: '' }).ok, false);
  assert.equal(validateCourierLoginForm({ ...validPayload, residenceCardBackImage: '' }).ok, false);
  assert.equal(validateCourierLoginForm({ ...validPayload, agreedPrivacyPolicy: false }).ok, false);
});

test('filterCourierAvailableOrders blocks incoming orders when courier is unavailable or blocked', () => {
  const nowMs = new Date(2026, 10, 15, 12, 0, 0).getTime();
  const orders: Order[] = [
    {
      id: 'ORD-1',
      customerName: 'زبون',
      customerPhone: '07801112233',
      customerAddress: 'مركز الشوملي',
      merchantId: 'm-1',
      merchantName: 'متجر',
      courierId: null,
      items: [],
      subtotal: 5000,
      deliveryFee: 1250,
      courierShare: 1000,
      appCommission: 250,
      total: 6250,
      paymentMethod: 'cash',
      status: 'pending_courier',
      createdAt: nowMs,
      dateKey: getTodayDateKey(nowMs),
    },
    {
      id: 'ORD-2',
      customerName: 'زبون',
      customerPhone: '07801112233',
      customerAddress: 'حي الحسين',
      merchantId: 'm-1',
      merchantName: 'متجر',
      courierId: 'd-1',
      items: [],
      subtotal: 5000,
      deliveryFee: 1250,
      courierShare: 1000,
      appCommission: 250,
      total: 6250,
      paymentMethod: 'cash',
      status: 'on_the_way',
      createdAt: nowMs,
      dateKey: getTodayDateKey(nowMs),
    },
  ];

  assert.equal(
    filterCourierAvailableOrders(orders, { isAvailable: false, isBlocked: false }).length,
    0
  );
  assert.equal(
    filterCourierAvailableOrders(orders, { isAvailable: true, isBlocked: true }).length,
    0
  );
  assert.equal(
    filterCourierAvailableOrders(orders, { isAvailable: true, isBlocked: false, status: 'pending' })
      .length,
    0
  );
  assert.deepEqual(
    filterCourierAvailableOrders(orders, { isAvailable: true, isBlocked: false }).map((o) => o.id),
    ['ORD-1']
  );
  const selfOrder: Order = {
    ...orders[0],
    id: 'ORD-SELF',
    buyerCourierId: 'd-ali',
  };
  assert.deepEqual(
    filterCourierAvailableOrders([selfOrder, ...orders], {
      id: 'd-ali',
      isAvailable: true,
      isBlocked: false,
    }).map((o) => o.id),
    ['ORD-1']
  );
});

test('getCourierStatus and COURIER_PENDING_REVIEW_MESSAGE reflect admin approval workflow', () => {
  assert.ok(COURIER_PENDING_REVIEW_MESSAGE.includes('سيتم التواصل معك خلال 24 ساعة'));
  assert.equal(getCourierStatus({ isBlocked: false }), 'approved');
  assert.equal(getCourierStatus({ isBlocked: true }), 'blocked');
  assert.equal(getCourierStatus({ status: 'pending', isBlocked: false }), 'pending');
  assert.equal(getCourierStatus({ status: 'approved', isBlocked: false }), 'approved');
  assert.equal(getCourierStatus({ status: 'blocked', isBlocked: false }), 'blocked');
});

test('computeCourierEarningsSummary calculates today and weekly delivered earnings cleanly', () => {
  const nowMs = new Date(2026, 10, 15, 12, 0, 0).getTime();
  const todayKey = getTodayDateKey(nowMs);
  const twoDaysAgoKey = getTodayDateKey(nowMs - 2 * 86400000);
  const tenDaysAgoKey = getTodayDateKey(nowMs - 10 * 86400000);

  const sampleOrders: Order[] = [
    {
      id: 'ORD-TODAY',
      customerName: 'أ',
      customerPhone: '07801112233',
      customerAddress: 'الشوملي',
      merchantId: 'm-1',
      merchantName: 'متجر',
      courierId: 'd-ali',
      items: [],
      subtotal: 10000,
      deliveryFee: 1250,
      courierShare: 1000,
      appCommission: 250,
      total: 11250,
      paymentMethod: 'cash',
      status: 'delivered',
      createdAt: nowMs,
      dateKey: todayKey,
    },
    {
      id: 'ORD-WEEK',
      customerName: 'ب',
      customerPhone: '07801112233',
      customerAddress: 'الشوملي',
      merchantId: 'm-1',
      merchantName: 'متجر',
      courierId: 'd-ali',
      items: [],
      subtotal: 10000,
      deliveryFee: 1250,
      courierShare: 1500,
      appCommission: 250,
      total: 11500,
      paymentMethod: 'cash',
      status: 'delivered',
      createdAt: nowMs - 2 * 86400000,
      dateKey: twoDaysAgoKey,
    },
    {
      id: 'ORD-OLD',
      customerName: 'ج',
      customerPhone: '07801112233',
      customerAddress: 'الشوملي',
      merchantId: 'm-1',
      merchantName: 'متجر',
      courierId: 'd-ali',
      items: [],
      subtotal: 10000,
      deliveryFee: 1250,
      courierShare: 2000,
      appCommission: 250,
      total: 12000,
      paymentMethod: 'cash',
      status: 'delivered',
      createdAt: nowMs - 10 * 86400000,
      dateKey: tenDaysAgoKey,
    },
  ];

  assert.deepEqual(computeCourierEarningsSummary(sampleOrders, null, nowMs), {
    todayEarnings: 0,
    weekEarnings: 0,
  });
  assert.deepEqual(computeCourierEarningsSummary(sampleOrders, 'd-ali', nowMs), {
    todayEarnings: 1000,
    weekEarnings: 2500,
  });
});
