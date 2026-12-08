import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CUSTOMER_LOGIN_HEADER_SUBTITLE,
  CUSTOMER_LOGIN_HEADER_TITLE,
  CUSTOMER_REGISTER_HEADER_SUBTITLE,
  CUSTOMER_REGISTER_HEADER_TITLE,
  formatFullCustomerAddress,
  getCustomerAuthHeaderCopy,
  isValidCustomerPhone,
  validateCustomerLoginForm,
} from './customerAuth';

test('isValidCustomerPhone requires starting with 07 and exact 11 digits', () => {
  assert.equal(isValidCustomerPhone('07812233445'), true);
  assert.equal(isValidCustomerPhone('07709988776'), true);
  assert.equal(isValidCustomerPhone('0781223344'), false);
  assert.equal(isValidCustomerPhone('078122334455'), false);
  assert.equal(isValidCustomerPhone('06812233445'), false);
  assert.equal(isValidCustomerPhone('17812233445'), false);
});

test('validateCustomerLoginForm enforces street, landmark, terms agreement, and valid optional backup phone', () => {
  const validInput = {
    phone: '07812233445',
    name: 'حسين علي الكعبي',
    address: 'حي الحسين',
    streetName: 'الشارع العام - فرع المدرسة',
    landmark: 'يم جامع الحسين، قرب مدرسة الشوملي، بيت ابو سجاد',
    backupPhone: '',
    agreedDeliveryTerms: true,
    agreedPrivacyPolicy: true,
  };

  assert.equal(validateCustomerLoginForm(validInput).ok, true);

  // Invalid primary phone returns "رقم غير صحيح"
  const badPhone = validateCustomerLoginForm({ ...validInput, phone: '0781223' });
  assert.equal(badPhone.ok, false);
  assert.equal(badPhone.error, 'رقم غير صحيح');

  // Missing address / street / landmark blocks login
  assert.equal(validateCustomerLoginForm({ ...validInput, address: '' }).ok, false);
  assert.equal(validateCustomerLoginForm({ ...validInput, streetName: '' }).ok, false);
  assert.equal(validateCustomerLoginForm({ ...validInput, landmark: '' }).ok, false);

  // Backup phone is optional when empty, valid when 11 digits starting with 07, and rejected if malformed
  assert.equal(
    validateCustomerLoginForm({ ...validInput, backupPhone: '07715566778' }).ok,
    true
  );
  assert.equal(
    validateCustomerLoginForm({ ...validInput, backupPhone: '077155' }).ok,
    false
  );

  // Terms and Privacy Policy checkboxes are mandatory
  assert.equal(
    validateCustomerLoginForm({ ...validInput, agreedDeliveryTerms: false }).ok,
    false
  );
  assert.equal(
    validateCustomerLoginForm({ ...validInput, agreedPrivacyPolicy: false }).ok,
    false
  );
});

test('formatFullCustomerAddress combines neighborhood, street, and landmark cleanly', () => {
  assert.equal(
    formatFullCustomerAddress({
      address: 'حي الحسين',
      streetName: 'فرع جامع الحسين',
      landmark: 'قرب مدرسة الشوملي',
    }),
    'حي الحسين · فرع جامع الحسين · علامة مميزة: قرب مدرسة الشوملي'
  );
});

test('getCustomerAuthHeaderCopy switches title and subtitle dynamically by authMode', () => {
  assert.deepEqual(getCustomerAuthHeaderCopy('login'), {
    title: CUSTOMER_LOGIN_HEADER_TITLE,
    subtitle: CUSTOMER_LOGIN_HEADER_SUBTITLE,
  });
  assert.deepEqual(getCustomerAuthHeaderCopy('register'), {
    title: CUSTOMER_REGISTER_HEADER_TITLE,
    subtitle: CUSTOMER_REGISTER_HEADER_SUBTITLE,
  });
});
