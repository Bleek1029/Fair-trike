// ── Zone-aware fare helper (client copy, offline-capable) ──
//
// Given origin and destination coordinates, returns:
//   • origin zone id (or null)
//   • destination zone id (or null)
//   • whether the trip crosses zones
//   • estimated fare (PHP)
//   • "zone not confirmed" flag when either point is in an unconfirmed area
//
// Relies on pointInZone() from ./zones.js, which needs real barangay polygons
// (zones.geojson) to work. Until then, every point returns zone: null with
// confirmed: false, and the fare is returned with zoneNotConfirmed = true.
//
// Fares are ESTIMATES only, not official quotations.

import { computeFare } from '../data/fare-config.js';
import { pointInZone, zoneDisplay, ZONE_CONFIG } from './zones.js';

let _pointInZone = null;

// Resolve a single point to its zone.
async function resolvePoint(lat, lng) {
  if (!_pointInZone) {
    const mod = await import('./zones.js');
    _pointInZone = mod.pointInZone;
  }
  return _pointInZone(lat, lng);
}

// Estimate fare for origin → destination.
export async function estimateFareByZone(origin, destination, rideType = "regular") {
  const [originZone, destZone] = await Promise.all([
    resolvePoint(origin.lat, origin.lng),
    resolvePoint(destination.lat, destination.lng),
  ]);

  const originConfirmed = originZone.confirmed;
  const destConfirmed = destZone.confirmed;
  const zoneNotConfirmed = !originConfirmed || !destConfirmed;

  const originId = originZone.zone;
  const destId = destZone.zone;
  const crossesZones =
    originId && destId && originId !== destId
      ? true
      : originId && !destId
        ? false // destination unknown — can't confirm crossing
        : !originId && destId
          ? false // origin unknown
          : false;

  // Distance (haversine) for per-km component.
  const toRad = (d) => (d * Math.PI) / 180;
  const R = 6371000;
  const dLat = toRad(destination.lat - origin.lat);
  const dLng = toRad(destination.lng - origin.lng);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(origin.lat)) * Math.cos(toRad(destination.lat)) *
    Math.sin(dLng / 2) ** 2;
  const distanceM = 2 * R * Math.asin(Math.sqrt(a));

  const fare = computeFare(distanceM, rideType);

  return {
    origin_zone: originId,
    origin_zone_info: originId ? zoneDisplay(originId) : null,
    origin_confirmed: originConfirmed,
    destination_zone: destId,
    destination_zone_info: destId ? zoneDisplay(destId) : null,
    destination_confirmed: destConfirmed,
    crosses_zones: crossesZones,
    zone_not_confirmed: zoneNotConfirmed,
    distance_m: Math.round(distanceM),
    estimated_fare: fare,
    ride_type: rideType,
    note:
      zoneNotConfirmed
        ? "One or both points are in an unconfirmed zone — fare is an estimate only."
        : "Fare is an estimate, not an official quotation.",
  };
}

// Backward-compatible flat-fare estimate (no zone info).
export function estimateFareFlat(distanceMeters, rideType = "regular") {
  return computeFare(distanceMeters, rideType);
}

export { ZONE_CONFIG };
