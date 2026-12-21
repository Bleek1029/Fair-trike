import React, { useState, useCallback, useMemo } from 'react';
import { computeFare } from '../data/fare-config.js';
import { formatPeso, fmtDist } from '../lib/format.js';
import { haversine } from '../lib/utils.js';
import { Icon } from '../components/Icon.jsx';
import { AiAssistant } from '../components/AiAssistant.jsx';

// ── Fare Calculator (website version) ──────────────────────────────────────
//
// A standalone fare-calculation page for Olongapo City tricycles. It reuses the
// shared fare engine (computeFare) so the website always matches the backend /
// mobile app when online, and works offline too.
//
// Fare policy (PHP):
//   • Base / flag-down fare: ₱30.00 (flat; per-km rate is ₱0)
//   • PWD / student-senior: mandatory 20% statutory discount → ₱24.00
//
// Fares are ESTIMATES only, not official quotations. Not affiliated with the
// City of Olongapo, OCTD, or any TODA.

const BASE_FARE = 30.0;

const RIDE_TYPES = [
  {
    id: 'regular',
    label: 'Regular',
    icon: 'directions',
    desc: 'Standard tricycle fare · ₱30.00 flag-down',
    fareFn: () => computeFare(0, 'regular'),
  },
  {
    id: 'pwd',
    label: 'PWD',
    icon: 'accessible',
    badge: '20% OFF',
    desc: 'Persons with Disability — 20% off by law',
    fareFn: () => computeFare(0, 'pwd'),
  },
  {
    id: 'discounted',
    label: 'Student / Senior',
    icon: 'badge',
    badge: '20% OFF',
    desc: 'Students & senior citizens — 20% off by law',
    fareFn: () => computeFare(0, 'discounted'),
  },
];

// Haversine distance between two {lat, lng} points, in meters.
function distanceMeters(a, b) {
  if (!a || !b) return null;
  return haversine({ lat: a.lat, lng: a.lng }, { lat: b.lat, lng: b.lng });
}

export function FareCalculator() {
  const [origin, setOrigin] = useState('');
  const [destination, setDestination] = useState('');
  const [originCoord, setOriginCoord] = useState(null);
  const [destCoord, setDestCoord] = useState(null);
  const [rideType, setRideType] = useState('regular');
  const [calculating, setCalculating] = useState(false);
  const [error, setError] = useState('');
  const [showAssistant, setShowAssistant] = useState(false);

  const distance = useMemo(() => distanceMeters(originCoord, destCoord), [
    originCoord,
    destCoord,
  ]);

  // Compute every tier's fare once (distance only matters if per-km is
  // reintroduced; today it is 0 so fares are flat).
  const fares = useMemo(
    () =>
      Object.fromEntries(
        RIDE_TYPES.map((t) => [t.id, computeFare(distance ?? 0, t.id)])
      ),
    [distance]
  );

  const selectedFare = fares[rideType];

  const handleCalculate = useCallback(() => {
    setError('');
    if (!origin.trim() || !destination.trim()) {
      setError('Please enter both a pickup and a drop-off point.');
      return;
    }
    setCalculating(true);
    // Resolve coordinates best-effort (from GPS / geocoding already stored in
    // state). Distance is informational only — the fare is flat today.
    setTimeout(() => setCalculating(false), 300);
  }, [origin, destination]);

  const useMyLocation = () => {
    setError('');
    if (!navigator.geolocation) {
      setError('Geolocation is not supported by your browser.');
      return;
    }
    setCalculating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const { latitude: lat, longitude: lng } = pos.coords;
        setOriginCoord({ lat, lng });
        setOrigin('Current Location');
        setCalculating(false);
      },
      () => {
        setCalculating(false);
        setError('Could not get your location. Please type a pickup point.');
      },
      { enableHighAccuracy: true, timeout: 15000 }
    );
  };

  const isValid = Boolean(origin.trim() && destination.trim());

  return (
    <div className="min-h-screen bg-surface text-on-surface">
      {/* Header */}
      <header className="bg-surface-container-low border-b border-outline-variant/40 sticky top-0 z-20 backdrop-blur-sm bg-surface/80">
        <div className="max-w-4xl mx-auto px-4 py-3 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-brand-900 flex items-center justify-center text-white shadow-sm">
              <Icon name="electric_rickshaw" size={20} className="text-white" />
            </div>
            <div>
              <div className="text-label-lg font-bold text-on-surface tracking-tight">
                Fairtrike
              </div>
              <div className="text-[10px] text-on-surface-variant uppercase tracking-wider font-semibold">
                Olongapo City Fare Calculator
              </div>
            </div>
          </div>
          <a
            href="/"
            className="text-xs font-semibold text-brand-600 hover:text-brand-700 underline-offset-2 hover:underline px-3 py-1.5 rounded-lg hover:bg-brand-50 transition-colors"
          >
            ← Back to home
          </a>
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-4 py-8">
        {/* Intro */}
        <div className="text-center mb-8">
          <h1 className="headline-xl text-on-surface font-bold mb-2">Tricycle Fare</h1>
          <p className="body-md text-on-surface-variant max-w-2xl mx-auto leading-relaxed">
            Calculate your Olongapo City tricycle fare before you ride.
            Base fare is <span className="font-semibold text-brand-700">₱30.00</span> flat —
            PWD and student/senior riders get the mandatory 20% discount (₱24.00).
          </p>
        </div>

        {/* Calculator card */}
        <div className="bg-surface-container-lowest rounded-2xl shadow-sm border border-outline-variant/40 p-6 md:p-8 mb-8">
          <div className="flex items-center gap-2 mb-6">
            <div className="w-2 h-2 rounded-full bg-brand-700" />
            <span className="label-md font-semibold text-on-surface uppercase tracking-wider">
              Route
            </span>
          </div>

          <div className="space-y-4">
            <div className="space-y-1.5">
              <label className="label-sm font-semibold text-on-surface-variant uppercase tracking-wider">
                Pickup point
              </label>
              <div className="relative">
                <Icon
                  name="my_location"
                  size={16}
                  className="absolute left-3 top-3 text-on-surface-variant"
                />
                <input
                  type="text"
                  value={origin}
                  onChange={(e) => setOrigin(e.target.value)}
                  placeholder="e.g. East Bajac-Bajac Public Plaza Terminal"
                  className="w-full bg-surface-container-low border border-outline-variant/50 rounded-xl px-3 py-3 pl-10 text-on-surface focus:outline-none focus:ring-1 focus:ring-brand-700 transition-all"
                />
              </div>
              <button
                type="button"
                onClick={useMyLocation}
                disabled={calculating}
                className="w-full flex items-center justify-center gap-2 text-xs font-semibold text-brand-600 border border-brand-100 rounded-lg px-3 py-2 bg-brand-50 hover:bg-brand-100 disabled:opacity-50 transition-colors"
              >
                <Icon name="my_location" size={14} className="shrink-0" />
                {calculating ? 'Locating…' : 'Use my location'}
              </button>
            </div>

            <div className="space-y-1.5">
              <label className="label-sm font-semibold text-on-surface-variant uppercase tracking-wider">
                Drop-off destination
              </label>
              <div className="relative">
                <Icon
                  name="directions"
                  size={16}
                  className="absolute left-3 top-3 text-on-surface-variant"
                />
                <input
                  type="text"
                  value={destination}
                  onChange={(e) => setDestination(e.target.value)}
                  placeholder="e.g. SM Olongapo or Gordon College"
                  className="w-full bg-surface-container-low border border-outline-variant/50 rounded-xl px-3 py-3 pl-10 text-on-surface focus:outline-none focus:ring-1 focus:ring-brand-700 transition-all"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="label-sm font-semibold text-on-surface-variant uppercase tracking-wider">
                Rider type
              </label>
              <div className="grid grid-cols-3 gap-2">
                {RIDE_TYPES.map((t) => {
                  const active = rideType === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setRideType(t.id)}
                      className={`flex flex-col items-center justify-center gap-1.5 rounded-xl p-2.5 text-left transition-all border ${
                        active
                          ? 'bg-brand-50 border-brand-200 shadow-sm'
                          : 'bg-surface-container-low border-outline-variant/40 hover:border-outline-variant/60'
                      }`}
                    >
                      <div className="w-8 h-8 rounded-lg flex items-center justify-center mb-0.5 ${
                        active ? 'bg-brand-600' : 'bg-surface-container-low'
                      }">
                        <Icon
                          name={t.icon}
                          size={16}
                          className={`${
                            active ? 'text-white' : 'text-on-surface-variant'
                          } shrink-0`}
                        />
                      </div>
                      <span className="text-xs font-semibold text-on-surface leading-tight">
                        {t.label}
                      </span>
                      {t.badge && (
                        <span
                          className={`text-[9px] font-bold uppercase px-1.5 py-0.5 rounded ${
                            active
                              ? 'bg-brand-100 text-brand-800'
                              : 'bg-outline-variant/20 text-on-surface-variant'
                          }`}
                        >
                          {t.badge}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            <button
              type="button"
              onClick={handleCalculate}
              disabled={!isValid || calculating}
              className="w-full h-11 rounded-xl bg-brand-900 text-white font-semibold text-base hover:bg-brand-800 active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed transition-all shadow-md hover:shadow-lg"
            >
              {calculating ? 'Calculating…' : 'Calculate Fare'}
            </button>
          </div>
        </div>

        {error && (
          <div className="rounded-xl bg-error-container/50 border border-error-container/80 p-4 mb-8 flex items-start gap-3">
            <Icon name="error" size={18} className="text-error shrink-0 mt-0.5" />
            <div className="text-sm text-error-foreground leading-relaxed">{error}</div>
          </div>
        )}

        {/* Results */}
        {isValid && (
          <div className="mb-8">
            <div className="flex items-center justify-between mb-4">
              <span className="label-md font-semibold text-on-surface-variant uppercase tracking-wider">
                Estimated fare
              </span>
              {distance != null && (
                <span className="text-xs text-on-surface-variant bg-surface-container-low px-2 py-0.5 rounded-full border border-outline-variant/40">
                  {fmtDist(distance)} • as the crow flies
                </span>
              )}
            </div>

            <div className="grid md:grid-cols-3 gap-3">
              {RIDE_TYPES.map((t) => {
                const active = rideType === t.id;
                const fare = fares[t.id];
                return (
                  <div
                    key={t.id}
                    className={`rounded-2xl p-4 flex flex-col border transition-all ${
                      active
                        ? 'bg-brand-50 border-brand-200 shadow-md ring-1 ring-brand-700/30'
                        : 'bg-surface-container-low border-outline-variant/40 hover:border-outline-variant/60'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-2">
                      <div className="flex items-center gap-2">
                        <div className="w-6 h-6 rounded-lg flex items-center justify-center shrink-0 ${
                          active ? 'bg-brand-600 text-white' : 'bg-surface-container-low text-on-surface-variant'
                        }">
                          <Icon name={t.icon} size={14} className="shrink-0" />
                        </div>
                        <div>
                          <div className={`text-sm font-bold ${
                            active ? 'text-brand-800' : 'text-on-surface'
                          }`}>{t.label}</div>
                          <div className="text-[10px] text-on-surface-variant">{t.desc}</div>
                        </div>
                      </div>
                      {t.badge && (
                        <span className="text-[9px] font-bold uppercase bg-brand-100 text-brand-800 px-2 py-0.5 rounded">
                          {t.badge}
                        </span>
                      )}
                    </div>
                    <div
                      className={`text-3xl font-extrabold ${
                        active ? 'text-brand-900' : 'text-on-surface-variant'
                      }`}
                    >
                      {formatPeso(fare)}
                    </div>
                    {active && (
                      <div className="mt-2 flex items-center gap-1 text-[10px] font-bold text-brand-700 bg-brand-50 px-2 py-1 rounded">
                        <span className="w-1.5 h-1.5 rounded-full bg-brand-700" />
                        Selected
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Highlight selected fare */}
            <div className="mt-6 rounded-xl bg-brand-50 border border-brand-100 p-4 flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-brand-600 flex items-center justify-center text-white shadow-md">
                <Icon name="calculate" size={22} />
              </div>
              <div>
                <div className="text-xs font-bold text-brand-700 uppercase tracking-wider">
                  You selected: {RIDE_TYPES.find((t) => t.id === rideType)?.label}
                </div>
                <div className="text-2xl font-extrabold text-brand-900">
                  {formatPeso(selectedFare)}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Disclaimer */}
        <div className="rounded-xl bg-surface-container-high border border-outline-variant/50 p-5 text-center">
          <p className="text-[11px] text-on-surface-variant leading-relaxed">
            <span className="font-bold text-on-surface">Estimate only — not an official quotation.</span>
            Fares follow Olongapo City's regulated tricycle flag-down fare. The PWD and
            student/senior 20% discount is mandatory by law. Distance shown is a straight-line
            estimate; actual road distance may vary.{' '}
            <br />
            <br />
            Not affiliated with the City of Olongapo, OCTD, or any TODA. Zone boundaries and
            fares are pending field verification — confirm with your driver before riding.
          </p>
        </div>
      </main>

      {/* Fairtrike Assistant chatbox — tap to open/close */}
      <button
        type="button"
        onClick={() => setShowAssistant(true)}
        className="fixed right-4 bottom-20 w-12 h-12 rounded-full bg-primary text-on-primary shadow-xl z-50 flex items-center justify-center hover:bg-brand-800 transition-all"
        aria-label="Open Fairtrike Assistant"
      >
        <Icon name="smart_toy" size={28} />
      </button>

      <AiAssistant
        isOpen={showAssistant}
        onClose={() => setShowAssistant(false)}
      />
    </div>
  );
}
