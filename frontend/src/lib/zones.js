// ── Zone lookup helpers ──
//
// Loads zones.geojson (served from /data/zones.geojson and precached by
// workbox for offline use) and provides:
//   • point-in-zone lookup (@turf/boolean-point-in-polygon, when polygons exist)
//   • zone info by id
//   • all zones / all features
//
// STATUS: zones.geojson currently contains null-geometry placeholders (no
// barangay polygon data available yet). pointInZone() returns { zone: null,
// confirmed: false } for every point until real polygons are dissolved via
// scripts/dissolve-zones.mjs.
//
// Do NOT hardcode zone geometry or barangay names in this file.
// All zone metadata comes from zones.config.js + zones.geojson.

import {
  ZONE_CONFIG,
  UNCONFIRMED_COLOR as _UNCONFIRMED_COLOR,
  getZone,
} from '../data/zones.config.js';

export const UNCONFIRMED_COLOR = _UNCONFIRMED_COLOR;

let zonesGeoJson = null;
let loadPromise = null;
let booleanPointInPolygon = null;
let turfLoadAttempted = false;

// Lazily load zones.geojson from the public URL (precached by workbox).
export async function loadZones() {
  if (zonesGeoJson) return zonesGeoJson;
  if (loadPromise) return loadPromise;
  loadPromise = (async () => {
    try {
      const res = await fetch('/data/zones.geojson', { cache: 'force-cache' });
      if (!res.ok) throw new Error(`HTTP ${res.status} loading zones.geojson`);
      zonesGeoJson = await res.json();
    } catch (err) {
      console.warn('[zones] Failed to load zones.geojson:', err.message);
      zonesGeoJson = { type: 'FeatureCollection', features: [] };
    }
    return zonesGeoJson;
  })();
  return loadPromise;
}

async function loadTurf() {
  if (turfLoadAttempted) return booleanPointInPolygon;
  turfLoadAttempted = true;
  try {
    const turf = await import('@turf/boolean-point-in-polygon');
    booleanPointInPolygon = turf.default || turf.booleanPointInPolygon;
  } catch {
    // @turf not installed — cannot do real point-in-polygon yet.
  }
  return booleanPointInPolygon;
}

// Return all zone features (with geometry if available, null otherwise).
export function zoneFeatures() {
  return zonesGeoJson ? zonesGeoJson.features || [] : [];
}

// Point-in-polygon lookup. Returns:
//   { zone: <zone id or null>, zoneInfo: <zone config or null>, confirmed: <bool>, feature: <geojson feature or null> }
// confirmed is false when the feature has null geometry (no polygon data) or
// no feature contains the point.
export async function pointInZone(lat, lng) {
  await loadZones();
  const turf = await loadTurf();
  const point = { type: 'Point', coordinates: [lng, lat] };

  if (!turf) {
    return {
      zone: null,
      zoneInfo: null,
      confirmed: false,
      feature: null,
      reason: 'no_turf',
    };
  }

  const features = zonesGeoJson.features || [];
  for (const feature of features) {
    if (!feature.geometry) continue;
    try {
      const inside = turf(point, feature.geometry);
      if (inside) {
        const props = feature.properties || {};
        const zoneId = props.id;
        return {
          zone: zoneId,
          zoneInfo: getZone(zoneId),
          confirmed:
            props.status !== 'unverified' &&
            props.status !== 'disputed' &&
            props.status !== 'unassigned',
          feature,
        };
      }
    } catch {
      // skip malformed feature
    }
  }

  return {
    zone: null,
    zoneInfo: null,
    confirmed: false,
    feature: null,
    reason: 'not_in_any_zone',
  };
}

// Get zone config + color for display.
export function zoneDisplay(zoneId) {
  const zone = getZone(zoneId);
  if (!zone) return null;
  return {
    id: zone.id,
    name: zone.name,
    color: zone.color,
    color_name: zone.color_name,
    status: zone.status,
    barangays: zone.barangays,
  };
}

// Neutral "not confirmed" style (gray) for disputed/unassigned features.
export function unconfirmedStyle() {
  return { color: UNCONFIRMED_COLOR };
}

export { ZONE_CONFIG };
