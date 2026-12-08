import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ESRI_SATELLITE_TILE_URL,
  OSM_TILE_URL,
  SHOMALI_MAP_CENTER,
  SHOMALI_MAP_ZOOM,
  buildHaversineFallbackRoute,
  buildOsrmRouteUrl,
  clearOsrmRouteCache,
  fetchOsrmRouteWithFallback,
  parseOsrmRouteResponse,
} from './osrmRouting';

test('map constants use Al-Shomali official center (32.3280975, 44.9183294), Zoom 14, OSM, and Esri Satellite', () => {
  assert.deepEqual(SHOMALI_MAP_CENTER, [32.3280975, 44.9183294]);
  assert.equal(SHOMALI_MAP_ZOOM, 14);
  assert.ok(OSM_TILE_URL.includes('openstreetmap.org'));
  assert.ok(ESRI_SATELLITE_TILE_URL.includes('World_Imagery'));
  assert.equal(OSM_TILE_URL.includes('google'), false);
  assert.equal(ESRI_SATELLITE_TILE_URL.includes('google'), false);
});

test('buildOsrmRouteUrl formats lng,lat order cleanly for OSRM driving API', () => {
  const url = buildOsrmRouteUrl([32.3280975, 44.9183294], [32.3324, 44.9138]);
  assert.ok(url.startsWith('https://router.project-osrm.org/route/v1/driving/'));
  assert.ok(url.includes('44.918329,32.328097;44.913800,32.332400'));
  assert.ok(url.includes('overview=full&geometries=geojson'));
});

test('parseOsrmRouteResponse converts GeoJSON [lng,lat] to Leaflet [lat,lng] tuples', () => {
  const parsed = parseOsrmRouteResponse({
    code: 'Ok',
    routes: [
      {
        distance: 2450,
        duration: 310,
        geometry: {
          type: 'LineString',
          coordinates: [
            [44.9183, 32.3281],
            [44.916, 32.3302],
            [44.9138, 32.3324],
          ],
        },
      },
    ],
  });

  assert.ok(parsed);
  assert.equal(parsed.source, 'osrm');
  assert.equal(parsed.distanceMeters, 2450);
  assert.equal(parsed.distanceKm, 2.45);
  assert.equal(parsed.durationMillis, 310_000);
  assert.deepEqual(parsed.coordinates, [
    [32.3281, 44.9183],
    [32.3302, 44.916],
    [32.3324, 44.9138],
  ]);

  assert.equal(parseOsrmRouteResponse({ code: 'NoRoute', routes: [] }), null);
});

test('fetchOsrmRouteWithFallback returns OSRM route on success and falls back to Haversine x 1.3 on failure', async () => {
  clearOsrmRouteCache();
  const origin: [number, number] = [32.3280975, 44.9183294];
  const dest: [number, number] = [32.335, 44.912];

  const successRoute = await fetchOsrmRouteWithFallback(origin, dest, {
    bypassCache: true,
    fetchImpl: async () =>
      ({
        ok: true,
        json: async () => ({
          code: 'Ok',
          routes: [
            {
              distance: 1850,
              duration: 240,
              geometry: {
                type: 'LineString',
                coordinates: [
                  [44.9183294, 32.3280975],
                  [44.915, 32.3315],
                  [44.912, 32.335],
                ],
              },
            },
          ],
        }),
      }) as Response,
  });

  assert.equal(successRoute.source, 'osrm');
  assert.equal(successRoute.distanceKm, 1.85);
  assert.equal(successRoute.coordinates.length, 3);

  // Network failure -> immediate Haversine × 1.3 fallback
  const fallbackRoute = await fetchOsrmRouteWithFallback(origin, dest, {
    bypassCache: true,
    fetchImpl: async () => {
      throw new Error('Network timeout');
    },
  });

  const expectedFallback = buildHaversineFallbackRoute(origin, dest);
  assert.equal(fallbackRoute.source, 'haversine_fallback');
  assert.equal(fallbackRoute.distanceKm, expectedFallback.distanceKm);
  assert.ok(fallbackRoute.coordinates.length >= 2);
});
