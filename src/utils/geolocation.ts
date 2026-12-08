import type { GeoCoordinates } from '../types/marketplace';
import { SHOMALI_CENTER, getNeighborhoodCoordinates, type LatLngTuple } from './tracking';

export interface ShomaliNeighborhoodAnchor {
  name: string;
  coords: LatLngTuple;
}

export const SHOMALI_NEIGHBORHOOD_ANCHORS: ShomaliNeighborhoodAnchor[] = [
  { name: 'السوق الكبير - مركز الشوملي', coords: [32.3280975, 44.9183294] },
  { name: 'حي الحسين', coords: [32.331, 44.9132] },
  { name: 'حي المعلمين', coords: [32.3324, 44.9138] },
  { name: 'حي العسكري', coords: [32.3313, 44.9232] },
  { name: 'طريق الحلة - الشوملي', coords: [32.3338, 44.9106] },
  { name: 'منطقة الجسر', coords: [32.3238, 44.9142] },
];

export interface ResolvedLocationResult {
  coords: GeoCoordinates;
  nearestNeighborhood: string;
  distanceKmFromShomali: number;
  isInsideShomali: boolean;
  formattedAddress: string;
}

function toRadians(deg: number): number {
  return (deg * Math.PI) / 180;
}

/**
 * Calculates great-circle distance in kilometers between two [lat, lng] coordinates.
 */
export function calculateDistanceKm(a: LatLngTuple, b: LatLngTuple): number {
  const earthRadiusKm = 6371;
  const dLat = toRadians(b[0] - a[0]);
  const dLng = toRadians(b[1] - a[1]);
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h =
    sinLat * sinLat +
    Math.cos(toRadians(a[0])) * Math.cos(toRadians(b[0])) * sinLng * sinLng;
  return 2 * earthRadiusKm * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * Resolves raw GPS coordinates against Al-Shomali neighborhoods and returns
 * a clean Arabic address label plus local proximity metadata.
 */
export function resolveShomaliLocation(coords: GeoCoordinates): ResolvedLocationResult {
  const target: LatLngTuple = [coords.lat, coords.lng];
  let nearest = SHOMALI_NEIGHBORHOOD_ANCHORS[0];
  let bestDist = Infinity;

  for (const anchor of SHOMALI_NEIGHBORHOOD_ANCHORS) {
    const dist = calculateDistanceKm(target, anchor.coords);
    if (dist < bestDist) {
      bestDist = dist;
      nearest = anchor;
    }
  }

  const distanceKmFromShomali = calculateDistanceKm(target, SHOMALI_CENTER);
  const isInsideShomali = distanceKmFromShomali <= 20;
  const latStr = coords.lat.toFixed(4);
  const lngStr = coords.lng.toFixed(4);

  const formattedAddress = isInsideShomali
    ? `${nearest.name} · موقعي الحالي (${latStr}, ${lngStr})`
    : `موقعي الحالي GPS (${latStr}, ${lngStr})`;

  return {
    coords,
    nearestNeighborhood: nearest.name,
    distanceKmFromShomali: Number(distanceKmFromShomali.toFixed(2)),
    isInsideShomali,
    formattedAddress,
  };
}

/**
 * Returns coordinates suitable for plotting on the Al-Shomali Leaflet map:
 * uses exact GPS coordinates when within 25 km of Al-Shomali center, otherwise
 * falls back to the neighborhood/address anchor so the local map remains centered.
 */
export function toMapPinCoordinates(
  coords: GeoCoordinates | undefined,
  fallbackAddress: string
): LatLngTuple {
  if (coords && Number.isFinite(coords.lat) && Number.isFinite(coords.lng)) {
    const tuple: LatLngTuple = [coords.lat, coords.lng];
    if (calculateDistanceKm(tuple, SHOMALI_CENTER) <= 25) {
      return tuple;
    }
  }
  return getNeighborhoodCoordinates(fallbackAddress);
}

export function getGeolocationErrorMessage(code?: number): string {
  if (code === 1) {
    return 'تم رفض صلاحية الموقع. يرجى السماح للمتصفح بالوصول إلى موقعك ثم المحاولة مجدداً.';
  }
  if (code === 2) {
    return 'تعذر التقاط إشارة الموقع (GPS) حالياً. تأكد من تفعيل الموقع في جهازك.';
  }
  if (code === 3) {
    return 'انتهت مهلة تحديد الموقع. حاول مرة أخرى أو اختر الحي يدوياً.';
  }
  return 'تعذر تحديد موقعك تلقائياً، يمكنك اختيار الحي أو كتابة العنوان يدوياً.';
}

export function requestBrowserGeolocation(): Promise<GeoCoordinates> {
  return new Promise((resolve, reject) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      reject(new Error('المتصفح لا يدعم ميزة تحديد الموقع التلقائي (GPS)'));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (position) => {
        resolve({
          lat: Number(position.coords.latitude.toFixed(6)),
          lng: Number(position.coords.longitude.toFixed(6)),
          accuracyMeters: Math.round(position.coords.accuracy),
        });
      },
      (err) => {
        reject(new Error(getGeolocationErrorMessage(err.code)));
      },
      {
        enableHighAccuracy: true,
        timeout: 10000,
        maximumAge: 15000,
      }
    );
  });
}

/**
 * Starts continuous GPS watching for real-time courier delivery tracking.
 * Returns a stop/cleanup callback.
 */
export function watchBrowserGeolocation(
  onLocation: (coords: GeoCoordinates) => void,
  onError?: (message: string) => void
): () => void {
  if (typeof navigator === 'undefined' || !navigator.geolocation) {
    onError?.('المتصفح لا يدعم التتبع المباشر عبر GPS');
    return () => {};
  }

  const watchId = navigator.geolocation.watchPosition(
    (position) => {
      onLocation({
        lat: Number(position.coords.latitude.toFixed(6)),
        lng: Number(position.coords.longitude.toFixed(6)),
        accuracyMeters: Math.round(position.coords.accuracy),
      });
    },
    (err) => {
      onError?.(getGeolocationErrorMessage(err.code));
    },
    {
      enableHighAccuracy: true,
      timeout: 12000,
      maximumAge: 5000,
    }
  );

  return () => {
    navigator.geolocation.clearWatch(watchId);
  };
}
