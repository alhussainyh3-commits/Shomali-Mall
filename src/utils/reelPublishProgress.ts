export type ReelPublishStage = 'uploading' | 'saving' | 'done';

export interface ReelProgressSnapshot {
  stage: ReelPublishStage;
  percent: number;
  label: string;
}

export function clampProgressPercent(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(100, Math.round(value)));
}

/**
 * Advances simulated upload progress smoothly while waiting for Supabase Storage upload,
 * approaching an asymptotic ceiling (78%) without ever falsely reaching 100% before DB confirmation.
 */
export function advanceUploadStageProgress(currentPercent: number): number {
  const safe = clampProgressPercent(currentPercent);
  if (safe >= 78) return 78;
  const remaining = 78 - safe;
  const step = Math.max(2, Math.ceil(remaining * 0.22));
  return Math.min(78, safe + step);
}

/**
 * Advances simulated save progress while waiting for Supabase `product_reels` insert confirmation,
 * capping at 95% until the server confirms persistence.
 */
export function advanceSavingStageProgress(currentPercent: number): number {
  const safe = clampProgressPercent(currentPercent);
  if (safe < 82) return 82;
  if (safe >= 95) return 95;
  return Math.min(95, safe + 3);
}

export function getReelPublishStageLabel(stage: ReelPublishStage): string {
  switch (stage) {
    case 'uploading':
      return 'جاري رفع الفيديو...';
    case 'saving':
      return 'جاري النشر والحفظ...';
    case 'done':
      return 'تم النشر بنجاح';
  }
}

export function buildReelProgressSnapshot(
  stage: ReelPublishStage,
  rawPercent: number
): ReelProgressSnapshot {
  const percent =
    stage === 'done'
      ? 100
      : stage === 'saving'
        ? Math.max(82, Math.min(95, clampProgressPercent(rawPercent)))
        : Math.max(8, Math.min(78, clampProgressPercent(rawPercent)));

  return {
    stage,
    percent,
    label: getReelPublishStageLabel(stage),
  };
}
