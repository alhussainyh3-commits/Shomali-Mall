import { MAX_REEL_DURATION_SECONDS, validateReelDuration } from './reels';
import { releaseVideoElementBuffer } from './reelVideoProcessor';
import {
  deleteMediaFromSupabaseStorage,
  uploadMediaToSupabaseStorage,
} from './supabaseDatabase';

const GUEST_REEL_UID_KEY = 'shomali_reel_guest_uid_v1';

/**
 * Uploads a reel video directly to Supabase Storage (`shomali-media/reels/...`)
 * and returns its public HTTPS URL for production playback across all devices.
 */
export async function saveReelVideoFile(reelId: string, file: Blob): Promise<string> {
  const uploadResult = await uploadMediaToSupabaseStorage('reels', file, reelId);
  if (!uploadResult.ok) {
    throw new Error(uploadResult.error);
  }
  return uploadResult.publicUrl;
}

/**
 * Resolves a reel video URL (in production, all reels are hosted on HTTPS / Supabase Storage).
 */
export async function resolveReelVideoUrl(videoUrl: string): Promise<string | null> {
  const clean = videoUrl?.trim();
  if (!clean) return null;
  return clean;
}

/**
 * Removes a reel video file from Supabase Storage when deleted by Merchant or Admin.
 */
export async function deleteReelVideoFile(videoUrlOrPath: string): Promise<void> {
  await deleteMediaFromSupabaseStorage(videoUrlOrPath);
}

/**
 * Generates or reads a lightweight anonymous browser viewer ID (for guest likes only).
 */
export function getOrCreateReelGuestUserId(): string {
  try {
    const existing = window.localStorage.getItem(GUEST_REEL_UID_KEY);
    if (existing && existing.trim()) {
      return existing;
    }
    const generated = `guest:${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    window.localStorage.setItem(GUEST_REEL_UID_KEY, generated);
    return generated;
  } catch {
    return 'guest:session';
  }
}

export function readReelVideoMetadata(
  file: File
): Promise<{ ok: boolean; durationSeconds?: number; error?: string }> {
  return new Promise((resolve) => {
    if (!file.type.startsWith('video/') && !/\.(mp4|webm|mov|m4v|ogg)$/i.test(file.name)) {
      resolve({
        ok: false,
        error: 'يرجى اختيار ملف فيديو صالح بصيغة MP4 أو WebM أو MOV.',
      });
      return;
    }

    const tempUrl = URL.createObjectURL(file);
    const videoEl = document.createElement('video');
    videoEl.preload = 'metadata';
    videoEl.muted = true;

    const cleanup = () => {
      releaseVideoElementBuffer(videoEl, tempUrl);
    };

    videoEl.onloadedmetadata = () => {
      const rawDuration = Number(videoEl.duration);
      cleanup();
      const validation = validateReelDuration(rawDuration, MAX_REEL_DURATION_SECONDS);
      if (!validation.ok) {
        resolve({ ok: false, error: validation.error });
        return;
      }
      resolve({ ok: true, durationSeconds: validation.durationSeconds });
    };

    videoEl.onerror = () => {
      cleanup();
      resolve({
        ok: false,
        error: 'تعذر قراءة بيانات ملف الفيديو، يرجى اختيار فيديو MP4 أو WebM صالح.',
      });
    };

    videoEl.src = tempUrl;
  });
}
