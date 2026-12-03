// ── Zone-to-barangay mapping for Olongapo City ──
// SINGLE SOURCE OF TRUTH for tricycle zones.
//
// STATUS: All zones and barangay assignments are UNVERIFIED.
// This table was provided by the project author; its origin has not been
// checked against OCTD, TODA, PSA, or official city data.
// No polygon geometries are included yet — boundaries must come from
// OpenStreetMap barangay boundaries or official city/PSA data.
// See DATA_SOURCES.md for the full source list and disclaimer.
//
// Do NOT hardcode barangay names or zone assignments anywhere else.
// Import from this file only.

export const ZONE_CONFIG = {
  city: "Olongapo City",
  version: "0.2-draft",
  note:
    "Barangay-to-zone mapping only. No polygons yet: boundaries must come from " +
    "OCTD/TODA or field GPS. Fares are estimates, not official quotations.",
  zones: [
    {
      id: "zone-1",
      name: "Zone 1",
      color_name: "Orange",
      color: "#F97316",
      barangays: ["Banicain", "West Tapinac", "New Ilalim"],
      terminals: [],
      source: "Provided by project author (table); origin of table not yet verified",
      status: "unverified",
      last_checked: null,
    },
    {
      id: "zone-2",
      name: "Zone 2",
      color_name: "Green",
      color: "#16A34A",
      barangays: ["East Tapinac", "Kalaklan", "Pag-asa", "East Bajac-Bajac"],
      terminals: [],
      source: "Provided by project author (table); origin of table not yet verified",
      status: "unverified",
      last_checked: null,
    },
    {
      id: "zone-3",
      name: "Zone 3",
      color_name: "Blue",
      color: "#2563EB",
      barangays: [
        "Gordon Heights",
        "Santa Rita",
        "Mabayuan",
        "Old Cabalan",
        "West Bajac-Bajac",
      ],
      terminals: [],
      source: "Provided by project author (table); origin of table not yet verified",
      status: "unverified",
      last_checked: null,
      barangay_notes: {
        "West Bajac-Bajac":
          "Assigned to Zone 3 (Blue) per project author, citing community sources " +
          "(Reddit color-coding post, Facebook video). Not confirmed by TODA/OCTD.",
      },
    },
  ],
  unassigned_barangays_to_check: [
    "Asinan",
    "Barretto",
    "New Cabalan",
    "New Kababae",
    "New Kalalake",
  ],
  unassigned_note:
    "Based on the city's barangay list as far as I know; verify the full list " +
    "against PSA/city data before relying on it.",
};

// Flat list of every barangay name that appears in any zone (for lookups).
export function allAssignedBarangays() {
  const names = new Set();
  for (const z of ZONE_CONFIG.zones) {
    for (const b of z.barangays) names.add(b);
  }
  return [...names];
}

// Find which zone a barangay belongs to (by name only — does NOT use polygons).
export function zoneForBarangay(barangayName) {
  const name = String(barangayName || "").trim();
  if (!name) return null;
  for (const z of ZONE_CONFIG.zones) {
    if (z.barangays.includes(name)) return z.id;
  }
  return null;
}

// Check whether a barangay is in the unassigned-to-check list.
export function isUnassignedBarangay(barangayName) {
  return ZONE_CONFIG.unassigned_barangays_to_check.includes(
    String(barangayName || "").trim()
  );
}

// Get a zone by id.
export function getZone(zoneId) {
  return ZONE_CONFIG.zones.find((z) => z.id === zoneId) || null;
}

// All zones.
export function allZones() {
  return ZONE_CONFIG.zones;
}

// The neutral "not confirmed" color used for unassigned features.
export const UNCONFIRMED_COLOR = "#9CA3AF"; // gray
