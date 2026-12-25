import React, { useState, useCallback, useMemo, useRef, useEffect } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { computeFare } from '../data/fare-config.js';
import { formatPeso, fmtDist } from '../lib/format.js';
import { haversine } from '../lib/utils.js';
import { Icon } from '../components/Icon.jsx';
import { useToast } from '../components/Toast.jsx';
import { AiAssistant } from '../components/AiAssistant.jsx';

// ── Fare policy (PHP) ──
export const FARE = {
  base: 30.0,
  pwdDiscount: 0.2,
  studentDiscount: 0.2,
  minFloors: { regular: 30.0, pwd: 24.0, discounted: 24.0 },
};

// ── Map configuration ──
export const MAP_DEFAULT_CENTER = [14.830, 120.285];
export const MAP_DEFAULT_ZOOM = 13;

// ── Ride options ──
const RIDE_OPTIONS = [
  {
    id: 'regular',
    title: 'Standard Regular',
    icon: 'electric_rickshaw',
    desc: 'Standard trike fare · ₱30.00 flag-down',
  },
  {
    id: 'pwd',
    title: 'PWD',
    icon: 'accessible',
    badge: '20% OFF',
    badgeClass: 'bg-primary-container text-on-primary',
    desc: 'Persons with Disability — 20% off by law',
  },
  {
    id: 'discounted',
    title: 'Student / Senior',
    icon: 'badge',
    badge: '20% OFF',
    badgeClass: 'bg-primary-container text-on-primary',
    desc: 'Students & senior citizens — 20% off by law',
  },
];

// ── Helper: haversine distance ──
function distanceMeters(a, b) {
  if (!a || !b) return null;
  return haversine({ lat: a.lat, lng: a.lng }, { lat: b.lat, lng: b.lng });
}

// ── MapApp-inspired but simplified for fare-calculator-only ──
// Uses MapLibre GL JS with OSM raster tiles. Zone layers, route lines,
// driver tracking, socket.io, and booking have been removed. The map
// shows the default Olongapo center with GPS location support.

export function FareCalculator() {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const { success, info, warning } = useToast();

  const mapRef = useRef(null);
  const startMarkerRef = useRef(null);
  const endMarkerRef = useRef(null);
  const searchTimeoutRef = useRef(null);
  const urlSyncRef = useRef(false);

  const { success: toastSuccess, info: toastInfo, warning: toastWarning } = useToast();

  const [startStr, setStartStr] = useState('');
  const [destStr, setDestStr] = useState('');
  const [startCoord, setStartCoord] = useState(null);
  const [destCoord, setDestCoord] = useState(null);
  const [routeError, setRouteError] = useState('');
  const [locating, setLocating] = useState(false);
  const [suggestions, setSuggestions] = useState([]);
  const [activeInput, setActiveInput] = useState(null);
  const [gpsText, setGpsText] = useState('Acquiring GPS...');
  const [routeResult, setRouteResult] = useState(null);
  const [calculating, setCalculating] = useState(false);
  const [searching, setSearching] = useState(false);
  const [rideId, setRideId] = useState('regular');
  const [showAssistant, setShowAssistant] = useState(false);

  // URL initial values
  const urlPickup = searchParams.get('pickup');
  const urlDest = searchParams.get('dropoff');
  const initialPickup = urlPickup || 'East Bajac-Bajac Public Plaza Terminal';
  const initialDest = urlDest || '';

  // ── Map initialization (MapLibre GL JS) ──
  useEffect(() => {
    const container = document.getElementById('map-container');
    if (!container || mapRef.current) return undefined;

    const map = new maplibregl.Map({
      container: 'map-container',
      style: {
        version: 8,
        sources: {
          osm: {
            type: 'raster',
            tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
            tileSize: 256,
            attribution: '© OpenStreetMap contributors',
          },
        },
        layers: [
          { id: 'osm', type: 'raster', source: 'osm' },
        ],
      },
      center: [MAP_DEFAULT_CENTER[1], MAP_DEFAULT_CENTER[0]],
      zoom: MAP_DEFAULT_ZOOM,
    });

    mapRef.current = map;

    map.addControl(new maplibregl.NavigationControl(), 'top-right');

    // GPS location
    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const { latitude: lat, longitude: lng } = pos.coords;
          map.setCenter([lng, lat]);
          map.setZoom(15);
          setGpsText('GPS lock acquired • tap "Use current location" to set pickup');
        },
        () => setGpsText('GPS not available • Using default location'),
        { enableHighAccuracy: true, timeout: 15000, maximumAge: 10000 }
      );
    } else {
      setGpsText('Geolocation not supported');
    }

    // Click → show zone under point (simplified: just popup with coords)
    map.on('click', (e) => {
      const { lng, lat } = e.lngLat;
      new maplibregl.Popup({ offset: 25 })
        .setLngLat([lng, lat])
        .setHTML(`<strong>Coordinates</strong><br/>Lat: ${lat.toFixed(4)}, Lng: ${lng.toFixed(4)}`)
        .addTo(map);
    });

    return () => {
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
      }
    };
  }, []);

  // ── Place search ──
  const searchSuggestions = async (value) => {
    const q = (value || '').trim();
    if (q.length < 2) { setSuggestions([]); setSearching(false); return; }
    setSearching(true);
    try {
      const hits = await searchPlaces(q, { useLocation: true });
      setSuggestions(hits);
    } finally {
      setSearching(false);
    }
  };

  const onStartChange = useCallback((value) => {
    setStartStr(value);
    if (searchTimeoutRef.current) clearTimeout(searchTimeoutRef.current);
    searchTimeoutRef.current = setTimeout(() => searchSuggestions(value), 350);
    urlSyncRef.current = true;
    setTimeout(() => {
      if (urlSyncRef.current) {
        setSearchParams(prev => {
          const next = new URLSearchParams(prev);
          if (value.trim()) next.set('pickup', value.trim());
          else next.delete('pickup');
          return next;
        }, { replace: true });
        urlSyncRef.current = false;
      }
    }, 300);
  }, [searchParams, setSearchParams]);

  const onDestChange = useCallback((value) => {
    setDestStr(value);
    if (searchTimeoutRef.current) clearTimeout(searchTimeoutRef.current);
    searchTimeoutRef.current = setTimeout(() => searchSuggestions(value), 350);
    urlSyncRef.current = true;
    setTimeout(() => {
      if (urlSyncRef.current) {
        setSearchParams(prev => {
          const next = new URLSearchParams(prev);
          if (value.trim()) next.set('dropoff', value.trim());
          else next.delete('dropoff');
          return next;
        }, { replace: true });
        urlSyncRef.current = false;
      }
    }, 300);
  }, [searchParams, setSearchParams]);

  const resolveCoord = async (which, name) => {
    const stored = which === 'start' ? startCoord : destCoord;
    const cur = which === 'start' ? startStr : destStr;
    if (stored && cur === name) return stored;
    return geocodePlaceFreeText(name);
  };

  const chooseSuggestion = (s) => {
    if (!Number.isFinite(s?.lat) || !Number.isFinite(s?.lng)) {
      if (activeInput === 'start') setStartStr(s.name); else setDestStr(s.name);
      setSuggestions([]); setActiveInput(null); return;
    }
    const map = mapRef.current;
    if (map) map.easeTo({ center: [s.lng, s.lat], zoom: 15 });
    if (activeInput === 'start') {
      placeMarker('start', s.name, s.lat, s.lng, s.full || s.name);
      setSearchParams(prev => {
        const next = new URLSearchParams(prev);
        next.set('pickup', s.name);
        return next;
      }, { replace: true });
    } else {
      placeMarker('dest', s.name, s.lat, s.lng, s.full || s.name);
      setSearchParams(prev => {
        const next = new URLSearchParams(prev);
        next.set('dropoff', s.name);
        return next;
      }, { replace: true });
    }
  };

  function placeMarker(which, name, lat, lng, label) {
    const map = mapRef.current;
    if (!map) return;

    const ref = which === 'start' ? startMarkerRef : endMarkerRef;
    if (ref.current) ref.current.remove();

    const isPickup = which === 'start';
    const color = isPickup ? '#16A34A' : '#DC2626';
    const marker = new maplibregl.Marker({ color })
      .setLngLat([lng, lat])
      .setPopup(new maplibregl.Popup({ offset: 25 }).setHTML(`<strong>${pinLabel(which)}: ${label || name}</strong>`))
      .addTo(map);
    ref.current = marker;

    if (which === 'start') {
      setStartStr(name);
      setStartCoord({ lat, lng });
    } else {
      setDestStr(name);
      setDestCoord({ lat, lng });
    }
    setSuggestions([]);
    setActiveInput(null);
  }

  function pinLabel(which) {
    return which === 'start' ? 'Pickup' : 'Drop-off';
  }

  function clearMarkers() {
    if (startMarkerRef.current) { startMarkerRef.current.remove(); startMarkerRef.current = null; }
    if (endMarkerRef.current) { endMarkerRef.current.remove(); endMarkerRef.current = null; }
  }

  // ── Route calculation ──
  const calculateRoute = async () => {
    const [a, b] = await Promise.all([
      resolveCoord('start', startStr),
      resolveCoord('dest', destStr),
    ]);
    if (!a || !b) {
      setRouteResult(null);
      setRouteError('Location not recognized. Pick a place from the suggestions, or tap "Use Current Location" for pickup.');
      return;
    }
    // Simple distance-based estimate (no route API needed for fare-calculator-only)
    const directM = haversine(a, b);
    const distance = Math.max(600, Math.round(directM * 1.3));
    const duration = ((distance / 1000) / 18) * 3600;
    setRouteResult({ distance, duration });
    setRouteError('');
  };

  // ── Fare computation ──
  const fares = useMemo(() => {
    if (!routeResult) return null;
    const round = (n) => Math.round(n * 100) / 100;
    const regular = Math.max(FARE.minFloors.regular, FARE.base);
    const pwd = Math.max(FARE.minFloors.pwd, (1 - FARE.pwdDiscount) * FARE.base);
    const discounted = Math.max(FARE.minFloors.discounted, (1 - FARE.studentDiscount) * FARE.base);
    return { regular: round(regular), pwd: round(pwd), discounted: round(discounted) };
  }, [routeResult]);

  const computedFare = fares ? fares[rideId] : null;
  const fareLabel = computedFare == null ? '—' : formatPeso(computedFare);
  const etaLabel = routeResult ? fmtTime(routeResult.duration) : '—';

  // ── Selected ride ──
  const selectedRide = RIDE_OPTIONS.find((r) => r.id === rideId) || RIDE_OPTIONS[0];

  // ── Assistant state ──
  const handleAssistantToggle = () => setShowAssistant(!showAssistant);

  // ── Clear all ──
  const clearAll = () => {
    setStartStr('');
    setDestStr('');
    setStartCoord(null);
    setDestCoord(null);
    setRouteResult(null);
    setRouteError('');
    resolvedCoordsRef.current = { start: null, dest: null };
    setSearchParams({ pickup: '', dropoff: '' }, { replace: true });
    clearMarkers();
  };

  return (
    <div className="w-full min-h-screen bg-surface text-on-surface pt-16 pb-24">
      {/* ── Top Bar ── */}
      <header className="border-b border-outline-variant/40 bg-surface/80 backdrop-blur-sm sticky top-0 z-10">
        <div className="max-w-[1280px] mx-auto flex items-center justify-between px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-primary flex items-center justify-center">
              <Icon name="electric_rickshaw" size={20} className="text-white" />
            </div>
            <h1 className="text-xl font-extrabold tracking-tight text-on-surface">TRICYCLE TRANSIT</h1>
          </div>
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-green-500 animate-ping" />
            <span className="text-sm font-medium text-primary">Active Zone</span>
          </div>
        </div>
      </header>

      {/* ── Main Content ── */}
      <main className="w-full max-w-[1280px] mx-auto px-6 py-8">
        {/* ── Map View ── */}
        <div className="rounded-xl overflow-hidden bg-surface-container-low shadow-md mb-6">
          <div id="map-container" className="w-full h-44 relative" />
        </div>

        {/* ── Fare Calculator Form ── */}
        <div className="bg-surface-container-lowest rounded-2xl p-6 md:p-8 shadow-sm space-y-4">
          <div className="grid md:grid-cols-2 gap-4">
            {/* Pickup */}
            <div>
              <label htmlFor="start-input" className="text-sm font-medium text-on-surface-variant uppercase tracking-wider block mb-1">Pickup Point</label>
              <div className="relative">
                <Icon name="my_location" size={16} className="absolute left-3 top-3 text-on-surface-variant" />
                <input
                  id="start-input"
                  value={startStr}
                  onChange={(e) => { setActiveInput('start'); onStartChange(e.target.value); }}
                  onFocus={() => setActiveInput('start')}
                  placeholder="East Bajac-Bajac Public Plaza Terminal"
                  className="w-full bg-surface-container-low rounded-lg px-3 py-2.5 text-label-md text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/40 transition-all"
                />
              </div>
              <button
                type="button"
                onClick={useCurrentLocation}
                disabled={locating}
                className="absolute right-3 top-1/2 -translate-y-1/2 flex items-center gap-1 text-xs font-medium text-primary hover:text-on-primary-container disabled:opacity-50"
              >
                <Icon name="my_location" size={12} />
                Use Current
              </button>
            </div>

            {/* Dropoff */}
            <div>
              <label htmlFor="dest-input" className="text-sm font-medium text-on-surface-variant uppercase tracking-wider block mb-1">Drop-Off Destination</label>
              <div className="relative">
                <Icon name="directions" size={16} className="absolute left-3 top-3 text-on-surface-variant" />
                <input
                  id="dest-input"
                  value={destStr}
                  onChange={(e) => { setActiveInput('dest'); onDestChange(e.target.value); }}
                  onFocus={() => setActiveInput('dest')}
                  placeholder="Enter landmark or street address"
                  className="w-full bg-surface-container-low rounded-lg px-3 py-2.5 text-label-md text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/40 transition-all"
                />
              </div>
            </div>
          </div>

          {/* Rider type */}
          <div className="grid grid-cols-3 gap-2">
            {RIDE_OPTIONS.map((t) => {
              const active = rideId === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setRideId(t.id)}
                  className={`flex flex-col items-center justify-center gap-1 rounded-xl p-2.5 text-left transition-all border ${
                    active ? 'border-primary bg-primary/10 text-primary' : 'border-outline-variant/40 hover:border-outline-variant/60'
                  }`}
                >
                  <div className="w-8 h-8 rounded-lg flex items-center justify-center mb-1 ${
                    active ? 'bg-primary' : 'bg-surface-container-low'
                  }">
                    <Icon name={t.icon} size={16} className={active ? 'text-white' : 'text-on-surface-variant'} shrink-0 />
                  </div>
                  <span className="text-xs font-semibold text-on-surface leading-tight">{t.label}</span>
                  {t.badge && (
                    <span className={`text-[9px] font-bold uppercase px-1.5 py-0.5 rounded ${
                      active ? 'bg-primary/10 text-primary' : 'bg-outline-variant/20 text-on-surface-variant'}
                    }`}
                    >
                      {t.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* Calculate button */}
          <button
            type="button"
            onClick={calculateRoute}
            disabled={calculating || !startStr.trim() || !destStr.trim()}
            className="w-full h-12 rounded-lg bg-primary text-white text-lg font-bold disabled:opacity-60 disabled:cursor-not-allowed transition-all shadow-md hover:shadow-lg"
          >
            {calculating ? 'Calculating…' : 'Calculate Route & Fare'}
          </button>

          {/* Route error */}
          {routeError && (
            <p className="text-sm text-error bg-error-container/40 rounded-lg p-2 flex items-center gap-1">
              <Icon name="error" size={14} /> {routeError}
            </p>
          )}

          {/* Results */}
          {routeResult && (
            <div className="mt-3 p-3 bg-surface-container-low rounded-lg flex items-center justify-between">
              <span className="text-body-sm text-on-surface-variant">
                {fmtDist(routeResult.distance)} • {fmtTime(routeResult.duration)} • Trike
              </span>
              <span className="text-sm bg-primary-container text-on-primary px-2 py-1 rounded font-bold">{selectedRide.title}</span>
            </div>
          )}

          {/* Fare breakdown */}
          {routeResult && fares && (
            <div className="mt-3 grid grid-cols-3 gap-2">
              {RIDE_OPTIONS.map((t) => {
                const fare = fares ? formatPeso(fares[t.id]) : '—';
                const active = rideId === t.id;
                return (
                  <div
                    key={t.id}
                    className={`rounded-2xl p-3 flex flex-col border transition-all ${
                      active ? 'bg-primary/10 border-primary text-primary' : 'bg-surface-container-low border-outline-variant/40 hover:border-outline-variant/60'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-xs font-bold text-on-surface uppercase tracking-wider">{t.label}</span>
                      <span className="text-[9px] font-bold uppercase">{t.badge || ''}</span>
                    </div>
                    <div className="text-2xl font-extrabold ${
                      active ? 'text-primary' : 'text-on-surface-variant'
                    }">{fare}</div>
                    {active && (
                      <div className="mt-1 text-xs font-bold text-primary">Selected</div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* Disclaimer */}
          {(startStr.trim() || destStr.trim()) && (
            <p className="text-xs text-on-surface-variant text-center">
              Fare is computed from the route distance using the standard ₱30.00 flag-down fare.
              PWD and student/senior riders receive the mandatory 20% discount (₱24.00).
            </p>
          )}
        </div>
      </main>

      {/* ── Bottom Navigation ── */}
      <nav
        aria-label="Primary"
        style={{
          position: 'fixed', left: 0, right: 0, bottom: 0, zIndex: 60,
          display: 'flex', flexDirection: 'row', alignItems: 'stretch', justifyContent: 'space-around',
          gap: 0, minHeight: 64,
          padding: `8px calc(4px + env(safe-area-inset-left, 0px)) calc(8px + env(safe-area-inset-bottom, 0px)) calc(4px + env(safe-area-inset-right, 0px))`,
          background: 'rgba(250, 248, 255, 0.97)', borderTop: '1px solid #dae2fd',
          boxShadow: '0 -2px 12px rgba(13, 92, 58, 0.08)',
        }}
        className="md:hidden"
      >
        <div className="flex flex-col items-center justify-center gap-2 min-w-0 max-w-[200px]">
          <span
            aria-hidden="true"
            style={{
              fontFamily: "'Material Symbols Outlined'", fontSize: 24, lineHeight: '24px',
              width: 28, height: 28, display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
              overflow: 'hidden', whiteSpace: 'nowrap', flexShrink: 0, fontWeight: 400,
            }}
          >
            {rideId === 'regular' ? 'home' : 'home'}
          </span>
          <span style={{ fontSize: 10, lineHeight: '12px', fontWeight: 700, whiteSpace: 'nowrap' }}>Home</span>
        </div>
        <div
          className="flex flex-col items-center justify-center gap-2 min-w-0 max-w-[200px] ${
            rideId === 'regular' ? 'text-primary' : ''
          } border-l border-outline-variant/40"
        >
          <span
            aria-hidden="true"
            style={{
              fontFamily: "'Material Symbols Outlined'", fontSize: 24, lineHeight: '24px',
              width: 28, height: 28, display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
              overflow: 'hidden', whiteSpace: 'nowrap', flexShrink: 0, fontWeight: 400,
            }}
          >
            {rideId === 'regular' ? 'calculate' : 'calculate'}
          </span>
          <span style={{ fontSize: 10, lineHeight: '12px', fontWeight: 700, whiteSpace: 'nowrap' }}>Fare Calculator</span>
        </div>
        {/* PWD discount section above nav */}
        <div className="mt-2 text-center text-xs text-on-surface-variant">
          PWD · 20% statutory discount → ₱24.00
        </div>
      </nav>

      {/* AI Assistant FAB */}
      <button
        type="button"
        onClick={() => setShowAssistant(true)}
        className="fixed right-4 bottom-6 w-12 h-12 rounded-full bg-primary text-on-primary shadow-lg flex items-center justify-center z-50 hover:bg-primary-container transition-all"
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

// ── useCurrentLocation helper ──
function useCurrentLocation() {
  setLocating(true);
  setRouteError('');

  const onGeoError = async (err) => {
    setLocating(false);
    setRouteError(
      err?.code === 1
        ? 'Location permission denied. Allow location access or type a pickup point.'
        : err?.code === 3
          ? 'Location request timed out. Try again or type a pickup point.'
          : 'Could not get your location. Allow location access or type a pickup point.'
    );
  };

  if (!navigator.geolocation) {
    onGeoError({ code: null });
    return;
  }
  navigator.geolocation.getCurrentPosition(
    async (pos) => {
      try {
        const { latitude: lat, longitude: lng } = pos.coords;
        setStartStr('Current Location');
        setStartCoord({ lat, lng });
        setGpsText('Pickup set to your current location');
        setRouteResult(null);
        setSearchParams(prev => {
          const next = new URLSearchParams(prev);
          next.set('pickup', 'Current Location');
          return next;
        }, { replace: true });
      } finally {
        setLocating(false);
      }
    },
    onGeoError,
    { enableHighAccuracy: true, timeout: 15000, maximumAge: 10000 }
  );
}