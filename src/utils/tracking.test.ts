import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SHOMALI_CENTER,
  SHOMALI_DEFAULT_ZOOM,
  buildCustomerLiveTrackingData,
  buildOsmDirectionsUrl,
  buildShomaliRoute,
  buildWazeNavigationUrl,
  computeDistanceKm,
  computeGpsProgressRatio,
  estimateEtaMinutes,
  getCourierPhaseRoute,
  getNeighborhoodCoordinates,
  getStoreCoordinates,
  getTrackingEtaText,
  getTrackingMapLayoutConfig,
  getTraveledRoutePoints,
  interpolateRoutePosition,
  resolveAssignedCourierDisplay,
  resolveCourierActiveNavigationTarget,
} from './tracking';

test('buildShomaliRoute starts at store and ends at customer neighborhood', () => {
  const store = getStoreCoordinates('m-abu-ali');
  const customer = getNeighborhoodCoordinates('حي المعلمين');
  const route = buildShomaliRoute(store, customer);

  assert.equal(route.length, 5);
  assert.deepEqual(route[0], store);
  assert.deepEqual(route[route.length - 1], customer);
});

test('interpolateRoutePosition clamps endpoints and advances monotonically', () => {
  const route = buildShomaliRoute(
    [32.2874, 44.8658],
    [32.2932, 44.8594]
  );

  const start = interpolateRoutePosition(route, -0.5);
  assert.equal(start.lat, route[0][0]);
  assert.equal(start.lng, route[0][1]);

  const mid = interpolateRoutePosition(route, 0.5);
  assert.ok(mid.lat > route[0][0] && mid.lat < route[route.length - 1][0]);

  const end = interpolateRoutePosition(route, 1.4);
  assert.equal(end.lat, route[route.length - 1][0]);
  assert.equal(end.lng, route[route.length - 1][1]);
});

test('getTraveledRoutePoints includes intermediate waypoints up to current position', () => {
  const route = buildShomaliRoute(
    [32.2874, 44.8658],
    [32.2932, 44.8594]
  );
  const trail = getTraveledRoutePoints(route, 0.6);
  assert.ok(trail.length >= 2);
  assert.deepEqual(trail[0], route[0]);
});

test('getTrackingEtaText updates Arabic ETA dynamically during on_the_way simulation', () => {
  assert.equal(getTrackingEtaText('at_store', 0), 'في المحل · يجهز للانطلاق');
  assert.equal(getTrackingEtaText('on_the_way', 0.1), 'بعد 5 دقايق يوصلك');
  assert.equal(getTrackingEtaText('on_the_way', 0.55), 'بعد 3 دقايق يوصلك');
  assert.equal(getTrackingEtaText('on_the_way', 0.78), 'بعد دقيقة يوصلك');
  assert.equal(getTrackingEtaText('on_the_way', 0.96), 'المندوب قريب من بابك الآن');
  assert.equal(getTrackingEtaText('delivered', 1), 'وصل الطلب');
  assert.equal(getTrackingEtaText('on_the_way', 0.5, 4), 'بعد 4 دقايق يوصلك');
});

test('getCourierPhaseRoute routes to Store before pickup and to Customer GPS after pickup', () => {
  const pickupPhase = getCourierPhaseRoute({
    courierId: 'd-ali',
    merchantId: 'm-abu-ali',
    customerAddress: 'حي المعلمين - شارع المدرسة',
    status: 'at_store',
  });
  assert.equal(pickupPhase.phase, 'to_store');
  assert.deepEqual(pickupPhase.route[pickupPhase.route.length - 1], getStoreCoordinates('m-abu-ali'));

  const deliveryPhase = getCourierPhaseRoute({
    courierId: 'd-ali',
    merchantId: 'm-abu-ali',
    customerAddress: 'حي المعلمين - شارع المدرسة',
    status: 'on_the_way',
    courierCoords: { lat: 32.2901, lng: 44.863 },
    customerCoords: { lat: 32.2932, lng: 44.8594 },
  });
  assert.equal(deliveryPhase.phase, 'to_customer');
  assert.equal(deliveryPhase.isLiveCourierGps, true);
  assert.equal(deliveryPhase.isLiveCustomerGps, true);
  assert.deepEqual(deliveryPhase.courierCoord, [32.2901, 44.863]);
  assert.deepEqual(deliveryPhase.customerCoord, [32.2932, 44.8594]);
  assert.ok(deliveryPhase.remainingDistanceKm > 0);
  assert.ok(deliveryPhase.etaMinutes >= 1);
});

test('buildCustomerLiveTrackingData builds live courier-to-customer route when on_the_way with GPS', () => {
  const data = buildCustomerLiveTrackingData({
    merchantId: 'm-supermarket',
    customerAddress: 'حي الحسين',
    customerCoords: { lat: 32.3322, lng: 44.9135 },
    courierCoords: { lat: 32.3301, lng: 44.9162 },
    status: 'on_the_way',
  });

  assert.equal(data.isLiveCourierGps, true);
  assert.equal(data.isLiveCustomerGps, true);
  assert.deepEqual(data.courierCoord, [32.3301, 44.9162]);
  assert.deepEqual(data.activeRoute[0], [32.3301, 44.9162]);
  assert.deepEqual(data.activeRoute[data.activeRoute.length - 1], [32.3322, 44.9135]);
  assert.ok(data.liveProgress !== null && data.liveProgress > 0 && data.liveProgress < 1);
});

test('computeDistanceKm, computeGpsProgressRatio, estimateEtaMinutes, and OpenStreetMap directions URL work accurately', () => {
  assert.deepEqual(SHOMALI_CENTER, [32.3280975, 44.9183294]);
  assert.equal(SHOMALI_DEFAULT_ZOOM, 14);

  const store: [number, number] = [32.3282, 44.9186];
  const mid: [number, number] = [32.3304, 44.916];
  const dest: [number, number] = [32.3324, 44.9138];

  const dist = computeDistanceKm(store, dest);
  assert.ok(dist > 0.5 && dist < 1.2);
  assert.equal(estimateEtaMinutes(dist), Math.max(1, Math.round((dist / 26) * 60)));

  const progress = computeGpsProgressRatio(store, mid, dest);
  assert.ok(progress > 0.3 && progress < 0.8);

  const url = buildOsmDirectionsUrl(mid, dest);
  assert.ok(url.startsWith('https://www.openstreetmap.org/directions?engine=fossgis_osrm_car&route='));
  assert.ok(url.includes('32.330400'));
  assert.ok(url.includes('32.332400'));
  assert.equal(url.includes('google.com'), false);
});

test('buildWazeNavigationUrl builds exact official Waze deep link without API keys', () => {
  assert.equal(
    buildWazeNavigationUrl([32.3280975, 44.9183294]),
    'https://waze.com/ul?ll=32.3280975,44.9183294&navigate=yes'
  );
  // Falls back safely to Al-Shomali center for non-finite coordinates
  assert.equal(
    buildWazeNavigationUrl([Number.NaN, Number.POSITIVE_INFINITY]),
    'https://waze.com/ul?ll=32.3280975,44.9183294&navigate=yes'
  );
});

test('resolveCourierActiveNavigationTarget directs Waze to store in pickup phase and customer in delivery phase', () => {
  const storeCoords = { lat: 32.3291, lng: 44.9177 };
  const customerCoords = { lat: 32.3345, lng: 44.9112 };

  const pickupTarget = resolveCourierActiveNavigationTarget({
    status: 'at_store',
    merchantId: 'm-custom-1',
    storeCoords,
    customerAddress: 'حي المعلمين',
    customerCoords,
    courierId: 'c-1',
  });
  assert.equal(pickupTarget.phase, 'to_store');
  assert.deepEqual(pickupTarget.destinationCoord, [32.3291, 44.9177]);
  assert.equal(
    pickupTarget.wazeUrl,
    'https://waze.com/ul?ll=32.3291,44.9177&navigate=yes'
  );

  const deliveryTarget = resolveCourierActiveNavigationTarget({
    status: 'on_the_way',
    merchantId: 'm-custom-1',
    storeCoords,
    customerAddress: 'حي المعلمين',
    customerCoords,
    courierId: 'c-1',
  });
  assert.equal(deliveryTarget.phase, 'to_customer');
  assert.deepEqual(deliveryTarget.destinationCoord, [32.3345, 44.9112]);
  assert.equal(
    deliveryTarget.wazeUrl,
    'https://waze.com/ul?ll=32.3345,44.9112&navigate=yes'
  );
});

test('resolveAssignedCourierDisplay hides all courier data & map marker before courier assignment and exposes real data once accepted', () => {
  const realCourier = {
    id: 'c-real-7',
    name: 'مصطفى كاظم الخفاجي',
    phone: '07719994455',
    image: 'https://cdn.example/couriers/mustafa.jpg',
    vehicleInfo: 'دراجة نارية',
    plateNumber: '44210',
    currentCoords: { lat: 32.3295, lng: 44.9171 },
    rating: 4.9,
    ratingCount: 15,
    deliveriesCount: 30,
    walletBalance: 12000,
    isBlocked: false,
  };

  // 1. Before any courier accepts (courierId === null): ZERO placeholder photo/phone/map marker
  const unassigned = resolveAssignedCourierDisplay(
    { courierId: null, courierName: undefined, status: 'pending_courier' },
    realCourier // even if a stale courier object were passed, null courierId wins
  );
  assert.equal(unassigned.isAssigned, false);
  assert.equal(unassigned.showOnMap, false);
  assert.equal(unassigned.phone, null);
  assert.equal(unassigned.image, null);
  assert.equal(unassigned.name, null);
  assert.equal(unassigned.vehicleLabel, null);
  assert.equal(unassigned.coords, undefined);

  // 2. Immediately after courier accepts (courierId assigned in Supabase)
  const assigned = resolveAssignedCourierDisplay(
    { courierId: 'c-real-7', courierName: 'مصطفى كاظم الخفاجي', status: 'at_store' },
    realCourier
  );
  assert.equal(assigned.isAssigned, true);
  assert.equal(assigned.showOnMap, true);
  assert.equal(assigned.name, 'مصطفى كاظم الخفاجي');
  assert.equal(assigned.phone, '07719994455');
  assert.equal(assigned.image, 'https://cdn.example/couriers/mustafa.jpg');
  assert.equal(assigned.vehicleLabel, 'دراجة نارية · 44210');
  assert.deepEqual(assigned.coords, { lat: 32.3295, lng: 44.9171 });

  // 3. Realtime order update arrives before courier profile hydrates -> never falls back to dummy 07800001250
  const partialHydration = resolveAssignedCourierDisplay(
    { courierId: 'c-new-99', courierName: 'علي حسين', status: 'at_store' },
    null
  );
  assert.equal(partialHydration.isAssigned, true);
  assert.equal(partialHydration.showOnMap, true);
  assert.equal(partialHydration.name, 'علي حسين');
  assert.equal(partialHydration.phone, null);
  assert.equal(partialHydration.image, null);

  // 4. Cancelled order never displays courier marker on map
  const cancelled = resolveAssignedCourierDisplay(
    { courierId: 'c-real-7', courierName: 'مصطفى كاظم الخفاجي', status: 'cancelled' },
    realCourier
  );
  assert.equal(cancelled.showOnMap, false);
});

test('getTrackingMapLayoutConfig returns compact (h-44 sm:h-48) defaults and expanded layout with safe pin clearance', () => {
  const compact = getTrackingMapLayoutConfig(false);
  assert.equal(compact.heightClass, 'h-44 sm:h-48');
  assert.equal(compact.toggleLabel, 'تكبير');
  assert.equal(compact.toggleAriaLabel, 'تكبير خريطة التتبع');
  assert.deepEqual(compact.fitPaddingTopLeft, [28, 56]);
  assert.deepEqual(compact.fitPaddingBottomRight, [28, 40]);
  assert.equal(compact.maxZoom, 15);

  const expanded = getTrackingMapLayoutConfig(true);
  assert.equal(expanded.heightClass, 'h-80 sm:h-96');
  assert.equal(expanded.toggleLabel, 'تصغير');
  assert.equal(expanded.toggleAriaLabel, 'تصغير خريطة التتبع');
  assert.ok(expanded.fitPaddingTopLeft[1] >= compact.fitPaddingTopLeft[1]);
  assert.equal(expanded.maxZoom, 16);
});
