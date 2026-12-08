import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  CheckCircle2,
  Layers,
  Loader2,
  LocateFixed,
  MapPin,
  Route,
  Satellite,
} from 'lucide-react';
import type { GeoCoordinates } from '../types/marketplace';
import {
  requestBrowserGeolocation,
  resolveShomaliLocation,
  type ResolvedLocationResult,
} from '../utils/geolocation';
import {
  SHOMALI_CENTER,
  SHOMALI_DEFAULT_ZOOM,
  isValidGeoCoords,
  type LatLngTuple,
} from '../utils/tracking';
import {
  ESRI_LABELS_TILE_URL,
  ESRI_SATELLITE_ATTRIBUTION,
  ESRI_SATELLITE_TILE_URL,
  OSM_ATTRIBUTION,
  OSM_TILE_URL,
  fetchOsrmRouteWithFallback,
  type MapLayerStyle,
  type OsrmRouteResult,
} from '../utils/osrmRouting';

export interface ShomaliLocationPickerMapProps {
  value?: GeoCoordinates;
  onChange: (coords: GeoCoordinates, resolved: ResolvedLocationResult) => void;
  /** Optional store origin coordinates to draw live OSRM street route & calculate road distance (e.g. checkout). */
  originCoords?: LatLngTuple | null;
  originLabel?: string;
  pinLabel?: string;
  gpsButtonLabel?: string;
  helperText?: string;
  heightClass?: string;
  initialLayer?: MapLayerStyle;
  testIdPrefix?: string;
  onRouteCalculated?: (route: OsrmRouteResult | null) => void;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function createPickerPinIcon(label: string, color: string, bg: string, textColor: string) {
  const safeLabel = escapeHtml(label);
  return L.divIcon({
    className: '',
    html: `<div style="display:flex;flex-direction:column;align-items:center;transform:translate(-50%,-100%);">
      <div style="background:${bg};color:${textColor};border:2px solid ${color};padding:3px 9px;border-radius:10px;font-family:Cairo,sans-serif;font-size:11px;font-weight:800;white-space:nowrap;box-shadow:0 3px 10px rgba(15,23,42,0.24);">${safeLabel}</div>
      <div style="width:16px;height:16px;border-radius:999px;background:${color};border:3px solid #FFFFFF;margin-top:3px;box-shadow:0 2px 8px rgba(15,23,42,0.34);"></div>
    </div>`,
    iconSize: [0, 0],
  });
}

export function ShomaliLocationPickerMap({
  value,
  onChange,
  originCoords = null,
  originLabel = 'المتجر',
  pinLabel = 'الموقع المحدد',
  gpsButtonLabel = 'تحديد موقعي (GPS)',
  helperText = 'اضغط على الخريطة أو اسحب الدبوس لتحديد موقعك بدقة، ويمكنك التبديل لوضع القمر الصناعي.',
  heightClass = 'h-52',
  initialLayer = 'street',
  testIdPrefix = 'location-picker',
  onRouteCalculated,
}: ShomaliLocationPickerMapProps) {
  const [layerStyle, setLayerStyle] = useState<MapLayerStyle>(initialLayer);
  const [locatingGps, setLocatingGps] = useState(false);
  const [gpsError, setGpsError] = useState('');
  const [routeSummary, setRouteSummary] = useState<OsrmRouteResult | null>(null);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const osmLayerRef = useRef<L.TileLayer | null>(null);
  const satLayerRef = useRef<L.TileLayer | null>(null);
  const labelsLayerRef = useRef<L.TileLayer | null>(null);
  const pinMarkerRef = useRef<L.Marker | null>(null);
  const originMarkerRef = useRef<L.Marker | null>(null);
  const routeHaloRef = useRef<L.Polyline | null>(null);
  const routeLineRef = useRef<L.Polyline | null>(null);
  const onChangeRef = useRef(onChange);
  const onRouteCalculatedRef = useRef(onRouteCalculated);
  onChangeRef.current = onChange;
  onRouteCalculatedRef.current = onRouteCalculated;

  const commitSelectedCoords = (lat: number, lng: number, accuracyMeters?: number) => {
    const cleanCoords: GeoCoordinates = {
      lat: Number(lat.toFixed(6)),
      lng: Number(lng.toFixed(6)),
      ...(typeof accuracyMeters === 'number' ? { accuracyMeters } : {}),
    };
    const resolved = resolveShomaliLocation(cleanCoords);
    onChangeRef.current(cleanCoords, resolved);
  };

  // 1. Initialize Leaflet Map once centered on Al-Shomali (32.3280975, 44.9183294), Zoom 14
  useEffect(() => {
    const el = containerRef.current;
    if (!el || mapRef.current) return;

    const initialCenter: LatLngTuple = isValidGeoCoords(value)
      ? [value.lat, value.lng]
      : SHOMALI_CENTER;
    const initialZoom = isValidGeoCoords(value) ? 16 : SHOMALI_DEFAULT_ZOOM;

    const map = L.map(el, {
      center: initialCenter,
      zoom: initialZoom,
      minZoom: 10,
      maxZoom: 19,
      zoomControl: false,
      attributionControl: true,
    });
    map.attributionControl.setPrefix(false);
    L.control.zoom({ position: 'bottomleft' }).addTo(map);

    const osmLayer = L.tileLayer(OSM_TILE_URL, {
      maxZoom: 19,
      attribution: OSM_ATTRIBUTION,
    });
    const satLayer = L.tileLayer(ESRI_SATELLITE_TILE_URL, {
      maxZoom: 19,
      attribution: ESRI_SATELLITE_ATTRIBUTION,
    });
    const labelsLayer = L.tileLayer(ESRI_LABELS_TILE_URL, {
      maxZoom: 19,
      opacity: 0.9,
      pane: 'overlayPane',
    });

    osmLayerRef.current = osmLayer;
    satLayerRef.current = satLayer;
    labelsLayerRef.current = labelsLayer;

    if (initialLayer === 'satellite') {
      satLayer.addTo(map);
      labelsLayer.addTo(map);
    } else {
      osmLayer.addTo(map);
    }

    const ensurePinMarker = (latLng: LatLngTuple) => {
      if (pinMarkerRef.current) {
        pinMarkerRef.current.setLatLng(latLng);
        return pinMarkerRef.current;
      }
      const marker = L.marker(latLng, {
        draggable: true,
        zIndexOffset: 900,
        icon: createPickerPinIcon(pinLabel, '#1D63D8', '#083B9C', '#FFFFFF'),
      }).addTo(map);
      marker.on('dragend', () => {
        const pos = marker.getLatLng();
        commitSelectedCoords(pos.lat, pos.lng);
      });
      pinMarkerRef.current = marker;
      return marker;
    };

    if (isValidGeoCoords(value)) {
      ensurePinMarker([value.lat, value.lng]);
    }

    map.on('click', (ev: L.LeafletMouseEvent) => {
      setGpsError('');
      const { lat, lng } = ev.latlng;
      ensurePinMarker([lat, lng]);
      commitSelectedCoords(lat, lng);
    });

    mapRef.current = map;

    const syncSizeAndCenter = () => {
      if (!mapRef.current) return;
      mapRef.current.invalidateSize({ animate: false });
      if (!pinMarkerRef.current && !isValidGeoCoords(value)) {
        mapRef.current.setView(SHOMALI_CENTER, SHOMALI_DEFAULT_ZOOM, { animate: false });
      }
    };

    map.whenReady(() => {
      syncSizeAndCenter();
    });

    const resizeObserver =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => {
            syncSizeAndCenter();
          })
        : null;
    resizeObserver?.observe(el);

    const rafId = window.requestAnimationFrame(() => {
      syncSizeAndCenter();
    });
    const invalidateTimer1 = window.setTimeout(syncSizeAndCenter, 160);
    const invalidateTimer2 = window.setTimeout(syncSizeAndCenter, 450);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(invalidateTimer1);
      window.clearTimeout(invalidateTimer2);
      resizeObserver?.disconnect();
      map.remove();
      mapRef.current = null;
      osmLayerRef.current = null;
      satLayerRef.current = null;
      labelsLayerRef.current = null;
      pinMarkerRef.current = null;
      originMarkerRef.current = null;
      routeHaloRef.current = null;
      routeLineRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 2. Toggle OSM <-> Esri World Imagery Satellite
  useEffect(() => {
    const map = mapRef.current;
    const osmLayer = osmLayerRef.current;
    const satLayer = satLayerRef.current;
    const labelsLayer = labelsLayerRef.current;
    if (!map || !osmLayer || !satLayer || !labelsLayer) return;

    if (layerStyle === 'satellite') {
      if (map.hasLayer(osmLayer)) map.removeLayer(osmLayer);
      if (!map.hasLayer(satLayer)) satLayer.addTo(map);
      if (!map.hasLayer(labelsLayer)) labelsLayer.addTo(map);
    } else {
      if (map.hasLayer(satLayer)) map.removeLayer(satLayer);
      if (map.hasLayer(labelsLayer)) map.removeLayer(labelsLayer);
      if (!map.hasLayer(osmLayer)) osmLayer.addTo(map);
    }
  }, [layerStyle]);

  // 3. Sync external `value` changes (e.g. GPS button or reset)
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (!isValidGeoCoords(value)) {
      if (pinMarkerRef.current) {
        map.removeLayer(pinMarkerRef.current);
        pinMarkerRef.current = null;
      }
      return;
    }

    const latLng: LatLngTuple = [value.lat, value.lng];
    if (pinMarkerRef.current) {
      pinMarkerRef.current.setLatLng(latLng);
      pinMarkerRef.current.setIcon(
        createPickerPinIcon(pinLabel, '#1D63D8', '#083B9C', '#FFFFFF')
      );
    } else {
      const marker = L.marker(latLng, {
        draggable: true,
        zIndexOffset: 900,
        icon: createPickerPinIcon(pinLabel, '#1D63D8', '#083B9C', '#FFFFFF'),
      }).addTo(map);
      marker.on('dragend', () => {
        const pos = marker.getLatLng();
        commitSelectedCoords(pos.lat, pos.lng);
      });
      pinMarkerRef.current = marker;
    }

    if (!originCoords) {
      map.setView(latLng, Math.max(map.getZoom(), 16), { animate: true });
    }
  }, [value?.lat, value?.lng, pinLabel, originCoords]);

  // 4. Optional Store Origin Pin + Live OSRM Route Calculation & Drawing
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (!originCoords) {
      if (originMarkerRef.current) {
        map.removeLayer(originMarkerRef.current);
        originMarkerRef.current = null;
      }
      if (routeHaloRef.current) {
        map.removeLayer(routeHaloRef.current);
        routeHaloRef.current = null;
      }
      if (routeLineRef.current) {
        map.removeLayer(routeLineRef.current);
        routeLineRef.current = null;
      }
      setRouteSummary(null);
      onRouteCalculatedRef.current?.(null);
      return;
    }

    if (originMarkerRef.current) {
      originMarkerRef.current.setLatLng(originCoords);
      originMarkerRef.current.setIcon(
        createPickerPinIcon(originLabel, '#C99535', '#FFFFFF', '#0F172A')
      );
    } else {
      originMarkerRef.current = L.marker(originCoords, {
        zIndexOffset: 700,
        icon: createPickerPinIcon(originLabel, '#C99535', '#FFFFFF', '#0F172A'),
      }).addTo(map);
    }

    if (!isValidGeoCoords(value)) {
      if (routeHaloRef.current) {
        map.removeLayer(routeHaloRef.current);
        routeHaloRef.current = null;
      }
      if (routeLineRef.current) {
        map.removeLayer(routeLineRef.current);
        routeLineRef.current = null;
      }
      setRouteSummary(null);
      onRouteCalculatedRef.current?.(null);
      return;
    }

    let cancelled = false;
    const destTuple: LatLngTuple = [value.lat, value.lng];

    fetchOsrmRouteWithFallback(originCoords, destTuple).then((result) => {
      if (cancelled || !mapRef.current) return;
      setRouteSummary(result);
      onRouteCalculatedRef.current?.(result);

      if (routeHaloRef.current) {
        routeHaloRef.current.setLatLngs(result.coordinates);
      } else {
        routeHaloRef.current = L.polyline(result.coordinates, {
          color: '#FFFFFF',
          weight: 7,
          opacity: 0.82,
          lineCap: 'round',
        }).addTo(mapRef.current);
      }

      if (routeLineRef.current) {
        routeLineRef.current.setLatLngs(result.coordinates);
      } else {
        routeLineRef.current = L.polyline(result.coordinates, {
          color: '#1D63D8',
          weight: 4.5,
          opacity: 0.94,
          lineCap: 'round',
        }).addTo(mapRef.current);
      }

      const bounds = L.latLngBounds([...result.coordinates, originCoords, destTuple]);
      if (bounds.isValid()) {
        mapRef.current.fitBounds(bounds, { padding: [44, 44], maxZoom: 16, animate: true });
      }
    });

    return () => {
      cancelled = true;
    };
  }, [originCoords?.[0], originCoords?.[1], originLabel, value?.lat, value?.lng]);

  const handleUseMyGps = async () => {
    setGpsError('');
    setLocatingGps(true);
    try {
      const coords = await requestBrowserGeolocation();
      commitSelectedCoords(coords.lat, coords.lng, coords.accuracyMeters);
      if (mapRef.current) {
        mapRef.current.setView([coords.lat, coords.lng], 16, { animate: true });
      }
    } catch (err) {
      setGpsError(
        err instanceof Error
          ? err.message
          : 'تعذر تحديد موقعك عبر GPS، يمكنك الضغط مباشرةً على الخريطة لتحديد الموقع.'
      );
    } finally {
      setLocatingGps(false);
    }
  };

  return (
    <div
      data-testid={`${testIdPrefix}-container`}
      className="w-full max-w-full min-w-0 space-y-2"
    >
      {/* Responsive Control Buttons Row (flex-wrap full width — zero clipping on any screen) */}
      <div
        data-testid={`${testIdPrefix}-toolbar`}
        className="flex flex-wrap items-stretch w-full gap-2"
      >
        <button
          type="button"
          data-testid={`${testIdPrefix}-gps-btn`}
          onClick={handleUseMyGps}
          disabled={locatingGps}
          className="flex-1 min-w-[138px] min-h-[40px] px-2.5 py-2 rounded-xl bg-[#1D63D8] hover:bg-[#1552BD] active:scale-[0.985] text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60 transition-all shadow-2xs text-center leading-tight"
        >
          {locatingGps ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" aria-hidden="true" />
          ) : (
            <LocateFixed className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          )}
          <span>{locatingGps ? 'جاري التحديد...' : gpsButtonLabel}</span>
        </button>

        <button
          type="button"
          data-testid={`${testIdPrefix}-layer-toggle`}
          onClick={() => setLayerStyle((prev) => (prev === 'street' ? 'satellite' : 'street'))}
          aria-label={
            layerStyle === 'street' ? 'التبديل إلى عرض القمر الصناعي' : 'العودة إلى عرض الخريطة'
          }
          className={`flex-1 min-w-[116px] min-h-[40px] px-2.5 py-2 rounded-xl border text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-all text-center leading-tight ${
            layerStyle === 'satellite'
              ? 'bg-emerald-600 text-white border-emerald-700 hover:bg-emerald-700'
              : 'bg-white hover:bg-blue-50 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-100 border-slate-200 dark:border-slate-700'
          }`}
        >
          {layerStyle === 'street' ? (
            <>
              <Satellite className="w-3.5 h-3.5 text-[#1D63D8] dark:text-[#60A5FA] shrink-0" aria-hidden="true" />
              <span>القمر الصناعي</span>
            </>
          ) : (
            <>
              <Layers className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>الخريطة</span>
            </>
          )}
        </button>
      </div>

      {/* Full-Width Interactive Leaflet Map Container */}
      <div className="relative isolate z-0 w-full max-w-full overflow-hidden rounded-xl border border-slate-200/90 dark:border-slate-700/90 bg-slate-100 dark:bg-slate-900 shadow-2xs [&_.leaflet-control-zoom]:!m-2 [&_.leaflet-control-zoom]:!border-slate-200/90 [&_.leaflet-control-zoom]:!rounded-lg [&_.leaflet-control-zoom]:!overflow-hidden [&_.leaflet-control-zoom_a]:!w-7 [&_.leaflet-control-zoom_a]:!h-7 [&_.leaflet-control-zoom_a]:!leading-7 [&_.leaflet-control-zoom_a]:!text-xs [&_.leaflet-control-attribution]:!text-[9px] [&_.leaflet-control-attribution]:!leading-tight [&_.leaflet-control-attribution]:!px-1.5 [&_.leaflet-control-attribution]:!py-0">
        <div
          ref={containerRef}
          dir="ltr"
          data-testid={`${testIdPrefix}-map`}
          data-map-layer={layerStyle}
          className={`w-full max-w-full ${heightClass} z-0`}
          aria-label="خريطة تفاعلية لتحديد الموقع في مدينة الشوملي"
        />

        {/* Quick Status Chip */}
        {isValidGeoCoords(value) && (
          <div
            dir="rtl"
            data-testid={`${testIdPrefix}-selected-badge`}
            className="pointer-events-none absolute top-2 right-2 z-[400] inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-600/95 text-white text-[11px] font-extrabold shadow-sm"
          >
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>تم تحديد الموقع ✓</span>
          </div>
        )}
      </div>

      {/* Right-Aligned Guidance Text + Optional Live OSRM Distance Info */}
      <div
        dir="rtl"
        data-testid={`${testIdPrefix}-guidance`}
        className="w-full max-w-full text-right space-y-1.5 px-0.5"
      >
        <p className="w-full text-right text-[11.5px] leading-relaxed text-slate-600 dark:text-slate-300 flex items-start gap-1.5 break-words">
          <MapPin className="w-3.5 h-3.5 text-[#1D63D8] dark:text-[#60A5FA] shrink-0 mt-0.5" aria-hidden="true" />
          <span className="min-w-0 flex-1">{helperText}</span>
        </p>

        {routeSummary && (
          <div className="flex justify-start">
            <span
              data-testid={`${testIdPrefix}-route-distance`}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-blue-100/90 dark:bg-blue-950/70 text-[#083B9C] dark:text-[#60A5FA] text-[11px] font-extrabold font-mono-num"
            >
              <Route className="w-3 h-3 shrink-0" aria-hidden="true" />
              <span>
                {routeSummary.distanceKm} كم (
                {routeSummary.source === 'osrm' ? 'مسار فعلي' : 'تقدير طريق'})
              </span>
            </span>
          </div>
        )}

        {gpsError && (
          <p role="alert" className="text-xs font-bold text-red-600 dark:text-red-400 text-right break-words">
            {gpsError}
          </p>
        )}
      </div>
    </div>
  );
}
