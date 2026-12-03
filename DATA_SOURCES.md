# Data Sources and Disclaimer — FairTrike Zone Map

## Zone-to-barangay mapping (UNVERIFIED)

The barangay-to-zone assignments below come from a table provided by the project
author. The origin of that table has **not** been checked against OCTD, TODA,
PSA, or official City of Olongapo data.

| Zone | Color | Barangays | Status |
|------|-------|-----------|--------|
| Zone 1 | Orange (#F97316) | Banicain, West Tapinac, New Ilalim | unverified |
| Zone 2 | Green (#16A34A) | East Tapinac, Kalaklan, Pag-asa, East Bajac-Bajac | unverified |
| Zone 3 | Blue (#2563EB) | Gordon Heights, Santa Rita, Mabayuan, Old Cabalan | unverified |
| Disputed | Gray (#9CA3AF) | West Bajac-Bajac | disputed |
| Unassigned | Gray (#9CA3AF) | Asinan, Barretto, New Cabalan, New Kababae, New Kalalake | unassigned |

- **West Bajac-Bajac** is listed under Zone 3 only "in local route guides". It is
  kept as its own gray "disputed" feature until confirmed with TODA/OCTD.
- **Asinan, Barretto, New Cabalan, New Kababae, New Kalalake** are unassigned.
  The full barangay list must be verified against PSA / city data before
  relying on it.

## Polygon boundaries — NOT YET AVAILABLE

No barangay boundary polygons exist in the repo. `frontend/src/data/zones.geojson`
currently contains **null-geometry placeholders** for every zone. No approximate
or invented shapes are drawn.

To generate real zone polygons, provide:

```
scripts/input/olongapo-barangays.geojson
```

A FeatureCollection of Olongapo City barangay boundary polygons, each feature
carrying a `properties.brgy_name` (or `properties.name`) matching a barangay
name in `frontend/src/data/zones.config.js`.

Suggested sources (pick one, then cite download date below):
- OpenStreetMap via Overpass API:
  https://overpass-api.de/api/interpreter
  Query: area[name="Olongapo City"]; relation[type=boundary][boundary=administrative](area);
         out body; >; out skel qt;
- Philippine Statistics Authority (PSA) / NAMRIA administrative boundaries.
- City of Olongapo GIS office.

Run: `node scripts/dissolve-zones.mjs` (requires `npm install @turf/turf @turf/union`).

| Dataset | Source | Download date | Status |
|---------|--------|---------------|--------|
| Barangay-to-zone table | Project author (table) | not recorded | unverified |
| Barangay polygons | faeldon/philippines-json-maps (medres), PSGC 2026-3q | 2026-12-03 | provided at scripts/input/olongapo-barangays.geojson (17 features) |
| TODA terminal GPS points | not yet obtained | — | missing (field collection needed) |

## Base map tiles

| Tiles | Source | Notes |
|-------|--------|-------|
| OpenFreeMap / OpenMapTiles (liberty style) | https://openfreemap.org/ | Vector base map; renders roads, walking paths, buildings, land use |
| OpenStreetMap raster tile cache (workbox) | https://tile.openstreetmap.org/ | Cached 30 days for offline fallback |

## Route / distance

- OSRM driving profile: https://router.project-osrm.org/ (backend proxy)
- Haversine great-circle fallback (padded 30% for tricycle road routing)

## Fares — ESTIMATES ONLY

- Base fare: ₱30.00 flag-down (flat; per-km rate currently ₱0/km)
- PWD / student-senior statutory discount: 20% → ₱24.00 minimum
- Fares returned by the zone-aware fare helper are **estimates**, not official
  quotations. Zone assignments are unverified; a "zone not confirmed" flag is
  returned when either endpoint is in an unconfirmed area.

## Affiliation disclaimer

FairTrike is **not affiliated with** the City of Olongapo, OCTD, any TODA,
or any government transport regulator. Zone boundaries, terminal locations, and
fares shown are community estimates pending field verification.

## What still needs to be collected in the field

1. OCTD or TODA confirmation of the Zone 1 / Zone 2 / Zone 3 barangay mapping.
2. Confirmation (or rejection) of West Bajac-Bajac under Zone 3.
3. Full barangay list verified against PSA / city data.
4. Barangay boundary polygons (GeoJSON) for dissolving into zone polygons.
5. TODA terminal GPS coordinates (boarding/alighting pins).
6. Actual tricycle fare rates per zone / per km, if different from the flat ₱30.
