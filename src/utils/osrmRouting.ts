import { calculateRoadDistanceKm } from './deliveryPricing';
import {
  SHOMALI_CENTER,
  SHOMALI_DEFAULT_ZOOM,
  buildShomaliRoute,
  estimateEtaMinutes,
  type LatLngTuple,
} from './tracking';

export type MapLayerStyle = 'street' | 'satellite';

export const OSM_TILE_URL = 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png';
export const OSM_ATTRIBUTION = '&copy; OpenStreetMap contributors';

export const ESRI_SATELLITE_TILE_URL =
  'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';
export const ESRI_SATELLITE_ATTRIBUTION = 'Tiles &copy; Esri &mdash; World Imagery';

export const ESRI_LABELS_TILE_URL =
  'https://services.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}';

export const OSRM_BASE_URL = 'https://router.project-osrm.org/route/v1/driving';

export const SHOMALI_MAP_CENTER: LatLngTuple = SHOMALI_CENTER;
export const SHOMALI_MAP_ZOOM = SHOMALI_DEFAULT_ZOOM;

export interface OsrmRouteMetrics {
  distanceMeters: number;
  distanceKm: number;
  durationMillis: number;
  source: 'osrm' | 'haversine_fallback';
}

export interface OsrmRouteResult extends OsrmRouteMetrics {
  coordinates: LatLngTuple[];
}

const routeCache = new Map<string, OsrmRouteResult>();

function buildCacheKey(origin: LatLngTuple, destination: LatLngTuple): string {
  // Round to ~45m precision so micro GPS jitter reuses cached road routes cleanly
  const r = (n: number) => n.toFixed(4);
  return `${r(origin[0])},${r(origin[1])}->${r(destination[0])},${r(destination[1])}`;
}

export function clearOsrmRouteCache(): void {
  routeCache.clear();
}

/**
 * Builds a public OSRM driving route URL (note: OSRM expects longitude,latitude order).
 */
export function buildOsrmRouteUrl(
  origin: LatLngTuple,
  destination: LatLngTuple
): string {
  const from = `${origin[1].toFixed(6)},${origin[0].toFixed(6)}`;
  const to = `${destination[1].toFixed(6)},${destination[0].toFixed(6)}`;
  return `${OSRM_BASE_URL}/${from};${to}?overview=full&geometries=geojson`;
}

/**
 * Safely parses an OSRM route JSON response into Leaflet [lat, lng] coordinates and metrics.
 */
export function parseOsrmRouteResponse(payload: unknown): OsrmRouteResult | null {
  if (!payload || typeof payload !== 'object') return null;
  const obj = payload as {
    code?: unknown;
    routes?: Array<{
      distance?: unknown;
      duration?: unknown;
      geometry?: {
        type?: unknown;
        coordinates?: unknown;
      };
    }>;
  };

  if (obj.code !== 'Ok' || !Array.isArray(obj.routes) || obj.routes.length === 0) {
    return null;
  }

  const primary = obj.routes[0];
  const distanceMeters = Number(primary?.distance);
  const durationSeconds = Number(primary?.duration);
  const rawCoords = primary?.geometry?.coordinates;

  if (
    !Number.isFinite(distanceMeters) ||
    distanceMeters < 0 ||
    !Number.isFinite(durationSeconds) ||
    durationSeconds < 0 ||
    !Array.isArray(rawCoords) ||
    rawCoords.length < 2
  ) {
    return null;
  }

  const coordinates: LatLngTuple[] = [];
  for (const pt of rawCoords) {
    if (!Array.isArray(pt) || pt.length < 2) continue;
    const lng = Number(pt[0]);
    const lat = Number(pt[1]);
    if (Number.isFinite(lat) && Number.isFinite(lng)) {
      coordinates.push([lat, lng]);
    }
  }

  if (coordinates.length < 2) return null;

  const distanceKm = Number((distanceMeters / 1000).toFixed(2));
  return {
    coordinates,
    distanceMeters: Math.round(distanceMeters),
    distanceKm,
    durationMillis: Math.max(60_000, Math.round(durationSeconds * 1000)),
    source: 'osrm',
  };
}

/**
 * Instant offline/slow-network fallback using Haversine × 1.3 road multiplier.
 */
export function buildHaversineFallbackRoute(
  origin: LatLngTuple,
  destination: LatLngTuple
): OsrmRouteResult {
  const { roadDistanceKm } = calculateRoadDistanceKm(origin, destination);
  const etaMins = estimateEtaMinutes(roadDistanceKm);
  return {
    coordinates: buildShomaliRoute(origin, destination),
    distanceMeters: Math.round(roadDistanceKm * 1000),
    distanceKm: roadDistanceKm,
    durationMillis: etaMins * 60_000,
    source: 'haversine_fallback',
  };
}

/**
 * Fetches actual road distance and street polyline from OSRM with a fast timeout,
 * falling back seamlessly to Haversine × 1.3 on slow networks or service errors.
 */
export async function fetchOsrmRouteWithFallback(
  origin: LatLngTuple,
  destination: LatLngTuple,
  options?: {
    timeoutMs?: number;
    fetchImpl?: typeof fetch;
    bypassCache?: boolean;
  }
): Promise<OsrmRouteResult> {
  const samePoint =
    Math.abs(origin[0] - destination[0]) < 0.00005 &&
    Math.abs(origin[1] - destination[1]) < 0.00005;
  if (samePoint) {
    return {
      coordinates: [origin, destination],
      distanceMeters: 0,
      distanceKm: 0,
      durationMillis: 60_000,
      source: 'osrm',
    };
  }

  const cacheKey = buildCacheKey(origin, destination);
  if (!options?.bypassCache) {
    const cached = routeCache.get(cacheKey);
    if (cached) return cached;
  }

  const fetchFn = options?.fetchImpl ?? (typeof fetch !== 'undefined' ? fetch : undefined);
  if (!fetchFn) {
    return buildHaversineFallbackRoute(origin, destination);
  }

  const timeoutMs = options?.timeoutMs ?? 3500;
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;

  try {
    const url = buildOsrmRouteUrl(origin, destination);
    const response = await fetchFn(url, {
      method: 'GET',
      signal: controller?.signal,
      headers: {
        Accept: 'application/json',
      },
    });
    if (!response.ok) {
      return buildHaversineFallbackRoute(origin, destination);
    }
    const json = await response.json();
    const parsed = parseOsrmRouteResponse(json);
    if (!parsed) {
      return buildHaversineFallbackRoute(origin, destination);
    }
    if (routeCache.size > 120) {
      const oldestKey = routeCache.keys().next().value;
      if (oldestKey) routeCache.delete(oldestKey);
    }
    routeCache.set(cacheKey, parsed);
    return parsed;
  } catch {
    return buildHaversineFallbackRoute(origin, destination);
  } finally {
    if (timer) clearTimeout(timer);
  }
}
