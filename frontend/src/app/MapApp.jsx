import React, { useEffect, useMemo, useRef, useState, useCallback } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { fetchRoute, geocodePlaceFreeText, reverseGeocode, searchPlaces, setUserLocation } from '../lib/places.js';
import { MobileHeader } from '../components/MobileHeader.jsx';
import { BottomNav } from '../components/BottomNav.jsx';
import { Icon } from '../components/Icon.jsx';
import { RideOptionCard } from '../components/RideOptionCard.jsx';
import { FareEstimator } from '../components/FareEstimator.jsx';
import { useToast } from '../components/Toast.jsx';
import {
  FARE, MAP_DEFAULT_CENTER, MAP_DEFAULT_ZOOM, SEARCH_DEBOUNCE_MS, EMERGENCY_TEL,
  OLONGAPO_BOUNDS, isInOlongapo,
} from '../config.js';
import { apiGeoIp } from '../api.js';
import { haversine } from '../lib/utils.js';
import { fmtDist, fmtTime, formatPeso } from '../lib/format.js';
import { loadZones, zoneFeatures, pointInZone, zoneDisplay, ZONE_CONFIG, UNCONFIRMED_COLOR } from '../lib/zones.js';
import { DataSourcesPanel } from '../components/DataSourcesPanel.jsx';
import { AiAssistant } from '../components/AiAssistant.jsx';

const BASE_FARE = FARE.base;

const NL_PLACEHOLDER = 'e.g., "Rizal Triangle to Gordon College" or "SM Olongapo to Robinson\'s Place"';

// ── Base map style (OpenStreetMap raster tiles) ──
// Reliable raster tile base that works everywhere. OpenFreeMap/OpenMapTiles
// vector tiles can be swapped back in once the tile endpoint is confirmed
// accessible from this deployment. Route lines, zone polygons, and pins are
// added as separate MapLibre layers on top.
//
// Source: https://tile.openstreetmap.org/ (OpenStreetMap contributors)
// Attribution: © OpenStreetMap contributors
const BASE_STYLE = {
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
};

// ── Ride options (fare tiers). The tricycle is the only ride ──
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
  const searchTimeoutRef = useRef(null);
  const urlSyncRef = useRef(false);
  const resolvedCoordsRef = useRef({ start: null, dest: null });
  const lastRouteKeyRef = useRef(null);
  const zoneLayerRef = useRef(null); // { source, fillLayer, lineLayer }
  const mapReadyRef = useRef(null); // promise that resolves when MapLibre fires 'load'

  const [zonesLoaded, setZonesLoaded] = useState(false);
  const [zonesError, setZonesError] = useState('');
  const [zonesVisible, setZonesVisible] = useState(true);
  const [selectedZone, setSelectedZone] = useState(null); // { zone, feature }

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
  const [dataSourcesOpen, setDataSourcesOpen] = useState(false);
  const [showAssistant, setShowAssistant] = useState(false);

  const urlPickup = searchParams.get('pickup');
  const urlDest = searchParams.get('dropoff');
  const initialPickup = urlPickup || 'East Bajac-Bajac Public Plaza Terminal';
  const initialDest = urlDest || '';

  // ── Map initialization (MapLibre GL JS) ──
  useEffect(() => {
    const container = document.getElementById('mobile-map-container');
    if (!container || mapRef.current) return undefined;

    const map = new maplibregl.Map({
      container: 'mobile-map-container',
      style: BASE_STYLE,
      center: [MAP_DEFAULT_CENTER[1], MAP_DEFAULT_CENTER[0]], // [lng, lat]
      zoom: MAP_DEFAULT_ZOOM,
    });

    mapRef.current = map;

    // Resolve once the map is fully loaded so route layers render reliably.
    const mapReady = new Promise((resolve) => {
      if (map.loaded()) resolve(map);
      else map.once('load', () => resolve(map));
    });
    mapReadyRef.current = mapReady;

    map.addControl(new maplibregl.NavigationControl(), 'top-right');

    // Load zones and add them as a layer once available.
    loadZones()
      .then(() => {
        setZonesLoaded(true);
        addZoneLayer(map);
      })
      .catch((err) => {
        setZonesError(`Zones unavailable: ${err.message}`);
      });

    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const { latitude: lat, longitude: lng } = pos.coords;
          map.setView ? null : map.easeTo({ center: [lng, lat], zoom: 15 });
          setGpsText('GPS lock acquired • tap "Use current location" to set pickup');
          setUserLocation(lat, lng);
        },
        () => setGpsText('GPS not available • Using default location'),
        { enableHighAccuracy: true, timeout: 15000, maximumAge: 10000 }
      );
    } else {
      setGpsText('Geolocation not supported');
    }

    // Map click → show zone under the tapped point.
    map.on('click', async (e) => {
      const { lng, lat } = e.lngLat;
      const hit = await pointInZone(lat, lng);
      if (hit.zone) {
        const disp = zoneDisplay(hit.zone);
        setSelectedZone({
          zone: hit.zone,
          name: disp ? disp.name : hit.zone,
          color: disp ? disp.color : UNCONFIRMED_COLOR,
          confirmed: hit.confirmed,
          lat,
          lng,
        });
        const label = hit.confirmed
          ? `${disp.name} zone`
          : 'Zone not confirmed';
        new maplibregl.Popup({ offset: 25 })
          .setLngLat([lng, lat])
          .setHTML(`<strong>${label}</strong><div style="font-size:12px">${disp ? disp.barangays?.join(', ') : ''}</div>`)
          .addTo(map);
      } else {
        setSelectedZone(null);
      }
    });

    return () => {
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
      }
    };
  }, []);

  // ── Add zones as MapLibre layers ──
  async function addZoneLayer(map) {
    const features = zoneFeatures();
    if (features.length === 0) return;

    const data = {
      type: 'FeatureCollection',
      features: features.filter((f) => f.geometry),
    };

    map.addSource('zones', { type: 'geojson', data });

    // Zone fill layer (colored per zone).
    map.addLayer({
      id: 'zone-fill',
      type: 'fill',
      source: 'zones',
      paint: {
        'fill-color': [
          'case',
          ['boolean', ['feature-state', { key: 'hovered' }], false], '#ffffff00',
          ['get', 'color'],
        ],
        'fill-opacity': 0.35,
      },
      filter: zonesVisible ? true : false,
    });

    // Zone outline layer.
    map.addLayer({
      id: 'zone-line',
      type: 'line',
      source: 'zones',
      paint: {
        'line-color': ['get', 'color'],
        'line-width': 2,
        'line-opacity': 0.8,
      },
      filter: zonesVisible ? true : false,
    });

    zoneLayerRef.current = { source: 'zones', fillLayer: 'zone-fill', lineLayer: 'zone-line' };

    // Terminal markers (empty for now, ready for field GPS points).
    addTerminalMarkers(map, features);
  }

  function addTerminalMarkers(map, features) {
    // Terminals come from zones.geojson properties (empty for now).
    // Each terminal is { name, lat, lng }. Render as small circle markers.
    for (const feature of features) {
      const props = feature.properties || {};
      const terminals = props.terminals || [];
      for (const t of terminals) {
        if (t.lat == null || t.lng == null) continue;
        new maplibregl.Marker({ color: props.color || UNCONFIRMED_COLOR })
          .setLngLat([t.lng, t.lat])
          .setPopup(new maplibregl.Popup().setHTML(`<strong>${t.name}</strong><div style="font-size:12px">${props.name}</div>`))
          .addTo(map);
      }
    }
  }

  function setZonesLayerVisibility(visible) {
    const map = mapRef.current;
    const z = zoneLayerRef.current;
    if (!map || !z) return;
    map.setFilter(z.fillLayer, visible ? true : false);
    map.setFilter(z.lineLayer, visible ? true : false);
    setZonesVisible(visible);
  }

  // ── Route line (MapLibre GeoJSON source + line layer) ──
  // Draw the route line as a GeoJSON source + line layer with a white halo.
  // Always recreates source + layers so repeated calculations render cleanly.
  async function drawRoute(coords) {
    const map = mapRef.current;
    if (!map || !coords || coords.length < 2) {
      console.warn('[MapApp] drawRoute: no map or invalid coords', { map: !!map, coords: coords?.length });
      return;
    }

    // Wait for MapLibre to finish loading so layers render reliably.
    try {
      await mapReadyRef.current;
    } catch {
      /* map not ready — proceed anyway */
    }

    // Validate all coordinates are finite.
    const valid = coords.every(
      (c) => c != null && Number.isFinite(c[0]) && Number.isFinite(c[1])
    );
    if (!valid) {
      console.warn('[MapApp] drawRoute: invalid coordinates', coords);
      return;
    }

    console.log('[MapApp] drawRoute:', { coords, count: coords.length });

    const geojson = {
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          geometry: {
            type: 'LineString',
            coordinates: coords.map((c) => [c[1], c[0]]), // [lat,lng] → [lng,lat]
          },
        },
      ],
    };

    try {
      // Remove any existing route layers/source so repeated calls render cleanly.
      if (map.getLayer('route-line')) map.removeLayer('route-line');
      if (map.getLayer('route-line-casing')) map.removeLayer('route-line-casing');
      if (map.getSource('route-line')) map.removeSource('route-line');

      map.addSource('route-line', { type: 'geojson', data: geojson });

      // Casing (halo) first so the colored line sits on top.
      map.addLayer({
        id: 'route-line-casing',
        type: 'line',
        source: 'route-line',
        paint: {
          'line-color': '#ffffff',
          'line-width': 12,
          'line-opacity': 0.95,
        },
      });
      map.addLayer({
        id: 'route-line',
        type: 'line',
        source: 'route-line',
        paint: {
          'line-color': '#0d5c3a',
          'line-width': 8,
          'line-opacity': 1,
        },
      });

      const lats = coords.map((c) => c[0]);
      const lngs = coords.map((c) => c[1]);
      map.easeTo({
        center: [(Math.min(...lngs) + Math.max(...lngs)) / 2, (Math.min(...lats) + Math.max(...lats)) / 2],
        zoom: 13,
        padding: { top: 80, bottom: 80, left: 60, right: 60 },
      });

      console.log('[MapApp] Route line added successfully');
    } catch (err) {
      console.error('[MapApp] drawRoute error:', err);
    }
  }

  function clearRoute() {
    const map = mapRef.current;
    if (!map) return;
    if (map.getLayer('route-line')) map.removeLayer('route-line');
    if (map.getLayer('route-line-casing')) map.removeLayer('route-line-casing');
    if (map.getSource('route-line')) map.removeSource('route-line');
  }

  // ── Pickup / dropoff markers ──
  function placeMarker(which, name, lat, lng, label) {
    const map = mapRef.current;
    if (!map) return;

    const ref = which === 'start' ? startMarkerRef : endMarkerRef;
    if (ref.current) ref.current.remove();

    const isPickup = which === 'start';
    const color = isPickup ? '#16A34A' : '#DC2626'; // green pickup, red dropoff
    const marker = new maplibregl.Marker({ color, draggable: false })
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

  // Place a visual marker on the map for a calculated route (no text-state updates).
  function placeCalcMarker(which, lat, lng) {
    const map = mapRef.current;
    if (!map) return;
    const ref = which === 'start' ? startMarkerRef : endMarkerRef;
    if (ref.current) ref.current.remove();
    const isPickup = which === 'start';
    const color = isPickup ? '#16A34A' : '#DC2626';
    const label = isPickup ? 'Pickup' : 'Drop-off';
    const marker = new maplibregl.Marker({ color, draggable: false })
      .setLngLat([lng, lat])
      .setPopup(new maplibregl.Popup({ offset: 25 }).setHTML(`<strong>${label}</strong>`))
      .addTo(map);
    ref.current = marker;
  }

  function clearMarkers() {
    if (startMarkerRef.current) { startMarkerRef.current.remove(); startMarkerRef.current = null; }
    if (endMarkerRef.current) { endMarkerRef.current.remove(); endMarkerRef.current = null; }
  }

  // ── Search ──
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

  const applyCurrentPickup = async (lat, lng) => {
    const map = mapRef.current;
    let name = 'Current Location';
    try { name = await reverseGeocode(lat, lng); } catch { /* keep default */ }
    if (map) map.easeTo({ center: [lng, lat], zoom: 15 });
    const ref = startMarkerRef.current;
    if (ref) ref.remove();
    const marker = new maplibregl.Marker({ color: '#16A34A' })
      .setLngLat([lng, lat])
      .setPopup(new maplibregl.Popup({ offset: 25 }).setHTML(`<strong>Your location: ${name}</strong>`))
      .addTo(map);
    startMarkerRef.current = marker;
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
    const map = mapRef.current;
    if (geo && map) {
      map.easeTo({ center: [geo.lng, geo.lat], zoom: 14 });
      placeMarker('dest', value, geo.lat, geo.lng, 'Destination');
    }
    setSearchParams(prev => {
      const next = new URLSearchParams(prev);
      next.set('dropoff', value);
      return next;
    }, { replace: true });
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
    // Limit route calculation to Olongapo City only.
    if (!isInOlongapo(a.lat, a.lng)) {
      setRouteResult(null);
      setRouteError(`Pickup is outside Olongapo City service area. Service is limited to Olongapo only.`);
      return;
    }
    if (!isInOlongapo(b.lat, b.lng)) {
      setRouteResult(null);
      setRouteError(`Drop-off is outside Olongapo City service area. Service is limited to Olongapo only.`);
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
      // Clear any previous route line before drawing a new one.
      clearRoute();
      let distance = null;
      let duration = null;
      let line = null;
      try {
        const routed = await fetchRoute(a, b);
        distance = routed.distanceM;
        duration = routed.durationS;
        line = routed.line;
        console.log('[MapApp] Backend route returned:', { distanceM: distance, durationS: duration, linePts: line?.length });
      } catch (err) {
        console.warn('[MapApp] Backend route proxy failed, falling back to estimate:', err.message);
      }
      if (!line || line.length < 2) {
        const directM = haversine(a, b);
        distance = Math.max(600, Math.round(directM * 1.3));
        duration = ((distance / 1000) / 18) * 3600;
        line = [[a.lat, a.lng], [b.lat, b.lng]];
        console.log('[MapApp] Using fallback direct line:', { distanceM: distance, linePts: line.length });
      }
      setRouteResult({ distance, duration });
      // Place pickup/dropoff markers and draw the route line on the map.
      placeCalcMarker('start', a.lat, a.lng);
      placeCalcMarker('dest', b.lat, b.lng);
      await drawRoute(line);
    } catch (err) {
      console.error('[MapApp] calculateRoute error:', err);
      setRouteError('Unable to draw route. Please try again.');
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

          {/* Zone layer toggle */}
          {zonesLoaded && (
            <button
              type="button"
              onClick={() => setZonesVisible(!zonesVisible)}
              className="absolute top-3 right-3 bg-surface/90 backdrop-blur-md px-2 py-1 rounded-full shadow-sm flex items-center gap-1 text-label-sm"
              aria-label="Toggle zone layer"
            >
              <Icon name={zonesVisible ? 'layers' : 'layers_clear'} size={16} className="text-on-surface-variant" />
              <span className={`text-on-surface-variant font-semibold ${zonesVisible ? 'text-primary' : ''}`}>
                {zonesVisible ? 'Zones On' : 'Zones Off'}
              </span>
            </button>
          )}

          {/* Selected zone callout */}
          {selectedZone && (
            <div className="absolute left-3 bottom-20 bg-surface/90 backdrop-blur-md px-3 py-2 rounded-lg shadow-sm flex items-center gap-2 min-w-[140px]">
              <div className="w-2 h-2 rounded-full" style={{ backgroundColor: selectedZone.color }} />
              <span className="text-label-sm font-semibold truncate">{selectedZone.name}</span>
              {!selectedZone.confirmed && (
                <span className="text-[10px] text-warning font-bold">not confirmed</span>
              )}
            </div>
          )}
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

          {zonesError && (
            <p className="text-label-sm text-error bg-error-container/40 rounded-lg p-2 flex items-center gap-1">
              <Icon name="error" size={14} /> {zonesError}
            </p>
          )}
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
                  clearMarkers();
                  clearRoute();
                  setSelectedZone(null);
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

      {/* Data sources & disclaimer button (always visible, opens panel) */}
      <button
        type="button"
        onClick={() => setDataSourcesOpen(true)}
        className="fixed right-4 bottom-20 w-12 h-12 rounded-full bg-surface-container-low text-on-surface shadow-lg flex items-center justify-center hover:bg-surface-container-highest transition-colors"
        aria-label="Data sources &amp; disclaimer"
      >
        <Icon name="info" size={20} />
      </button>

      {/* AI Assistant FAB — sits above the bottom nav on mobile */}
      <button
        type="button"
        onClick={() => setShowAssistant(true)}
        className="fixed right-4 bottom-[calc(64px+16px+env(safe-area-inset-bottom,0px))] w-12 h-12 rounded-full bg-primary text-on-primary shadow-xl z-50 flex items-center justify-center hover:bg-primary-container transition-all"
        aria-label="Open Fairtrike Assistant"
      >
        <Icon name="smart_toy" size={28} />
      </button>

      <DataSourcesPanel
        open={dataSourcesOpen}
        onClose={() => setDataSourcesOpen(false)}
      />

      <AiAssistant
        isOpen={showAssistant}
        onClose={() => setShowAssistant(false)}
      />
    </div>
  );
}
