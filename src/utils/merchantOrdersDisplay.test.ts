import test from 'node:test';
import assert from 'node:assert/strict';
import type { Order } from '../types/marketplace';
import {
  getMerchantOrderNetProfitDisplay,
  getMerchantOrderStatusMeta,
  stripGpsCoordinatesFromAddress,
} from './merchantOrdersDisplay';

const BASE_ORDER: Order = {
  id: 'ORD-2001',
  customerName: 'فاطمة حسين',
  customerPhone: '07801122334',
  customerAddress: 'حي المعلمين - شارع المدرسة',
  merchantId: 'm-abu-ali',
  merchantName: 'بسطية ابو علي',
  courierId: null,
  items: [
    {
      productId: 'p-1',
      name: 'سلة خضرة عائلية',
      price: 6000,
      quantity: 1,
      image: '/img.jpg',
    },
  ],
  subtotal: 6000,
  deliveryFee: 1250,
  courierShare: 1000,
  appCommission: 250,
  total: 7250,
  paymentMethod: 'cash',
  status: 'pending_courier',
  createdAt: Date.now(),
  dateKey: '2026-05-01',
  settled: false,
};

test('stripGpsCoordinatesFromAddress removes Shomali formatted GPS suffix cleanly', () => {
  const result = stripGpsCoordinatesFromAddress('حي المعلمين · موقعي الحالي (32.2931, 44.8594)');
  assert.equal(result, 'حي المعلمين');
  assert.doesNotMatch(result, /\d{2}\.\d{2,}/);
});

test('stripGpsCoordinatesFromAddress falls back cleanly when address is only GPS coordinates', () => {
  const result = stripGpsCoordinatesFromAddress('موقعي الحالي GPS (33.3152, 44.3661)');
  assert.equal(result, 'قضاء الشوملي');
  assert.doesNotMatch(result, /\d{2}\.\d{2,}/);
  assert.equal(result.includes('GPS'), false);
});

test('stripGpsCoordinatesFromAddress removes parenthesized, labeled, and bare coordinates while keeping street text', () => {
  assert.equal(
    stripGpsCoordinatesFromAddress('حي الحسين - قرب جامع الشوملي الكبير (32.2918, 44.8588)'),
    'حي الحسين - قرب جامع الشوملي الكبير'
  );
  assert.equal(
    stripGpsCoordinatesFromAddress('حي العسكري · GPS: 32.2921, 44.8688'),
    'حي العسكري'
  );
  assert.equal(
    stripGpsCoordinatesFromAddress('السوق الكبير - إحداثيات: 32.2885, 44.8665'),
    'السوق الكبير'
  );
  assert.equal(
    stripGpsCoordinatesFromAddress('طريق الحلة - مدخل الشوملي 32.2944, 44.8562'),
    'طريق الحلة - مدخل الشوملي'
  );
});

test('stripGpsCoordinatesFromAddress preserves clean Arabic textual addresses unchanged', () => {
  assert.equal(
    stripGpsCoordinatesFromAddress('حي المعلمين - شارع المدرسة'),
    'حي المعلمين - شارع المدرسة'
  );
  assert.equal(stripGpsCoordinatesFromAddress(''), 'قضاء الشوملي');
});

test('getMerchantOrderStatusMeta returns accurate Arabic status labels and tones', () => {
  assert.deepEqual(getMerchantOrderStatusMeta(BASE_ORDER), {
    label: 'طلب جديد · بانتظار التأكيد',
    tone: 'warning',
  });

  assert.deepEqual(
    getMerchantOrderStatusMeta({ ...BASE_ORDER, merchantConfirmed: true }),
    {
      label: 'مؤكد · بانتظار المندوب',
      tone: 'active',
    }
  );

  assert.deepEqual(
    getMerchantOrderStatusMeta({ ...BASE_ORDER, status: 'on_the_way' }),
    {
      label: 'في الطريق للزبون',
      tone: 'active',
    }
  );

  assert.deepEqual(
    getMerchantOrderStatusMeta({ ...BASE_ORDER, status: 'delivered' }),
    {
      label: 'تم التسليم',
      tone: 'success',
    }
  );

  assert.deepEqual(
    getMerchantOrderStatusMeta({
      ...BASE_ORDER,
      orderType: 'grocery_list',
      subtotal: 0,
      prescriptionApprovalStatus: 'pending_pricing',
    }),
    {
      label: 'بانتظار تسعير قائمة المسواك',
      tone: 'warning',
    }
  );

  // Cancelled order must NEVER display 'بانتظار موافقة الزبون' even if prescriptionApprovalStatus is stale
  assert.deepEqual(
    getMerchantOrderStatusMeta({
      ...BASE_ORDER,
      status: 'cancelled',
      orderType: 'prescription',
      prescriptionApprovalStatus: 'pending_customer',
    }),
    {
      label: 'ملغي',
      tone: 'danger',
    }
  );

  assert.deepEqual(
    getMerchantOrderStatusMeta({
      ...BASE_ORDER,
      status: 'cancelled',
      orderType: 'prescription',
      prescriptionApprovalStatus: 'pending_pricing',
    }),
    {
      label: 'ملغي',
      tone: 'danger',
    }
  );
});

test('getMerchantOrderNetProfitDisplay computes net profit after billing-plan commission (and 0 for active subscription)', () => {
  const display = getMerchantOrderNetProfitDisplay({
    subtotal: 10000,
    appCommission: 600, // 6% restaurant
    merchantBillingPlan: 'commission',
  });
  assert.equal(display.netProfit, 9400);
  assert.equal(display.appCommission, 600);
  assert.equal(display.netProfitFormatted, '9,400 د.ع');
  assert.equal(display.commissionFormatted, '600 د.ع');

  const subDisplay = getMerchantOrderNetProfitDisplay({
    subtotal: 10000,
    appCommission: 250, // legacy value ignored on subscription plan
    merchantBillingPlan: 'subscription',
  });
  assert.equal(subDisplay.netProfit, 10000);
  assert.equal(subDisplay.appCommission, 0);
  assert.equal(subDisplay.netProfitFormatted, '10,000 د.ع');
  assert.equal(subDisplay.commissionFormatted, '0 د.ع');
});
