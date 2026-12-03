import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { estimateFareByZone, estimateFareFlat } from '../../src/lib/fare-helper.js';

describe('fare-helper (no polygon data)', () => {
  const origin = { lat: 14.83, lng: 120.28 };
  const destination = { lat: 14.84, lng: 120.29 };

  it('estimateFareByZone returns zone_not_confirmed true without polygons', async () => {
    const result = await estimateFareByZone(origin, destination, 'regular');
    assert.equal(result.zone_not_confirmed, true);
    assert.equal(result.origin_zone, null);
    assert.equal(result.destination_zone, null);
    assert.equal(result.crosses_zones, false);
    assert.equal(result.origin_confirmed, false);
    assert.equal(result.destination_confirmed, false);
  });

  it('estimateFareByZone returns an estimated fare', async () => {
    const result = await estimateFareByZone(origin, destination, 'regular');
    assert.ok(Number.isFinite(result.estimated_fare));
    assert.equal(result.estimated_fare, 30.0);
  });

  it('estimateFareByZone applies PWD discount', async () => {
    const result = await estimateFareByZone(origin, destination, 'pwd');
    assert.equal(result.estimated_fare, 24.0);
  });

  it('estimateFareByZone includes distance in meters', async () => {
    const result = await estimateFareByZone(origin, destination, 'regular');
    assert.ok(Number.isFinite(result.distance_m));
    assert.ok(result.distance_m > 0);
  });

  it('estimateFareFlat returns base fare', () => {
    assert.equal(estimateFareFlat(0, 'regular'), 30.0);
    assert.equal(estimateFareFlat(1000, 'pwd'), 24.0);
  });
});
