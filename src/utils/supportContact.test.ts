import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SUPPORT_WHATSAPP_NUMBERS,
  buildWhatsAppSupportUrl,
  formatIraqiPhoneToWhatsApp,
  getSupportWhatsAppLineForAudience,
  getSupportWhatsAppLineForRole,
  resolveSupportAudienceForContext,
} from './supportContact';

test('SUPPORT_WHATSAPP_NUMBERS includes both requested support lines with labels', () => {
  assert.deepEqual(
    SUPPORT_WHATSAPP_NUMBERS.map((item) => item.label),
    ['الدعم 1', 'الدعم 2']
  );
  assert.deepEqual(
    SUPPORT_WHATSAPP_NUMBERS.map((item) => item.displayPhone),
    ['07748061798', '07712864979']
  );
  assert.deepEqual(
    SUPPORT_WHATSAPP_NUMBERS.map((item) => item.internationalPhone),
    ['9647748061798', '9647712864979']
  );
});

test('formatIraqiPhoneToWhatsApp normalizes local, Arabic digits, and 964 numbers cleanly', () => {
  assert.equal(formatIraqiPhoneToWhatsApp('07748061798'), '9647748061798');
  assert.equal(formatIraqiPhoneToWhatsApp('07712864979'), '9647712864979');
  assert.equal(formatIraqiPhoneToWhatsApp('٠٧٧٤٨٠٦١٧٩٨'), '9647748061798');
  assert.equal(formatIraqiPhoneToWhatsApp('+964 771 286 4979'), '9647712864979');
});

test('buildWhatsAppSupportUrl creates valid wa.me links with optional encoded message', () => {
  assert.equal(
    buildWhatsAppSupportUrl('07748061798', ''),
    'https://wa.me/9647748061798'
  );
  const url = buildWhatsAppSupportUrl('07712864979', 'مرحباً دعم شوملي مول');
  assert.ok(url.startsWith('https://wa.me/9647712864979?text='));
  assert.ok(url.includes(encodeURIComponent('مرحباً دعم شوملي مول')));
});

test('getSupportWhatsAppLineForRole routes merchants/couriers to Support 1 and customers to Support 2', () => {
  assert.equal(resolveSupportAudienceForContext('merchant'), 'partner');
  assert.equal(resolveSupportAudienceForContext('courier'), 'partner');
  assert.equal(resolveSupportAudienceForContext('customer'), 'customer');
  assert.equal(resolveSupportAudienceForContext('customer', 'merchant'), 'partner');
  assert.equal(resolveSupportAudienceForContext('customer', 'courier'), 'partner');
  assert.equal(resolveSupportAudienceForContext('customer', 'customer'), 'customer');

  const merchantLine = getSupportWhatsAppLineForRole('merchant');
  assert.equal(merchantLine.id, 'support-1');
  assert.equal(merchantLine.displayPhone, '07748061798');
  assert.equal(merchantLine.roleLabel, 'الدعم (التجار والمندوبون)');

  const courierLine = getSupportWhatsAppLineForRole('courier');
  assert.equal(courierLine.id, 'support-1');
  assert.equal(courierLine.displayPhone, '07748061798');

  const customerLine = getSupportWhatsAppLineForRole('customer');
  assert.equal(customerLine.id, 'support-2');
  assert.equal(customerLine.displayPhone, '07712864979');
  assert.equal(customerLine.roleLabel, 'خدمة دعم الزبائن');

  assert.equal(getSupportWhatsAppLineForAudience('partner').id, 'support-1');
  assert.equal(getSupportWhatsAppLineForAudience('customer').id, 'support-2');
});
