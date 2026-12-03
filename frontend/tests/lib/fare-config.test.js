import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  computeFare,
  FARE_CONFIG,
  discountFor,
  minFloorFor,
} from '../../src/data/fare-config.js';

describe('fare-config', () => {
  it('exports the expected config shape', () => {
    assert.equal(FARE_CONFIG.city, 'Olongapo City');
    assert.equal(FARE_CONFIG.base_fare, 30.0);
    assert.equal(FARE_CONFIG.per_km_rate, 0.0);
    assert.equal(FARE_CONFIG.discounts.pwd, 0.2);
    assert.equal(FARE_CONFIG.discounts.discounted, 0.2);
    assert.equal(FARE_CONFIG.min_floors.regular, 30.0);
    assert.equal(FARE_CONFIG.min_floors.pwd, 24.0);
    assert.equal(FARE_CONFIG.min_floors.discounted, 24.0);
  });

  it('computeFare returns base fare for regular with zero distance', () => {
    assert.equal(computeFare(0, 'regular'), 30.0);
  });

  it('computeFare applies 20% PWD discount', () => {
    assert.equal(computeFare(1000, 'pwd'), 24.0);
  });

  it('computeFare applies 20% discounted (student/senior) discount', () => {
    assert.equal(computeFare(1000, 'discounted'), 24.0);
  });

  it('computeFare never drops below min floor', () => {
    assert.equal(computeFare(0, 'pwd'), 24.0);
    assert.equal(computeFare(0, 'discounted'), 24.0);
    assert.equal(computeFare(0, 'regular'), 30.0);
  });

  it('computeFare rounds to cents', () => {
    assert.equal(computeFare(333, 'regular'), 30.0);
  });

  it('discountFor returns the discount fraction', () => {
    assert.equal(discountFor('pwd'), 0.2);
    assert.equal(discountFor('discounted'), 0.2);
    assert.equal(discountFor('regular'), 0);
    assert.equal(discountFor('unknown'), 0);
  });

  it('minFloorFor returns the min floor', () => {
    assert.equal(minFloorFor('pwd'), 24.0);
    assert.equal(minFloorFor('discounted'), 24.0);
    assert.equal(minFloorFor('regular'), 30.0);
    assert.equal(minFloorFor('unknown'), 30.0);
  });
});
