import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { pointInZone, zoneDisplay, unconfirmedStyle } from '../../src/lib/zones.js';

describe('pointInZone (placeholder geometries)', () => {
  it('returns zone null and not confirmed when no polygon data', async () => {
    const result = await pointInZone(14.83, 120.28);
    assert.equal(result.zone, null);
    assert.equal(result.confirmed, false);
    assert.equal(result.feature, null);
  });

  it('zoneDisplay returns null for unknown id', () => {
    assert.equal(zoneDisplay('zone-99'), null);
  });

  it('unconfirmedStyle returns gray color', () => {
    assert.equal(unconfirmedStyle().color, '#9CA3AF');
  });
});
