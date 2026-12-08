import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeFloatingCloseVisibility,
  computeFloatingCloseFromTouchSwipe,
} from './floatingCloseVisibility';

test('keeps floating close button visible at or near the top', () => {
  assert.equal(
    computeFloatingCloseVisibility({
      currentVisible: false,
      prevScrollTop: 40,
      nextScrollTop: 0,
    }),
    true
  );
  assert.equal(
    computeFloatingCloseVisibility({
      currentVisible: false,
      prevScrollTop: 20,
      nextScrollTop: 10,
    }),
    true
  );
});

test('hides floating close button when swiping up (scrolling down into content)', () => {
  assert.equal(
    computeFloatingCloseVisibility({
      currentVisible: true,
      prevScrollTop: 10,
      nextScrollTop: 48,
    }),
    false
  );
});

test('shows floating close button when swiping down (scrolling up toward top)', () => {
  assert.equal(
    computeFloatingCloseVisibility({
      currentVisible: false,
      prevScrollTop: 180,
      nextScrollTop: 140,
    }),
    true
  );
});

test('ignores minor scroll jitter below threshold', () => {
  assert.equal(
    computeFloatingCloseVisibility({
      currentVisible: false,
      prevScrollTop: 120,
      nextScrollTop: 117,
    }),
    false
  );
  assert.equal(
    computeFloatingCloseVisibility({
      currentVisible: true,
      prevScrollTop: 120,
      nextScrollTop: 123,
    }),
    true
  );
});

test('touch swipe up hides floating close button and swipe down reveals it', () => {
  assert.equal(computeFloatingCloseFromTouchSwipe(true, -24), false);
  assert.equal(computeFloatingCloseFromTouchSwipe(false, 24), true);
  assert.equal(computeFloatingCloseFromTouchSwipe(true, -5), true);
  assert.equal(computeFloatingCloseFromTouchSwipe(false, 5), false);
});
