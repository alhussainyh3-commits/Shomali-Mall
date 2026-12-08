import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDefaultStoreLogoDataUrl,
  getMerchantAuthHeaderCopy,
  inferCategoryFromStoreType,
  isDuplicateStoreName,
  isValidMerchantPhone,
  MERCHANT_COMMISSION_LINK_LABEL,
  MERCHANT_COMMISSION_MODAL_BODY,
  MERCHANT_COMMISSION_MODAL_TITLE,
  MERCHANT_COMMISSION_TERMS_LABEL,
  MERCHANT_PENDING_REVIEW_MESSAGE,
  MERCHANT_STORE_TYPE_OPTIONS,
  normalizeStoreNameForMatch,
  validateMerchantRegistrationForm,
} from './merchantAuth';
import type { Merchant } from '../types/marketplace';

const SAMPLE_MERCHANTS: Array<Pick<Merchant, 'id' | 'phone' | 'storeName'>> = [
  { id: 'm1', phone: '07812340011', storeName: 'بسطية ابو علي' },
  { id: 'm2', phone: '07806612233', storeName: 'سوبر ماركت الفرات' },
];

const validBaseInput = {
  phone: '07819998877',
  storeName: 'مخبز البركة',
  ownerName: 'كريم جاسم',
  storeType: 'مخبز',
  category: 'supermarket' as const,
  address: 'حي الحسين - الشارع العام',
  bio: 'صمون وخبز حار يومياً، توصيل سريع داخل الشوملي',
  openTime: '07:00',
  closeTime: '22:00',
  agreedCommissionTerms: true,
  agreedSettlementTerms: true,
  agreedPrivacyPolicy: true,
  existingMerchants: SAMPLE_MERCHANTS,
};

test('isValidMerchantPhone enforces Iraqi 07 prefix and exact 11 digits', () => {
  assert.equal(isValidMerchantPhone('07819998877'), true);
  assert.equal(isValidMerchantPhone('٠٧٨١٩٩٩٨٨٧٧'), true);
  assert.equal(isValidMerchantPhone('06819998877'), false);
  assert.equal(isValidMerchantPhone('0781999887'), false);
  assert.equal(isValidMerchantPhone('078199988771'), false);
});

test('MERCHANT_STORE_TYPE_OPTIONS contains all 12 required store types including homemade and library', () => {
  assert.deepEqual(MERCHANT_STORE_TYPE_OPTIONS, [
    'خضرة',
    'سوبر ماركت',
    'لحوم',
    'مخبز',
    'حلويات',
    'مكتبة',
    'مطعم',
    'منزلي',
    'ملابس',
    'الإلكترونيات',
    'صيدلية',
    'غير ذلك',
  ]);
});

test('isDuplicateStoreName blocks duplicate names from other phones and allows own store name', () => {
  assert.equal(normalizeStoreNameForMatch('  سوبر   ماركت الفرات '), 'سوبر ماركت الفرات');
  assert.equal(
    isDuplicateStoreName('  سوبر ماركت   الفرات ', SAMPLE_MERCHANTS, '07819998877'),
    true
  );
  assert.equal(
    isDuplicateStoreName('سوبر ماركت الفرات', SAMPLE_MERCHANTS, '07806612233'),
    false
  );
  assert.equal(
    isDuplicateStoreName('مخبز البركة', SAMPLE_MERCHANTS, '07819998877'),
    false
  );
});

test('buildDefaultStoreLogoDataUrl generates SVG data URI containing the store name', () => {
  const dataUrl = buildDefaultStoreLogoDataUrl('مخبز البركة');
  assert.ok(dataUrl.startsWith('data:image/svg+xml;charset=utf-8,'));
  const decoded = decodeURIComponent(dataUrl);
  assert.ok(decoded.includes('مخبز البركة'));
  assert.ok(decoded.includes('شوملي مول'));
});

test('validateMerchantRegistrationForm requires valid phone, unique name, type, bio, hours, and both checkboxes', () => {
  assert.equal(validateMerchantRegistrationForm(validBaseInput).ok, true);

  assert.equal(
    validateMerchantRegistrationForm({ ...validBaseInput, phone: '0781' }).ok,
    false
  );
  const dupCheck = validateMerchantRegistrationForm({
    ...validBaseInput,
    storeName: 'بسطية ابو علي',
  });
  assert.equal(dupCheck.ok, false);
  assert.ok(dupCheck.error?.includes('مكرر') || dupCheck.error?.includes('مسبقاً'));

  assert.equal(
    validateMerchantRegistrationForm({ ...validBaseInput, storeType: '' }).ok,
    false
  );
  assert.equal(
    validateMerchantRegistrationForm({ ...validBaseInput, bio: '   ' }).ok,
    false
  );
  assert.equal(
    validateMerchantRegistrationForm({ ...validBaseInput, openTime: '' }).ok,
    false
  );
  assert.equal(
    validateMerchantRegistrationForm({ ...validBaseInput, agreedCommissionTerms: false }).ok,
    false
  );
  assert.equal(
    validateMerchantRegistrationForm({ ...validBaseInput, agreedSettlementTerms: false }).ok,
    false
  );
  assert.equal(
    validateMerchantRegistrationForm({ ...validBaseInput, agreedPrivacyPolicy: false }).ok,
    false
  );
  assert.equal(MERCHANT_COMMISSION_TERMS_LABEL, 'اوافق على عمولة التطبيق واجور التوصيل');
  assert.equal(MERCHANT_COMMISSION_LINK_LABEL, 'اضغط لقراءة العمولة');
  assert.equal(MERCHANT_COMMISSION_MODAL_TITLE, 'عمولة التطبيق واجور التوصيل');
  assert.equal(MERCHANT_COMMISSION_TERMS_LABEL.includes('10%'), false);
  assert.equal(MERCHANT_COMMISSION_TERMS_LABEL.includes('25,000'), false);
  assert.ok(MERCHANT_COMMISSION_MODAL_BODY.includes('20,000 د.ع أو عمولة 2%'));
  assert.ok(MERCHANT_COMMISSION_MODAL_BODY.includes('25,000 د.ع أو عمولة 4%'));
  assert.ok(MERCHANT_COMMISSION_MODAL_BODY.includes('30,000 د.ع أو عمولة 6%'));
  assert.equal(MERCHANT_COMMISSION_MODAL_BODY.includes('35,000'), false);
  assert.ok(MERCHANT_COMMISSION_MODAL_BODY.includes('1,000 د.ع'));
  assert.ok(MERCHANT_COMMISSION_MODAL_BODY.includes('5,000 د.ع'));
  assert.equal(MERCHANT_COMMISSION_MODAL_BODY.includes('1,250'), false);
  assert.equal(
    MERCHANT_PENDING_REVIEW_MESSAGE,
    'تم استلام طلبك، حسابك قيد المراجعة، راح نتصل بيك خلال 24 ساعة'
  );
});

test('inferCategoryFromStoreType maps pharmacy, supermarket, and produce store types accurately', () => {
  assert.equal(inferCategoryFromStoreType('صيدلية'), 'pharmacy');
  assert.equal(inferCategoryFromStoreType('سوبر ماركت'), 'supermarket');
  assert.equal(inferCategoryFromStoreType('خضرة'), 'produce');
  assert.equal(inferCategoryFromStoreType('مطعم'), 'restaurants');
  assert.equal(inferCategoryFromStoreType('منزلي'), 'homemade');
  assert.equal(inferCategoryFromStoreType('حلويات'), 'sweets');
  assert.equal(inferCategoryFromStoreType('ملابس'), 'clothing');
  assert.equal(inferCategoryFromStoreType('الإلكترونيات'), 'mobiles');
  assert.equal(inferCategoryFromStoreType('موبايلات'), 'mobiles');
  assert.equal(inferCategoryFromStoreType('الموبايلات'), 'mobiles');
  assert.equal(inferCategoryFromStoreType('غير ذلك'), null);
});

test('getMerchantAuthHeaderCopy switches title and subtitle dynamically by authMode', () => {
  assert.deepEqual(getMerchantAuthHeaderCopy('login'), {
    title: 'تسجيل دخول التاجر',
    subtitle: 'أهلاً بعودتك! سجل دخولك لإدارة متجرك وطلباتك',
  });
  assert.deepEqual(getMerchantAuthHeaderCopy('register'), {
    title: 'انضم كتاجر في شوملي مول',
    subtitle: 'أدخل بيانات متجرك وأرسل طلب التسجيل للمراجعة',
  });
});

