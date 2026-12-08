import test from 'node:test';
import assert from 'node:assert/strict';
import {
  APP_DELIVERY_COMMISSION_RATE,
  COURIER_ADMIN_DEBT_LIMIT_IQD,
  MAX_DELIVERY_FEE_IQD,
  MAX_DELIVERY_RANGE_KM,
  OUT_OF_RANGE_ERROR_MESSAGE,
  ROAD_TORTUOSITY_FACTOR,
  calculateDeliveryFeeByDistance,
  calculateDeliveryFeeSplit,
  calculateRoadDistanceKm,
  evaluateOrderDeliveryQuote,
  getCourierSettlementBlockStatus,
} from './deliveryPricing';
import { computeDistanceKm } from './tracking';

test('calculateRoadDistanceKm multiplies Haversine distance by 1.3 tortuosity factor', () => {
  const store: [number, number] = [32.2889, 44.8639];
  const customer: [number, number] = [32.3339, 44.8639]; // ~5.0 km straight north
  const rawKm = computeDistanceKm(store, customer);
  const { straightLineKm, roadDistanceKm } = calculateRoadDistanceKm(store, customer);

  assert.equal(ROAD_TORTUOSITY_FACTOR, 1.3);
  assert.equal(straightLineKm, Number(rawKm.toFixed(2)));
  assert.equal(roadDistanceKm, Number((rawKm * 1.3).toFixed(2)));
});

test('calculateDeliveryFeeByDistance implements exact 0-3km=1000, +250/km ceil, max 5000 formula', () => {
  assert.equal(calculateDeliveryFeeByDistance(0), 1000);
  assert.equal(calculateDeliveryFeeByDistance(1.2), 1000);
  assert.equal(calculateDeliveryFeeByDistance(3), 1000);
  assert.equal(calculateDeliveryFeeByDistance(3.01), 1250);
  assert.equal(calculateDeliveryFeeByDistance(4), 1250);
  assert.equal(calculateDeliveryFeeByDistance(4.2), 1500);
  assert.equal(calculateDeliveryFeeByDistance(10), 2750);
  assert.equal(calculateDeliveryFeeByDistance(18.5), 5000);
  assert.equal(calculateDeliveryFeeByDistance(19), 5000);
  assert.equal(calculateDeliveryFeeByDistance(20), MAX_DELIVERY_FEE_IQD);
});

test('calculateDeliveryFeeSplit splits 20% to app and 80% to courier accurately', () => {
  assert.equal(APP_DELIVERY_COMMISSION_RATE, 0.2);

  const s1 = calculateDeliveryFeeSplit(1000);
  assert.equal(s1.appDeliveryCommission, 200);
  assert.equal(s1.courierShare, 800);

  const s2 = calculateDeliveryFeeSplit(2500);
  assert.equal(s2.appDeliveryCommission, 500);
  assert.equal(s2.courierShare, 2000);

  const s3 = calculateDeliveryFeeSplit(5000);
  assert.equal(s3.appDeliveryCommission, 1000);
  assert.equal(s3.courierShare, 4000);
});

test('evaluateOrderDeliveryQuote allows orders within 20 km and rejects >20 km with exact Arabic message', () => {
  assert.equal(MAX_DELIVERY_RANGE_KM, 20);
  const storeCoords = { lat: 32.2889, lng: 44.8639 };

  // Within 3 km (~0.6 km road)
  const nearby = evaluateOrderDeliveryQuote({
    storeCoords,
    customerCoords: { lat: 32.2925, lng: 44.8639 },
  });
  assert.equal(nearby.ok, true);
  assert.equal(nearby.outOfRange, false);
  assert.equal(nearby.deliveryFee, 1000);
  assert.equal(nearby.appDeliveryCommission, 200);
  assert.equal(nearby.courierShare, 800);

  // Around 10 km road (~7.7 km straight line -> ~0.069 deg latitude)
  const medium = evaluateOrderDeliveryQuote({
    storeCoords,
    customerCoords: { lat: 32.358, lng: 44.8639 },
  });
  assert.equal(medium.ok, true);
  assert.ok(medium.distanceKm > 9 && medium.distanceKm < 11);
  assert.equal(
    medium.deliveryFee,
    Math.min(5000, 1000 + Math.ceil(medium.distanceKm - 3) * 250)
  );
  assert.equal(medium.appDeliveryCommission + medium.courierShare, medium.deliveryFee);

  // Farther than 20 km road (~18 km straight line -> ~23.4 km road)
  const far = evaluateOrderDeliveryQuote({
    storeCoords,
    customerCoords: { lat: 32.455, lng: 44.8639 },
  });
  assert.equal(far.ok, false);
  assert.equal(far.outOfRange, true);
  assert.ok(far.distanceKm > 20);
  assert.equal(far.error, OUT_OF_RANGE_ERROR_MESSAGE);
  assert.equal(far.error, 'عذرًا، موقعك خارج نطاق التوصيل الحالي');
});

test('getCourierSettlementBlockStatus blocks courier at >= 150,000 IQD debt and unblocks after settlement', () => {
  assert.equal(COURIER_ADMIN_DEBT_LIMIT_IQD, 150_000);

  const below = getCourierSettlementBlockStatus({
    cashDueToAdmin: 149_500,
    collectedCashTotal: 160_000,
    deliveryWagesTaken: 10_500,
    walletBalance: 10_500,
  });
  assert.equal(below.isBlockedByDebtLimit, false);
  assert.equal(below.remainingBeforeLimit, 500);

  const atLimit = getCourierSettlementBlockStatus({
    cashDueToAdmin: 150_000,
    collectedCashTotal: 170_000,
    deliveryWagesTaken: 20_000,
    walletBalance: 20_000,
  });
  assert.equal(atLimit.isBlockedByDebtLimit, true);
  assert.equal(atLimit.remainingBeforeLimit, 0);
  assert.ok(atLimit.warningMessage?.includes('150,000'));

  const settled = getCourierSettlementBlockStatus({
    cashDueToAdmin: 0,
    collectedCashTotal: 0,
    deliveryWagesTaken: 0,
    walletBalance: 0,
  });
  assert.equal(settled.isBlockedByDebtLimit, false);
  assert.equal(settled.remainingBeforeLimit, 150_000);
});

test('evaluateOrderDeliveryQuote respects OSRM roadDistanceKmOverride and reports distanceSource accurately', () => {
  const storeCoords = { lat: 32.3280975, lng: 44.9183294 };
  const customerCoords = { lat: 32.3324, lng: 44.9138 };

  const fallbackQuote = evaluateOrderDeliveryQuote({ storeCoords, customerCoords });
  assert.equal(fallbackQuote.ok, true);
  assert.equal(fallbackQuote.distanceSource, 'haversine_fallback');

  const osrmQuote = evaluateOrderDeliveryQuote({
    storeCoords,
    customerCoords,
    roadDistanceKmOverride: 6.4,
  });
  assert.equal(osrmQuote.ok, true);
  assert.equal(osrmQuote.distanceSource, 'osrm');
  assert.equal(osrmQuote.distanceKm, 6.4);
  assert.equal(osrmQuote.deliveryFee, 2000); // 1000 + ceil(3.4)*250 = 2000
  assert.equal(osrmQuote.appDeliveryCommission, 400);
  assert.equal(osrmQuote.courierShare, 1600);

  const osrmOutOfRange = evaluateOrderDeliveryQuote({
    storeCoords,
    customerCoords,
    roadDistanceKmOverride: 21.5,
  });
  assert.equal(osrmOutOfRange.ok, false);
  assert.equal(osrmOutOfRange.outOfRange, true);
  assert.equal(osrmOutOfRange.distanceSource, 'osrm');
  assert.equal(osrmOutOfRange.error, OUT_OF_RANGE_ERROR_MESSAGE);
});

