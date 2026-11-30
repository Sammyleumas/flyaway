import { useEffect, useRef } from 'react';
import maplibregl, { type GeoJSONSource, type Map as MLMap, type StyleSpecification } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { feature } from 'topojson-client';
import type { Topology } from 'topojson-specification';
import land110 from 'world-atlas/land-110m.json';
import type { FeatureCollection } from 'geojson';
import type { AircraftPosition, BBox, TrackPoint } from '../../../shared/tracking.ts';
import { aircraftToGeoJSON, emptyFC, greatCircle, trackToLine } from './geo';

export interface MapAirport { iata: string; lat: number; lon: number; role: 'origin' | 'destination' }

interface Props {
  aircraft: AircraftPosition[];
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  onBoundsChange: (b: BBox) => void;
  airports?: MapAirport[];
  /** Draw a simplified great-circle between origin and destination. */
  showSimplifiedRoute?: boolean;
  track?: TrackPoint[];
  focus?: { lat: number; lon: number; zoom?: number } | null;
}

const C = { navy: '#071530', land: '#122a52', landLine: '#1f3d70', ocean: '#06101f', blue: '#2F7BFF', cyan: '#3DD6E6', white: '#ffffff', amber: '#F5B84B' };

// Offline basemap: Natural Earth 110m land (public domain) via world-atlas — no tile provider or key needed.
// Set VITE_MAP_STYLE_URL to a MapLibre style (respecting its licence/attribution) for a detailed basemap.
const LAND = feature(land110 as unknown as Topology, (land110 as unknown as Topology).objects.land) as unknown as FeatureCollection;
function offlineStyle(): StyleSpecification {
  return {
    version: 8,
    sources: { land: { type: 'geojson', data: LAND, attribution: 'Natural Earth' } },
    layers: [
      { id: 'ocean', type: 'background', paint: { 'background-color': C.ocean } },
      { id: 'land', type: 'fill', source: 'land', paint: { 'fill-color': C.land } },
      { id: 'land-line', type: 'line', source: 'land', paint: { 'line-color': C.landLine, 'line-width': 0.8 } },
    ],
  };
}

/** Aircraft silhouette pointing north, rendered as an SDF so layers can tint it. */
function aircraftImage(size = 48): ImageData {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const g = c.getContext('2d')!;
  g.scale(size / 24, size / 24);
  g.fillStyle = '#fff';
  g.fill(new Path2D('M12 1.5c.8 0 1.4.9 1.4 2.1v5.6l7.9 4.6v2l-7.9-2.4v4.9l2.3 1.8v1.6L12 20.6l-3.7 1.1v-1.6l2.3-1.8v-4.9l-7.9 2.4v-2l7.9-4.6V3.6c0-1.2.6-2.1 1.4-2.1z'));
  return g.getImageData(0, 0, size, size);
}
function dotImage(size = 24): ImageData {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const g = c.getContext('2d')!;
  g.fillStyle = '#fff'; g.beginPath(); g.arc(size / 2, size / 2, size / 3.2, 0, Math.PI * 2); g.fill();
  return g.getImageData(0, 0, size, size);
}

export function FlightMap({ aircraft, selectedId, onSelect, onBoundsChange, airports = [], showSimplifiedRoute = false, track = [], focus }: Props) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<MLMap | null>(null);
  const ready = useRef(false);
  const cb = useRef({ onSelect, onBoundsChange });
  cb.current = { onSelect, onBoundsChange };
  const latest = useRef({ aircraft, selectedId, airports, showSimplifiedRoute, track });
  latest.current = { aircraft, selectedId, airports, showSimplifiedRoute, track };

  // ---- init once ----
  useEffect(() => {
    if (!el.current) return;
    const styleUrl = import.meta.env.VITE_MAP_STYLE_URL as string | undefined;
    const m = new maplibregl.Map({
      container: el.current, style: styleUrl || offlineStyle(), center: [10, 25], zoom: 1.6, minZoom: 1, maxZoom: 13,
      dragRotate: true, touchPitch: false, pitchWithRotate: false, attributionControl: { compact: true }, renderWorldCopies: true,
    });
    map.current = m;
    (el.current as HTMLDivElement & { __map?: MLMap }).__map = m; // test hook (inspected by browser tests)
    (window as unknown as { __flyawayMaps?: number }).__flyawayMaps = ((window as unknown as { __flyawayMaps?: number }).__flyawayMaps ?? 0) + 1;
    m.addControl(new maplibregl.NavigationControl({ visualizePitch: false, showCompass: true }), 'top-left');
    m.touchZoomRotate.enableRotation();

    let boundsTimer: number | undefined;
    const emitBounds = () => {
      window.clearTimeout(boundsTimer);
      boundsTimer = window.setTimeout(() => {
        const b = m.getBounds();
        cb.current.onBoundsChange({ lamin: Math.max(-90, b.getSouth()), lomin: Math.max(-180, b.getWest()), lamax: Math.min(90, b.getNorth()), lomax: Math.min(180, b.getEast()) });
      }, 400);
    };

    m.on('load', () => {
      m.addImage('aircraft', aircraftImage(), { sdf: true, pixelRatio: 2 });
      m.addImage('aircraft-dot', dotImage(), { sdf: true, pixelRatio: 2 });
      m.addSource('aircraft', { type: 'geojson', data: emptyFC(), cluster: true, clusterRadius: 38, clusterMaxZoom: 4 });
      m.addSource('selected', { type: 'geojson', data: emptyFC() });
      m.addSource('route', { type: 'geojson', data: emptyFC() });
      m.addSource('track', { type: 'geojson', data: emptyFC() });
      m.addSource('airports', { type: 'geojson', data: emptyFC() });

      m.addLayer({ id: 'route', type: 'line', source: 'route', paint: { 'line-color': C.cyan, 'line-width': 1.6, 'line-dasharray': [2, 2], 'line-opacity': 0.8 } });
      m.addLayer({ id: 'track', type: 'line', source: 'track', paint: { 'line-color': C.blue, 'line-width': 2.6 } });
      m.addLayer({ id: 'clusters', type: 'circle', source: 'aircraft', filter: ['has', 'point_count'],
        paint: { 'circle-color': C.blue, 'circle-opacity': 0.85, 'circle-stroke-color': 'rgba(255,255,255,0.35)', 'circle-stroke-width': 2,
          'circle-radius': ['step', ['get', 'point_count'], 14, 25, 18, 100, 24] } });
      // Counts need font glyphs; the offline basemap has none, so clusters are sized by count instead.
      if (m.getStyle().glyphs) m.addLayer({ id: 'cluster-count', type: 'symbol', source: 'aircraft', filter: ['has', 'point_count'],
        layout: { 'text-field': ['get', 'point_count_abbreviated'], 'text-size': 11, 'text-allow-overlap': true },
        paint: { 'text-color': C.white } });
      // Aircraft with a reported heading: silhouette rotated by heading (map-aligned, so correct when the map is rotated).
      m.addLayer({ id: 'aircraft', type: 'symbol', source: 'aircraft', filter: ['all', ['!', ['has', 'point_count']], ['get', 'hasHeading']],
        layout: { 'icon-image': 'aircraft', 'icon-size': 0.62, 'icon-rotate': ['get', 'heading'], 'icon-rotation-alignment': 'map', 'icon-allow-overlap': true, 'icon-ignore-placement': true },
        paint: { 'icon-color': ['case', ['get', 'onGround'], '#9fb1cc', C.white], 'icon-halo-color': C.navy, 'icon-halo-width': 1 } });
      // No heading reported: neutral dot — never a guessed direction.
      m.addLayer({ id: 'aircraft-noheading', type: 'symbol', source: 'aircraft', filter: ['all', ['!', ['has', 'point_count']], ['!', ['get', 'hasHeading']]],
        layout: { 'icon-image': 'aircraft-dot', 'icon-size': 0.55, 'icon-allow-overlap': true },
        paint: { 'icon-color': C.amber } });
      m.addLayer({ id: 'selected-ring', type: 'circle', source: 'selected', paint: { 'circle-radius': 17, 'circle-color': 'rgba(61,214,230,0.18)', 'circle-stroke-color': C.cyan, 'circle-stroke-width': 2 } });
      m.addLayer({ id: 'selected', type: 'symbol', source: 'selected',
        layout: { 'icon-image': ['case', ['get', 'hasHeading'], 'aircraft', 'aircraft-dot'], 'icon-size': 0.85, 'icon-rotate': ['get', 'heading'], 'icon-rotation-alignment': 'map', 'icon-allow-overlap': true },
        paint: { 'icon-color': C.cyan } });
      m.addLayer({ id: 'airports', type: 'circle', source: 'airports', paint: { 'circle-radius': 6, 'circle-color': C.navy, 'circle-stroke-color': C.cyan, 'circle-stroke-width': 2.5 } });

      const clickable = ['aircraft', 'aircraft-noheading', 'selected'];
      const onAircraft = (e: maplibregl.MapLayerMouseEvent) => { const id = e.features?.[0]?.properties?.id; if (id) cb.current.onSelect(String(id)); };
      clickable.forEach((l) => {
        m.on('click', l, onAircraft);
        m.on('mouseenter', l, () => { m.getCanvas().style.cursor = 'pointer'; });
        m.on('mouseleave', l, () => { m.getCanvas().style.cursor = ''; });
      });
      m.on('click', 'clusters', async (e) => {
        const f = e.features?.[0]; if (!f) return;
        const zoom = await (m.getSource('aircraft') as GeoJSONSource).getClusterExpansionZoom(f.properties!.cluster_id as number);
        m.easeTo({ center: (f.geometry as GeoJSON.Point).coordinates as [number, number], zoom });
      });
      ready.current = true;
      sync(m);
      emitBounds();
    });
    m.on('moveend', emitBounds);

    return () => {
      window.clearTimeout(boundsTimer);
      ready.current = false;
      m.remove(); // removes all layers, sources, handlers and the WebGL context
      map.current = null;
      (window as unknown as { __flyawayMaps?: number }).__flyawayMaps! -= 1;
    };
  }, []);

  // ---- data sync (no re-init) ----
  function sync(m: MLMap) {
    if (!ready.current) return;
    const { aircraft, selectedId, airports, showSimplifiedRoute, track } = latest.current;
    (m.getSource('aircraft') as GeoJSONSource).setData(aircraftToGeoJSON(aircraft));
    const sel = aircraft.find((a) => a.id === selectedId);
    (m.getSource('selected') as GeoJSONSource).setData(sel ? aircraftToGeoJSON([sel]) : emptyFC());
    (m.getSource('airports') as GeoJSONSource).setData({ type: 'FeatureCollection', features: airports.map((a) => ({ type: 'Feature', properties: { iata: a.iata, role: a.role }, geometry: { type: 'Point', coordinates: [a.lon, a.lat] } })) });
    const o = airports.find((a) => a.role === 'origin'), d = airports.find((a) => a.role === 'destination');
    (m.getSource('route') as GeoJSONSource).setData(showSimplifiedRoute && o && d ? { type: 'FeatureCollection', features: [greatCircle([o.lon, o.lat], [d.lon, d.lat])] } : emptyFC());
    (m.getSource('track') as GeoJSONSource).setData(trackToLine(track));
  }
  useEffect(() => { if (map.current) sync(map.current); }, [aircraft, selectedId, airports, showSimplifiedRoute, track]);

  useEffect(() => {
    if (focus && map.current) map.current.easeTo({ center: [focus.lon, focus.lat], zoom: focus.zoom ?? Math.max(map.current.getZoom(), 5), duration: 900 });
  }, [focus]);

  return <div ref={el} className="h-full w-full" role="region" aria-label="Interactive aircraft map" data-testid="flight-map" />;
}
