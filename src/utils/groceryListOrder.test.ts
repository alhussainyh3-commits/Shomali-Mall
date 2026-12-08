import test from 'node:test';
import assert from 'node:assert/strict';
import { createTestAppState as createInitialAppState } from './__fixtures__/marketplaceTestState';
import { filterCourierAvailableOrders } from './courierAuth';
import {
  approvePrescriptionQuoteInState,
  getPrescriptionApprovalStatus,
  preparePrescriptionOrderInState,
  rejectPrescriptionQuoteInState,
} from './prescriptionOrder';
import {
  createGroceryListOrderInState,
  createMarketListOrderInState,
  isProduceMerchant,
  isShoppingListMerchant,
  isSupermarketMerchant,
  validateGroceryListSubmission,
  validateMarketListSubmission,
} from './groceryListOrder';
import { getOrderStatusNotificationMeta } from './orderNotifications';

test('isProduceMerchant identifies produce merchants exclusively', () => {
  const state = createInitialAppState(1_700_000_000_000);
  const produce = state.merchants.find((m) => m.category === 'produce');
  const pharmacy = state.merchants.find((m) => m.category === 'pharmacy');
  assert.ok(produce);
  assert.ok(pharmacy);
  assert.equal(isProduceMerchant(produce), true);
  assert.equal(isProduceMerchant(pharmacy), false);
  assert.equal(isProduceMerchant(null), false);
});

test('isSupermarketMerchant and isShoppingListMerchant identify supermarket and produce stores', () => {
  const state = createInitialAppState(1_700_000_000_000);
  const supermarket = state.merchants.find((m) => m.category === 'supermarket');
  const produce = state.merchants.find((m) => m.category === 'produce');
  const pharmacy = state.merchants.find((m) => m.category === 'pharmacy');
  assert.ok(supermarket);
  assert.ok(produce);
  assert.ok(pharmacy);
  assert.equal(isSupermarketMerchant(supermarket), true);
  assert.equal(isSupermarketMerchant(produce), false);
  assert.equal(isShoppingListMerchant(supermarket), true);
  assert.equal(isShoppingListMerchant(produce), true);
  assert.equal(isShoppingListMerchant(pharmacy), false);
});

test('validateGroceryListSubmission requires non-empty produce list and valid customer info', () => {
  const babilNoon = new Date('2026-11-18T12:00:00+03:00');
  const state = createInitialAppState(babilNoon.getTime());
  const produce = state.merchants.find((m) => m.category === 'produce')!;

  const emptyList = validateGroceryListSubmission(
    {
      merchant: produce,
      groceryListText: '  ',
      customerName: 'سجاد الموسوي',
      customerPhone: '07804521900',
      customerAddress: 'حي الحسين',
    },
    babilNoon
  );
  assert.equal(emptyList.ok, false);

  const nonProduce = validateGroceryListSubmission(
    {
      merchant: state.merchants.find((m) => m.category !== 'produce')!,
      groceryListText: '2 كيلو طماطة و 1 كيلو خيار',
      customerName: 'سجاد الموسوي',
      customerPhone: '07804521900',
      customerAddress: 'حي الحسين',
    },
    babilNoon
  );
  assert.equal(nonProduce.ok, false);

  const valid = validateGroceryListSubmission(
    {
      merchant: produce,
      groceryListText: '2 كيلو طماطة\n1 كيلو خيار',
      customerName: 'سجاد الموسوي',
      customerPhone: '07804521900',
      customerAddress: 'حي الحسين',
    },
    babilNoon
  );
  assert.equal(valid.ok, true);
});

test('validateMarketListSubmission requires non-empty supermarket shopping list and supermarket merchant', () => {
  const babilNoon = new Date('2026-11-18T12:00:00+03:00');
  const state = createInitialAppState(babilNoon.getTime());
  const supermarket = state.merchants.find((m) => m.category === 'supermarket')!;
  const produce = state.merchants.find((m) => m.category === 'produce')!;

  const emptyList = validateMarketListSubmission(
    {
      merchant: supermarket,
      groceryListText: ' ',
      customerName: 'سجاد الموسوي',
      customerPhone: '07804521900',
      customerAddress: 'حي الحسين',
    },
    babilNoon
  );
  assert.equal(emptyList.ok, false);

  const wrongCategory = validateMarketListSubmission(
    {
      merchant: produce,
      groceryListText: '2 بطل زيت و 5 كيلو تمن عنبر',
      customerName: 'سجاد الموسوي',
      customerPhone: '07804521900',
      customerAddress: 'حي الحسين',
    },
    babilNoon
  );
  assert.equal(wrongCategory.ok, false);

  const valid = validateMarketListSubmission(
    {
      merchant: supermarket,
      groceryListText: '2 بطل زيت طبخ\n5 كيلو تمن عنبر',
      customerName: 'سجاد الموسوي',
      customerPhone: '07804521900',
      customerAddress: 'حي الحسين',
    },
    babilNoon
  );
  assert.equal(valid.ok, true);
});

test('grocery list order stays hidden from couriers until merchant prices and customer approves', () => {
  const babilDayMs = Date.parse('2026-11-18T14:00:00+03:00');
  const base = createInitialAppState(babilDayMs);
  const produce = base.merchants.find((m) => m.category === 'produce')!;
  const courier = base.couriers[0];

  const created = createGroceryListOrderInState(
    base,
    {
      merchant: produce,
      groceryListText: '2 كيلو طماطة\n1 كيلو خيار\n2 كيلو بتيته',
      notes: 'يرجى اختيار خضار طازجة',
      customerName: 'سجاد الموسوي',
      customerPhone: '07804521900',
      customerAddress: 'حي الحسين',
    },
    babilDayMs + 5000
  );
  assert.equal(created.ok, true);
  assert.ok(created.order);
  assert.equal(created.order.orderType, 'grocery_list');
  assert.equal(getPrescriptionApprovalStatus(created.order), 'pending_pricing');
  assert.equal(
    filterCourierAvailableOrders(created.state.orders, courier).some(
      (o) => o.id === created.order!.id
    ),
    false
  );

  const priced = preparePrescriptionOrderInState(created.state, created.order.id, 11_500);
  assert.equal(priced.ok, true);
  assert.equal(getPrescriptionApprovalStatus(priced.order), 'pending_customer');
  assert.equal(priced.order!.subtotal, 11_500);
  assert.equal(
    filterCourierAvailableOrders(priced.state.orders, courier).some(
      (o) => o.id === created.order!.id
    ),
    false
  );

  const approved = approvePrescriptionQuoteInState(priced.state, created.order.id);
  assert.equal(approved.ok, true);
  assert.equal(getPrescriptionApprovalStatus(approved.order), 'approved');
  assert.equal(
    filterCourierAvailableOrders(approved.state.orders, courier).some(
      (o) => o.id === created.order!.id
    ),
    true
  );
});

test('market list order stays hidden from couriers until seller prices and customer approves', () => {
  const babilDayMs = Date.parse('2026-11-18T14:00:00+03:00');
  const base = createInitialAppState(babilDayMs);
  const supermarket = base.merchants.find((m) => m.category === 'supermarket')!;
  const courier = base.couriers[0];

  const created = createMarketListOrderInState(
    base,
    {
      merchant: supermarket,
      groceryListText: '2 بطل زيت\n5 كيلو تمن عنبر\n1 كارتون حليب',
      notes: 'توصيل سريع',
      customerName: 'سجاد الموسوي',
      customerPhone: '07804521900',
      customerAddress: 'حي الحسين',
    },
    babilDayMs + 8000
  );
  assert.equal(created.ok, true);
  assert.ok(created.order);
  assert.equal(created.order.orderType, 'market_list');
  assert.equal(getPrescriptionApprovalStatus(created.order), 'pending_pricing');
  assert.equal(
    filterCourierAvailableOrders(created.state.orders, courier).some(
      (o) => o.id === created.order!.id
    ),
    false
  );

  const createdMeta = getOrderStatusNotificationMeta(created.order, 'status_change');
  assert.match(createdMeta.title, /قائمة المشتريات/);

  const priced = preparePrescriptionOrderInState(created.state, created.order.id, 24_500);
  assert.equal(priced.ok, true);
  assert.equal(getPrescriptionApprovalStatus(priced.order), 'pending_customer');
  assert.equal(priced.order!.subtotal, 24_500);
  assert.equal(priced.order!.items[0].name, 'قائمة مشتريات مجهزة حسب الطلب');
  assert.equal(
    filterCourierAvailableOrders(priced.state.orders, courier).some(
      (o) => o.id === created.order!.id
    ),
    false
  );

  const pricedMeta = getOrderStatusNotificationMeta(priced.order!, 'merchant_confirmed');
  assert.match(pricedMeta.title, /قائمة مشترياتك/);

  const approved = approvePrescriptionQuoteInState(priced.state, created.order.id);
  assert.equal(approved.ok, true);
  assert.equal(getPrescriptionApprovalStatus(approved.order), 'approved');
  assert.equal(
    filterCourierAvailableOrders(approved.state.orders, courier).some(
      (o) => o.id === created.order!.id
    ),
    true
  );
});

test('customer rejecting priced grocery list or market list cancels order and keeps it hidden from couriers', () => {
  const babilDayMs = Date.parse('2026-11-18T14:00:00+03:00');
  const base = createInitialAppState(babilDayMs);
  const produce = base.merchants.find((m) => m.category === 'produce')!;
  const supermarket = base.merchants.find((m) => m.category === 'supermarket')!;
  const courier = base.couriers[0];

  const created = createGroceryListOrderInState(
    base,
    {
      merchant: produce,
      groceryListText: '3 كيلو طماطة\n1 كيلو بصل',
      customerName: 'سجاد الموسوي',
      customerPhone: '07804521900',
      customerAddress: 'حي الحسين',
    },
    babilDayMs + 10_000
  );
  const priced = preparePrescriptionOrderInState(created.state, created.order!.id, 9_000);
  const rejected = rejectPrescriptionQuoteInState(priced.state, created.order!.id);

  assert.equal(rejected.ok, true);
  assert.equal(rejected.order!.status, 'cancelled');
  assert.equal(getPrescriptionApprovalStatus(rejected.order), 'rejected');
  assert.equal(
    filterCourierAvailableOrders(rejected.state.orders, courier).some(
      (o) => o.id === created.order!.id
    ),
    false
  );

  const marketCreated = createMarketListOrderInState(
    base,
    {
      merchant: supermarket,
      groceryListText: '3 علب تونة\n2 معجون طماطة',
      customerName: 'سجاد الموسوي',
      customerPhone: '07804521900',
      customerAddress: 'حي الحسين',
    },
    babilDayMs + 20_000
  );
  const marketPriced = preparePrescriptionOrderInState(
    marketCreated.state,
    marketCreated.order!.id,
    14_000
  );
  const marketRejected = rejectPrescriptionQuoteInState(
    marketPriced.state,
    marketCreated.order!.id
  );

  assert.equal(marketRejected.ok, true);
  assert.equal(marketRejected.order!.status, 'cancelled');
  assert.equal(getPrescriptionApprovalStatus(marketRejected.order), 'rejected');
  assert.equal(
    filterCourierAvailableOrders(marketRejected.state.orders, courier).some(
      (o) => o.id === marketCreated.order!.id
    ),
    false
  );
});

test('consecutive supermarket and grocery list orders generate unique IDs and target their respective stores', () => {
  const babilDayMs = Date.parse('2026-11-18T14:00:00+03:00');
  const base = createInitialAppState(babilDayMs);
  const supermarket = base.merchants.find((m) => m.category === 'supermarket')!;
  const produce = base.merchants.find((m) => m.category === 'produce')!;

  const marketOrder = createMarketListOrderInState(
    base,
    {
      merchant: supermarket,
      groceryListText: '2 بطل زيت\n5 كيلو تمن عنبر',
      customerName: 'سجاد الموسوي',
      customerPhone: '07804521900',
      customerAddress: 'حي الحسين',
    },
    babilDayMs + 50_000
  );
  assert.equal(marketOrder.ok, true);

  // Use identical timestamp to confirm collision avoidance across sequential custom orders
  const produceOrder = createGroceryListOrderInState(
    marketOrder.state,
    {
      merchant: produce,
      groceryListText: '2 كيلو طماطة\n1 كيلو خيار',
      customerName: 'سجاد الموسوي',
      customerPhone: '07804521900',
      customerAddress: 'حي الحسين',
    },
    babilDayMs + 50_000
  );
  assert.equal(produceOrder.ok, true);
  assert.notEqual(produceOrder.order!.id, marketOrder.order!.id);
  assert.equal(
    produceOrder.state.orders.some(
      (o) => o.merchantId === supermarket.id && o.orderType === 'market_list'
    ),
    true
  );
  assert.equal(
    produceOrder.state.orders.some(
      (o) => o.merchantId === produce.id && o.orderType === 'grocery_list'
    ),
    true
  );
});

