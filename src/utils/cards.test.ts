import test from 'node:test';
import assert from 'node:assert/strict';
import { isValidIraqiPhone, normalizeDigits } from './cards';

test('normalizeDigits converts Arabic-Indic and Persian digits and strips non-digits', () => {
  assert.equal(normalizeDigits('٠٧٨٠-٤٥٢-١٩٠٠'), '07804521900');
  assert.equal(normalizeDigits('۰۷۷۱ ۹۹۸ ۸۲۲۱'), '07719988221');
});

test('isValidIraqiPhone validates 11-digit Iraqi mobile numbers', () => {
  assert.equal(isValidIraqiPhone('07804521900'), true);
  assert.equal(isValidIraqiPhone('0771-998-8221'), true);
  assert.equal(isValidIraqiPhone('07501234567'), true);
  assert.equal(isValidIraqiPhone('0780123'), false);
  assert.equal(isValidIraqiPhone('01234567890'), false);
});
