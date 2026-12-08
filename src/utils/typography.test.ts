import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateFluidPx, SHOMALI_TYPE_SCALE } from './typography';

const VIEWPORTS = [360, 390, 430, 768, 1024, 1440];

test('subtext and body meet minimum Arabic mobile readability floor (>= 12px)', () => {
  for (const vw of VIEWPORTS) {
    assert.ok(
      evaluateFluidPx(SHOMALI_TYPE_SCALE.subtext, vw) >= 12,
      `subtext at ${vw}px must be >= 12px`
    );
    assert.ok(
      evaluateFluidPx(SHOMALI_TYPE_SCALE.body, vw) >= 13,
      `body at ${vw}px must be >= 13px`
    );
    assert.ok(
      evaluateFluidPx(SHOMALI_TYPE_SCALE.badge, vw) >= 12,
      `badge at ${vw}px must be >= 12px`
    );
  }
});

test('typographic hierarchy is preserved across every viewport size', () => {
  for (const vw of VIEWPORTS) {
    const pageTitle = evaluateFluidPx(SHOMALI_TYPE_SCALE.pageTitle, vw);
    const sectionTitle = evaluateFluidPx(SHOMALI_TYPE_SCALE.sectionTitle, vw);
    const price = evaluateFluidPx(SHOMALI_TYPE_SCALE.price, vw);
    const cardTitle = evaluateFluidPx(SHOMALI_TYPE_SCALE.cardTitle, vw);
    const body = evaluateFluidPx(SHOMALI_TYPE_SCALE.body, vw);
    const subtext = evaluateFluidPx(SHOMALI_TYPE_SCALE.subtext, vw);

    assert.ok(pageTitle > sectionTitle, `pageTitle > sectionTitle at ${vw}px`);
    assert.ok(sectionTitle > cardTitle, `sectionTitle > cardTitle at ${vw}px`);
    assert.ok(price > cardTitle, `price > cardTitle at ${vw}px`);
    assert.ok(cardTitle > body, `cardTitle > body at ${vw}px`);
    assert.ok(body > subtext, `body > subtext at ${vw}px`);
  }
});

test('fluid typography scales monotonically from small phones to desktop', () => {
  for (const token of Object.values(SHOMALI_TYPE_SCALE)) {
    const mobile360 = evaluateFluidPx(token, 360);
    const tablet768 = evaluateFluidPx(token, 768);
    const desktop1440 = evaluateFluidPx(token, 1440);

    assert.ok(tablet768 >= mobile360, `${token.name}: tablet >= mobile`);
    assert.ok(desktop1440 >= tablet768, `${token.name}: desktop >= tablet`);
    assert.ok(desktop1440 > mobile360, `${token.name}: desktop > mobile`);
  }
});
