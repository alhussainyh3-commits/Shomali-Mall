import type { Courier, GeoCoordinates, Order, OrderTrackingStep } from '../types/marketplace';
import { stripGpsCoordinatesFromAddress } from './merchantOrdersDisplay';

export type LatLngTuple = [number, number];

export interface LatLngLiteral {
  lat: number;
  lng: number;
}

// Official geographic center of Al-Shomali, Babil Governorate, Iraq
export const SHOMALI_CENTER: LatLngTuple = [32.3280975, 44.9183294];
export const SHOMALI_DEFAULT_ZOOM = 14;

export const SHOMALI_STORE_COORDS: Record<string, LatLngTuple> = {
  'm-supermarket': [32.3282, 44.9186], // الشارع العام - مقابل مجمع الشوملي
  'm-cosmetics': [32.3274, 44.9199], // سوق الشوملي الكبير - شارع الأزياء
  'm-abu-ali': [32.3266, 44.9195], // السوق الكبير - مدخل الخضرة
  'm-pharmacy': [32.3296, 44.9182], // شارع مستشفى الشوملي
  'm-grill': [32.3279, 44.9162], // الشارع العام - مقابل كراج الشوملي
  'm-mobiles': [32.3272, 44.9189], // سوق الشوملي - فرع الهواتف
  'm-clothing': [32.3286, 44.9201], // مجمع الشوملي التجاري
};

export function getStoreCoordinates(merchantId: string): LatLngTuple {
  return SHOMALI_STORE_COORDS[merchantId] ?? SHOMALI_CENTER;
}

export function resolveStoreGpsTuple(
  storeCoords: GeoCoordinates | undefined,
  merchantId: string
): LatLngTuple {
  if (isValidGeoCoords(storeCoords)) {
    return [storeCoords.lat, storeCoords.lng];
  }
  return getStoreCoordinates(merchantId);
}

export function getNeighborhoodCoordinates(address: string): LatLngTuple {
  const normalized = address.trim();
  if (normalized.includes('المعلمين')) return [32.3324, 44.9138];
  if (normalized.includes('العسكري')) return [32.3313, 44.9232];
  if (normalized.includes('الحلة')) return [32.3338, 44.9106];
  if (normalized.includes('الجسر')) return [32.3238, 44.9142];
  if (normalized.includes('السوق')) return [32.3278, 44.9206];
  // Default: حي الحسين
  return [32.331, 44.9132];
}

export function isValidGeoCoords(coords: GeoCoordinates | undefined): coords is GeoCoordinates {
  return Boolean(
    coords &&
      Number.isFinite(coords.lat) &&
      Number.isFinite(coords.lng) &&
      Math.abs(coords.lat) <= 90 &&
      Math.abs(coords.lng) <= 180
  );
}

export function tupleToLatLngLiteral(tuple: LatLngTuple): LatLngLiteral {
  return { lat: tuple[0], lng: tuple[1] };
}

export function geoCoordsToTuple(coords: GeoCoordinates): LatLngTuple {
  return [coords.lat, coords.lng];
}

export function resolveCustomerGpsTuple(
  customerCoords: GeoCoordinates | undefined,
  customerAddress: string
): LatLngTuple {
  if (isValidGeoCoords(customerCoords)) {
    return [customerCoords.lat, customerCoords.lng];
  }
  return getNeighborhoodCoordinates(customerAddress);
}

export function getCourierBaseCoordinates(courierId: string | null): LatLngTuple {
  if (courierId === 'd-haider') return [32.33, 44.9162];
  if (courierId === 'd-mustafa') return [32.3254, 44.9219];
  return [32.3293, 44.9226]; // تقاطع الشوملي الشرقي
}

export function resolveCourierGpsTuple(
  courierCoords: GeoCoordinates | undefined,
  courierId: string | null
): LatLngTuple {
  if (isValidGeoCoords(courierCoords)) {
    return [courierCoords.lat, courierCoords.lng];
  }
  return getCourierBaseCoordinates(courierId);
}

function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

/**
 * Great-circle Haversine distance in kilometers between two [lat, lng] tuples.
 */
export function computeDistanceKm(a: LatLngTuple, b: LatLngTuple): number {
  const earthRadiusKm = 6371;
  const dLat = toRad(b[0] - a[0]);
  const dLng = toRad(b[1] - a[1]);
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h =
    sinLat * sinLat +
    Math.cos(toRad(a[0])) * Math.cos(toRad(b[0])) * sinLng * sinLng;
  return 2 * earthRadiusKm * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function estimateEtaMinutes(distanceKm: number): number {
  if (!Number.isFinite(distanceKm) || distanceKm <= 0.05) return 1;
  // Average local urban motorcycle/car delivery speed in Al-Shomali (~26 km/h)
  return Math.max(1, Math.round((distanceKm / 26) * 60));
}

/**
 * Computes normalized progress [0, 1] along origin -> destination using live GPS distance.
 */
export function computeGpsProgressRatio(
  origin: LatLngTuple,
  current: LatLngTuple,
  destination: LatLngTuple
): number {
  const remaining = computeDistanceKm(current, destination);
  if (remaining <= 0.04) return 1;
  const total = computeDistanceKm(origin, destination);
  if (total <= 0.04) return 0.95;
  const ratio = 1 - remaining / total;
  return Number(Math.max(0.05, Math.min(0.98, ratio)).toFixed(3));
}

/**
 * Builds a realistic multi-waypoint street path inside Al-Shomali
 * passing through local street axes, or direct urban path when distant.
 */
export function buildShomaliRoute(
  originCoord: LatLngTuple,
  destinationCoord: LatLngTuple
): LatLngTuple[] {
  const distanceKm = computeDistanceKm(originCoord, destinationCoord);
  if (distanceKm > 8) {
    // Inter-district / long-range fallback polyline
    const mid: LatLngTuple = [
      Number(((originCoord[0] + destinationCoord[0]) / 2).toFixed(6)),
      Number(((originCoord[1] + destinationCoord[1]) / 2).toFixed(6)),
    ];
    return [originCoord, mid, destinationCoord];
  }

  const midStreetLat = Number(((originCoord[0] + destinationCoord[0]) / 2).toFixed(6));
  const axisLng =
    distanceKm <= 4
      ? SHOMALI_CENTER[1]
      : Number(((originCoord[1] + destinationCoord[1]) / 2).toFixed(6));
  const waypoint1: LatLngTuple = [originCoord[0], axisLng];
  const waypoint2: LatLngTuple = [midStreetLat, axisLng];
  const waypoint3: LatLngTuple = [
    destinationCoord[0],
    Number(((axisLng + destinationCoord[1]) / 2).toFixed(6)),
  ];

  return [originCoord, waypoint1, waypoint2, waypoint3, destinationCoord];
}

function distanceBetween(a: LatLngTuple, b: LatLngTuple): number {
  const dLat = b[0] - a[0];
  const dLng = b[1] - a[1];
  return Math.hypot(dLat, dLng);
}

/**
 * Interpolates a coordinate along a polyline route for progress in [0, 1].
 */
export function interpolateRoutePosition(
  route: LatLngTuple[],
  rawProgress: number
): { lat: number; lng: number; segmentIndex: number } {
  if (route.length === 0) {
    return { lat: SHOMALI_CENTER[0], lng: SHOMALI_CENTER[1], segmentIndex: 0 };
  }
  if (route.length === 1) {
    return { lat: route[0][0], lng: route[0][1], segmentIndex: 0 };
  }

  const progress = Math.max(0, Math.min(1, rawProgress));
  if (progress === 0) {
    return { lat: route[0][0], lng: route[0][1], segmentIndex: 0 };
  }
  if (progress === 1) {
    const last = route[route.length - 1];
    return { lat: last[0], lng: last[1], segmentIndex: route.length - 1 };
  }

  const segmentLengths: number[] = [];
  let totalLength = 0;
  for (let i = 0; i < route.length - 1; i++) {
    const len = distanceBetween(route[i], route[i + 1]);
    segmentLengths.push(len);
    totalLength += len;
  }

  if (totalLength === 0) {
    return { lat: route[0][0], lng: route[0][1], segmentIndex: 0 };
  }

  const targetDist = progress * totalLength;
  let accumulated = 0;

  for (let i = 0; i < segmentLengths.length; i++) {
    const segLen = segmentLengths[i];
    if (accumulated + segLen >= targetDist || i === segmentLengths.length - 1) {
      const localRatio = segLen > 0 ? (targetDist - accumulated) / segLen : 0;
      const start = route[i];
      const end = route[i + 1];
      return {
        lat: start[0] + (end[0] - start[0]) * localRatio,
        lng: start[1] + (end[1] - start[1]) * localRatio,
        segmentIndex: i,
      };
    }
    accumulated += segLen;
  }

  const last = route[route.length - 1];
  return { lat: last[0], lng: last[1], segmentIndex: route.length - 1 };
}

export function getTraveledRoutePoints(
  route: LatLngTuple[],
  rawProgress: number
): LatLngTuple[] {
  if (route.length === 0) return [];
  const { lat, lng, segmentIndex } = interpolateRoutePosition(route, rawProgress);
  return [...route.slice(0, segmentIndex + 1), [lat, lng]];
}

export function getTrackingEtaText(
  status: OrderTrackingStep,
  progress: number,
  liveEtaMinutes?: number
): string {
  if (status === 'cancelled') return 'ملغي';
  if (status === 'delivered') return 'وصل الطلب';
  if (status === 'pending_courier') return 'بانتظار قبول المندوب';
  if (status === 'at_store') return 'في المحل · يجهز للانطلاق';

  if (typeof liveEtaMinutes === 'number' && Number.isFinite(liveEtaMinutes)) {
    if (liveEtaMinutes <= 1 && progress >= 0.92) {
      return 'المندوب قريب من بابك الآن';
    }
    if (liveEtaMinutes <= 1) return 'بعد دقيقة يوصلك';
    return `بعد ${liveEtaMinutes} دقايق يوصلك`;
  }

  // status === 'on_the_way'
  const clamped = Math.max(0, Math.min(1, progress));
  if (clamped >= 0.92) return 'المندوب قريب من بابك الآن';
  if (clamped >= 0.7) return 'بعد دقيقة يوصلك';
  if (clamped >= 0.45) return 'بعد 3 دقايق يوصلك';
  return 'بعد 5 دقايق يوصلك';
}

export interface CourierPhaseRouteResult {
  phase: 'to_store' | 'to_customer';
  originLabel: string;
  destinationLabel: string;
  route: LatLngTuple[];
  storeCoord: LatLngTuple;
  courierCoord: LatLngTuple;
  customerCoord: LatLngTuple;
  isLiveCourierGps: boolean;
  isLiveCustomerGps: boolean;
  remainingDistanceKm: number;
  etaMinutes: number;
}

/**
 * Computes the active navigation route for the Courier:
 * - Phase 1 (pending_courier / at_store): Courier GPS -> Store
 * - Phase 2 (on_the_way / delivered): Courier live GPS (or Store fallback) -> Customer GPS
 */
export function getCourierPhaseRoute(params: {
  courierId: string | null;
  merchantId: string;
  storeCoords?: GeoCoordinates;
  customerAddress: string;
  status: OrderTrackingStep;
  courierCoords?: GeoCoordinates;
  customerCoords?: GeoCoordinates;
  courierZone?: string;
}): CourierPhaseRouteResult {
  const storeCoord = resolveStoreGpsTuple(params.storeCoords, params.merchantId);
  const isLiveCustomerGps = isValidGeoCoords(params.customerCoords);
  const customerCoord = resolveCustomerGpsTuple(params.customerCoords, params.customerAddress);
  const isLiveCourierGps = isValidGeoCoords(params.courierCoords);
  const courierCoord = resolveCourierGpsTuple(params.courierCoords, params.courierId);
  const cleanCustomerAddress = stripGpsCoordinatesFromAddress(params.customerAddress);
  const shortAddress = cleanCustomerAddress.split('·')[0].split('-')[0].trim() || cleanCustomerAddress;
  const cleanCourierZone = params.courierZone
    ? stripGpsCoordinatesFromAddress(params.courierZone)
    : '';

  if (params.status === 'on_the_way' || params.status === 'delivered') {
    const activeOrigin =
      params.status === 'delivered'
        ? customerCoord
        : isLiveCourierGps
          ? courierCoord
          : storeCoord;
    const remainingDistanceKm = Number(
      computeDistanceKm(activeOrigin, customerCoord).toFixed(2)
    );
    const etaMinutes =
      params.status === 'delivered' ? 0 : estimateEtaMinutes(remainingDistanceKm);

    return {
      phase: 'to_customer',
      originLabel: isLiveCourierGps
        ? cleanCourierZone
          ? `موقعك الحالي (${cleanCourierZone})`
          : 'موقع المندوب الحالي'
        : 'موقع المحل (تم الاستلام)',
      destinationLabel: `موقع الزبون (${shortAddress})`,
      route: buildShomaliRoute(storeCoord, customerCoord),
      storeCoord,
      courierCoord: params.status === 'delivered' ? customerCoord : courierCoord,
      customerCoord,
      isLiveCourierGps,
      isLiveCustomerGps,
      remainingDistanceKm,
      etaMinutes,
    };
  }

  const remainingDistanceKm = Number(
    computeDistanceKm(courierCoord, storeCoord).toFixed(2)
  );
  return {
    phase: 'to_store',
    originLabel:
      isLiveCourierGps && cleanCourierZone
        ? `موقعك الحالي (${cleanCourierZone})`
        : 'موقعك الحالي (المندوب)',
    destinationLabel: 'موقع الطلب (المحل)',
    route: buildShomaliRoute(courierCoord, storeCoord),
    storeCoord,
    courierCoord,
    customerCoord,
    isLiveCourierGps,
    isLiveCustomerGps,
    remainingDistanceKm,
    etaMinutes: estimateEtaMinutes(remainingDistanceKm),
  };
}

export interface CustomerLiveTrackingData {
  storeCoord: LatLngTuple;
  customerCoord: LatLngTuple;
  courierCoord: LatLngTuple | null;
  fullRoute: LatLngTuple[];
  activeRoute: LatLngTuple[];
  isLiveCourierGps: boolean;
  isLiveCustomerGps: boolean;
  remainingDistanceKm: number;
  etaMinutes: number;
  liveProgress: number | null;
}

/**
 * Computes customer-facing live GPS tracking data connecting the courier's live GPS
 * coordinates directly toward the customer's destination during delivery.
 */
export function buildCustomerLiveTrackingData(params: {
  merchantId: string;
  storeCoords?: GeoCoordinates;
  customerAddress: string;
  customerCoords?: GeoCoordinates;
  courierCoords?: GeoCoordinates;
  status: OrderTrackingStep;
}): CustomerLiveTrackingData {
  const storeCoord = resolveStoreGpsTuple(params.storeCoords, params.merchantId);
  const isLiveCustomerGps = isValidGeoCoords(params.customerCoords);
  const customerCoord = resolveCustomerGpsTuple(params.customerCoords, params.customerAddress);
  const isLiveCourierGps = isValidGeoCoords(params.courierCoords);
  const courierCoord = isLiveCourierGps
    ? ([params.courierCoords!.lat, params.courierCoords!.lng] as LatLngTuple)
    : null;
  const fullRoute = buildShomaliRoute(storeCoord, customerCoord);

  if (params.status === 'on_the_way' && courierCoord) {
    const remainingDistanceKm = Number(
      computeDistanceKm(courierCoord, customerCoord).toFixed(2)
    );
    return {
      storeCoord,
      customerCoord,
      courierCoord,
      fullRoute,
      activeRoute: buildShomaliRoute(courierCoord, customerCoord),
      isLiveCourierGps: true,
      isLiveCustomerGps,
      remainingDistanceKm,
      etaMinutes: estimateEtaMinutes(remainingDistanceKm),
      liveProgress: computeGpsProgressRatio(storeCoord, courierCoord, customerCoord),
    };
  }

  const totalDistanceKm = Number(
    computeDistanceKm(storeCoord, customerCoord).toFixed(2)
  );
  return {
    storeCoord,
    customerCoord,
    courierCoord,
    fullRoute,
    activeRoute: fullRoute,
    isLiveCourierGps,
    isLiveCustomerGps,
    remainingDistanceKm: params.status === 'delivered' ? 0 : totalDistanceKm,
    etaMinutes: params.status === 'delivered' ? 0 : estimateEtaMinutes(totalDistanceKm),
    liveProgress: params.status === 'delivered' ? 1 : null,
  };
}

/**
 * Generates a free OpenStreetMap OSRM driving directions URL (zero Google Maps dependency).
 */
export function buildOsmDirectionsUrl(
  origin: LatLngTuple,
  destination: LatLngTuple
): string {
  const from = `${origin[0].toFixed(6)},${origin[1].toFixed(6)}`;
  const to = `${destination[0].toFixed(6)},${destination[1].toFixed(6)}`;
  return `https://www.openstreetmap.org/directions?engine=fossgis_osrm_car&route=${encodeURIComponent(`${from};${to}`)}`;
}

/**
 * Generates an official Waze deep link for instant turn-by-turn voice navigation (zero API key).
 */
export function buildWazeNavigationUrl(destination: LatLngTuple): string {
  const lat = Number.isFinite(destination[0]) ? destination[0] : SHOMALI_CENTER[0];
  const lng = Number.isFinite(destination[1]) ? destination[1] : SHOMALI_CENTER[1];
  return `https://waze.com/ul?ll=${lat},${lng}&navigate=yes`;
}

export interface CourierActiveNavigationTarget {
  phase: 'to_store' | 'to_customer';
  destinationCoord: LatLngTuple;
  targetLabel: string;
  wazeUrl: string;
  osmMapUrl: string;
}

/**
 * Resolves the active navigation destination for a courier order card:
 * - Pickup phase (pending_courier / at_store): navigates to the merchant's store coordinates.
 * - Delivery phase (on_the_way / delivered): navigates to the customer's delivery coordinates.
 */
export function resolveCourierActiveNavigationTarget(params: {
  status: OrderTrackingStep;
  merchantId: string;
  storeCoords?: GeoCoordinates;
  customerAddress: string;
  customerCoords?: GeoCoordinates;
  courierId: string | null;
  courierCoords?: GeoCoordinates;
}): CourierActiveNavigationTarget {
  const storeCoord = resolveStoreGpsTuple(params.storeCoords, params.merchantId);
  const customerCoord = resolveCustomerGpsTuple(params.customerCoords, params.customerAddress);
  const courierCoord = resolveCourierGpsTuple(params.courierCoords, params.courierId);

  const isDeliveryPhase = params.status === 'on_the_way' || params.status === 'delivered';
  const phase: 'to_store' | 'to_customer' = isDeliveryPhase ? 'to_customer' : 'to_store';
  const destinationCoord = isDeliveryPhase ? customerCoord : storeCoord;
  const originCoord = isDeliveryPhase
    ? isValidGeoCoords(params.courierCoords)
      ? courierCoord
      : storeCoord
    : courierCoord;

  return {
    phase,
    destinationCoord,
    targetLabel: isDeliveryPhase ? 'موقع الزبون' : 'موقع المتجر',
    wazeUrl: buildWazeNavigationUrl(destinationCoord),
    osmMapUrl: buildOsmDirectionsUrl(originCoord, destinationCoord),
  };
}

export interface AssignedCourierDisplay {
  isAssigned: boolean;
  showOnMap: boolean;
  courierId: string | null;
  name: string | null;
  phone: string | null;
  image: string | null;
  vehicleLabel: string | null;
  coords: GeoCoordinates | undefined;
}

/**
 * Pure policy resolver for displaying courier details & map marker on the Customer Order Tracking view.
 * Guarantees ZERO placeholder/mock courier photos, phones, or map markers appear before a real courier
 * accepts the order (`order.courierId` assigned in Supabase).
 */
export function resolveAssignedCourierDisplay(
  order: Pick<Order, 'courierId' | 'courierName' | 'status'>,
  courier: Courier | null | undefined
): AssignedCourierDisplay {
  const assignedId =
    typeof order.courierId === 'string' && order.courierId.trim().length > 0
      ? order.courierId.trim()
      : null;

  if (!assignedId) {
    return {
      isAssigned: false,
      showOnMap: false,
      courierId: null,
      name: null,
      phone: null,
      image: null,
      vehicleLabel: null,
      coords: undefined,
    };
  }

  const matchedCourier = courier && courier.id === assignedId ? courier : null;
  const name = matchedCourier?.name?.trim() || order.courierName?.trim() || 'مندوب شوملي مول';
  const phone = matchedCourier?.phone?.trim() || null;
  const image = matchedCourier?.image?.trim() || null;

  const vehicleParts = [
    matchedCourier?.vehicleInfo?.trim() || '',
    matchedCourier?.plateNumber?.trim() || '',
  ].filter(Boolean);
  const vehicleLabel = vehicleParts.length > 0 ? vehicleParts.join(' · ') : null;

  const coords =
    matchedCourier && isValidGeoCoords(matchedCourier.currentCoords)
      ? matchedCourier.currentCoords
      : undefined;

  return {
    isAssigned: true,
    showOnMap: order.status !== 'cancelled',
    courierId: assignedId,
    name,
    phone,
    image,
    vehicleLabel,
    coords,
  };
}

export interface TrackingMapLayoutConfig {
  heightClass: string;
  toggleLabel: 'تكبير' | 'تصغير';
  toggleAriaLabel: string;
  fitPaddingTopLeft: [number, number];
  fitPaddingBottomRight: [number, number];
  maxZoom: number;
}

/**
 * Computes responsive height, Arabic toggle copy, and asymmetric Leaflet fitBounds padding
 * for the compact (192px / h-48) vs. expanded tracking map states so pins stay clear of corner controls.
 */
export function getTrackingMapLayoutConfig(isExpanded: boolean): TrackingMapLayoutConfig {
  if (isExpanded) {
    return {
      heightClass: 'h-80 sm:h-96',
      toggleLabel: 'تصغير',
      toggleAriaLabel: 'تصغير خريطة التتبع',
      fitPaddingTopLeft: [44, 58],
      fitPaddingBottomRight: [44, 46],
      maxZoom: 16,
    };
  }
  return {
    heightClass: 'h-44 sm:h-48',
    toggleLabel: 'تكبير',
    toggleAriaLabel: 'تكبير خريطة التتبع',
    fitPaddingTopLeft: [28, 56],
    fitPaddingBottomRight: [28, 40],
    maxZoom: 15,
  };
}
