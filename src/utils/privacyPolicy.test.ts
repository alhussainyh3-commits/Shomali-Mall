import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PRIVACY_POLICY_CONSENT_LABEL,
  PRIVACY_POLICY_CONTENT,
  PRIVACY_POLICY_LAST_UPDATED,
  PRIVACY_POLICY_LINK_LABEL,
  PRIVACY_POLICY_POINTS,
  PRIVACY_POLICY_TITLE,
  isCourierAllowedToViewCustomerPhone,
} from './privacyPolicy';

test('privacy policy exports exact title, consent labels, and all 7 legacy summary clauses', () => {
  assert.equal(PRIVACY_POLICY_TITLE, 'سياسة الخصوصية - شوملي مول');
  assert.equal(PRIVACY_POLICY_CONSENT_LABEL, 'اوافق على سياسة الخصوصية وشروط التطبيق');
  assert.equal(PRIVACY_POLICY_LINK_LABEL, 'اضغط لقراءة السياسة');
  assert.equal(PRIVACY_POLICY_POINTS.length, 7);
});

test('bilingual privacy policy document defines exact 10 Arabic and 10 English cards with metadata', () => {
  assert.equal(PRIVACY_POLICY_LAST_UPDATED, '24-11-2026');

  const ar = PRIVACY_POLICY_CONTENT.ar;
  const en = PRIVACY_POLICY_CONTENT.en;

  assert.equal(ar.dir, 'rtl');
  assert.equal(en.dir, 'ltr');
  assert.equal(ar.pageTitle, 'سياسة الخصوصية');
  assert.equal(en.pageTitle, 'Privacy Policy');
  assert.equal(ar.heroTitle, 'خصوصيتك أولويتنا');
  assert.equal(ar.lastUpdatedLabel, 'آخر تحديث: 24-11-2026');
  assert.equal(en.lastUpdatedLabel, 'Last Updated: 24-11-2026');
  assert.equal(ar.copyright, '© 2026 شوملي مول - Shomali Mall. جميع الحقوق محفوظة.');

  assert.equal(ar.sections.length, 10);
  assert.equal(en.sections.length, 10);

  assert.equal(ar.sections[0].title, '١. مقدمة');
  assert.equal(ar.sections[1].bullets?.length, 7);
  assert.equal(ar.sections[2].bullets?.length, 7);
  assert.equal(ar.sections[3].bullets?.length, 3);
  assert.equal(ar.sections[4].bullets?.length, 5);
  assert.equal(ar.sections[5].bullets?.length, 3);
  assert.ok(ar.sections[5].closingNote?.includes('إذنك الصريح'));
  assert.equal(ar.sections[7].bullets?.length, 4);
  assert.equal(ar.sections[9].title, '١٠. حذف الحساب وبيانات المستخدم');
  assert.equal(ar.sections[9].tone, 'danger');

  for (let i = 0; i < 10; i++) {
    assert.equal(ar.sections[i].id, i + 1);
    assert.equal(en.sections[i].id, i + 1);
    assert.ok(en.sections[i].title.startsWith(`${i + 1}. `));
    assert.equal(
      ar.sections[i].bullets?.length ?? 0,
      en.sections[i].bullets?.length ?? 0,
      `Section ${i + 1} bullet counts should match between AR and EN`
    );
  }
});

test('isCourierAllowedToViewCustomerPhone hides phone before acceptance and after completion', () => {
  assert.equal(
    isCourierAllowedToViewCustomerPhone({ courierId: null, status: 'pending_courier' }, 'd1'),
    false
  );
  assert.equal(
    isCourierAllowedToViewCustomerPhone({ courierId: 'd2', status: 'on_the_way' }, 'd1'),
    false
  );
  assert.equal(
    isCourierAllowedToViewCustomerPhone({ courierId: 'd1', status: 'at_store' }, 'd1'),
    true
  );
  assert.equal(
    isCourierAllowedToViewCustomerPhone({ courierId: 'd1', status: 'on_the_way' }, 'd1'),
    true
  );
  assert.equal(
    isCourierAllowedToViewCustomerPhone({ courierId: 'd1', status: 'delivered' }, 'd1'),
    false
  );
  assert.equal(
    isCourierAllowedToViewCustomerPhone({ courierId: 'd1', status: 'cancelled' }, 'd1'),
    false
  );
});
