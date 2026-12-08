import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_PREFETCH_VIDEO_BYTES,
  OFFICIAL_PUBLIC_APP_URL,
  PRODUCT_LINK_COPIED_MESSAGE,
  REEL_LINK_COPIED_MESSAGE,
  SHARE_UNAVAILABLE_FALLBACK_MESSAGE,
  buildProductDeepLink,
  buildProductSharePayload,
  buildReelDeepLink,
  buildReelSharePayload,
  clearPrefetchedShareImages,
  executePreparedReelShare,
  executeSmartShare,
  getPrefetchedShareImage,
  getPrefetchedShareVideo,
  getPrefetchedWatermarkedImage,
  getPrefetchedWatermarkedVideo,
  isInternalPreviewOrigin,
  parseDeepLinkTarget,
  prefetchShareImage,
  prefetchShareVideo,
  registerReelFirstFrameFile,
  registerWatermarkedShareImage,
  registerWatermarkedReelVideo,
  resolvePublicShareBaseUrl,
  type ShareDataPayload,
} from './shareLinks';

test('isInternalPreviewOrigin detects ais-dev, ais-pre, localhost and preserves real public domains', () => {
  assert.equal(isInternalPreviewOrigin('https://ais-dev-abc123.us-west1.run.app/'), true);
  assert.equal(isInternalPreviewOrigin('https://ais-pre-xyz999.run.app/?product=1'), true);
  assert.equal(isInternalPreviewOrigin('http://localhost:3000/'), true);
  assert.equal(isInternalPreviewOrigin('http://127.0.0.1:3000/'), true);

  assert.equal(isInternalPreviewOrigin('https://shomali-mall.ai.studio/'), false);
  assert.equal(isInternalPreviewOrigin('https://shomalimall.app/'), false);
});

test('resolvePublicShareBaseUrl replaces internal preview origins with official public URL', () => {
  assert.equal(
    resolvePublicShareBaseUrl('https://ais-dev-demo-123.us-west1.run.app/?foo=1').toString(),
    OFFICIAL_PUBLIC_APP_URL
  );
  assert.equal(
    resolvePublicShareBaseUrl('http://localhost:3000/').toString(),
    OFFICIAL_PUBLIC_APP_URL
  );
  assert.equal(
    resolvePublicShareBaseUrl(
      'https://ais-dev-demo-123.us-west1.run.app/',
      'https://custom.shomali-mall.iq/'
    ).toString(),
    'https://custom.shomali-mall.iq/'
  );
  assert.equal(
    resolvePublicShareBaseUrl('https://shomalimall.app/').toString(),
    'https://shomalimall.app/'
  );
});

test('buildProductDeepLink and buildReelDeepLink produce clean mutually exclusive public links', () => {
  const productLink = buildProductDeepLink('prod-42', 'https://shomalimall.app/?reel=old-1#top');
  assert.equal(productLink, 'https://shomalimall.app/?product=prod-42');

  const reelLink = buildReelDeepLink('reel-99', 'https://shomalimall.app/?product=old-2');
  assert.equal(reelLink, 'https://shomalimall.app/?reel=reel-99');

  const publicFromPreview = buildProductDeepLink(
    'prod-77',
    'https://ais-dev-preview.us-west1.run.app/'
  );
  assert.equal(publicFromPreview, 'https://shomali-mall.ai.studio/?product=prod-77');

  const reelFromLocalhost = buildReelDeepLink('reel-88', 'http://localhost:3000/');
  assert.equal(reelFromLocalhost, 'https://shomali-mall.ai.studio/?reel=reel-88');
});

test('parseDeepLinkTarget extracts product and reel IDs accurately', () => {
  assert.deepEqual(parseDeepLinkTarget('?product=p101'), { type: 'product', id: 'p101' });
  assert.deepEqual(parseDeepLinkTarget('?reel=r55'), { type: 'reel', id: 'r55' });
  assert.equal(parseDeepLinkTarget('?other=123'), null);
  assert.equal(parseDeepLinkTarget(''), null);
});

test('buildProductSharePayload and buildReelSharePayload include official public link and cover image URL', () => {
  const productPayload = buildProductSharePayload(
    {
      id: 'p-1',
      name: 'كباب شوملي فاخر',
      price: 12000,
      image: 'https://cdn.example.com/kebab-main.jpg',
      images: ['https://cdn.example.com/kebab-first.jpg', 'https://cdn.example.com/kebab-2.jpg'],
    },
    'مطعم السراي',
    'https://ais-dev-1234.run.app/'
  );

  assert.equal(productPayload.url, 'https://shomali-mall.ai.studio/?product=p-1');
  assert.equal(productPayload.copySuccessMessage, PRODUCT_LINK_COPIED_MESSAGE);
  assert.equal(productPayload.media?.imageUrl, 'https://cdn.example.com/kebab-first.jpg');

  const reelPayload = buildReelSharePayload(
    {
      reelId: 'reel-7',
      product: {
        id: 'p-7',
        name: 'عطر عود ملكي',
        price: 25000,
        image: 'https://cdn.example.com/oud.jpg',
      },
      merchantName: 'كوزمتك النخبة',
      posterUrl: 'https://cdn.example.com/oud-poster.jpg',
    },
    'https://ais-dev-1234.run.app/'
  );

  assert.equal(reelPayload.url, 'https://shomali-mall.ai.studio/?reel=reel-7');
  assert.equal(reelPayload.copySuccessMessage, REEL_LINK_COPIED_MESSAGE);
  assert.equal(reelPayload.media?.imageUrl, 'https://cdn.example.com/oud-poster.jpg');
});

test('executeSmartShare invokes navigator.share SYNCHRONOUSLY without awaiting slow network fetches (preserves mobile user activation)', async () => {
  clearPrefetchedShareImages();

  const payload = buildReelSharePayload(
    {
      reelId: 'reel-sync-1',
      product: {
        id: 'p-sync',
        name: 'نص مندي دجاج',
        price: 8000,
        image: 'https://cdn.example.com/slow-poster.jpg',
      },
      merchantName: 'مندي صنعاء الشوملي',
      posterUrl: 'https://cdn.example.com/slow-poster.jpg',
    },
    'https://ais-dev-123.run.app/'
  );

  let shareInvokedSynchronously = false;
  const sharedCalls: ShareDataPayload[] = [];

  // Notice: fetchFn never resolves fast, yet share() MUST be called synchronously on the same tick!
  const promise = executeSmartShare(payload, {
    fetchFn: (() => new Promise<Response>(() => {})) as typeof fetch,
    canShare: () => true,
    share: async (data) => {
      shareInvokedSynchronously = true;
      sharedCalls.push(data);
    },
  });

  // Immediately after calling executeSmartShare (before any await!), navigator.share must ALREADY have been invoked
  assert.equal(shareInvokedSynchronously, true);

  const result = await promise;
  assert.equal(result.outcome, 'shared');
  assert.equal(result.sharedWithFile, false);
  assert.equal(sharedCalls[0]?.url, 'https://shomali-mall.ai.studio/?reel=reel-sync-1');
  assert.equal(sharedCalls[0]?.files, undefined);
});

test('executeSmartShare synchronously attaches pre-fetched cover image File when already in memory cache', async () => {
  clearPrefetchedShareImages();

  const posterUrl = 'https://cdn.example.com/cached-poster.jpg';
  const fakeJpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);

  const prefetched = await prefetchShareImage(posterUrl, 'shomali-reel-preview', {
    fetchFn: (async () =>
      new Response(fakeJpeg, {
        status: 200,
        headers: { 'content-type': 'image/jpeg', 'content-length': '6' },
      })) as typeof fetch,
  });
  assert.ok(prefetched);
  assert.equal(getPrefetchedShareImage(posterUrl)?.name, 'shomali-reel-preview.jpg');

  const payload = buildReelSharePayload(
    {
      reelId: 'reel-cached-2',
      product: { id: 'p-c', name: 'كباب عراقي', price: 14000, image: posterUrl },
      merchantName: 'مطعم الشوملي',
      posterUrl,
    },
    'https://ais-dev-123.run.app/'
  );

  let invokedSync = false;
  const sharedCalls: ShareDataPayload[] = [];
  const sharePromise = executeSmartShare(payload, {
    canShare: (data) => Boolean(data.files && data.files.length === 1),
    share: async (data) => {
      invokedSync = true;
      sharedCalls.push(data);
    },
  });

  assert.equal(invokedSync, true);
  const res = await sharePromise;
  assert.equal(res.outcome, 'shared');
  assert.equal(res.sharedWithFile, true);
  assert.equal(res.mediaKind, 'image');
  assert.equal(sharedCalls[0]?.files?.[0]?.type, 'image/jpeg');
  assert.equal(sharedCalls[0]?.url, 'https://shomali-mall.ai.studio/?reel=reel-cached-2');
});

test('executeSmartShare falls back immediately to text+URL share, then clipboard copy, and always clears preparing indicator in finally', async () => {
  clearPrefetchedShareImages();

  const tinyPngDataUrl =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
  const payload = buildProductSharePayload(
    { id: 'p-fb', name: 'حذاء رياضي', price: 32000, image: tinyPngDataUrl },
    'أزياء الشوملي',
    'https://ais-dev-xyz.run.app/'
  );

  // Case 1: File share rejected with non-AbortError -> immediately retries text+URL share
  const calls: ShareDataPayload[] = [];
  const preparingSignals: boolean[] = [];
  const retryRes = await executeSmartShare(
    payload,
    {
      canShare: () => true,
      share: async (data) => {
        calls.push(data);
        if (data.files && data.files.length > 0) {
          throw new Error('NotAllowedError: files unsupported');
        }
      },
    },
    {
      onPreparingChange: (p) => preparingSignals.push(p),
    }
  );

  assert.equal(retryRes.outcome, 'shared');
  assert.equal(retryRes.sharedWithFile, false);
  assert.equal(calls.length, 2);
  assert.equal(calls[1]?.files, undefined);
  assert.equal(calls[1]?.url, 'https://shomali-mall.ai.studio/?product=p-fb');
  assert.deepEqual(preparingSignals, [false]);

  // Case 2: Both file share and text share fail -> falls back to clipboard copy with official public URL & toast message
  let copiedText = '';
  const clipRes = await executeSmartShare(payload, {
    canShare: () => true,
    share: async () => {
      throw new Error('NotAllowedError');
    },
    writeClipboard: async (txt) => {
      copiedText = txt;
    },
  });
  assert.equal(clipRes.outcome, 'copied');
  assert.equal(clipRes.message, PRODUCT_LINK_COPIED_MESSAGE);
  assert.ok(copiedText.includes('https://shomali-mall.ai.studio/?product=p-fb'));
  assert.ok(!copiedText.includes('ais-dev'));

  // Case 3: Even clipboard unavailable -> returns explicit Arabic message instead of failing silently
  const failedRes = await executeSmartShare(payload, {
    share: undefined,
    writeClipboard: undefined,
    fallbackCopy: () => false,
  });
  assert.equal(failedRes.outcome, 'failed');
  assert.equal(failedRes.message, SHARE_UNAVAILABLE_FALLBACK_MESSAGE);
});

test('executeSmartShare respects user AbortError cancellation without copying to clipboard', async () => {
  clearPrefetchedShareImages();
  const payload = buildProductSharePayload(
    { id: 'p-cancel', name: 'بقلاوة بالفستق', price: 15000 },
    'حلويات الشام',
    'http://localhost:3000/'
  );

  let copied = false;
  const cancelledRes = await executeSmartShare(payload, {
    share: async () => {
      const err = new Error('User cancelled');
      err.name = 'AbortError';
      throw err;
    },
    writeClipboard: async () => {
      copied = true;
    },
  });

  assert.equal(cancelledRes.outcome, 'cancelled');
  assert.equal(copied, false);
});

test('buildReelSharePayload and executeSmartShare support general store Reels without a linked product', async () => {
  clearPrefetchedShareImages();

  const payload = buildReelSharePayload(
    {
      reelId: 'reel-store-99',
      product: null,
      merchantName: 'حلويات الشام',
      caption: 'عروض خاصة بمناسبة نهاية الأسبوع',
      merchantImage: 'https://cdn.example.com/sweets-logo.jpg',
    },
    'https://ais-dev-preview.run.app/'
  );

  assert.equal(payload.title, 'حلويات الشام | ريلز شوملي مول');
  assert.equal(payload.url, 'https://shomali-mall.ai.studio/?reel=reel-store-99');
  assert.ok(payload.text.includes('حلويات الشام'));
  assert.ok(payload.text.includes('عروض خاصة بمناسبة نهاية الأسبوع'));
  assert.ok(!payload.text.includes('السعر:'));
  assert.equal(payload.media?.imageUrl, 'https://cdn.example.com/sweets-logo.jpg');
  assert.equal(payload.copySuccessMessage, REEL_LINK_COPIED_MESSAGE);

  const sharedCalls: ShareDataPayload[] = [];
  const res = await executeSmartShare(payload, {
    share: async (data) => {
      sharedCalls.push(data);
    },
  });
  assert.equal(res.outcome, 'shared');
  assert.equal(sharedCalls[0]?.url, 'https://shomali-mall.ai.studio/?reel=reel-store-99');
  assert.equal(sharedCalls[0]?.title, 'حلويات الشام | ريلز شوملي مول');
});

test('prefetchShareVideo caches Reel video as reel.mp4 (video/mp4) and executeSmartShare sends it synchronously with URL embedded inside text', async () => {
  clearPrefetchedShareImages();

  const videoUrl = 'https://cdn.example.com/reels/promo-1.mp4';
  const fakeMp4Bytes = new Uint8Array([0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70]);

  const cachedFile = await prefetchShareVideo(videoUrl, {
    fetchFn: (async () =>
      new Response(fakeMp4Bytes, {
        status: 200,
        headers: {
          'content-type': 'video/mp4',
          'content-length': String(fakeMp4Bytes.byteLength),
        },
      })) as typeof fetch,
  });

  assert.ok(cachedFile);
  assert.equal(cachedFile.name, 'reel.mp4');
  assert.equal(cachedFile.type, 'video/mp4');
  assert.equal(getPrefetchedShareVideo(videoUrl)?.name, 'reel.mp4');

  // Test for a general store Reel (no linked product)
  const generalPayload = buildReelSharePayload(
    {
      reelId: 'reel-vid-general',
      product: null,
      merchantName: 'مطعم السراي',
      caption: 'خصم 20% هذا المساء على جميع المشاوي',
      videoUrl,
      merchantImage: 'https://cdn.example.com/logo.jpg',
    },
    'https://ais-dev-preview.run.app/'
  );

  let invokedSync = false;
  const calls: ShareDataPayload[] = [];
  const sharePromise = executeSmartShare(generalPayload, {
    canShare: (data) => Boolean(data.files && data.files[0]?.type === 'video/mp4'),
    share: async (data) => {
      invokedSync = true;
      calls.push(data);
    },
  });

  // Must invoke navigator.share synchronously before any await
  assert.equal(invokedSync, true);

  const res = await sharePromise;
  assert.equal(res.outcome, 'shared');
  assert.equal(res.sharedWithFile, true);
  assert.equal(res.mediaKind, 'video');
  assert.equal(calls.length, 1);
  assert.equal(calls[0]?.files?.[0]?.name, 'reel.mp4');
  assert.equal(calls[0]?.files?.[0]?.type, 'video/mp4');
  // Official URL MUST be embedded inside `text` itself for WhatsApp/social apps
  assert.ok(calls[0]?.text?.includes('https://shomali-mall.ai.studio/?reel=reel-vid-general'));
  assert.equal(calls[0]?.url, undefined);

  // Also test for a product-linked Reel
  const productReelPayload = buildReelSharePayload(
    {
      reelId: 'reel-vid-product',
      product: { id: 'p-9', name: 'كباب عراقي فاخر', price: 14000, image: 'https://cdn.example.com/k.jpg' },
      merchantName: 'مطعم السراي',
      videoUrl,
    },
    'https://ais-dev-preview.run.app/'
  );
  const productCalls: ShareDataPayload[] = [];
  const prodRes = await executeSmartShare(productReelPayload, {
    canShare: (data) => Boolean(data.files && data.files[0]?.type === 'video/mp4'),
    share: async (data) => {
      productCalls.push(data);
    },
  });
  assert.equal(prodRes.outcome, 'shared');
  assert.equal(prodRes.mediaKind, 'video');
  assert.equal(productCalls[0]?.files?.[0]?.name, 'reel.mp4');
  assert.ok(productCalls[0]?.text?.includes('https://shomali-mall.ai.studio/?reel=reel-vid-product'));
});

test('prefetchShareVideo skips files > 25 MB and executeSmartShare falls back to first-frame image or text+URL without failing', async () => {
  clearPrefetchedShareImages();

  const hugeVideoUrl = 'https://cdn.example.com/reels/huge-4k.mp4';
  const skipped = await prefetchShareVideo(hugeVideoUrl, {
    fetchFn: (async () =>
      new Response(new Uint8Array([1, 2, 3]), {
        status: 200,
        headers: {
          'content-type': 'video/mp4',
          'content-length': String(MAX_PREFETCH_VIDEO_BYTES + 1024),
        },
      })) as typeof fetch,
  });
  assert.equal(skipped, null);
  assert.equal(getPrefetchedShareVideo(hugeVideoUrl), null);

  // Register a captured first-frame JPEG fallback for that huge video
  const firstFrameFile = new File([new Uint8Array([0xff, 0xd8, 0xff])], 'shomali-reel-frame.jpg', {
    type: 'image/jpeg',
  });
  registerReelFirstFrameFile(hugeVideoUrl, firstFrameFile);

  const payload = buildReelSharePayload(
    {
      reelId: 'reel-huge-1',
      product: null,
      merchantName: 'مول الشوملي',
      caption: 'جولة داخل المتجر',
      videoUrl: hugeVideoUrl,
    },
    'https://ais-dev-preview.run.app/'
  );

  // Fallback 1: uses first-frame JPEG when video > 25 MB
  const frameCalls: ShareDataPayload[] = [];
  const frameRes = await executeSmartShare(payload, {
    canShare: (data) => Boolean(data.files && data.files[0]?.type === 'image/jpeg'),
    share: async (data) => {
      frameCalls.push(data);
    },
  });
  assert.equal(frameRes.outcome, 'shared');
  assert.equal(frameRes.sharedWithFile, true);
  assert.equal(frameRes.mediaKind, 'image');
  assert.equal(frameCalls[0]?.files?.[0]?.name, 'shomali-reel-frame.jpg');
  assert.ok(frameCalls[0]?.text?.includes('https://shomali-mall.ai.studio/?reel=reel-huge-1'));

  // Fallback 2: if device does NOT support video OR image files via canShare, sends text + URL immediately
  const textOnlyCalls: ShareDataPayload[] = [];
  const textRes = await executeSmartShare(payload, {
    canShare: () => false,
    share: async (data) => {
      textOnlyCalls.push(data);
    },
  });
  assert.equal(textRes.outcome, 'shared');
  assert.equal(textRes.sharedWithFile, false);
  assert.equal(textOnlyCalls[0]?.url, 'https://shomali-mall.ai.studio/?reel=reel-huge-1');
  assert.equal(textOnlyCalls[0]?.files, undefined);
});

test('buildProductSharePayload attaches store watermark metadata and executeSmartShare prioritizes watermarked product File with direct deep link', async () => {
  clearPrefetchedShareImages();

  const imgUrl = 'https://cdn.example.com/mandi-plate.jpg';
  const payload = buildProductSharePayload(
    { id: 'prod-mandi-1', name: 'مندي لحم فاخر', price: 18000, image: imgUrl },
    'مندي صنعاء الشوملي',
    'https://ais-dev-preview.run.app/'
  );

  assert.equal(payload.media?.watermark?.kind, 'product');
  assert.equal(payload.media?.watermark?.storeName, 'مندي صنعاء الشوملي');
  assert.equal(payload.media?.watermark?.appName, 'شوملي مول');
  assert.equal(payload.media?.watermark?.ctaText, 'اطلب الآن من تطبيقنا');
  assert.equal(payload.media?.watermark?.showPlayIcon, false);
  assert.ok(payload.clipboardText.endsWith('https://shomali-mall.ai.studio/?product=prod-mandi-1'));

  const wmFile = new File([new Uint8Array([0xff, 0xd8, 0xff, 0xdb])], 'shomali-product.jpg', {
    type: 'image/jpeg',
  });
  registerWatermarkedShareImage(imgUrl, payload.media!.watermark!, wmFile);
  assert.equal(getPrefetchedWatermarkedImage(imgUrl, payload.media!.watermark!)?.name, 'shomali-product.jpg');

  // Ensure different store name does NOT collide with the cached watermarked file
  assert.equal(
    getPrefetchedWatermarkedImage(imgUrl, { kind: 'product', storeName: 'متجر آخر' }),
    null
  );

  const calls: ShareDataPayload[] = [];
  const res = await executeSmartShare(payload, {
    canShare: (data) => Boolean(data.files && data.files.length === 1),
    share: async (data) => {
      calls.push(data);
    },
  });

  assert.equal(res.outcome, 'shared');
  assert.equal(res.sharedWithFile, true);
  assert.equal(res.mediaKind, 'image');
  assert.equal(res.watermarked, true);
  assert.equal(calls[0]?.files?.[0], wmFile);
  assert.ok(calls[0]?.text?.includes('https://shomali-mall.ai.studio/?product=prod-mandi-1'));
});

test('Reel share prefers watermarked video when ready, else watermarked HD Reel cover with play icon, always embedding direct ?reel= link', async () => {
  clearPrefetchedShareImages();

  const videoUrl = 'https://cdn.example.com/reels/mandi-reel.mp4';
  const posterUrl = 'https://cdn.example.com/reels/mandi-poster.jpg';
  const payload = buildReelSharePayload(
    {
      reelId: 'reel-wm-1',
      product: null,
      merchantName: 'مندي صنعاء الشوملي',
      caption: 'أطيب مندي على الحطب في قضاء الشوملي',
      videoUrl,
      posterUrl,
    },
    'https://ais-dev-preview.run.app/'
  );

  assert.equal(payload.media?.watermark?.kind, 'reel');
  assert.equal(payload.media?.watermark?.storeName, 'مندي صنعاء الشوملي');
  assert.equal(payload.media?.watermark?.showPlayIcon, true);

  // Cache raw unwatermarked video + watermarked HD Reel cover image
  await prefetchShareVideo(videoUrl, {
    fetchFn: (async () =>
      new Response(new Uint8Array([0x00, 0x00, 0x00, 0x18]), {
        status: 200,
        headers: { 'content-type': 'video/mp4', 'content-length': '4' },
      })) as typeof fetch,
  });
  const wmCover = new File([new Uint8Array([0xff, 0xd8, 0xff, 0xe0])], 'shomali-reel-cover.jpg', {
    type: 'image/jpeg',
  });
  registerReelFirstFrameFile(videoUrl, wmCover, { watermarked: true });

  // When watermarked video is NOT yet ready, shares the HD watermarked cover immediately (with logo + ▶ + store name)
  const coverCalls: ShareDataPayload[] = [];
  const coverRes = await executeSmartShare(payload, {
    canShare: (data) => Boolean(data.files && data.files.length === 1),
    share: async (data) => {
      coverCalls.push(data);
    },
  });
  assert.equal(coverRes.outcome, 'shared');
  assert.equal(coverRes.mediaKind, 'image');
  assert.equal(coverRes.watermarked, true);
  assert.equal(coverCalls[0]?.files?.[0], wmCover);
  assert.ok(coverCalls[0]?.text?.includes('https://shomali-mall.ai.studio/?reel=reel-wm-1'));

  // Once watermarked MP4 finishes in background, shares the watermarked video as Priority 1
  const wmVideo = new File([new Uint8Array([0x00, 0x00, 0x00, 0x20])], 'reel.mp4', {
    type: 'video/mp4',
  });
  registerWatermarkedReelVideo(videoUrl, payload.media!.watermark!, wmVideo);
  assert.equal(getPrefetchedWatermarkedVideo(videoUrl, payload.media!.watermark!), wmVideo);

  const videoCalls: ShareDataPayload[] = [];
  const videoRes = await executeSmartShare(payload, {
    canShare: (data) => Boolean(data.files && data.files.length === 1),
    share: async (data) => {
      videoCalls.push(data);
    },
  });
  assert.equal(videoRes.outcome, 'shared');
  assert.equal(videoRes.mediaKind, 'video');
  assert.equal(videoRes.watermarked, true);
  assert.equal(videoCalls[0]?.files?.[0], wmVideo);
  assert.ok(videoCalls[0]?.text?.includes('https://shomali-mall.ai.studio/?reel=reel-wm-1'));
  assert.equal(videoCalls[0]?.url, undefined);
});

test('executePreparedReelShare sends watermarked video synchronously for both product and general store reels', async () => {
  const generalPayload = buildReelSharePayload(
    {
      reelId: 'reel-gen-wm',
      product: null,
      merchantName: 'مطعم الديوان الشوملي',
      caption: 'جولة يومية في مطبخنا وتحضير المشويات',
      videoUrl: 'https://cdn.example.com/general.mp4',
    },
    'https://ais-dev-preview.run.app/'
  );

  const wmVideo = new File([new Uint8Array([0x1a, 0x45, 0xdf, 0xa3])], 'reel.webm', {
    type: 'video/webm',
  });
  const sharedPayloads: ShareDataPayload[] = [];
  const res = await executePreparedReelShare(
    generalPayload,
    { file: wmVideo, mediaKind: 'video', watermarked: true },
    {
      canShare: (data) => Boolean(data.files && data.files.length === 1),
      share: async (data) => {
        sharedPayloads.push(data);
      },
    }
  );

  assert.equal(res.outcome, 'shared');
  assert.equal(res.sharedWithFile, true);
  assert.equal(res.mediaKind, 'video');
  assert.equal(res.watermarked, true);
  assert.equal(sharedPayloads.length, 1);
  assert.equal(sharedPayloads[0]?.files?.[0], wmVideo);
  assert.ok(sharedPayloads[0]?.text?.includes('مطعم الديوان الشوملي'));
  assert.ok(sharedPayloads[0]?.text?.includes('https://shomali-mall.ai.studio/?reel=reel-gen-wm'));

  // Fallback cover image share (e.g. older iOS Safari without MediaRecorder)
  const coverFile = new File([new Uint8Array([0xff, 0xd8, 0xff, 0xe0])], 'shomali-reel-cover.jpg', {
    type: 'image/jpeg',
  });
  const coverPayloads: ShareDataPayload[] = [];
  const coverRes = await executePreparedReelShare(
    generalPayload,
    { file: coverFile, mediaKind: 'image', watermarked: true },
    {
      canShare: (data) => Boolean(data.files && data.files.length === 1),
      share: async (data) => {
        coverPayloads.push(data);
      },
    }
  );
  assert.equal(coverRes.outcome, 'shared');
  assert.equal(coverRes.mediaKind, 'image');
  assert.equal(coverRes.watermarked, true);
  assert.equal(coverPayloads[0]?.files?.[0], coverFile);
  assert.ok(coverPayloads[0]?.text?.includes('https://shomali-mall.ai.studio/?reel=reel-gen-wm'));

  // Automatic direct download fallback when Web Share API rejects file (e.g. mobile size limit)
  const downloadedFiles: File[] = [];
  let copiedDuringDownload = '';
  const downloadRes = await executePreparedReelShare(
    generalPayload,
    { file: wmVideo, mediaKind: 'video', watermarked: true },
    {
      canShare: (data) => Boolean(data.files && data.files.length === 1),
      share: async () => {
        throw new Error('QuotaExceededError: file too large for Web Share');
      },
      downloadFile: (file) => {
        downloadedFiles.push(file);
        return true;
      },
      writeClipboard: async (text) => {
        copiedDuringDownload = text;
      },
    }
  );
  assert.equal(downloadRes.outcome, 'downloaded');
  assert.equal(downloadRes.sharedWithFile, true);
  assert.equal(downloadRes.mediaKind, 'video');
  assert.equal(downloadedFiles.length, 1);
  assert.equal(downloadedFiles[0], wmVideo);
  assert.ok(copiedDuringDownload.includes('https://shomali-mall.ai.studio/?reel=reel-gen-wm'));

  // Clipboard fallback when Web Share API and DOM download are both unavailable
  let copiedText = '';
  const copyRes = await executePreparedReelShare(
    generalPayload,
    { file: wmVideo, mediaKind: 'video', watermarked: true },
    {
      share: undefined,
      canShare: undefined,
      downloadFile: () => false,
      writeClipboard: async (text) => {
        copiedText = text;
      },
    }
  );
  assert.equal(copyRes.outcome, 'copied');
  assert.equal(copyRes.message, REEL_LINK_COPIED_MESSAGE);
  assert.ok(copiedText.includes('https://shomali-mall.ai.studio/?reel=reel-gen-wm'));
});



