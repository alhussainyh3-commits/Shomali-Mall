import test from 'node:test';
import assert from 'node:assert/strict';
import { createTestAppState as createInitialAppState } from './__fixtures__/marketplaceTestState';
import {
  approveCourierApplicationInState,
  approveMerchantApplicationInState,
  buildAutoApprovedMerchantAdminNotificationRow,
  buildOnboardingDecisionNotificationRow,
  buildPendingApplicationsList,
  countPendingOnboardingApplications,
  formatOnboardingSubmittedTime,
  mapSupabaseCourierRowToCourier,
  mapSupabaseMerchantRowToMerchant,
  MERCHANT_AUTO_APPROVED_SUCCESS_MESSAGE,
  rejectCourierApplicationInState,
  rejectMerchantApplicationInState,
  resolveNewMerchantOnboardingOutcome,
  syncOnboardingDecisionInSupabase,
  upsertCourierApplicationInSupabase,
  upsertMerchantApplicationInSupabase,
  type SupabaseOnboardingMutationClient,
} from './onboardingReview';
import { getCourierStatus } from './courierAuth';

const FIXED_NOW = Date.parse('2026-11-22T12:00:00Z');

test('buildPendingApplicationsList returns newest pending merchants and couriers first and filters accurately', () => {
  const state = createInitialAppState(FIXED_NOW);
  const olderTime = FIXED_NOW - 60 * 60_000;
  const newerTime = FIXED_NOW - 3 * 60_000;

  state.merchants = state.merchants.map((m) =>
    m.id === 'm-pending-bakery' ? { ...m, submittedAt: olderTime } : m
  );
  state.couriers.push({
    id: 'd-new-applicant',
    name: 'أحمد فاضل الساعدي',
    phone: '07831112233',
    accessCode: 'AB12CD34',
    image: '/src/assets/images/avatar_courier_ali_1794694416048.jpg',
    vehicleInfo: 'دراجة نارية',
    residenceAddress: 'حي الحسين - الشوملي',
    rating: 5,
    ratingCount: 1,
    deliveriesCount: 0,
    walletBalance: 0,
    status: 'pending',
    isBlocked: false,
    submittedAt: newerTime,
  });

  const all = buildPendingApplicationsList(state, 'all', '');
  assert.ok(all.length >= 2);
  assert.equal(all[0].kind, 'courier');
  assert.equal(all[0].id, 'd-new-applicant');
  assert.ok(all[0].submittedAt >= all[1].submittedAt);

  const merchantsOnly = buildPendingApplicationsList(state, 'merchant', '');
  assert.ok(merchantsOnly.every((item) => item.kind === 'merchant'));

  const searched = buildPendingApplicationsList(state, 'all', '07831112233');
  assert.equal(searched.length, 1);
  assert.equal(searched[0].id, 'd-new-applicant');
});

test('approve and reject merchant applications update state, validate rejection reason, and produce notifications', () => {
  const state = createInitialAppState(FIXED_NOW);

  // Empty rejection reason must be rejected by validation
  const invalidReject = rejectMerchantApplicationInState(state, 'm-pending-bakery', '  ', FIXED_NOW);
  assert.equal(invalidReject.ok, false);
  assert.ok(invalidReject.error);

  // Valid rejection saves reason and produces account_rejected notification
  const rejected = rejectMerchantApplicationInState(
    state,
    'm-pending-bakery',
    'صورة واجهة المتجر غير واضحة',
    FIXED_NOW
  );
  assert.equal(rejected.ok, true);
  const rejectedMerchant = rejected.state.merchants.find((m) => m.id === 'm-pending-bakery');
  assert.equal(rejectedMerchant?.status, 'rejected');
  assert.equal(rejectedMerchant?.rejectionReason, 'صورة واجهة المتجر غير واضحة');
  assert.equal(rejected.notificationRow?.event_type, 'account_rejected');
  assert.ok(rejected.notificationRow?.body.includes('صورة واجهة المتجر غير واضحة'));

  // Approving afterwards activates the merchant and clears rejectionReason
  const approved = approveMerchantApplicationInState(rejected.state, 'm-pending-bakery', FIXED_NOW + 5000);
  assert.equal(approved.ok, true);
  const approvedMerchant = approved.state.merchants.find((m) => m.id === 'm-pending-bakery');
  assert.equal(approvedMerchant?.status, 'approved');
  assert.equal(approvedMerchant?.rejectionReason, undefined);
  assert.equal(approved.notificationRow?.event_type, 'account_approved');
});

test('approve and reject courier applications update status cleanly without blocking rejected couriers from seeing reason', () => {
  const state = createInitialAppState(FIXED_NOW);
  const pendingCourier = state.couriers.find((c) => getCourierStatus(c) === 'pending');
  assert.ok(pendingCourier, 'seedData should include a pending courier for onboarding review');

  const countsBefore = countPendingOnboardingApplications(state);
  assert.ok(countsBefore.couriers >= 1);

  const rejected = rejectCourierApplicationInState(
    state,
    pendingCourier.id,
    'المستمسك غير واضح',
    FIXED_NOW
  );
  assert.equal(rejected.ok, true);
  const updatedRejected = rejected.state.couriers.find((c) => c.id === pendingCourier.id);
  assert.equal(getCourierStatus(updatedRejected!), 'rejected');
  assert.equal(updatedRejected?.isBlocked, false);
  assert.equal(updatedRejected?.rejectionReason, 'المستمسك غير واضح');
  assert.equal(rejected.notificationRow?.event_type, 'account_rejected');

  const approved = approveCourierApplicationInState(
    rejected.state,
    pendingCourier.id,
    FIXED_NOW + 1000
  );
  assert.equal(approved.ok, true);
  const updatedApproved = approved.state.couriers.find((c) => c.id === pendingCourier.id);
  assert.equal(getCourierStatus(updatedApproved!), 'approved');
  assert.equal(updatedApproved?.rejectionReason, undefined);
  assert.equal(approved.notificationRow?.event_type, 'account_approved');
});

test('Supabase upsert and decision sync send exact expected payloads to merchants and couriers tables', async () => {
  const ops: Array<{ table: string; op: string; payload: Record<string, unknown>; eqVal?: string }> = [];

  const mockClient: SupabaseOnboardingMutationClient = {
    from: (table: string) => ({
      upsert: async (row) => {
        ops.push({ table, op: 'upsert', payload: row });
        return { error: null };
      },
      update: (values) => ({
        eq: async (_col, val) => {
          ops.push({ table, op: 'update', payload: values, eqVal: val });
          return { error: null };
        },
      }),
    }),
  };

  const state = createInitialAppState(FIXED_NOW);
  const merchant = state.merchants.find((m) => m.id === 'm-pending-bakery')!;
  const courier = state.couriers.find((c) => getCourierStatus(c) === 'pending')!;

  const resM = await upsertMerchantApplicationInSupabase(merchant, mockClient);
  const resC = await upsertCourierApplicationInSupabase(courier, mockClient);
  const resDec = await syncOnboardingDecisionInSupabase(
    'courier',
    courier.id,
    'rejected',
    'المستمسك غير واضح',
    mockClient
  );

  assert.equal(resM.synced, true);
  assert.equal(resC.synced, true);
  assert.equal(resDec.synced, true);

  assert.equal(ops.length, 3);
  assert.equal(ops[0].table, 'merchants');
  assert.equal(ops[0].payload.status, 'pending');
  assert.equal(ops[1].table, 'couriers');
  assert.equal(ops[1].payload.status, 'pending');
  assert.equal(ops[2].table, 'couriers');
  assert.equal(ops[2].payload.status, 'rejected');
  assert.equal(ops[2].payload.rejection_reason, 'المستمسك غير واضح');
  assert.equal(ops[2].eqVal, courier.id);
});

test('Realtime row mappers convert Supabase snake_case payloads into Merchant and Courier models', () => {
  const mappedMerchant = mapSupabaseMerchantRowToMerchant({
    id: 'm-rt-1',
    store_name: 'أسواق النهرين',
    owner_name: 'محمد جاسم',
    phone: '07801234567',
    category: 'supermarket',
    address: 'حي الحسين - الشوملي',
    status: 'pending',
    submitted_at: '2026-11-22T11:55:00Z',
  });
  assert.ok(mappedMerchant);
  assert.equal(mappedMerchant.id, 'm-rt-1');
  assert.equal(mappedMerchant.storeName, 'أسواق النهرين');
  assert.equal(mappedMerchant.status, 'pending');

  const mappedCourier = mapSupabaseCourierRowToCourier({
    id: 'd-rt-1',
    name: 'كرار علاء',
    phone: '07719998877',
    vehicle_info: 'دراجة نارية',
    residence_address: 'مركز الشوملي',
    status: 'rejected',
    rejection_reason: 'بطاقة السكن غير واضحة',
  });
  assert.ok(mappedCourier);
  assert.equal(mappedCourier.status, 'rejected');
  assert.equal(mappedCourier.rejectionReason, 'بطاقة السكن غير واضحة');
  assert.equal(mappedCourier.isBlocked, false);
});

test('formatOnboardingSubmittedTime and decision notification builder format Arabic strings cleanly', () => {
  assert.equal(formatOnboardingSubmittedTime(FIXED_NOW - 20_000, FIXED_NOW), 'الآن');
  assert.equal(formatOnboardingSubmittedTime(FIXED_NOW - 5 * 60_000, FIXED_NOW), 'قبل 5 دقائق');
  assert.equal(formatOnboardingSubmittedTime(FIXED_NOW - 2 * 3600_000, FIXED_NOW), 'قبل ساعتين');

  const approvedRow = buildOnboardingDecisionNotificationRow({
    role: 'merchant',
    accountId: 'm-1',
    accountName: 'مخبز الفرات',
    decision: 'approved',
    nowMs: FIXED_NOW,
  });
  assert.equal(approvedRow.recipient_role, 'merchant');
  assert.equal(approvedRow.event_type, 'account_approved');
  assert.ok(approvedRow.title.includes('مخبز الفرات'));
});

test('resolveNewMerchantOnboardingOutcome approves immediately when auto-approve is enabled and stays pending when disabled', () => {
  const autoRes = resolveNewMerchantOnboardingOutcome(true, FIXED_NOW);
  assert.equal(autoRes.status, 'approved');
  assert.equal(autoRes.autoApproved, true);
  assert.equal(autoRes.reviewedAt, FIXED_NOW);
  assert.equal(autoRes.message, MERCHANT_AUTO_APPROVED_SUCCESS_MESSAGE);
  assert.equal(
    autoRes.message,
    'تم قبول وتفعيل متجرك تلقائيًا! يمكنك الدخول الآن إلى لوحة متجرك'
  );

  const manualRes = resolveNewMerchantOnboardingOutcome(false, FIXED_NOW);
  assert.equal(manualRes.status, 'pending');
  assert.equal(manualRes.autoApproved, false);
  assert.equal(manualRes.reviewedAt, undefined);
  assert.ok(manualRes.message.includes('قيد المراجعة'));

  const adminNotif = buildAutoApprovedMerchantAdminNotificationRow({
    accountId: 'm-auto-1',
    accountName: 'مطبخ أم علي',
    phone: '07801112233',
    nowMs: FIXED_NOW,
  });
  assert.equal(adminNotif.recipient_role, 'admin');
  assert.equal(adminNotif.event_type, 'merchant_auto_approved');
  assert.equal(adminNotif.user_id, 'admin');
  assert.ok(adminNotif.title.includes('مطبخ أم علي'));
  assert.ok(adminNotif.body.includes('07801112233'));
  assert.ok(adminNotif.body.includes('القبول التلقائي'));
});

