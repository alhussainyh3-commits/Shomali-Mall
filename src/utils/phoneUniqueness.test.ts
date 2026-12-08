import test from 'node:test';
import assert from 'node:assert/strict';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createTestAppState } from './__fixtures__/marketplaceTestState';
import {
  DUPLICATE_PHONE_ERROR_MESSAGE,
  checkPhoneDuplicateInState,
  checkPhoneDuplicateInSupabase,
  releaseRejectedPhoneAccountsInState,
} from './phoneUniqueness';
import {
  deleteCourierAccountInState,
  deleteMerchantAccountInState,
} from './accountDeletion';
import {
  rejectCourierApplicationInState,
  rejectMerchantApplicationInState,
} from './onboardingReview';

test('checkPhoneDuplicateInState strictly blocks duplicate phones across customer, merchant (approved & pending), and courier (approved & pending)', () => {
  const state = createTestAppState();

  // Existing customer phone -> blocked
  const custCheck = checkPhoneDuplicateInState(state, '07804521900');
  assert.equal(custCheck.isDuplicate, true);
  assert.equal(custCheck.existingRole, 'customer');
  assert.equal(custCheck.error, DUPLICATE_PHONE_ERROR_MESSAGE);

  // Arabic-Indic digits for existing approved merchant -> blocked
  const merchantApproved = checkPhoneDuplicateInState(state, '٠٧٨٠٦٦١٢٢٣٣');
  assert.equal(merchantApproved.isDuplicate, true);
  assert.equal(merchantApproved.existingRole, 'merchant');
  assert.equal(merchantApproved.error, DUPLICATE_PHONE_ERROR_MESSAGE);

  // Pending merchant phone -> blocked
  const merchantPending = checkPhoneDuplicateInState(state, '07809911223');
  assert.equal(merchantPending.isDuplicate, true);
  assert.equal(merchantPending.existingRole, 'merchant');
  assert.equal(merchantPending.status, 'pending');

  // Approved courier phone -> blocked
  const courierApproved = checkPhoneDuplicateInState(state, '07814455667');
  assert.equal(courierApproved.isDuplicate, true);
  assert.equal(courierApproved.existingRole, 'courier');

  // Pending courier phone -> blocked
  const courierPending = checkPhoneDuplicateInState(state, '07818899001');
  assert.equal(courierPending.isDuplicate, true);
  assert.equal(courierPending.existingRole, 'courier');
  assert.equal(courierPending.status, 'pending');

  // Fresh unused phone -> allowed
  const fresh = checkPhoneDuplicateInState(state, '07701234999');
  assert.equal(fresh.isDuplicate, false);
  assert.equal(fresh.error, undefined);
});

test('deleting a merchant or courier immediately frees their phone number for re-registration', () => {
  const state = createTestAppState();
  const merchantPhone = '07806612233'; // m-abu-ali
  const courierPhone = '07814455667'; // d-ali

  assert.equal(checkPhoneDuplicateInState(state, merchantPhone).isDuplicate, true);
  assert.equal(checkPhoneDuplicateInState(state, courierPhone).isDuplicate, true);

  const afterMerchantDelete = deleteMerchantAccountInState(state, 'm-abu-ali');
  assert.equal(afterMerchantDelete.ok, true);
  assert.equal(checkPhoneDuplicateInState(afterMerchantDelete.state, merchantPhone).isDuplicate, false);

  const afterCourierDelete = deleteCourierAccountInState(afterMerchantDelete.state, 'd-ali');
  assert.equal(afterCourierDelete.ok, true);
  assert.equal(checkPhoneDuplicateInState(afterCourierDelete.state, courierPhone).isDuplicate, false);
});

test('rejecting a pending merchant or courier application immediately releases their phone number and cleans stale rejected records on re-registration', () => {
  const state = createTestAppState();
  const pendingMerchantPhone = '07809911223'; // m-pending-bakery
  const pendingCourierPhone = '07818899001'; // d-pending

  assert.equal(checkPhoneDuplicateInState(state, pendingMerchantPhone).isDuplicate, true);
  assert.equal(checkPhoneDuplicateInState(state, pendingCourierPhone).isDuplicate, true);

  const rejectedMerchant = rejectMerchantApplicationInState(
    state,
    'm-pending-bakery',
    'الصورة غير واضحة'
  );
  assert.equal(rejectedMerchant.ok, true);
  assert.equal(
    checkPhoneDuplicateInState(rejectedMerchant.state, pendingMerchantPhone).isDuplicate,
    false
  );

  const rejectedCourier = rejectCourierApplicationInState(
    rejectedMerchant.state,
    'd-pending',
    'المستمسك غير واضح'
  );
  assert.equal(rejectedCourier.ok, true);
  assert.equal(
    checkPhoneDuplicateInState(rejectedCourier.state, pendingCourierPhone).isDuplicate,
    false
  );

  // Cleaning stale rejected records removes them without affecting active accounts
  const cleaned = releaseRejectedPhoneAccountsInState(
    releaseRejectedPhoneAccountsInState(rejectedCourier.state, pendingMerchantPhone),
    pendingCourierPhone
  );
  assert.equal(cleaned.merchants.some((m) => m.id === 'm-pending-bakery'), false);
  assert.equal(cleaned.couriers.some((c) => c.id === 'd-pending'), false);
  assert.equal(cleaned.merchants.some((m) => m.id === 'm-abu-ali'), true);
});

test('checkPhoneDuplicateInSupabase detects active/pending cross-table duplicates and ignores rejected rows', async () => {
  const createMockClient = (tables: Record<string, Array<Record<string, unknown>>>) =>
    ({
      from: (table: string) => {
        let rows = [...(tables[table] ?? [])];
        const query = {
          select: () => query,
          eq: (col: string, val: unknown) => {
            rows = rows.filter((r) => r[col] === val);
            return query;
          },
          neq: (col: string, val: unknown) => {
            rows = rows.filter((r) => r[col] !== val);
            return query;
          },
          limit: async (n: number) => ({ data: rows.slice(0, n), error: null }),
        };
        return query;
      },
    }) as unknown as SupabaseClient;

  const mockClient = createMockClient({
    customers: [{ id: 'cust-1', phone: '07701112222' }],
    merchants: [
      { id: 'm-active', phone: '07703334444', status: 'pending' },
      { id: 'm-rejected', phone: '07705556666', status: 'rejected' },
    ],
    couriers: [
      { id: 'd-active', phone: '07707778888', status: 'approved' },
      { id: 'd-rejected', phone: '07709990000', status: 'rejected' },
    ],
  });

  // Active customer -> duplicate
  const r1 = await checkPhoneDuplicateInSupabase('07701112222', mockClient);
  assert.equal(r1.isDuplicate, true);
  assert.equal(r1.existingRole, 'customer');
  assert.equal(r1.error, DUPLICATE_PHONE_ERROR_MESSAGE);

  // Pending merchant -> duplicate
  const r2 = await checkPhoneDuplicateInSupabase('07703334444', mockClient);
  assert.equal(r2.isDuplicate, true);
  assert.equal(r2.existingRole, 'merchant');

  // Approved courier -> duplicate
  const r3 = await checkPhoneDuplicateInSupabase('07707778888', mockClient);
  assert.equal(r3.isDuplicate, true);
  assert.equal(r3.existingRole, 'courier');

  // Rejected merchant & rejected courier -> freed!
  const r4 = await checkPhoneDuplicateInSupabase('07705556666', mockClient);
  assert.equal(r4.isDuplicate, false);
  const r5 = await checkPhoneDuplicateInSupabase('07709990000', mockClient);
  assert.equal(r5.isDuplicate, false);
});
