/**
 * Dissolve Olongapo barangay polygons into zone polygons.
 *
 * ONE-TIME SCRIPT — run once when barangay polygon data is available.
 *
 * REQUIRED INPUT (you must provide this file):
 *   scripts/input/olongapo-barangays.geojson
 *     A FeatureCollection of barangay boundary polygons for Olongapo City.
 *     Each feature must have a `properties.brgy_name` (or `properties.name`)
 *     field matching a barangay name in frontend/src/data/zones.config.js.
 *
 *   Sources to try:
 *     • OpenStreetMap: https://overpass-api.de/api/interpreter
 *       query: area[name="Olongapo City"]; relation[type=boundary][boundary=administrative](area);
 *         out body; >; out skel qt;
 *       then extract admin_level=barangay relations and convert to GeoJSON.
 *     • Philippine Statistics Authority (PSA) / NAMRIA administrative boundaries.
 *     • City of Olongapo GIS office.
 *
 *   Cite the source and download date in DATA_SOURCES.md.
 *
 * REQUIRED INSTALL (run once in this repo root):
 *   npm install @turf/turf @turf/union
 *
 * USAGE:
 *   node scripts/dissolve-zones.mjs
 *
 * OUTPUT:
 *   frontend/src/data/zones.geojson
 *     FeatureCollection with one dissolved polygon per zone, plus gray
 *     features for disputed and unassigned barangays.
 *
 * STATUS: Not yet run — no barangay polygon GeoJSON exists in the repo.
 *         Until then, frontend/src/data/zones.geojson contains placeholder
 *         features with null geometries (no made-up shapes).
 */

import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";

const ROOT = resolve(process.cwd());
const INPUT_PATH = resolve(ROOT, "scripts", "input", "olongapo-barangays.geojson");
const OUTPUT_PATH = resolve(
  ROOT,
  "frontend",
  "public",
  "data",
  "zones.geojson"
);

import { ZONE_CONFIG, allAssignedBarangays } from "../frontend/src/data/zones.config.js";

const UNCONFIRMED_COLOR = "#9CA3AF";

function loadInput() {
  if (!existsSync(INPUT_PATH)) {
    throw new Error(
      `Missing required input file: ${INPUT_PATH}\n` +
        "Provide Olongapo barangay polygon GeoJSON (see script header for sources)."
    );
  }
  return JSON.parse(readFileSync(INPUT_PATH, "utf8"));
}

function findBarangayFeature(features, barangayName) {
  for (const f of features) {
    const props = f.properties || {};
    const brgy =
      props.brgy_name || props.name || props.BrgyName || props.BRGY_NAME;
    if (brgy && String(brgy).trim().toLowerCase() === barangayName.toLowerCase()) {
      return f;
    }
  }
  return null;
}

async function unionFeatures(feats, zoneLabel) {
  if (feats.length === 0) return null;
  if (feats.length === 1) return feats[0].geometry;
  const { union } = await import("@turf/union");
  try {
    const result = union({
      type: "FeatureCollection",
      features: feats,
    });
    return result.geometry || result;
  } catch (err) {
    throw new Error(`Failed to union polygons for ${zoneLabel}: ${err.message}`);
  }
}

export default async function dissolve() {
  const input = loadInput();
  const features = input.features || [];

  const zoneFeatures = [];

  for (const zone of ZONE_CONFIG.zones) {
    const feats = [];
    const missing = [];

    for (const brgy of zone.barangays) {
      const f = findBarangayFeature(features, brgy);
      if (f && f.geometry) feats.push(f);
      else missing.push(brgy);
    }

    if (feats.length === 0) {
      // No polygon data for this zone — emit a null-geometry placeholder.
      zoneFeatures.push({
        type: "Feature",
        geometry: null,
        properties: {
          id: zone.id,
          name: zone.name,
          color: zone.color,
          color_name: zone.color_name,
          barangays: zone.barangays,
          terminals: zone.terminals || [],
          source: zone.source,
          status: zone.status,
          last_checked: zone.last_checked,
          missing_barangays: missing,
        },
      });
      continue;
    }

    console.log(`  ${zone.name}: ${feats.length} feature(s) dissolved (missing: ${missing.join(", ") || "none"})`);
    const dissolved = await unionFeatures(feats, zone.name);

    zoneFeatures.push({
      type: "Feature",
      geometry: dissolved,
      properties: {
        id: zone.id,
        name: zone.name,
        color: zone.color,
        color_name: zone.color_name,
        barangays: zone.barangays,
        terminals: zone.terminals || [],
        source: zone.source,
        status: zone.status,
        last_checked: zone.last_checked,
        dissolved_from: feats.length,
        missing_barangays: missing,
      },
    });
  }

  // Disputed barangays — each as its own gray feature (never merged into a zone).
  for (const zone of ZONE_CONFIG.zones) {
    if (!zone.disputed_barangays) continue;
    for (const d of zone.disputed_barangays) {
      const f = findBarangayFeature(features, d.name);
      zoneFeatures.push({
        type: "Feature",
        geometry: f && f.geometry ? f.geometry : null,
        properties: {
          id: `disputed-${zone.id}-${d.name.toLowerCase().replace(/\s+/g, "-")}`,
          name: `Disputed: ${d.name}`,
          color: UNCONFIRMED_COLOR,
          color_name: "Gray (disputed)",
          barangays: [d.name],
          terminals: [],
          source:
            "Provided by project author (table); listed under Zone 3 only in local route guides",
          status: "disputed",
          last_checked: null,
          note: d.note,
        },
      });
    }
  }

  // Unassigned barangays — one gray feature grouping all unassigned names.
  const unassigned = ZONE_CONFIG.unassigned_barangays_to_check;
  const unassignedFeats = [];
  const unassignedMissing = [];
  for (const brgy of unassigned) {
    const f = findBarangayFeature(features, brgy);
    if (f && f.geometry) unassignedFeats.push(f);
    else unassignedMissing.push(brgy);
  }

  let unassignedGeom = null;
  if (unassignedFeats.length === 1) {
    unassignedGeom = unassignedFeats[0].geometry;
  } else if (unassignedFeats.length > 1) {
    unassignedGeom = await unionFeatures(unassignedFeats, "unassigned barangays");
  }

  zoneFeatures.push({
    type: "Feature",
    geometry: unassignedGeom,
    properties: {
      id: "unassigned-barangays",
      name: "Unassigned barangays (not confirmed)",
      color: UNCONFIRMED_COLOR,
      color_name: "Gray (unassigned)",
      barangays: unassigned,
      terminals: [],
      source: "Provided by project author (list); verify against PSA/city data",
      status: "unassigned",
      last_checked: null,
      missing_barangays: unassignedMissing,
    },
  });

  const output = {
    type: "FeatureCollection",
    city: ZONE_CONFIG.city,
    version: ZONE_CONFIG.version,
    generated_at: new Date().toISOString(),
    note:
      "Barangay polygons dissolved into zones. Zones without polygon data have " +
      "null geometry — do not render approximate shapes.",
    features: zoneFeatures,
  };

  writeFileSync(OUTPUT_PATH, JSON.stringify(output, null, 2));
  console.log(`✅ Wrote ${OUTPUT_PATH} with ${zoneFeatures.length} features`);
}

dissolve().catch((err) => {
  console.error("❌", err.message);
  process.exit(1);
});
