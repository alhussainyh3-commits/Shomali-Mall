import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  Crosshair,
  ExternalLink,
  Layers,
  Maximize2,
  Minimize2,
  Navigation,
  Satellite,
} from 'lucide-react';
import type { OrderTrackingStep } from '../types/marketplace';
import {
  SHOMALI_CENTER,
  SHOMALI_DEFAULT_ZOOM,
  buildOsmDirectionsUrl,
  buildWazeNavigationUrl,
  computeDistanceKm,
  getTrackingMapLayoutConfig,
  getTraveledRoutePoints,
  interpolateRoutePosition,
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
  type OsrmRouteMetrics,
} from '../utils/osrmRouting';

export type { OsrmRouteMetrics };

export interface ShomaliLeafletMapProps {
  route: LatLngTuple[];
  progress: number;
  status: OrderTrackingStep;
  storeName: string;
  customerLabel: string;
  courierName: string;
  originLabel?: string;
  destinationLabel?: string;
  movingMarkerLabel?: string;
  storeCoord?: LatLngTuple;
  customerCoord?: LatLngTuple;
  liveCourierCoord?: LatLngTuple | null;
  isLiveCourierGps?: boolean;
  showCourierMarker?: boolean;
  initialLayer?: MapLayerStyle;
  showWazeButton?: boolean;
  onRouteMetricsChange?: (metrics: OsrmRouteMetrics | null) => void;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function createPinIcon(label: string, bg: string, borderColor: string, textColor: string) {
  const safeLabel = escapeHtml(label);
  return L.divIcon({
    className: '',
    html: `<div style="display:flex;flex-direction:column;align-items:center;transform:translate(-50%,-100%);pointer-events:auto;">
      <div style="background:${bg};color:${textColor};border:1.5px solid ${borderColor};padding:2px 7px;border-radius:8px;font-family:Cairo,sans-serif;font-size:10px;font-weight:800;white-space:nowrap;box-shadow:0 2px 8px rgba(15,23,42,0.2);">${safeLabel}</div>
      <div style="width:12px;height:12px;border-radius:999px;background:${borderColor};border:2.5px solid #FFFFFF;margin-top:2px;box-shadow:0 2px 6px rgba(15,23,42,0.28);"></div>
    </div>`,
    iconSize: [0, 0],
  });
}

function createCourierIcon(label: string, isOnTheWay: boolean, isLiveGps: boolean) {
  const safeLabel = escapeHtml(label);
  const pulseRing = isOnTheWay
    ? `<span style="position:absolute;width:36px;height:36px;border-radius:999px;background:rgba(29,99,216,0.28);animation:ping 1.5s cubic-bezier(0,0,0.2,1) infinite;"></span>`
    : '';
  const liveDot = isLiveGps
    ? `<span style="width:5px;height:5px;border-radius:999px;background:#34D399;display:inline-block;"></span>`
    : '';

  return L.divIcon({
    className: '',
    html: `<div style="display:flex;flex-direction:column;align-items:center;transform:translate(-50%,-50%);cursor:pointer;">
      <div style="position:relative;display:flex;align-items:center;justify-content:center;">
        ${pulseRing}
        <div style="position:relative;width:30px;height:30px;border-radius:999px;background:linear-gradient(135deg,#3A84E3,#033DA0);border:2.5px solid #F5D076;display:flex;align-items:center;justify-content:center;box-shadow:0 3px 10px rgba(29,99,216,0.45);color:#FFFFFF;font-family:Cairo,sans-serif;font-size:11.5px;font-weight:800;">م</div>
      </div>
      <div style="display:inline-flex;align-items:center;gap:3px;background:#1D63D8;color:#FFFFFF;padding:1.5px 6px;border-radius:6px;font-family:Cairo,sans-serif;font-size:9.5px;font-weight:800;white-space:nowrap;margin-top:3px;box-shadow:0 2px 6px rgba(15,23,42,0.24);">
        ${liveDot}<span>${safeLabel}</span>
      </div>
    </div>`,
    iconSize: [0, 0],
  });
}

export function ShomaliLeafletMap({
  route,
  progress,
  status,
  storeName,
  customerLabel,
  courierName,
  originLabel,
  destinationLabel,
  movingMarkerLabel = 'المندوب',
  storeCoord: storeCoordProp,
  customerCoord: customerCoordProp,
  liveCourierCoord = null,
  isLiveCourierGps = false,
  showCourierMarker = true,
  initialLayer = 'street',
  showWazeButton = false,
  onRouteMetricsChange,
}: ShomaliLeafletMapProps) {
  const [layerStyle, setLayerStyle] = useState<MapLayerStyle>(initialLayer);
  const [isExpanded, setIsExpanded] = useState(false);
  const [osrmPath, setOsrmPath] = useState<LatLngTuple[] | null>(null);
  const [routeSource, setRouteSource] = useState<'osrm' | 'haversine_fallback' | null>(null);

  const mapLayout = useMemo(() => getTrackingMapLayoutConfig(isExpanded), [isExpanded]);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const osmLayerRef = useRef<L.TileLayer | null>(null);
  const satLayerRef = useRef<L.TileLayer | null>(null);
  const labelsLayerRef = useRef<L.TileLayer | null>(null);
  const routeHaloRef = useRef<L.Polyline | null>(null);
  const routeLineRef = useRef<L.Polyline | null>(null);
  const traveledLineRef = useRef<L.Polyline | null>(null);
  const storeMarkerRef = useRef<L.Marker | null>(null);
  const customerMarkerRef = useRef<L.Marker | null>(null);
  const courierMarkerRef = useRef<L.Marker | null>(null);
  const lastFetchedPairRef = useRef<{ origin: LatLngTuple; dest: LatLngTuple } | null>(null);
  const hasFittedBoundsRef = useRef(false);
  const didMountExpandEffectRef = useRef(false);

  const resolvedStoreCoord: LatLngTuple = storeCoordProp ?? route[0] ?? SHOMALI_CENTER;
  const resolvedCustomerCoord: LatLngTuple =
    customerCoordProp ?? route[route.length - 1] ?? SHOMALI_CENTER;
  const resolvedOriginLabel = originLabel ?? storeName;
  const resolvedDestinationLabel = destinationLabel ?? `الزبون: ${customerLabel}`;

  const effectiveRoute: LatLngTuple[] = useMemo(() => {
    if (osrmPath && osrmPath.length >= 2) return osrmPath;
    if (route.length >= 2) return route;
    return [resolvedStoreCoord, resolvedCustomerCoord];
  }, [osrmPath, route, resolvedStoreCoord, resolvedCustomerCoord]);

  const courierPosition: LatLngTuple = useMemo(() => {
    if (status === 'delivered') return resolvedCustomerCoord;
    if (liveCourierCoord) return liveCourierCoord;
    const pos = interpolateRoutePosition(effectiveRoute, progress);
    return [pos.lat, pos.lng];
  }, [status, liveCourierCoord, effectiveRoute, progress, resolvedCustomerCoord]);

  const activeOrigin: LatLngTuple = useMemo(() => {
    if (showCourierMarker && status === 'on_the_way' && isLiveCourierGps && liveCourierCoord) {
      return liveCourierCoord;
    }
    if (showCourierMarker && (status === 'pending_courier' || status === 'at_store') && liveCourierCoord) {
      return liveCourierCoord;
    }
    return route[0] ?? resolvedStoreCoord;
  }, [showCourierMarker, status, isLiveCourierGps, liveCourierCoord, route, resolvedStoreCoord]);

  const activeDestination: LatLngTuple = useMemo(() => {
    if (status === 'on_the_way' || status === 'delivered') {
      return resolvedCustomerCoord;
    }
    if (!showCourierMarker) {
      return resolvedCustomerCoord;
    }
    return resolvedStoreCoord;
  }, [status, showCourierMarker, resolvedCustomerCoord, resolvedStoreCoord]);

  const directionsUrl = useMemo(
    () =>
      buildOsmDirectionsUrl(
        showCourierMarker ? courierPosition : resolvedStoreCoord,
        activeDestination
      ),
    [showCourierMarker, courierPosition, resolvedStoreCoord, activeDestination]
  );

  const wazeUrl = useMemo(
    () => buildWazeNavigationUrl(activeDestination),
    [activeDestination]
  );

  // 1. Initialize Leaflet map once with Al-Shomali center (32.3280975, 44.9183294) and Zoom 14
  useEffect(() => {
    const el = containerRef.current;
    if (!el || mapRef.current) return;

    const map = L.map(el, {
      center: SHOMALI_CENTER,
      zoom: SHOMALI_DEFAULT_ZOOM,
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

    const routeHalo = L.polyline(effectiveRoute, {
      color: '#FFFFFF',
      weight: 8,
      opacity: 0.85,
      lineCap: 'round',
      lineJoin: 'round',
    }).addTo(map);
    routeHaloRef.current = routeHalo;

    const routeLine = L.polyline(effectiveRoute, {
      color: '#1D63D8',
      weight: 5,
      opacity: 0.95,
      lineCap: 'round',
      lineJoin: 'round',
    }).addTo(map);
    routeLineRef.current = routeLine;

    const traveledLine = L.polyline([], {
      color: '#C99535',
      weight: 5,
      opacity: 0.9,
      dashArray: '8 6',
      lineCap: 'round',
    }).addTo(map);
    traveledLineRef.current = traveledLine;

    const storeMarker = L.marker(resolvedStoreCoord, {
      icon: createPinIcon(resolvedOriginLabel, '#FFFFFF', '#C99535', '#0F172A'),
    }).addTo(map);
    storeMarkerRef.current = storeMarker;

    const customerMarker = L.marker(resolvedCustomerCoord, {
      icon: createPinIcon(resolvedDestinationLabel, '#083B9C', '#3A84E3', '#FFFFFF'),
    }).addTo(map);
    customerMarkerRef.current = customerMarker;

    if (showCourierMarker) {
      const courierMarker = L.marker(courierPosition, {
        zIndexOffset: 1000,
        icon: createCourierIcon(movingMarkerLabel, status === 'on_the_way', isLiveCourierGps),
      }).addTo(map);
      courierMarkerRef.current = courierMarker;
    }

    mapRef.current = map;

    const resizeObserver =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => {
            map.invalidateSize({ animate: false });
          })
        : null;
    resizeObserver?.observe(el);

    const invalidateTimer = window.setTimeout(() => {
      map.invalidateSize({ animate: false });
    }, 180);

    return () => {
      window.clearTimeout(invalidateTimer);
      resizeObserver?.disconnect();
      map.remove();
      mapRef.current = null;
      osmLayerRef.current = null;
      satLayerRef.current = null;
      labelsLayerRef.current = null;
      routeHaloRef.current = null;
      routeLineRef.current = null;
      traveledLineRef.current = null;
      storeMarkerRef.current = null;
      customerMarkerRef.current = null;
      courierMarkerRef.current = null;
      hasFittedBoundsRef.current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 2. Toggle between OpenStreetMap Street Map and Esri World Imagery Satellite View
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

  // 3. Fetch real street route via OSRM with instant Haversine × 1.3 fallback
  useEffect(() => {
    const prev = lastFetchedPairRef.current;
    if (
      prev &&
      computeDistanceKm(prev.origin, activeOrigin) < 0.05 &&
      computeDistanceKm(prev.dest, activeDestination) < 0.05
    ) {
      return;
    }

    let cancelled = false;
    lastFetchedPairRef.current = { origin: activeOrigin, dest: activeDestination };

    fetchOsrmRouteWithFallback(activeOrigin, activeDestination).then((result) => {
      if (cancelled) return;
      setOsrmPath(result.coordinates);
      setRouteSource(result.source);
      onRouteMetricsChange?.({
        distanceMeters: result.distanceMeters,
        distanceKm: result.distanceKm,
        durationMillis: result.durationMillis,
        source: result.source,
      });
    });

    return () => {
      cancelled = true;
    };
  }, [activeOrigin, activeDestination, onRouteMetricsChange]);

  // 4. Update route polyline & Store/Customer markers
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !routeLineRef.current || !routeHaloRef.current) return;

    routeHaloRef.current.setLatLngs(effectiveRoute);
    routeLineRef.current.setLatLngs(effectiveRoute);

    if (storeMarkerRef.current) {
      storeMarkerRef.current.setLatLng(resolvedStoreCoord);
      storeMarkerRef.current.setIcon(
        createPinIcon(resolvedOriginLabel, '#FFFFFF', '#C99535', '#0F172A')
      );
    }

    if (customerMarkerRef.current) {
      customerMarkerRef.current.setLatLng(resolvedCustomerCoord);
      customerMarkerRef.current.setIcon(
        createPinIcon(resolvedDestinationLabel, '#083B9C', '#3A84E3', '#FFFFFF')
      );
    }

    const boundPoints: LatLngTuple[] = [
      ...effectiveRoute,
      resolvedStoreCoord,
      resolvedCustomerCoord,
      ...(showCourierMarker ? [courierPosition] : []),
    ];
    const bounds = L.latLngBounds(boundPoints);
    if (bounds.isValid() && !hasFittedBoundsRef.current) {
      map.fitBounds(bounds, {
        paddingTopLeft: mapLayout.fitPaddingTopLeft,
        paddingBottomRight: mapLayout.fitPaddingBottomRight,
        maxZoom: mapLayout.maxZoom,
      });
      hasFittedBoundsRef.current = true;
    }
  }, [
    effectiveRoute,
    resolvedStoreCoord,
    resolvedCustomerCoord,
    resolvedOriginLabel,
    resolvedDestinationLabel,
    courierPosition,
    showCourierMarker,
    mapLayout,
  ]);

  // 5. Update Courier marker visibility, position, popup, and completed trail smoothly
  useEffect(() => {
    const map = mapRef.current;
    const trail = traveledLineRef.current;
    if (!map || !trail) return;

    if (!showCourierMarker) {
      if (courierMarkerRef.current) {
        map.removeLayer(courierMarkerRef.current);
        courierMarkerRef.current = null;
      }
      trail.setLatLngs([]);
      return;
    }

    let marker = courierMarkerRef.current;
    let newlyAdded = false;
    if (!marker) {
      marker = L.marker(courierPosition, {
        zIndexOffset: 1000,
        icon: createCourierIcon(movingMarkerLabel, status === 'on_the_way', isLiveCourierGps),
      }).addTo(map);
      courierMarkerRef.current = marker;
      newlyAdded = true;
    } else {
      marker.setLatLng(courierPosition);
      marker.setIcon(
        createCourierIcon(movingMarkerLabel, status === 'on_the_way', isLiveCourierGps)
      );
    }

    const remKm = computeDistanceKm(courierPosition, activeDestination).toFixed(2);
    const safeCourier = escapeHtml(courierName);
    marker.bindPopup(
      `<div dir="rtl" style="font-family:Cairo,sans-serif;text-align:right;min-width:155px;padding:2px;">
        <div style="font-weight:800;font-size:12px;color:#0F172A;margin-bottom:4px;">${safeCourier}</div>
        <div style="font-weight:700;font-size:11px;color:#1D63D8;margin-bottom:6px;">المسافة المتبقية: ${remKm} كم</div>
        <a href="${directionsUrl}" target="_blank" rel="noopener noreferrer" style="font-weight:800;font-size:11px;color:#083B9C;text-decoration:underline;">فتح الاتجاهات على OpenStreetMap</a>
      </div>`
    );

    if (newlyAdded) {
      const bounds = L.latLngBounds([
        ...effectiveRoute,
        resolvedStoreCoord,
        resolvedCustomerCoord,
        courierPosition,
      ]);
      if (bounds.isValid()) {
        map.fitBounds(bounds, {
          paddingTopLeft: mapLayout.fitPaddingTopLeft,
          paddingBottomRight: mapLayout.fitPaddingBottomRight,
          maxZoom: mapLayout.maxZoom,
          animate: true,
        });
      }
    }

    if (status === 'on_the_way') {
      if (isLiveCourierGps && liveCourierCoord) {
        trail.setLatLngs([resolvedStoreCoord, liveCourierCoord]);
      } else {
        trail.setLatLngs(getTraveledRoutePoints(effectiveRoute, progress));
      }
    } else if (status === 'delivered') {
      trail.setLatLngs(effectiveRoute);
    } else {
      trail.setLatLngs([]);
    }
  }, [
    showCourierMarker,
    courierPosition,
    movingMarkerLabel,
    status,
    isLiveCourierGps,
    liveCourierCoord,
    courierName,
    activeDestination,
    directionsUrl,
    resolvedStoreCoord,
    resolvedCustomerCoord,
    effectiveRoute,
    progress,
    mapLayout,
  ]);

  const fitRouteInView = useCallback(
    (animate: boolean) => {
      const map = mapRef.current;
      if (!map) return;
      const bounds = L.latLngBounds([
        ...effectiveRoute,
        resolvedStoreCoord,
        resolvedCustomerCoord,
        ...(showCourierMarker ? [courierPosition] : []),
      ]);
      if (bounds.isValid()) {
        map.fitBounds(bounds, {
          paddingTopLeft: mapLayout.fitPaddingTopLeft,
          paddingBottomRight: mapLayout.fitPaddingBottomRight,
          maxZoom: mapLayout.maxZoom,
          animate,
        });
      } else {
        map.setView(SHOMALI_CENTER, SHOMALI_DEFAULT_ZOOM, { animate });
      }
    },
    [effectiveRoute, resolvedStoreCoord, resolvedCustomerCoord, showCourierMarker, courierPosition, mapLayout]
  );

  // 6. Re-measure Leaflet viewport and re-fit route cleanly whenever map size toggles between compact & expanded
  useEffect(() => {
    if (!didMountExpandEffectRef.current) {
      didMountExpandEffectRef.current = true;
      return;
    }
    const map = mapRef.current;
    if (!map) return;

    const rafId = window.requestAnimationFrame(() => {
      map.invalidateSize({ animate: false });
    });
    const timerId = window.setTimeout(() => {
      map.invalidateSize({ animate: false });
      fitRouteInView(false);
    }, 230);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(timerId);
    };
  }, [isExpanded, fitRouteInView]);

  const handleRecenter = () => {
    fitRouteInView(true);
  };

  return (
    <div
      className="relative isolate z-0 rounded-2xl overflow-hidden border border-blue-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-900 [&_.leaflet-control-zoom]:!m-1.5 [&_.leaflet-control-zoom]:!border-slate-200/90 [&_.leaflet-control-zoom]:!rounded-lg [&_.leaflet-control-zoom]:!overflow-hidden [&_.leaflet-control-zoom_a]:!w-6 [&_.leaflet-control-zoom_a]:!h-6 [&_.leaflet-control-zoom_a]:!leading-6 [&_.leaflet-control-zoom_a]:!text-xs [&_.leaflet-control-attribution]:!text-[9px] [&_.leaflet-control-attribution]:!leading-tight [&_.leaflet-control-attribution]:!px-1.5 [&_.leaflet-control-attribution]:!py-0"
      data-testid="tracking-map-wrapper"
    >
      <div
        ref={containerRef}
        data-testid="leaflet-tracking-map"
        data-map-layer={layerStyle}
        data-map-expanded={isExpanded ? 'true' : 'false'}
        data-route-source={routeSource ?? 'loading'}
        data-show-courier-marker={showCourierMarker ? 'true' : 'false'}
        className={`w-full ${mapLayout.heightClass} transition-[height] duration-200 ease-out z-0`}
        aria-label="خريطة تتبع الطلب التفاعلية في مدينة الشوملي (OpenStreetMap والقمر الصناعي)"
      />

      {/* Top-Left Compact Status Pill */}
      <div className="pointer-events-none absolute top-1.5 left-1.5 z-[400] flex items-center gap-1 max-w-[70%]">
        <span className="inline-flex items-center gap-1 h-[22px] px-1.5 rounded-md bg-white/92 dark:bg-slate-900/92 border border-blue-200/80 dark:border-slate-700 text-[9.5px] font-extrabold text-slate-900 dark:text-white shadow-xs backdrop-blur-xs whitespace-nowrap">
          <Navigation className="w-2.5 h-2.5 text-[#1D63D8] shrink-0" aria-hidden="true" />
          <span>{layerStyle === 'satellite' ? 'القمر الصناعي' : 'خريطة الشوملي'}</span>
          {showCourierMarker && isLiveCourierGps && (
            <>
              <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                <span>بث GPS مباشر</span>
              </span>
            </>
          )}
        </span>
      </div>

      {/* Top-Right Compact Expand / Collapse Map Button */}
      <div className="absolute top-1.5 right-1.5 z-[400]">
        <button
          type="button"
          data-testid="map-size-toggle-btn"
          aria-expanded={isExpanded}
          aria-label={mapLayout.toggleAriaLabel}
          title={mapLayout.toggleAriaLabel}
          onClick={() => setIsExpanded((prev) => !prev)}
          className="h-[22px] px-1.5 rounded-md bg-white/95 hover:bg-blue-50 dark:bg-slate-900/95 dark:hover:bg-slate-800 border border-slate-200/90 dark:border-slate-700 text-slate-800 dark:text-slate-100 shadow-sm backdrop-blur-xs inline-flex items-center gap-1 text-[9.5px] font-extrabold whitespace-nowrap cursor-pointer transition-colors"
        >
          {isExpanded ? (
            <Minimize2 className="w-2.5 h-2.5 text-[#1D63D8] dark:text-[#60A5FA] shrink-0" aria-hidden="true" />
          ) : (
            <Maximize2 className="w-2.5 h-2.5 text-[#1D63D8] dark:text-[#60A5FA] shrink-0" aria-hidden="true" />
          )}
          <span>{mapLayout.toggleLabel}</span>
        </button>
      </div>

      {/* Bottom-Right Compact Floating Map Controls (Satellite Toggle, Recenter, OSM Directions) */}
      <div
        data-testid="map-corner-controls"
        className="absolute bottom-4 right-1.5 z-[400] flex flex-wrap items-center justify-end gap-1"
      >
        <button
          type="button"
          data-testid="map-layer-toggle-btn"
          onClick={() => setLayerStyle((prev) => (prev === 'street' ? 'satellite' : 'street'))}
          aria-label={
            layerStyle === 'street' ? 'تفعيل عرض القمر الصناعي' : 'العودة إلى خريطة الشوارع'
          }
          title={layerStyle === 'street' ? 'عرض القمر الصناعي' : 'خريطة الشوارع'}
          className={`h-[22px] px-1.5 rounded-md border shadow-sm backdrop-blur-xs inline-flex items-center gap-1 text-[9.5px] font-extrabold whitespace-nowrap cursor-pointer transition-colors ${
            layerStyle === 'satellite'
              ? 'bg-[#1D63D8] text-white border-[#083B9C] hover:bg-[#1552BD]'
              : 'bg-white/95 hover:bg-blue-50 dark:bg-slate-900/95 dark:hover:bg-slate-800 border-slate-200/90 dark:border-slate-700 text-slate-800 dark:text-slate-100'
          }`}
        >
          {layerStyle === 'street' ? (
            <>
              <Satellite className="w-2.5 h-2.5 text-[#1D63D8] shrink-0" aria-hidden="true" />
              <span>القمر الصناعي</span>
            </>
          ) : (
            <>
              <Layers className="w-2.5 h-2.5 shrink-0" aria-hidden="true" />
              <span>خريطة الشوارع</span>
            </>
          )}
        </button>

        <button
          type="button"
          data-testid="map-recenter-btn"
          onClick={handleRecenter}
          aria-label="توسيط المسار على الخريطة"
          title="توسيط المسار"
          className="h-[22px] px-1.5 rounded-md bg-white/95 hover:bg-slate-100 dark:bg-slate-900/95 dark:hover:bg-slate-800 border border-slate-200/90 dark:border-slate-700 text-slate-700 dark:text-slate-200 shadow-sm backdrop-blur-xs inline-flex items-center gap-1 text-[9.5px] font-extrabold whitespace-nowrap cursor-pointer transition-colors"
        >
          <Crosshair className="w-2.5 h-2.5 text-[#1D63D8] dark:text-[#60A5FA] shrink-0" aria-hidden="true" />
          <span>توسيط</span>
        </button>

        {showWazeButton && (
          <a
            href={wazeUrl}
            target="_blank"
            rel="noopener noreferrer"
            data-testid="map-waze-directions-btn"
            aria-label="التوجيه عبر Waze"
            title="التوجيه عبر Waze"
            className="h-[22px] px-1.5 rounded-md bg-[#33CCFF] hover:bg-[#19C2FA] border border-[#0EB2EA] text-slate-950 shadow-sm inline-flex items-center gap-1 text-[9.5px] font-extrabold whitespace-nowrap transition-colors"
          >
            <Navigation className="w-2.5 h-2.5 shrink-0" aria-hidden="true" />
            <span>Waze</span>
          </a>
        )}

        <a
          href={directionsUrl}
          target="_blank"
          rel="noopener noreferrer"
          data-testid="map-osm-directions-btn"
          aria-label="فتح المسار في OpenStreetMap"
          title="فتح المسار في OpenStreetMap"
          className="h-[22px] px-1.5 rounded-md bg-white/95 hover:bg-blue-50 dark:bg-slate-900/95 dark:hover:bg-slate-800 border border-slate-200/90 dark:border-slate-700 text-[#083B9C] dark:text-[#60A5FA] shadow-sm backdrop-blur-xs inline-flex items-center gap-1 text-[9.5px] font-extrabold whitespace-nowrap transition-colors"
        >
          <ExternalLink className="w-2.5 h-2.5 shrink-0" aria-hidden="true" />
          <span>المسار</span>
        </a>
      </div>
    </div>
  );
}
