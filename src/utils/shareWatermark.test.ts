import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_WATERMARK_APP_NAME,
  DEFAULT_WATERMARK_CTA_TEXT,
  buildWatermarkCacheKey,
  clampWatermarkCanvasDimensions,
  computeContainDrawRect,
  computeReelPlaybackProgressPercent,
  computeWatermarkLayout,
  isReelVideoWatermarkRecordingSupported,
  normalizeWatermarkOptions,
  prepareWatermarkedReelShareMedia,
  resolveSupportedReelRecorderMime,
  resolveWatermarkVideoCanvasDimensions,
  truncateWatermarkLabel,
  type ReelWatermarkProgress,
} from './shareWatermark';

test('normalizeWatermarkOptions applies Shomali Mall defaults and store name', () => {
  const productOpts = normalizeWatermarkOptions({
    kind: 'product',
    storeName: '  مندي صنعاء الشوملي  ',
  });
  assert.equal(productOpts.appName, DEFAULT_WATERMARK_APP_NAME);
  assert.equal(productOpts.ctaText, DEFAULT_WATERMARK_CTA_TEXT);
  assert.equal(productOpts.storeName, 'مندي صنعاء الشوملي');
  assert.equal(productOpts.showPlayIcon, false);

  const reelOpts = normalizeWatermarkOptions({
    kind: 'reel',
    storeName: '',
  });
  assert.equal(reelOpts.storeName, DEFAULT_WATERMARK_APP_NAME);
  assert.equal(reelOpts.showPlayIcon, true);
});

test('buildWatermarkCacheKey isolates cache entries across stores and product vs reel modes', () => {
  const sharedImage = 'https://cdn.example.com/shared-dish.jpg';
  const storeA = buildWatermarkCacheKey(sharedImage, {
    kind: 'product',
    storeName: 'مندي صنعاء الشوملي',
  });
  const storeB = buildWatermarkCacheKey(sharedImage, {
    kind: 'product',
    storeName: 'مطعم السراي',
  });
  const reelA = buildWatermarkCacheKey(sharedImage, {
    kind: 'reel',
    storeName: 'مندي صنعاء الشوملي',
    showPlayIcon: true,
  });

  assert.notEqual(storeA, storeB);
  assert.notEqual(storeA, reelA);
});

test('clampWatermarkCanvasDimensions scales oversized media while preserving aspect ratio', () => {
  const landscape = clampWatermarkCanvasDimensions(2400, 1800, 1080);
  assert.equal(landscape.width, 1080);
  assert.equal(landscape.height, 810);

  const portrait = clampWatermarkCanvasDimensions(1080, 1920, 1080);
  assert.equal(portrait.width, 608);
  assert.equal(portrait.height, 1080);

  const compact = clampWatermarkCanvasDimensions(640, 480, 1080);
  assert.equal(compact.width, 640);
  assert.equal(compact.height, 480);
});

test('computeWatermarkLayout anchors badge inside bottom-right bounds across landscape, square, and 9:16 portrait canvases', () => {
  const cases: Array<{ w: number; h: number; kind: 'product' | 'reel' }> = [
    { w: 1080, h: 810, kind: 'product' },
    { w: 800, h: 800, kind: 'product' },
    { w: 608, h: 1080, kind: 'reel' },
    { w: 320, h: 240, kind: 'product' },
  ];

  for (const c of cases) {
    const layout = computeWatermarkLayout(c.w, c.h, {
      kind: c.kind,
      storeName: 'مندي صنعاء الشوملي',
    });

    // Badge sits cleanly within canvas bounds with padding
    assert.ok(layout.cardX >= layout.padding);
    assert.ok(layout.cardY >= layout.padding);
    assert.ok(layout.cardX + layout.cardWidth <= c.w - layout.padding + 1);
    assert.ok(layout.cardY + layout.cardHeight <= c.h - layout.padding + 1);

    // Logo sits inside the right edge of the badge, text sits to the left of the logo (RTL)
    assert.ok(layout.logoX > layout.cardX);
    assert.ok(layout.logoX + layout.logoSize <= layout.cardX + layout.cardWidth);
    assert.ok(layout.textRightX < layout.logoX);
    assert.ok(layout.textMaxWidth >= 60);

    // Vertical typography ordering: appName -> storeName -> CTA
    assert.ok(layout.appNameY < layout.storeNameY);
    assert.ok(layout.storeNameY < layout.ctaY);

    // Play icon only enabled for reels by default
    assert.equal(layout.showPlayIcon, c.kind === 'reel');
  }
});

test('truncateWatermarkLabel cleanly trims overly long store names without overflow', () => {
  const longName = 'متجر الشوملي الكبير للمأكولات الشعبية والمشويات والحلويات الشرقية';
  const truncated = truncateWatermarkLabel(longName, 26);
  assert.ok(truncated.length <= 26);
  assert.ok(truncated.endsWith('…'));
});

test('resolveSupportedReelRecorderMime prefers MP4 first, falls back to WebM, and respects preferAudio flag', () => {
  const mp4WithAudio = resolveSupportedReelRecorderMime((mime) => mime.startsWith('video/mp4'), {
    preferAudio: true,
  });
  assert.equal(mp4WithAudio?.fileExtension, 'mp4');
  assert.equal(mp4WithAudio?.fileName, 'reel.mp4');
  assert.equal(mp4WithAudio?.normalizedType, 'video/mp4');
  assert.equal(mp4WithAudio?.supportsAudio, true);

  const mp4VideoOnly = resolveSupportedReelRecorderMime((mime) => mime.startsWith('video/mp4'), {
    preferAudio: false,
  });
  assert.equal(mp4VideoOnly?.mimeType, 'video/mp4;codecs=avc1');
  assert.equal(mp4VideoOnly?.supportsAudio, false);

  const webm = resolveSupportedReelRecorderMime((mime) => mime === 'video/webm;codecs=vp9,opus');
  assert.equal(webm?.fileExtension, 'webm');
  assert.equal(webm?.fileName, 'reel.webm');
  assert.equal(webm?.normalizedType, 'video/webm');

  const none = resolveSupportedReelRecorderMime(() => false);
  assert.equal(none, null);
});

test('isReelVideoWatermarkRecordingSupported requires both captureStream and a supported recorder codec', () => {
  assert.equal(
    isReelVideoWatermarkRecordingSupported({
      hasCanvasCaptureStream: true,
      isTypeSupported: (mime) => mime === 'video/webm;codecs=vp8,opus',
    }),
    true
  );
  assert.equal(
    isReelVideoWatermarkRecordingSupported({
      hasCanvasCaptureStream: false,
      isTypeSupported: () => true,
    }),
    false
  );
  assert.equal(
    isReelVideoWatermarkRecordingSupported({
      hasCanvasCaptureStream: true,
      isTypeSupported: () => false,
    }),
    false
  );
});

test('prepareWatermarkedReelShareMedia records watermarked video with progress and caches output', async () => {
  const progressEvents: ReelWatermarkProgress[] = [];
  const rawBlob = new Blob([new Uint8Array([1, 2, 3, 4])], { type: 'video/mp4' });
  const recordedFile = new File([new Uint8Array([9, 8, 7, 6])], 'reel.webm', {
    type: 'video/webm',
  });
  let cachedFile: File | null = null;

  const result = await prepareWatermarkedReelShareMedia({
    videoUrl: 'https://cdn.example.com/reel-general.mp4',
    watermark: { kind: 'reel', storeName: 'مندي صنعاء الشوملي' },
    onProgress: (p) => progressEvents.push(p),
    deps: {
      isVideoRecordingSupported: () => true,
      getCachedWatermarkedVideo: () => cachedFile,
      cacheWatermarkedVideo: (_url, _wm, file) => {
        cachedFile = file;
      },
      fetchVideoBlob: async () => rawBlob,
      recordWatermarkedVideo: async (_blob, opts, cfg) => {
        assert.equal(opts.storeName, 'مندي صنعاء الشوملي');
        assert.equal(opts.showPlayIcon, false);
        cfg.onProgress?.(25);
        cfg.onProgress?.(75);
        cfg.onProgress?.(100);
        return recordedFile;
      },
    },
  });

  assert.equal(result.mediaKind, 'video');
  assert.equal(result.watermarked, true);
  assert.equal(result.usedFallbackCover, false);
  assert.equal(result.file, recordedFile);
  assert.equal(cachedFile, recordedFile);

  assert.ok(progressEvents.some((e) => e.stage === 'loading'));
  assert.ok(progressEvents.some((e) => e.stage === 'recording' && e.percent >= 40));
  assert.equal(progressEvents[progressEvents.length - 1]?.stage, 'ready');
  assert.equal(progressEvents[progressEvents.length - 1]?.percent, 100);

  // Second call returns cached watermarked video instantaneously
  const cacheHitProgress: ReelWatermarkProgress[] = [];
  const second = await prepareWatermarkedReelShareMedia({
    videoUrl: 'https://cdn.example.com/reel-general.mp4',
    watermark: { kind: 'reel', storeName: 'مندي صنعاء الشوملي' },
    onProgress: (p) => cacheHitProgress.push(p),
    deps: {
      isVideoRecordingSupported: () => true,
      getCachedWatermarkedVideo: () => cachedFile,
      fetchVideoBlob: async () => {
        throw new Error('Should not refetch on watermarked video cache hit');
      },
    },
  });
  assert.equal(second.file, recordedFile);
  assert.equal(cacheHitProgress.length, 1);
  assert.equal(cacheHitProgress[0]?.percent, 100);
});

test('prepareWatermarkedReelShareMedia immediately falls back to watermarked first-frame cover when MediaRecorder is unsupported', async () => {
  const progressEvents: ReelWatermarkProgress[] = [];
  const coverFile = new File([new Uint8Array([0xff, 0xd8, 0xff, 0xe0])], 'shomali-reel-cover.jpg', {
    type: 'image/jpeg',
  });
  let fetchCalled = false;

  const result = await prepareWatermarkedReelShareMedia({
    videoUrl: 'https://cdn.example.com/reel-ios.mp4',
    watermark: { kind: 'reel', storeName: 'حلويات السراي' },
    onProgress: (p) => progressEvents.push(p),
    deps: {
      isVideoRecordingSupported: () => false,
      fetchVideoBlob: async () => {
        fetchCalled = true;
        return null;
      },
      buildFallbackCover: async () => coverFile,
    },
  });

  assert.equal(fetchCalled, false);
  assert.equal(result.mediaKind, 'image');
  assert.equal(result.watermarked, true);
  assert.equal(result.usedFallbackCover, true);
  assert.equal(result.file, coverFile);
  assert.ok(progressEvents.some((e) => e.stage === 'fallback'));
  assert.equal(progressEvents[progressEvents.length - 1]?.stage, 'ready');
  assert.equal(progressEvents[progressEvents.length - 1]?.percent, 100);
});

test('prepareWatermarkedReelShareMedia falls back cleanly if recording fails and honors AbortSignal', async () => {
  const fallbackCover = new File([new Uint8Array([1, 2, 3])], 'shomali-reel-cover.jpg', {
    type: 'image/jpeg',
  });
  const res = await prepareWatermarkedReelShareMedia({
    videoUrl: 'https://cdn.example.com/reel-fail.mp4',
    watermark: { kind: 'reel', storeName: 'متجر الشوملي' },
    deps: {
      isVideoRecordingSupported: () => true,
      fetchVideoBlob: async () => new Blob([new Uint8Array([1, 2])], { type: 'video/mp4' }),
      recordWatermarkedVideo: async () => null,
      buildFallbackCover: async () => fallbackCover,
    },
  });

  assert.equal(res.mediaKind, 'image');
  assert.equal(res.usedFallbackCover, true);
  assert.equal(res.file, fallbackCover);

  // Abort test
  const controller = new AbortController();
  controller.abort();
  const aborted = await prepareWatermarkedReelShareMedia({
    videoUrl: 'https://cdn.example.com/reel-abort.mp4',
    watermark: { kind: 'reel', storeName: 'متجر الشوملي' },
    signal: controller.signal,
    deps: {
      isVideoRecordingSupported: () => false,
      buildFallbackCover: async () => fallbackCover,
    },
  });
  assert.equal(aborted.file, null);
  assert.equal(aborted.mediaKind, 'none');
});

test('resolveWatermarkVideoCanvasDimensions caps resolution to 720p (720x1280) with exact aspect ratio and even encoder alignment', () => {
  // 1080x1920 Full HD portrait Reel scales cleanly to 720x1280 (exact 9:16, prevents mobile OOM)
  assert.deepEqual(resolveWatermarkVideoCanvasDimensions(1080, 1920), { width: 720, height: 1280 });
  // 1920x1080 landscape scales cleanly to 1280x720 (exact 16:9)
  assert.deepEqual(resolveWatermarkVideoCanvasDimensions(1920, 1080), { width: 1280, height: 720 });
  // Square 1080x1080 scales cleanly to 720x720
  assert.deepEqual(resolveWatermarkVideoCanvasDimensions(1080, 1080), { width: 720, height: 720 });
  // Smaller 540x960 stays 540x960 (never upscaled)
  assert.deepEqual(resolveWatermarkVideoCanvasDimensions(540, 960), { width: 540, height: 960 });
  // Odd dimensions get aligned to even pixels and never exceed 720x1280 bounds
  const odd = resolveWatermarkVideoCanvasDimensions(721, 1281);
  assert.equal(odd.width % 2, 0);
  assert.equal(odd.height % 2, 0);
  assert.ok(odd.width <= 720);
  assert.ok(odd.height <= 1280);
  // 4K 2160x3840 scales proportionally to 720x1280 with exact 9:16 aspect ratio
  assert.deepEqual(resolveWatermarkVideoCanvasDimensions(2160, 3840), { width: 720, height: 1280 });
});

test('computeContainDrawRect fits entire video frame inside canvas without cropping any edge', () => {
  const exact = computeContainDrawRect(720, 1280, 720, 1280);
  assert.deepEqual(exact, { dx: 0, dy: 0, dw: 720, dh: 1280 });

  // Slight even-pixel canvas adjustment centers full frame with zero cropping
  const contain = computeContainDrawRect(719, 1280, 720, 1280);
  assert.equal(contain.dw, 719);
  assert.equal(contain.dh, 1280);
  assert.equal(contain.dx, 0.5);
  assert.equal(contain.dy, 0);
});

test('computeReelPlaybackProgressPercent tracks exact currentTime / duration from 0% to 99%', () => {
  assert.equal(computeReelPlaybackProgressPercent(0, 30), 0);
  assert.equal(computeReelPlaybackProgressPercent(7.5, 30), 25);
  assert.equal(computeReelPlaybackProgressPercent(15, 30), 50);
  assert.equal(computeReelPlaybackProgressPercent(29.9, 30), 99);
  assert.equal(computeReelPlaybackProgressPercent(30, 30), 99); // 100% reserved for final export onstop
  assert.equal(computeReelPlaybackProgressPercent(5, NaN), 0);
});
