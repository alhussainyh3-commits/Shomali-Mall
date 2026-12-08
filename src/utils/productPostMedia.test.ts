import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatGalleryPhotoCountArabic,
  formatImageCounterArabic,
  formatMediaCountArabic,
  getFacebookCollageLayout,
  getProductMediaImages,
  resolveCarouselSlideIndex,
  resolveCarouselTargetAfterDrag,
} from './productPostMedia';

test('getProductMediaImages falls back to primary image and deduplicates repeated URLs', () => {
  assert.deepEqual(getProductMediaImages({ image: '/a.jpg' }), ['/a.jpg']);
  assert.deepEqual(getProductMediaImages({ image: '/a.jpg', images: [] }), ['/a.jpg']);
  assert.deepEqual(
    getProductMediaImages({ image: '/a.jpg', images: ['/b.jpg', '/c.jpg'] }),
    ['/b.jpg', '/c.jpg']
  );
  assert.deepEqual(
    getProductMediaImages({
      image: '/a.jpg',
      images: ['/a.jpg', ' /a.jpg ', '/b.jpg', '', '/b.jpg'],
    }),
    ['/a.jpg', '/b.jpg']
  );
});

test('formatImageCounterArabic renders RTL-safe Arabic progress counters', () => {
  assert.equal(formatImageCounterArabic(1, 2), '1 من 2');
  assert.equal(formatImageCounterArabic(2, 10), '2 من 10');
  assert.equal(formatImageCounterArabic(3, 3), '3 من 3');
});

test('formatGalleryPhotoCountArabic matches exact gallery image counts', () => {
  assert.equal(formatGalleryPhotoCountArabic(1, false), 'صورة واحدة');
  assert.equal(formatGalleryPhotoCountArabic(2, false), '2 صور');
  assert.equal(formatGalleryPhotoCountArabic(3, true), '3 صور + فيديو');
});

test('resolveCarouselSlideIndex handles RTL negative scrollLeft, LTR positive scrollLeft, and clamping', () => {
  assert.equal(resolveCarouselSlideIndex(0, 360, 3), 0);
  assert.equal(resolveCarouselSlideIndex(-360, 360, 3), 1);
  assert.equal(resolveCarouselSlideIndex(-720, 360, 3), 2);
  assert.equal(resolveCarouselSlideIndex(-185, 360, 3), 1);
  assert.equal(resolveCarouselSlideIndex(-1400, 360, 3), 2);
  assert.equal(resolveCarouselSlideIndex(360, 360, 3), 1);
  assert.equal(resolveCarouselSlideIndex(0, 0, 3), 0);
});

test('resolveCarouselTargetAfterDrag resolves RTL and LTR flicks cleanly and respects boundaries', () => {
  // RTL: dragging right (+80px) advances to next slide
  assert.equal(
    resolveCarouselTargetAfterDrag({
      startIndex: 0,
      deltaX: 80,
      currentScrollLeft: -80,
      slideWidth: 360,
      totalSlides: 3,
      isRtl: true,
    }),
    1
  );
  // RTL: dragging left (-80px) retreats to previous slide
  assert.equal(
    resolveCarouselTargetAfterDrag({
      startIndex: 1,
      deltaX: -80,
      currentScrollLeft: -280,
      slideWidth: 360,
      totalSlides: 3,
      isRtl: true,
    }),
    0
  );
  // Sub-threshold jitter stays on start slide
  assert.equal(
    resolveCarouselTargetAfterDrag({
      startIndex: 1,
      deltaX: 15,
      currentScrollLeft: -375,
      slideWidth: 360,
      totalSlides: 3,
      isRtl: true,
    }),
    1
  );
  // Boundary clamping at start and end
  assert.equal(
    resolveCarouselTargetAfterDrag({
      startIndex: 0,
      deltaX: -90,
      currentScrollLeft: 0,
      slideWidth: 360,
      totalSlides: 2,
      isRtl: true,
    }),
    0
  );
  assert.equal(
    resolveCarouselTargetAfterDrag({
      startIndex: 1,
      deltaX: 90,
      currentScrollLeft: -360,
      slideWidth: 360,
      totalSlides: 2,
      isRtl: true,
    }),
    1
  );
});

test('getFacebookCollageLayout resolves single, double, triple, quad, and overflow counts', () => {
  const single = getFacebookCollageLayout(['/1.jpg']);
  assert.equal(single.layout, 'single');
  assert.equal(single.visibleImages.length, 1);
  assert.equal(single.overflowCount, 0);

  const double = getFacebookCollageLayout(['/1.jpg', '/2.jpg']);
  assert.equal(double.layout, 'double');
  assert.equal(double.visibleImages.length, 2);
  assert.equal(double.overflowCount, 0);

  const triple = getFacebookCollageLayout(['/1.jpg', '/2.jpg', '/3.jpg']);
  assert.equal(triple.layout, 'triple');
  assert.equal(triple.visibleImages.length, 3);
  assert.equal(triple.overflowCount, 0);

  const quadExact = getFacebookCollageLayout(['/1.jpg', '/2.jpg', '/3.jpg', '/4.jpg']);
  assert.equal(quadExact.layout, 'quad');
  assert.equal(quadExact.visibleImages.length, 4);
  assert.equal(quadExact.overflowCount, 0);

  const quadOverflow = getFacebookCollageLayout([
    '/1.jpg',
    '/2.jpg',
    '/3.jpg',
    '/4.jpg',
    '/5.jpg',
    '/6.jpg',
  ]);
  assert.equal(quadOverflow.layout, 'quad');
  assert.equal(quadOverflow.visibleImages.length, 4);
  assert.equal(quadOverflow.overflowCount, 2);
  assert.equal(quadOverflow.totalCount, 6);
});

test('formatMediaCountArabic formats Arabic photo and video labels cleanly', () => {
  assert.equal(formatMediaCountArabic(1, false), 'صورة واحدة');
  assert.equal(formatMediaCountArabic(2, false), 'صورتان');
  assert.equal(formatMediaCountArabic(4, false), '4 صور');
  assert.equal(formatMediaCountArabic(4, true), '4 صور · فيديو');
});
