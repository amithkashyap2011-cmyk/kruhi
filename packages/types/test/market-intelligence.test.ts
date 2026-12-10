import assert from 'node:assert/strict';
import test from 'node:test';
import {
  isTrainingEligible,
  summarizeMarketObservations,
  validateMarketObservation,
  type MarketObservation,
} from '../src/market-intelligence.ts';

const row = (overrides: Partial<MarketObservation> = {}): MarketObservation => ({
  id: 'agmarknet-2026-12-09-thirthahalli-rashi',
  commodity: 'Arecanut',
  market: 'Thirthahalli',
  district: 'Shivamogga',
  state: 'Karnataka',
  variety: 'Rashi',
  observationDate: '2026-12-09',
  minimumPrice: 44000,
  maximumPrice: 48000,
  modalPrice: 46000,
  averagePrice: null,
  currency: 'INR',
  unit: 'Quintal',
  statistic: 'MODAL',
  source: 'Test source',
  sourceUrl: null,
  verificationStatus: 'VERIFIED',
  dataClass: 'PRODUCTION',
  ...overrides,
});

const filters = {
  commodity: 'Arecanut',
  market: 'Thirthahalli',
  variety: 'Rashi',
  statistic: 'MODAL' as const,
  currency: 'INR' as const,
  unit: 'Quintal',
};

test('validates canonical market observation fields', () => {
  assert.equal(validateMarketObservation(row()), true);
  assert.equal(validateMarketObservation(row({ modalPrice: Number.NaN })), false);
  assert.equal(validateMarketObservation(row({ unit: '' })), false);
});

test('excludes quarantine, unverified and DEMO records from training', () => {
  assert.equal(isTrainingEligible(row()), true);
  assert.equal(isTrainingEligible(row({ verificationStatus: 'QUARANTINED' })), false);
  assert.equal(isTrainingEligible(row({ verificationStatus: 'UNVERIFIED' })), false);
  assert.equal(isTrainingEligible(row({ dataClass: 'DEMO' })), false);
});

test('calculates change only from compatible verified modal observations', () => {
  const summary = summarizeMarketObservations([
    row({ observationDate: '2026-12-08', modalPrice: 45000 }),
    row({ observationDate: '2026-12-09', modalPrice: 46000 }),
    row({ id: 'demo', observationDate: '2026-12-10', modalPrice: 999999, dataClass: 'DEMO' }),
    row({ id: 'wrong-unit', observationDate: '2026-12-10', modalPrice: 999999, unit: 'Kilogram' }),
    row({ id: 'quarantine', observationDate: '2026-12-10', modalPrice: 999999, verificationStatus: 'QUARANTINED' }),
  ], filters);
  assert.equal(summary.status, 'AVAILABLE');
  assert.equal(summary.latest?.modalPrice, 46000);
  assert.equal(summary.previousComparable?.modalPrice, 45000);
  assert.equal(summary.priceChange, 1000);
  assert.equal(summary.priceChangePercent, 1000 / 45000 * 100);
  assert.equal(summary.compatibleObservationCount, 2);
});

test('returns explicit unavailable instead of deriving metrics from incompatible or demo data', () => {
  const summary = summarizeMarketObservations([
    row({ dataClass: 'DEMO' }),
    row({ unit: 'Kilogram' }),
    row({ statistic: 'AVERAGE' }),
  ], filters);
  assert.equal(summary.status, 'UNAVAILABLE');
  assert.equal(summary.latest, null);
  assert.equal(summary.priceChange, null);
  assert.equal(summary.reason?.includes('No verified production observations'), true);
});
