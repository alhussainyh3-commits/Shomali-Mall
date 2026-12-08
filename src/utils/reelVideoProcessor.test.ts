import test from 'node:test';
import assert from 'node:assert/strict';
import {
  REEL_EXPORT_MAX_LONG_SIDE,
  REEL_EXPORT_MAX_OUTPUT_BYTES,
  REEL_EXPORT_MAX_SHORT_SIDE,
  REEL_EXPORT_TARGET_FPS,
  REEL_EXPORT_VIDEO_BITRATE_BPS,
  computeReelExportDimensions,
  computeReelFrameIntervalMs,
  finalizeChunksAndRelease,
  releaseCanvasBuffer,
  releaseMediaRecorderAndStreams,
  releaseVideoElementBuffer,
} from './reelVideoProcessor';
import { WATERMARK_VIDEO_TARGET_FPS } from './shareWatermark';

test('Reel export profile enforces 720p @ 30fps and mobile-safe bitrate cap', () => {
  assert.equal(REEL_EXPORT_MAX_SHORT_SIDE, 720);
  assert.equal(REEL_EXPORT_MAX_LONG_SIDE, 1280);
  assert.equal(REEL_EXPORT_TARGET_FPS, 30);
  assert.equal(WATERMARK_VIDEO_TARGET_FPS, 30);
  assert.equal(REEL_EXPORT_VIDEO_BITRATE_BPS, 2_500_000);
  assert.ok(Math.abs(computeReelFrameIntervalMs() - 1000 / 30) < 0.001);
});

test('computeReelExportDimensions scales 4K and 1080p down to 720p with exact aspect ratio and even pixels', () => {
  assert.deepEqual(computeReelExportDimensions(1080, 1920), { width: 720, height: 1280 });
  assert.deepEqual(computeReelExportDimensions(2160, 3840), { width: 720, height: 1280 });
  assert.deepEqual(computeReelExportDimensions(1920, 1080), { width: 1280, height: 720 });
  assert.deepEqual(computeReelExportDimensions(1080, 1080), { width: 720, height: 720 });
  // Never upscales videos already below 720p
  assert.deepEqual(computeReelExportDimensions(480, 854), { width: 480, height: 854 });
});

test('finalizeChunksAndRelease builds final File directly and drains chunks array immediately for GC', () => {
  const chunks: BlobPart[] = [
    new Uint8Array([1, 2, 3, 4]),
    new Uint8Array([5, 6, 7, 8]),
  ];

  const file = finalizeChunksAndRelease(chunks, 'reel.webm', 'video/webm', REEL_EXPORT_MAX_OUTPUT_BYTES);
  assert.ok(file instanceof File);
  assert.equal(file?.name, 'reel.webm');
  assert.equal(file?.type, 'video/webm');
  assert.equal(file?.size, 8);
  // Chunks array MUST be emptied immediately so GC reclaims recorded buffers
  assert.equal(chunks.length, 0);

  // Oversized output still drains chunks immediately and returns null
  const oversizedChunks: BlobPart[] = [new Uint8Array(64)];
  const rejected = finalizeChunksAndRelease(oversizedChunks, 'reel.webm', 'video/webm', 32);
  assert.equal(rejected, null);
  assert.equal(oversizedChunks.length, 0);

  // Empty chunks safely returns null
  const emptyChunks: BlobPart[] = [];
  assert.equal(finalizeChunksAndRelease(emptyChunks, 'reel.webm', 'video/webm'), null);
});

test('releaseCanvasBuffer clears 2D backing store and collapses dimensions to 0x0', () => {
  let clearedRect: number[] | null = null;
  const fakeCanvas = {
    width: 720,
    height: 1280,
    getContext: () => ({
      clearRect: (x: number, y: number, w: number, h: number) => {
        clearedRect = [x, y, w, h];
      },
    }),
  } as unknown as HTMLCanvasElement;

  releaseCanvasBuffer(fakeCanvas);
  assert.deepEqual(clearedRect, [0, 0, 720, 1280]);
  assert.equal(fakeCanvas.width, 0);
  assert.equal(fakeCanvas.height, 0);
});

test('releaseVideoElementBuffer clears listeners, detaches src, removes from DOM, and revokes ObjectURL', () => {
  let paused = false;
  let removedAttr = '';
  let loaded = false;
  let removedFromParent = false;
  let revokedUrl = '';

  const origRevoke = URL.revokeObjectURL;
  URL.revokeObjectURL = (u: string) => {
    revokedUrl = u;
  };

  try {
    const fakeVideo = {
      onloadedmetadata: () => {},
      onloadeddata: () => {},
      oncanplay: () => {},
      onseeked: () => {},
      ontimeupdate: () => {},
      onended: () => {},
      onerror: () => {},
      pause: () => {
        paused = true;
      },
      removeAttribute: (name: string) => {
        removedAttr = name;
      },
      load: () => {
        loaded = true;
      },
      parentNode: {
        removeChild: () => {
          removedFromParent = true;
        },
      },
    } as unknown as HTMLVideoElement;

    releaseVideoElementBuffer(fakeVideo, 'blob:https://example.test/reel-123');

    assert.equal(paused, true);
    assert.equal(removedAttr, 'src');
    assert.equal(loaded, true);
    assert.equal(removedFromParent, true);
    assert.equal(fakeVideo.onended, null);
    assert.equal(fakeVideo.ontimeupdate, null);
    assert.equal(fakeVideo.onerror, null);
    assert.equal(revokedUrl, 'blob:https://example.test/reel-123');
  } finally {
    URL.revokeObjectURL = origRevoke;
  }
});

test('releaseMediaRecorderAndStreams clears recorder handlers, stops active tracks, and closes AudioContext', () => {
  let recorderStopped = false;
  let stoppedTracks = 0;
  let audioClosed = false;

  const fakeRecorder = {
    state: 'recording',
    ondataavailable: () => {},
    onstart: () => {},
    onstop: () => {},
    onerror: () => {},
    stop: () => {
      recorderStopped = true;
    },
  } as unknown as MediaRecorder;

  const fakeStream = {
    getTracks: () => [
      {
        stop: () => {
          stoppedTracks += 1;
        },
      },
      {
        stop: () => {
          stoppedTracks += 1;
        },
      },
    ],
  } as unknown as MediaStream;

  const fakeAudioCtx = {
    state: 'running',
    close: async () => {
      audioClosed = true;
    },
  } as unknown as AudioContext;

  releaseMediaRecorderAndStreams({
    recorder: fakeRecorder,
    streams: [fakeStream, null],
    audioContext: fakeAudioCtx,
  });

  assert.equal(recorderStopped, true);
  assert.equal(fakeRecorder.ondataavailable, null);
  assert.equal(fakeRecorder.onstart, null);
  assert.equal(fakeRecorder.onstop, null);
  assert.equal(fakeRecorder.onerror, null);
  assert.equal(stoppedTracks, 2);
  assert.equal(audioClosed, true);
});
