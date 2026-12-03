// ── Fare config (client copy, for offline use) ──
//
// Mirror of backend/lib/fare-config.js. Keep both in sync: the backend is the
// authoritative source when online; this copy is used when the app is offline.
//
// Fares are ESTIMATES only, not official quotations.
// Philippine law: students, senior citizens, and PWDs get a mandatory 20%
// discount on regular tricycle fares — ₱30.00 × 0.20 = ₱6.00 off → ₱24.00.

export const FARE_CONFIG = {
  city: "Olongapo City",
  version: "0.1-draft",
  // Flag-down / base fare (PHP).
  base_fare: 30.0,
  // Per-kilometer rate (PHP/km). Set to 0 to match the current flat-fare
  // policy. Change here (and in backend) if per-km pricing is reintroduced.
  per_km_rate: 0.0,
  // Minimum distance in meters before per-km applies.
  min_distance_m: 0,
  // Statutory discounts (fraction of base fare).
  discounts: {
    pwd: 0.2,
    discounted: 0.2,
  },
  // Minimum fare per tier (PHP).
  min_floors: {
    regular: 30.0,
    pwd: 24.0,
    discounted: 24.0,
  },
  // Rounding: nearest centavo.
  round_cents: true,
};

// Compute a flat fare for a given tier (PHP).
export function computeFare(distanceMeters, rideType = "regular") {
  const type = String(rideType || "regular").trim().toLowerCase();
  const discount = FARE_CONFIG.discounts[type] || 0;
  const base = FARE_CONFIG.base_fare;
  const perKm =
    FARE_CONFIG.per_km_rate * Math.max(0, distanceMeters / 1000 -
      FARE_CONFIG.min_distance_m / 1000);
  let fare = base * (1 - discount) + perKm;
  fare = Math.max(FARE_CONFIG.min_floors[type] || base * (1 - discount), fare);
  if (FARE_CONFIG.round_cents) fare = Math.round(fare * 100) / 100;
  return fare;
}

export function discountFor(type) {
  return FARE_CONFIG.discounts[type] || 0;
}

export function minFloorFor(type) {
  return FARE_CONFIG.min_floors[type] ?? FARE_CONFIG.base_fare;
}

export { FARE_CONFIG as default };
