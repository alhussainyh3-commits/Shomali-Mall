import test from 'node:test';
import assert from 'node:assert/strict';
import {
  TERMS_AND_CONDITIONS_CONTENT,
  TERMS_AND_CONDITIONS_TITLE,
  TERMS_LAST_UPDATED,
} from './termsAndConditions';

test('bilingual terms and conditions defines exact 10 Arabic and 10 English cards with metadata', () => {
  assert.equal(TERMS_AND_CONDITIONS_TITLE, 'الشروط والأحكام - شوملي مول');
  assert.equal(TERMS_LAST_UPDATED, '24-11-2026');

  const ar = TERMS_AND_CONDITIONS_CONTENT.ar;
  const en = TERMS_AND_CONDITIONS_CONTENT.en;

  assert.equal(ar.dir, 'rtl');
  assert.equal(en.dir, 'ltr');
  assert.equal(ar.pageTitle, 'الشروط والأحكام');
  assert.equal(en.pageTitle, 'Terms & Conditions');
  assert.equal(ar.heroTitle, 'شروط استخدام شوملي مول');
  assert.equal(
    ar.heroSubtitle,
    'باستخدامك للتطبيق، فإنك توافق على القواعد والمسؤوليات التالية.'
  );
  assert.equal(ar.lastUpdatedLabel, 'آخر تحديث: 24-11-2026');
  assert.equal(en.lastUpdatedLabel, 'Last Updated: 24-11-2026');
  assert.equal(ar.copyright, '© 2026 شوملي مول - Shomali Mall. جميع الحقوق محفوظة.');
  assert.equal(en.copyright, '© 2026 Shomali Mall. All rights reserved.');

  assert.equal(ar.sections.length, 10);
  assert.equal(en.sections.length, 10);

  assert.equal(ar.sections[0].title, '١. مقدمة');
  assert.equal(ar.sections[1].title, '٢. تسجيل الحساب');
  assert.equal(ar.sections[2].title, '٣. استخدام التطبيق');
  assert.equal(ar.sections[2].bullets?.length, 4);
  assert.equal(ar.sections[3].title, '٤. الطلبات والتوصيل');
  assert.equal(ar.sections[4].title, '٥. الأسعار والمدفوعات');
  assert.equal(ar.sections[5].title, '٦. الإلغاء والاسترداد');
  assert.equal(ar.sections[6].title, '٧. مسؤوليات المستخدم');
  assert.equal(ar.sections[6].bullets?.length, 3);
  assert.equal(ar.sections[7].title, '٨. مسؤوليات التطبيق');
  assert.equal(ar.sections[8].title, '٩. تعليق الحساب');
  assert.equal(ar.sections[8].tone, 'warning');
  assert.equal(ar.sections[9].title, '١٠. تحديثات الشروط');
  assert.ok(ar.sections[9].closingNote?.includes('الشروط المعدّلة'));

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
