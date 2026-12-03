// Server-side fare policy — single source of truth for pricing on the API.
// Rates live in fare-config.js (mirrored in frontend/src/data/fare-config.js
// for offline use). Keep both in sync.

import { computeFare as _computeFare, FARE_CONFIG } from './fare-config.js';

// Fare tiers accepted by POST /api/rides (ride_type).
export const RIDE_TYPES = ['regular', 'pwd', 'discounted'];

// Backward-compatible aliases so existing imports keep working.
export const FARE = {
  base: FARE_CONFIG.base_fare,
  discounts: FARE_CONFIG.discounts,
  minFloors: FARE_CONFIG.min_floors,
};

// Coerce a client-supplied ride type to a known tier (defaults to full fare).
export function normalizeRideType(value) {
  const type = String(value ?? '').trim().toLowerCase();
  return RIDE_TYPES.includes(type) ? type : 'regular';
}

// Fare from a distance in meters for the given tier.
// Distance-based pricing removed — flat base fare only (per_km_rate = 0).
// PWD / student-senior tiers apply the mandatory 20% discount:
// ₱30.00 × 0.20 = ₱6.00 deducted → ₱24.00 to pay.
export function computeFare(distanceMeters, rideType = 'regular') {
  return _computeFare(distanceMeters, rideType);
}

// ── Zone-aware fare estimate ────────────────────────────────────────
//
// Given origin and destination { lat, lng }, returns:
//   • origin zone id (or null)
//   • destination zone id (or null)
//   • whether the trip crosses zones
//   • estimated fare (PHP)
//   • zone_not_confirmed flag when either point is in an unconfirmed area
//
// Point-in-zone lookup uses zones.geojson (dissolved barangay polygons) if
// available on the server. Until real polygon data is provided via
// scripts/dissolve-zones.mjs, every point returns zone: null with
// zone_not_confirmed = true, and the fare is still returned as an estimate.
//
// Fares are ESTIMATES only, not official quotations.

import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';

let zonesGeoJson = null;
let zonesLoadAttempted = false;

function loadZonesGeoJson() {
  if (zonesLoadAttempted) return zonesGeoJson;
  zonesLoadAttempted = true;
  // The zones.geojson lives in the frontend data dir. Try a few relative paths.
  const candidatePaths = [
    resolve(process.cwd(), 'frontend', 'src', 'data', 'zones.geojson'),
    resolve(__dirname, '..', 'frontend', 'src', 'data', 'zones.geojson'),
  ];
  for (const p of candidatePaths) {
    if (existsSync(p)) {
      try {
        zonesGeoJson = JSON.parse(readFileSync(p, 'utf8'));
        return zonesGeoJson;
      } catch {
        // ignore, try next path
      }
    }
  }
  return null;
}

let booleanPointInPolygon = null;
let turfLoadAttempted = false;

async function loadTurf() {
  if (turfLoadAttempted) return booleanPointInPolygon;
  turfLoadAttempted = true;
  try {
    const turf = await import('@turf/boolean-point-in-polygon');
    booleanPointInPolygon = turf.default || turf.booleanPointInPolygon;
  } catch {
    // @turf not installed — point-in-zone unavailable on server.
  }
  return booleanPointInPolygon;
}

function pointInZoneFeature(lat, lng, features) {
  if (!booleanPointInPolygon || !features) return null;
  const point = { type: 'Point', coordinates: [lng, lat] };
  for (const feature of features) {
    if (!feature.geometry) continue;
    try {
      if (booleanPointInPolygon(point, feature.geometry)) return feature;
    } catch {
      // skip malformed feature
    }
  }
  return null;
}

function zoneConfirmed(status) {
  return status !== 'unverified' && status !== 'disputed' && status !== 'unassigned';
}

export async function computeFareByZone(origin, destination, rideType = 'regular') {
  const gj = loadZonesGeoJson();
  const features = gj ? gj.features : [];
  const turf = await loadTurf();

  const originFeature = turf ? pointInZoneFeature(origin.lat, origin.lng, features) : null;
  const destFeature = turf ? pointInZoneFeature(destination.lat, destination.lng, features) : null;

  const originZoneId = originFeature ? originFeature.properties?.id : null;
  const destZoneId = destFeature ? destFeature.properties?.id : null;
  const originConfirmed = originFeature ? zoneConfirmed(originFeature.properties?.status) : false;
  const destConfirmed = destFeature ? zoneConfirmed(destFeature.properties?.status) : false;
  const zoneNotConfirmed = !originConfirmed || !destConfirmed;

  const crossesZones =
    originZoneId && destZoneId && originZoneId !== destZoneId
      ? true
      : false;

  // Haversine distance for per-km component.
  const toRad = (d) => (d * Math.PI) / 180;
  const R = 6371000;
  const dLat = toRad(destination.lat - origin.lat);
  const dLng = toRad(destination.lng - origin.lng);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(origin.lat)) * Math.cos(toRad(destination.lat)) *
    Math.sin(dLng / 2) ** 2;
  const distanceM = 2 * R * Math.asin(Math.sqrt(a));

  const fare = _computeFare(distanceM, rideType);

  return {
    origin_zone: originZoneId,
    origin_zone_info: originFeature ? originFeature.properties : null,
    origin_confirmed: originConfirmed,
    destination_zone: destZoneId,
    destination_zone_info: destFeature ? destFeature.properties : null,
    destination_confirmed: destConfirmed,
    crosses_zones: crossesZones,
    zone_not_confirmed: zoneNotConfirmed,
    distance_m: Math.round(distanceM),
    estimated_fare: fare,
    ride_type: rideType,
    note:
      zoneNotConfirmed
        ? 'One or both points are in an unconfirmed zone — fare is an estimate only.'
        : 'Fare is an estimate, not an official quotation.',
  };
}

export { computeFare as default };
