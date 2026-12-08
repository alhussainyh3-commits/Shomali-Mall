import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateDistanceKm,
  getGeolocationErrorMessage,
  resolveShomaliLocation,
  toMapPinCoordinates,
} from './geolocation.ts';
import { SHOMALI_CENTER } from './tracking.ts';

test('calculateDistanceKm returns ~0 for identical coordinates and accurate km distance', () => {
  assert.equal(calculateDistanceKm(SHOMALI_CENTER, SHOMALI_CENTER), 0);
  const baghdad: [number, number] = [33.3152, 44.3661];
  const dist = calculateDistanceKm(SHOMALI_CENTER, baghdad);
  assert.ok(dist > 110 && dist < 135, `Expected ~123km, got ${dist}`);
});

test('resolveShomaliLocation detects nearest neighborhood inside Al-Shomali', () => {
  const result = resolveShomaliLocation({
    lat: 32.3323,
    lng: 44.9139,
    accuracyMeters: 18,
  });

  assert.equal(result.isInsideShomali, true);
  assert.equal(result.nearestNeighborhood, 'حي المعلمين');
  assert.ok(result.formattedAddress.includes('حي المعلمين'));
  assert.ok(result.formattedAddress.includes('32.3323'));
});

test('resolveShomaliLocation formats external GPS coordinates clearly', () => {
  const result = resolveShomaliLocation({
    lat: 33.3152,
    lng: 44.3661,
  });

  assert.equal(result.isInsideShomali, false);
  assert.ok(result.distanceKmFromShomali > 100);
  assert.ok(result.formattedAddress.includes('موقعي الحالي GPS'));
  assert.ok(result.formattedAddress.includes('33.3152, 44.3661'));
});

test('toMapPinCoordinates uses exact GPS inside Al-Shomali and falls back outside', () => {
  const inside = toMapPinCoordinates({ lat: 32.3295, lng: 44.9175 }, 'حي الحسين');
  assert.deepEqual(inside, [32.3295, 44.9175]);

  const outside = toMapPinCoordinates({ lat: 33.3152, lng: 44.3661 }, 'حي العسكري');
  assert.deepEqual(outside, [32.3313, 44.9232]);
});

test('getGeolocationErrorMessage returns clear Arabic errors for permission/unavailable/timeout', () => {
  assert.ok(getGeolocationErrorMessage(1).includes('رفض'));
  assert.ok(getGeolocationErrorMessage(2).includes('GPS'));
  assert.ok(getGeolocationErrorMessage(3).includes('مهلة'));
});
