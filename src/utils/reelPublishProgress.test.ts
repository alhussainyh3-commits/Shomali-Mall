import test from 'node:test';
import assert from 'node:assert/strict';
import {
  advanceSavingStageProgress,
  advanceUploadStageProgress,
  buildReelProgressSnapshot,
  clampProgressPercent,
  getReelPublishStageLabel,
} from './reelPublishProgress';

test('clampProgressPercent clamps out-of-range and non-finite values safely', () => {
  assert.equal(clampProgressPercent(-15), 0);
  assert.equal(clampProgressPercent(140), 100);
  assert.equal(clampProgressPercent(42.6), 43);
  assert.equal(clampProgressPercent(Number.NaN), 0);
});

test('advanceUploadStageProgress climbs smoothly and never exceeds 78% before storage upload finishes', () => {
  let pct = 10;
  for (let i = 0; i < 30; i++) {
    const next = advanceUploadStageProgress(pct);
    assert.ok(next >= pct, 'progress must be monotonic');
    assert.ok(next <= 78, 'uploading stage must cap at 78%');
    pct = next;
  }
  assert.equal(pct, 78);
});

test('advanceSavingStageProgress starts at least at 82% and caps at 95% until Supabase confirms insert', () => {
  assert.equal(advanceSavingStageProgress(50), 82);
  let pct = 82;
  for (let i = 0; i < 10; i++) {
    pct = advanceSavingStageProgress(pct);
    assert.ok(pct <= 95);
  }
  assert.equal(pct, 95);
});

test('buildReelProgressSnapshot returns accurate Arabic labels and bounded percentages per stage', () => {
  const uploading = buildReelProgressSnapshot('uploading', 4);
  assert.equal(uploading.percent, 8);
  assert.equal(uploading.label, getReelPublishStageLabel('uploading'));

  const saving = buildReelProgressSnapshot('saving', 70);
  assert.equal(saving.percent, 82);
  assert.equal(saving.label, getReelPublishStageLabel('saving'));

  const done = buildReelProgressSnapshot('done', 85);
  assert.equal(done.percent, 100);
  assert.equal(done.label, getReelPublishStageLabel('done'));
});
