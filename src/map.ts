// Everything Leaflet/Geoman-specific lives here. The rest of the app talks
// to the map only through `MapView`, using plain LatLng objects.

import L from './leaflet-setup';
import '@geoman-io/leaflet-geoman-free';
import 'leaflet/dist/leaflet.css';
import '@geoman-io/leaflet-geoman-free/dist/leaflet-geoman.css';

import type { LatLng } from './core/geo';
import { polygonAreaSqft } from './core/geo';
import type { Area, Property } from './core/model';
import { HEAD_COLORS, pinKindInfo } from './core/model';
import {
  IMAGERY_ATTRIBUTION,
  IMAGERY_MAX_NATIVE_ZOOM,
  imageryFallbackDecision,
  imageryUrl,
  networkReachable,
} from './imagery';


const FLORIDA: L.LatLngExpression = [27.9, -82.4];

export interface PropertyLayerHandlers {
  onAreaTap(id: string): void;
  onPinTap(id: string): void;
  onPinMoved(id: string, pos: LatLng): void;
  onAreaEdited(id: string, ring: LatLng[]): void;
}

function toLatLng(ll: L.LatLng): LatLng {
  return { lat: ll.lat, lng: ll.lng };
}

export function areaLabel(a: Area): string {
  const sqft = Math.round(polygonAreaSqft(a.ring)).toLocaleString('en-US');
  return a.zone ? `Z${a.zone} · ${sqft} ft²` : `${sqft} ft²`;
}

export class MapView {
  readonly map: L.Map;
  private readonly propertyLayer = L.layerGroup();
  private readonly areaLayers = new Map<string, L.Polygon>();
  private cancelMode: (() => void) | null = null;
  private imagery: L.TileLayer | null = null;
  private imageryKey: string | null = null;

  constructor(el: HTMLElement) {
    this.map = L.map(el, { zoomControl: false, maxZoom: 22 }).setView(FLORIDA, 7);
    L.control.zoom({ position: 'topright' }).addTo(this.map);

    this.setImageryKey('');

    this.map.pm.setGlobalOptions({ snappable: true, snapDistance: 20 });
    this.propertyLayer.addTo(this.map);
  }

  /**
   * Switch the satellite layer to the keyed Esri endpoint (blank = keyless).
   * If the keyed layer keeps failing with no tile ever loaded while the network
   * is up (a bad key), it falls back to keyless imagery and calls `onFallback`.
   * Offline or weak signal does not count, and the same key is retried on the
   * next call here (or after a reload).
   */
  setImageryKey(key: string, onFallback?: () => void): void {
    const trimmed = key.trim();
    if (trimmed === this.imageryKey) return;
    this.imageryKey = trimmed;
    this.useImagery(trimmed, onFallback);
  }

  private useImagery(key: string, onFallback?: () => void): void {
    this.imagery?.remove();
    const stats = { loads: 0, errors: 0, probing: false };
    const layer = L.tileLayer(imageryUrl(key), {
      maxNativeZoom: IMAGERY_MAX_NATIVE_ZOOM,
      maxZoom: 22,
      crossOrigin: true, // same CORS mode as the quote image, so tiles are shared in cache
      attribution: `${IMAGERY_ATTRIBUTION} | Search © OpenStreetMap`,
    });
    layer.on('tileload', () => {
      if (key && layer === this.imagery) stats.loads++;
    });
    layer.on('tileerror', () => {
      // Only the current keyed layer counts; keyless and replaced layers are ignored.
      if (!key || layer !== this.imagery) return;
      stats.errors++;
      if (imageryFallbackDecision(stats) !== 'check' || stats.probing) return;
      stats.probing = true;
      void networkReachable().then((networkUp) => {
        stats.probing = false;
        if (layer !== this.imagery) return;
        if (imageryFallbackDecision({ ...stats, networkUp }) === 'fallback') {
          this.imageryKey = null; // so the same key can be tried again later
          this.useImagery('', onFallback);
          onFallback?.();
        } else {
          stats.errors = 0; // offline or weak signal: look again after the next few errors
        }
      });
    });
    layer.addTo(this.map);
    this.imagery = layer;
  }

  center(): LatLng {
    return toLatLng(this.map.getCenter());
  }

  zoom(): number {
    return this.map.getZoom();
  }

  goTo(pos: LatLng, zoom = 20): void {
    this.map.setView([pos.lat, pos.lng], zoom);
  }

  showOverview(): void {
    this.map.setZoom(Math.min(this.map.getZoom(), 17));
  }

  /** Redraw all pins and areas for a property. Cheap: a yard has few shapes. */
  renderProperty(p: Property | null, handlers?: PropertyLayerHandlers, selectedId?: string): void {
    this.propertyLayer.clearLayers();
    this.areaLayers.clear();
    if (!p || !handlers) return;

    for (const a of p.areas) {
      const color = HEAD_COLORS[a.headType];
      const selected = a.id === selectedId;
      const poly = L.polygon(
        a.ring.map((v) => [v.lat, v.lng] as L.LatLngTuple),
        {
          color: selected ? '#ffffff' : color,
          weight: selected ? 4 : 2,
          fillColor: color,
          fillOpacity: 0.35,
          dashArray: a.surface === 'bed' ? '6 6' : undefined,
          className: 'area-shape', // lets CSS pass taps through while placing/tracing
        },
      );
      poly.bindTooltip(areaLabel(a), { permanent: true, direction: 'center', className: 'area-label' });
      poly.on('click', (e) => {
        L.DomEvent.stopPropagation(e);
        handlers.onAreaTap(a.id);
      });
      poly.on('pm:edit', () => {
        const ring = (poly.getLatLngs()[0] as L.LatLng[]).map(toLatLng);
        poly.setTooltipContent(areaLabel({ ...a, ring }));
        handlers.onAreaEdited(a.id, ring);
      });
      poly.addTo(this.propertyLayer);
      this.areaLayers.set(a.id, poly);
    }

    for (const pin of p.pins) {
      const info = pinKindInfo(pin.kind);
      const marker = L.marker([pin.position.lat, pin.position.lng], {
        draggable: true,
        icon: L.divIcon({
          className: 'equip-pin',
          html: `<div class="pin${pin.id === selectedId ? ' selected' : ''}" style="background:${info.color}">${info.letter}</div>`,
          iconSize: [30, 30],
          iconAnchor: [15, 15],
        }),
        title: info.label,
      });
      marker.on('click', () => handlers.onPinTap(pin.id));
      marker.on('dragend', () => handlers.onPinMoved(pin.id, toLatLng(marker.getLatLng())));
      marker.addTo(this.propertyLayer);
    }
  }

  /** Turn on vertex dragging for one area (it was just selected). */
  editArea(id: string): void {
    this.areaLayers.get(id)?.pm.enable({ allowSelfIntersection: false });
  }

  /** Next tap on the map places a pin. */
  placePin(onPlaced: (pos: LatLng) => void): void {
    this.stopMode();
    const container = this.map.getContainer();
    container.classList.add('placing');
    const handler = (e: L.LeafletMouseEvent) => {
      this.stopMode();
      onPlaced(toLatLng(e.latlng));
    };
    this.map.once('click', handler);
    this.cancelMode = () => {
      this.map.off('click', handler);
      container.classList.remove('placing');
    };
  }

  /** Tap points to outline an area; tap the first point or call finishTrace() to close it. */
  startTrace(onDone: (ring: LatLng[]) => void): void {
    this.stopMode();
    const onCreate = (e: { layer: L.Layer }) => {
      const poly = e.layer as L.Polygon;
      const ring = (poly.getLatLngs()[0] as L.LatLng[]).map(toLatLng);
      this.map.removeLayer(poly); // we redraw from our own data
      this.stopMode();
      onDone(ring);
    };
    this.map.on('pm:create', onCreate);
    const container = this.map.getContainer();
    container.classList.add('tracing');
    this.map.pm.enableDraw('Polygon', { snappable: true, allowSelfIntersection: false, templineStyle: { color: '#fff' }, hintlineStyle: { color: '#fff', dashArray: '5 5' } });
    this.cancelMode = () => {
      this.map.off('pm:create', onCreate);
      this.map.pm.disableDraw();
      container.classList.remove('tracing');
    };
  }

  // Geoman exposes finish/undo only through private methods (its own toolbar
  // uses them). Isolated here so a Geoman upgrade breaks just these two lines.
  finishTrace(): void {
    (this.map.pm.Draw as unknown as { Polygon: { _finishShape(): void } }).Polygon._finishShape();
  }

  undoTracePoint(): void {
    (this.map.pm.Draw as unknown as { Polygon: { _removeLastVertex(): void } }).Polygon._removeLastVertex();
  }

  stopMode(): void {
    this.cancelMode?.();
    this.cancelMode = null;
  }

  locate(onFound: (pos: LatLng) => void, onError: (msg: string) => void): void {
    if (!navigator.geolocation) return onError('Location not available on this device');
    navigator.geolocation.getCurrentPosition(
      (p) => onFound({ lat: p.coords.latitude, lng: p.coords.longitude }),
      (err) => onError(err.message || 'Could not get location'),
      { enableHighAccuracy: true, timeout: 10000 },
    );
  }
}
