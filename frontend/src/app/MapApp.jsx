import React, { useEffect, useMemo, useRef, useState, useCallback } from 'react';
import { useLocation, useSearchParams } from 'react-router-dom';
import L from 'leaflet';
import { fetchRoute, geocodePlaceFreeText, reverseGeocode, searchPlaces, setUserLocation } from '../lib/places.js';
import { MobileHeader } from '../components/MobileHeader.jsx';
import { BottomNav } from '../components/BottomNav.jsx';
import { Icon } from '../components/Icon.jsx';
import { RideOptionCard } from '../components/RideOptionCard.jsx';
import { FareEstimator } from '../components/FareEstimator.jsx';
import { useToast } from '../components/Toast.jsx';
import { FARE, MAP_DEFAULT_CENTER, MAP_DEFAULT_ZOOM, SEARCH_DEBOUNCE_MS, EMERGENCY_TEL } from '../config.js';
import { apiGeoIp } from '../api.js';
import { haversine } from '../lib/utils.js';
import { fmtDist, fmtTime, formatPeso } from '../lib/format.js';

const BASE_FARE = FARE.base;

const NL_PLACEHOLDER = 'e.g., "Rizal Triangle to Gordon College" or "SM Olongapo to Robinson\'s Place"';

// ── Ride options (fare tiers). The tricycle is the only ride —
//    Drive / Walk / Bike travel modes have been removed. ──
const RIDE_OPTIONS = [
  { id: 'regular', title: 'Standard Regular', icon: 'electric_rickshaw', desc: 'Standard trike fare · ₱30.00 flag-down' },
  { id: 'pwd', title: 'PWD', icon: 'accessible', badge: '20% OFF', badgeClass: 'bg-primary-container text-on-primary', desc: 'Persons with Disability — 20% off by law' },
  { id: 'discounted', title: 'Student / Senior Pass', icon: 'badge', badge: '20% OFF', badgeClass: 'bg-primary-container text-on-primary', desc: 'Students & senior citizens — 20% off by law' },
];

export function MapApp() {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const { success, info, warning } = useToast();

  const mapRef = useRef(null);
  const startMarkerRef = useRef(null);
  const endMarkerRef = useRef(null);
  const routeLineRef = useRef(null);
  const searchTimeoutRef = useRef(null);
  const urlSyncRef = useRef(false);
  const resolvedCoordsRef = useRef({ start: null, dest: null });
  const lastRouteKeyRef = useRef(null);

  const urlPickup = searchParams.get('pickup');
  const urlDest = searchParams.get('dropoff');
  const initialPickup = urlPickup || 'East Bajac-Bajac Public Plaza Terminal';
  const initialDest = urlDest || '';

  const [startStr, setStartStr] = useState(initialPickup);
  const [destStr, setDestStr] = useState(initialDest);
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

  useEffect(() => {
    const container = document.getElementById('mobile-map-container');
    if (!container || mapRef.current) return undefined;
    const map = L.map('mobile-map-container', {
      center: MAP_DEFAULT_CENTER, zoom: MAP_DEFAULT_ZOOM, zoomControl: false, attributionControl: false,
    });
    mapRef.current = map;
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, minZoom: 3 }).addTo(map);
    L.control.zoom({ position: 'topright' }).addTo(map);
    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const { latitude: lat, longitude: lng } = pos.coords;
          map.setView([lat, lng], 15);
          setGpsText('GPS lock acquired • tap "Use current location" to set pickup');
          setUserLocation(lat, lng);
        },
        () => setGpsText('GPS not available • Using default location'),
        { enableHighAccuracy: true, timeout: 15000, maximumAge: 10000 }
      );
    } else {
      setGpsText('Geolocation not supported');
    }
    return () => {
      if (mapRef.current && typeof mapRef.current.remove === 'function') mapRef.current.remove();
      mapRef.current = null;
    };
  }, []);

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
    setRouteResult(null);
    resolvedCoordsRef.current.start = null;
    lastRouteKeyRef.current = null;
    if (searchTimeoutRef.current) clearTimeout(searchTimeoutRef.current);
    searchTimeoutRef.current = setTimeout(() => searchSuggestions(value), SEARCH_DEBOUNCE_MS);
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
    setRouteResult(null);
    resolvedCoordsRef.current.dest = null;
    lastRouteKeyRef.current = null;
    if (searchTimeoutRef.current) clearTimeout(searchTimeoutRef.current);
    searchTimeoutRef.current = setTimeout(() => searchSuggestions(value), SEARCH_DEBOUNCE_MS);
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

  const placeMarker = (which, name, lat, lng, label) => {
    if (!mapRef.current) return;
    const ref = which === 'start' ? startMarkerRef : endMarkerRef;
    if (ref.current) mapRef.current.removeLayer(ref.current);

    const isPickup = which === 'start';
    const pinClass = isPickup ? 'green-pin-marker' : 'red-pin-marker';
    const pinLabel = isPickup ? 'Pickup' : 'Drop-off';
    const icon = L.divIcon({
      className: `${pinClass} pin-marker`,
      html: `<div class="${pinClass} pin-marker"><div class="pin"><div class="pin-label">${pinLabel}</div></div></div>`,
      iconSize: [28, 44], iconAnchor: [14, 44],
    });

    ref.current = L.marker([lat, lng], { icon, draggable: false }).addTo(mapRef.current);
    ref.current.bindPopup(`${pinLabel}: ${label || name}`);
    if (which === 'start') { setStartStr(name); setStartCoord({ lat, lng }); }
    else { setDestStr(name); setDestCoord({ lat, lng }); }
    setSuggestions([]);
    setActiveInput(null);
  };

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
    if (mapRef.current) mapRef.current.setView([s.lat, s.lng], 15);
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

  const applyCurrentPickup = async (lat, lng) => {
    let name = 'Current Location';
    try { name = await reverseGeocode(lat, lng); } catch { /* keep default */ }
    if (mapRef.current) {
      mapRef.current.setView([lat, lng], 15);
      const ref = startMarkerRef.current;
      if (ref) mapRef.current.removeLayer(ref);
      const icon = L.divIcon({
        className: 'user-location-marker',
        html: '<div class="user-location-marker"><div class="pulse-ring"></div><div class="dot"></div></div>',
        iconSize: [28, 28], iconAnchor: [14, 14],
      });
      startMarkerRef.current = L.marker([lat, lng], { icon }).addTo(mapRef.current);
      startMarkerRef.current.bindPopup(`Your location: ${name}`);
    }
    setStartStr(name);
    setStartCoord({ lat, lng });
    setUserLocation(lat, lng);
    setRouteResult(null);
    setSearchParams(prev => {
      const next = new URLSearchParams(prev);
      next.set('pickup', name);
      return next;
    }, { replace: true });
  };

  const pickupFromIpLocation = async () => {
    const d = await apiGeoIp();
    if (!Number.isFinite(d?.lat) || !Number.isFinite(d?.lon)) return false;
    await applyCurrentPickup(d.lat, d.lon);
    setGpsText('Using approximate location • type a pickup point to refine');
    setRouteError('Precise GPS is unavailable — pickup set to your approximate location. Type a pickup point to change it.');
    return true;
  };

  const useCurrentLocation = () => {
    setLocating(true);
    setRouteError('');

    const onGeoError = async (err) => {
      let approx = false;
      try { approx = await pickupFromIpLocation(); } catch { /* ignore */ }
      if (!approx) {
        const code = err?.code;
        setRouteError(
          code === 1
            ? 'Location permission denied. Please allow location access in your browser, or type a pickup point.'
            : code === 3
              ? 'Location request timed out. Please try again or type a pickup point.'
              : 'Could not get your location. Please allow location access or type a pickup point.'
        );
      }
      setLocating(false);
    };

    if (!navigator.geolocation) {
      onGeoError({ code: null });
      return;
    }
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          const { latitude: lat, longitude: lng } = pos.coords;
          await applyCurrentPickup(lat, lng);
          setGpsText('Pickup set to your current location');
        } finally {
          setLocating(false);
        }
      },
      onGeoError,
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 10000 }
    );
  };

  const applyQuickDest = async (value) => {
    setDestStr(value);
    setRouteResult(null);
    const geo = await geocodePlaceFreeText(value);
    if (geo && mapRef.current) {
      mapRef.current.setView([geo.lat, geo.lng], 14);
      placeMarker('dest', value, geo.lat, geo.lng, 'Destination');
    }
    setSearchParams(prev => {
      const next = new URLSearchParams(prev);
      next.set('dropoff', value);
      return next;
    }, { replace: true });
  };

  const drawRoute = (coords) => {
    if (!mapRef.current) return;
    if (routeLineRef.current) mapRef.current.removeLayer(routeLineRef.current);
    routeLineRef.current = L.polyline(coords, { color: '#0d5c3a', weight: 4 }).addTo(mapRef.current);
    const lats = coords.map((c) => c[0]);
    const lngs = coords.map((c) => c[1]);
    mapRef.current.fitBounds([[Math.min(...lats), Math.min(...lngs)], [Math.max(...lats), Math.max(...lngs)]], { padding: [40, 40] });
  };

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
    const routeKey = `${startStr}|${destStr}`;
    if (routeKey === lastRouteKeyRef.current && routeResult) {
      resolvedCoordsRef.current = { start: a, dest: b };
      return;
    }
    lastRouteKeyRef.current = routeKey;
    resolvedCoordsRef.current = { start: a, dest: b };
    setRouteError('');
    setCalculating(true);
    try {
      let distance = null;
      let duration = null;
      let line = null;
      try {
        const routed = await fetchRoute(a, b);
        distance = routed.distanceM;
        duration = routed.durationS;
        line = routed.line;
      } catch (err) {
        console.warn('[MapApp] Backend route proxy failed, falling back to estimate:', err.message);
      }
      if (distance == null) {
        const directM = haversine(a, b);
        distance = Math.max(600, Math.round(directM * 1.3));
        duration = ((distance / 1000) / 18) * 3600;
        line = [[a.lat, a.lng], [b.lat, b.lng]];
      }
      setRouteResult({ distance, duration });
      drawRoute(line);
    } finally {
      setCalculating(false);
    }
  };

  const selectedRide = RIDE_OPTIONS.find((r) => r.id === rideId) || RIDE_OPTIONS[0];

  const fares = useMemo(() => {
    if (!routeResult) return null;
    const round = (n) => Math.round(n * 100) / 100;
    const regular = Math.max(FARE.minFloors.regular, BASE_FARE);
    const pwd = Math.max(FARE.minFloors.pwd, (1 - FARE.pwdDiscount) * BASE_FARE);
    const discounted = Math.max(FARE.minFloors.discounted, (1 - FARE.studentDiscount) * BASE_FARE);
    return { regular: round(regular), pwd: round(pwd), discounted: round(discounted) };
  }, [routeResult]);
  const computedFare = fares ? fares[rideId] : null;

  const fareLabel = computedFare == null ? '—' : formatPeso(computedFare);
  const etaLabel = routeResult ? fmtTime(routeResult.duration) : '—';

  return (
    <div className="w-full min-h-screen bg-surface text-on-surface pt-16 pb-24">
      <MobileHeader />
      <main className="w-full max-w-[1280px] mx-auto px-margin flex flex-col gap-space-md py-space-md">
        <div className="relative w-full rounded-xl overflow-hidden shadow-md bg-surface-container-low">
          <div id="mobile-map-container" className="w-full h-44 z-0" />
          <div className="absolute top-3 left-3 bg-surface/90 backdrop-blur-md px-space-sm py-1 rounded-full shadow-sm flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-secondary animate-ping" />
            <span className="text-label-sm text-primary tracking-wide uppercase">Fare Calculator</span>
          </div>
          <div className="absolute bottom-3 right-3 bg-primary text-on-primary px-3 py-1.5 rounded-lg shadow-md flex items-center gap-1.5">
            <Icon name="schedule" size={18} />
            <span className="text-label-lg">{calculating ? '...' : etaLabel}</span>
          </div>
        </div>
        <p className="text-body-sm text-on-surface-variant flex items-center gap-1">
          <Icon name="my_location" size={16} className="text-secondary" /> {gpsText}
        </p>

        <div className="w-full bg-surface-container-lowest rounded-xl p-space-md shadow-sm space-y-3">
          <div className="flex items-start gap-3">
            <div className="flex flex-col items-center self-stretch py-1">
              <div className="w-3 h-3 rounded-full bg-secondary flex items-center justify-center">
                <div className="w-1.5 h-1.5 rounded-full bg-surface-container-lowest" />
              </div>
              <div className="w-0.5 grow bg-outline-variant/60 my-1" />
              <div className="w-3 h-3 rounded-sm bg-primary flex items-center justify-center">
                <div className="w-1 h-1 bg-surface-container-lowest" />
              </div>
            </div>
            <div className="flex flex-col grow min-w-0 gap-3">
              <div>
                <div className="flex items-center justify-between">
                  <span className="text-label-sm text-secondary uppercase font-bold tracking-wider">Pickup Point</span>
                  <button
                    type="button"
                    onClick={useCurrentLocation}
                    disabled={locating}
                    className="flex items-center gap-1 text-label-sm text-primary font-bold hover:text-on-primary-container disabled:opacity-50"
                  >
                    <Icon name="my_location" size={14} />
                    {locating ? 'Locating…' : 'Use Current Location'}
                  </button>
                </div>
                <input
                  value={startStr}
                  onChange={(e) => { setActiveInput('start'); onStartChange(e.target.value); }}
                  onFocus={() => setActiveInput('start')}
                  placeholder="East Bajac-Bajac Public Plaza Terminal"
                  className="w-full bg-surface-container-low rounded-lg px-3 py-2.5 text-label-md text-on-surface focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="dropoff-input" className="text-label-sm text-outline uppercase font-bold tracking-wider block mb-1">Drop-Off Destination</label>
                <input
                  id="dropoff-input"
                  value={destStr}
                  onChange={(e) => { setActiveInput('dest'); onDestChange(e.target.value); }}
                  onFocus={() => setActiveInput('dest')}
                  placeholder="Enter landmark or street address"
                  className="w-full bg-surface-container-low rounded-lg px-3 py-2.5 text-label-md text-on-surface focus:outline-none"
                />
              </div>
            </div>
          </div>

          {suggestions.length > 0 && (
            <div className="suggestions">
              {suggestions.map((s, i) => (
                <button type="button" key={`${s.name}-${s.lat?.toFixed?.(5)}-${i}`} onClick={() => chooseSuggestion(s)} className="suggestion-item w-full text-left">
                  <span className="font-semibold">{s.name}</span>
                  <span className="block text-body-sm text-on-surface-variant">{s.full}{s.distM != null ? ` • ${Math.round(s.distM / 1000)} km` : ''}</span>
                </button>
              ))}
            </div>
          )}
          {searching && suggestions.length === 0 && (
            <p className="text-label-sm text-on-surface-variant">Searching places…</p>
          )}
          {!searching && suggestions.length === 0 && activeInput &&
            (activeInput === 'start' ? startStr : destStr).trim().length >= 2 && (
            <p className="text-label-sm text-on-surface-variant">No places found — try a nearby landmark or street.</p>
          )}
          {routeError && (
            <p className="text-label-sm text-error bg-error-container/40 rounded-lg p-2 flex items-center gap-1">
              <Icon name="error" size={14} /> {routeError}
            </p>
          )}
          <button
            type="button"
            onClick={calculateRoute}
            disabled={calculating || !startStr.trim() || !destStr.trim()}
            className="w-full h-11 rounded-lg bg-surface-container text-primary text-label-md font-bold disabled:opacity-60"
          >
            {calculating ? 'Calculating route…' : 'Calculate Route & Fare'}
          </button>
          {routeResult && (
            <div className="bg-surface-container-low rounded-lg p-2.5 flex items-center justify-between">
              <span className="text-body-sm text-on-surface-variant">
                {fmtDist(routeResult.distance)} • {fmtTime(routeResult.duration)} • Trike
              </span>
              <span className="text-label-sm bg-primary-container text-on-primary px-2 py-0.5 rounded-full font-bold">{selectedRide.title}</span>
            </div>
          )}
          {(startStr.trim() || destStr.trim()) && (
            <div className="flex gap-2 mt-2">
              <button
                type="button"
                onClick={() => {
                  const url = window.location.href;
                  navigator.share?.({ title: 'Fairtrike Fare', text: `Pickup: ${startStr} → Dropoff: ${destStr}`, url })
                    .catch(() => navigator.clipboard.writeText(url));
                }}
                className="flex-1 h-10 rounded-lg bg-secondary-container text-on-secondary text-label-md font-bold flex items-center justify-center gap-2"
              >
                <Icon name="share" size={18} /> Share Fare
              </button>
              <button
                type="button"
                onClick={() => {
                  setStartStr('');
                  setDestStr('');
                  setStartCoord(null);
                  setDestCoord(null);
                  setRouteResult(null);
                  setRouteError('');
                  resolvedCoordsRef.current = { start: null, dest: null };
                  setSearchParams({ pickup: '', dropoff: '' }, { replace: true });
                  if (startMarkerRef.current && mapRef.current) mapRef.current.removeLayer(startMarkerRef.current);
                  if (endMarkerRef.current && mapRef.current) mapRef.current.removeLayer(endMarkerRef.current);
                  startMarkerRef.current = null;
                  endMarkerRef.current = null;
                }}
                className="h-10 px-4 rounded-lg bg-surface-container-high text-on-surface-variant text-label-md font-bold flex items-center justify-center gap-2"
              >
                <Icon name="clear" size={18} /> Clear
              </button>
            </div>
          )}
        </div>

        <FareEstimator
          range={routeResult ? `${fareLabel} • ${fmtDist(routeResult.distance)}` : '—'}
          note={routeResult ? (rideId === 'regular' ? 'Computed from route distance' : '20% statutory discount applied') : 'Calculate a route to see the fare'}
        />

        <div className="w-full flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <h2 className="text-headline-sm text-on-surface">Select Tricycle Service</h2>
          </div>
          {RIDE_OPTIONS.map((r) => (
            <RideOptionCard
              key={r.id}
              id={r.id}
              icon={r.icon}
              title={r.title}
              badge={r.badge}
              badgeClass={r.badgeClass}
              desc={r.desc}
              fare={fares ? formatPeso(fares[r.id]) : '—'}
              strikeFare={fares && r.id !== 'regular' ? formatPeso(fares.regular) : undefined}
              active={rideId === r.id}
              onSelect={() => setRideId(r.id)}
            />
          ))}
        </div>

        <p className="text-[10px] text-on-surface-variant text-center">
          Fare is computed from the route distance using the standard ₱30.00 flag-down fare.
          PWD and student/senior riders receive the mandatory 20% discount (₱24.00).
        </p>

        <div className="w-full bg-tertiary-fixed/30 rounded-xl p-3 flex items-center gap-3">
          <div className="w-8 h-8 rounded-full bg-primary text-on-primary flex items-center justify-center shrink-0">
            <Icon name="verified_user" size={18} />
          </div>
          <div className="min-w-0 grow">
            <h5 className="text-label-md text-primary font-bold leading-tight">Support &amp; assistance</h5>
            <p className="text-[11px] text-on-surface-variant leading-tight truncate">Emergency: call {EMERGENCY_TEL}</p>
          </div>
          <a href={`tel:${EMERGENCY_TEL}`} className="text-error bg-error-container/50 px-2 py-1 rounded-md text-label-sm font-bold flex items-center gap-0.5 shrink-0">
            <Icon name="emergency" size={14} /> SOS
          </a>
        </div>

      </main>
      <BottomNav />
    </div>
  );
}
