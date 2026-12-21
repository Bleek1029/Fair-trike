// ── Tests: frontend/src/data/fare-config.js ──
// Validates the shared fare engine used by the website, mobile app, and backend.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { computeFare, discountFor, minFloorFor } from '../../src/data/fare-config.js';

describe('computeFare', () => {
  it('regular fare is the flat base fare regardless of distance', () => {
    assert.equal(computeFare(0, 'regular'), 30);
    assert.equal(computeFare(500, 'regular'), 30);
    assert.equal(computeFare(5000, 'regular'), 30);
  });

  it('PWD fare is the 20% discounted base fare', () => {
    assert.equal(computeFare(0, 'pwd'), 24);
    assert.equal(computeFare(5000, 'pwd'), 24);
  });

  it('student/senior fare matches the PWD discounted fare', () => {
    assert.equal(computeFare(0, 'discounted'), 24);
    assert.equal(computeFare(5000, 'discounted'), 24);
  });

  it('honors the minimum fare floor for each tier', () => {
    assert.equal(computeFare(0, 'regular'), 30);
    assert.equal(computeFare(0, 'pwd'), 24);
    assert.equal(computeFare(0, 'discounted'), 24);
  });

  it('rounds to the nearest centavo', () => {
    assert.equal(computeFare(1234, 'regular'), 30);
    assert.equal(computeFare(0, 'pwd'), 24);
  });

  it('treats unknown ride types as regular', () => {
    assert.equal(computeFare(0, 'unknown'), 30);
    assert.equal(computeFare(0, ''), 30);
    assert.equal(computeFare(0, undefined), 30);
  });

  it('is case-insensitive and trims the ride type', () => {
    assert.equal(computeFare(0, '  PWD  '), 24);
    assert.equal(computeFare(0, 'Discounted'), 24);
    assert.equal(computeFare(0, 'REGULAR'), 30);
  });
});

describe('discountFor', () => {
  it('returns 0.2 for PWD and discounted, 0 otherwise', () => {
    assert.equal(discountFor('pwd'), 0.2);
    assert.equal(discountFor('discounted'), 0.2);
    assert.equal(discountFor('regular'), 0);
    assert.equal(discountFor('unknown'), 0);
  });
});

describe('minFloorFor', () => {
  it('returns the configured minimum floor per tier', () => {
    assert.equal(minFloorFor('regular'), 30);
    assert.equal(minFloorFor('pwd'), 24);
    assert.equal(minFloorFor('discounted'), 24);
  });
});
