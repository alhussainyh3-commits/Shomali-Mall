/**
 * Shomali Mall Reel Video Processing & Memory Management Core
 *
 * Enforces mobile-safe 720p @ 30fps compression and deterministic memory cleanup
 * (chunk array draining, canvas buffer release, video decoder detachment, MediaRecorder
 * callback clearing, and immediate ObjectURL revocation) to prevent browser OOM crashes.
 */

export const REEL_EXPORT_MAX_SHORT_SIDE = 720;
export const REEL_EXPORT_MAX_LONG_SIDE = 1280;
export const REEL_EXPORT_TARGET_FPS = 30;
export const REEL_EXPORT_VIDEO_BITRATE_BPS = 2_500_000; // 2.5 Mbps moderate mobile bitrate
export const REEL_EXPORT_TIMESLICE_MS = 500; // Sequential 500ms chunk flushing
export const REEL_EXPORT_MAX_SOURCE_BYTES = 30 * 1024 * 1024; // 30 MB source ceiling
export const REEL_EXPORT_MAX_OUTPUT_BYTES = 25 * 1024 * 1024; // 25 MB mobile share ceiling

function toEvenDimension(value: number, maxBound?: number): number {
  let rounded = Math.max(2, Math.round(value));
  if (rounded % 2 !== 0) {
    rounded =
      maxBound !== undefined && rounded + 1 > maxBound
        ? Math.max(2, rounded - 1)
        : rounded + 1;
  }
  return rounded;
}

/**
 * Computes 720p-capped output canvas dimensions (max 720x1280 portrait or 1280x720 landscape)
 * with exact aspect-ratio preservation (zero cropping) and encoder-safe even dimensions.
 * Never upscales videos that are already smaller than 720p.
 */
export function computeReelExportDimensions(
  videoWidth: number,
  videoHeight: number,
  maxLongSide = REEL_EXPORT_MAX_LONG_SIDE,
  maxShortSide = REEL_EXPORT_MAX_SHORT_SIDE
): { width: number; height: number } {
  const safeW = Math.max(2, Math.round(Number.isFinite(videoWidth) ? videoWidth : 720));
  const safeH = Math.max(2, Math.round(Number.isFinite(videoHeight) ? videoHeight : 1280));
  const longest = Math.max(safeW, safeH);
  const shortest = Math.min(safeW, safeH);

  const scale = Math.min(1, maxLongSide / longest, maxShortSide / shortest);
  const maxBoundW = safeW >= safeH ? maxLongSide : maxShortSide;
  const maxBoundH = safeH >= safeW ? maxLongSide : maxShortSide;

  return {
    width: toEvenDimension(safeW * scale, maxBoundW),
    height: toEvenDimension(safeH * scale, maxBoundH),
  };
}

/**
 * Returns the target frame pacing interval in milliseconds for the given FPS (33.33ms at 30fps).
 */
export function computeReelFrameIntervalMs(targetFps = REEL_EXPORT_TARGET_FPS): number {
  const safeFps = Number.isFinite(targetFps) && targetFps > 0 ? targetFps : REEL_EXPORT_TARGET_FPS;
  return 1000 / safeFps;
}

/**
 * Builds the final exported video `File` directly from recorded `MediaRecorder` chunks
 * (without creating a duplicate intermediate `Blob` copy in RAM) and ALWAYS drains the
 * `chunks` array immediately (`chunks.length = 0`) so Garbage Collection can reclaim
 * every chunk buffer right after recording stops.
 */
export function finalizeChunksAndRelease(
  chunks: BlobPart[],
  fileName: string,
  mimeType: string,
  maxOutputBytes = REEL_EXPORT_MAX_OUTPUT_BYTES
): File | null {
  try {
    if (chunks.length === 0 || typeof File === 'undefined') {
      return null;
    }
    const file = new File(chunks, fileName, { type: mimeType });
    return file.size > 0 && file.size <= maxOutputBytes ? file : null;
  } catch {
    return null;
  } finally {
    // Immediately clear all chunk references so V8/JavaScriptCore GC can reclaim RAM
    chunks.length = 0;
  }
}

/**
 * Releases an HTMLCanvasElement's 2D GPU/RAM backing store immediately by clearing
 * its drawing buffer and collapsing its dimensions to 0x0.
 */
export function releaseCanvasBuffer(canvas: HTMLCanvasElement | null | undefined): void {
  if (!canvas) return;
  try {
    const ctx = typeof canvas.getContext === 'function' ? canvas.getContext('2d') : null;
    if (ctx && canvas.width > 0 && canvas.height > 0) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
    canvas.width = 0;
    canvas.height = 0;
  } catch {
    // Ignore already-released canvas
  }
}

/**
 * Detaches a temporary `<video>` element's media decoder buffer, clears event listeners
 * to break closure cycles, removes it from the DOM if mounted, and revokes any associated ObjectURL.
 */
export function releaseVideoElementBuffer(
  video: HTMLVideoElement | null | undefined,
  objectUrl?: string | null
): void {
  if (video) {
    try {
      video.onloadedmetadata = null;
      video.onloadeddata = null;
      video.oncanplay = null;
      video.onseeked = null;
      video.ontimeupdate = null;
      video.onended = null;
      video.onerror = null;
      video.pause();
      video.removeAttribute('src');
      if (typeof video.load === 'function') {
        video.load();
      }
      video.parentNode?.removeChild(video);
    } catch {
      // Ignore already-detached video element
    }
  }
  if (objectUrl && typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
    try {
      URL.revokeObjectURL(objectUrl);
    } catch {
      // Ignore already-revoked URL
    }
  }
}

/**
 * Tears down a `MediaRecorder`, clears its event handlers to prevent closure retention
 * of chunk arrays, stops all tracks on associated `MediaStream`s, and closes any `AudioContext`.
 */
export function releaseMediaRecorderAndStreams(params: {
  recorder?: MediaRecorder | null;
  streams?: Array<MediaStream | null | undefined>;
  audioContext?: AudioContext | null;
}): void {
  const { recorder, streams, audioContext } = params;

  if (recorder) {
    try {
      recorder.ondataavailable = null;
      recorder.onstart = null;
      recorder.onstop = null;
      recorder.onerror = null;
      if (recorder.state !== 'inactive') {
        recorder.stop();
      }
    } catch {
      // Ignore already-stopped recorder
    }
  }

  if (streams) {
    for (const stream of streams) {
      if (!stream) continue;
      try {
        stream.getTracks().forEach((track) => {
          try {
            track.stop();
          } catch {
            // ignore
          }
        });
      } catch {
        // ignore
      }
    }
  }

  if (audioContext) {
    try {
      if (audioContext.state !== 'closed') {
        void audioContext.close();
      }
    } catch {
      // ignore
    }
  }
}
