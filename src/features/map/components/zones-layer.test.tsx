import { waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import type { SourceSpecification } from 'maplibre-gl';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { server } from '@/test/msw/server';
import { renderWithProviders } from '@/test/render';
import { TEST_IDS } from '@/test/tokens';

import type * as SharedMap from '@/shared/map';

import { useLiveMapStore } from '../hooks/use-live-map-store';
import { DEFAULT_LAYERS } from '../lib/url-state';
import { ZonesLayer } from './zones-layer';

// MapLibre needs WebGL (not in jsdom): the map context is a stub that records what the layer
// registers (source per registration id).
const registered = new Map<string, SourceSpecification | null>();
vi.mock('@/shared/map', async (importOriginal) => ({
  ...(await importOriginal<typeof SharedMap>()),
  useMapContext: () => ({
    map: { getLayer: () => undefined, queryRenderedFeatures: () => [] },
  }),
  useMapViewport: () => ({ bbox: [103.5, 0.9, 104.3, 1.4], zoom: 10 }),
  useMapEvent: () => undefined,
  useMapLibreLayers: (id: string, source: SourceSpecification | null) => {
    registered.set(id, source);
  },
}));

const PIPELINE = {
  type: 'Feature',
  id: 'pipeline-1',
  geometry: {
    type: 'LineString',
    coordinates: [
      [103.66, 1.232],
      [104.06, 1.045],
    ],
  },
  properties: {
    id: 'pipeline-1',
    orgId: null,
    global: true,
    name: 'MVP pipeline',
    kind: 'pipeline',
  },
};
const ANCHORAGE = {
  type: 'Feature',
  id: 'anchorage-1',
  geometry: {
    type: 'Polygon',
    coordinates: [
      [
        [103.97, 1.16],
        [104.0, 1.16],
        [104.0, 1.19],
        [103.97, 1.16],
      ],
    ],
  },
  properties: {
    id: 'anchorage-1',
    orgId: TEST_IDS.orgA,
    global: false,
    name: 'Own',
    kind: 'anchorage',
  },
};

/** geo `GET /zones/geojson`: `orgId` narrows to that organization, else global + own. */
function zonesGeojson(requests: URL[]) {
  return http.get('*/api/v2/zones/geojson', ({ request }) => {
    const url = new URL(request.url);
    requests.push(url);
    const features = url.searchParams.get('orgId') ? [ANCHORAGE] : [PIPELINE, ANCHORAGE];
    return HttpResponse.json({
      type: 'FeatureCollection',
      features,
      truncated: false,
      truncatedBy: null,
      limit: 5000,
      vertexLimit: 250000,
      featureCount: features.length,
      vertexCount: 6,
      zoom: 10,
      toleranceDeg: 0,
    });
  });
}

function featuresOf(id: string): { properties: { kind: string } }[] {
  const source = registered.get(id) as { data?: { features?: { properties: { kind: string } }[] } };
  return source?.data?.features ?? [];
}

afterEach(() => {
  registered.clear();
  useLiveMapStore.setState({ layers: new Set(DEFAULT_LAYERS) });
});

describe('ZonesLayer (live map)', () => {
  it('draws the global pipeline from GeoJSON when the gateway answers 404 for the zone tiles', async () => {
    // A 404 tile is an empty tile for MapLibre (no error event): before the TileJSON probe the
    // layer kept the vector source, asked GeoJSON for the organization's zones only and the
    // global mvp-pipeline never reached the live map.
    const requests: URL[] = [];
    server.use(
      http.get('*/tiles/zones_tiles_mvt', () => new HttpResponse(null, { status: 404 })),
      zonesGeojson(requests),
    );
    renderWithProviders(<ZonesLayer />);

    await waitFor(() =>
      expect(featuresOf('live-zones-org').map((f) => f.properties.kind)).toEqual([
        'pipeline',
        'anchorage',
      ]),
    );
    expect(registered.get('live-zones-global')).toBeNull();
    expect(requests.every((url) => !url.searchParams.has('orgId'))).toBe(true);
  });

  it('keeps the vector tiles for global zones and asks GeoJSON for the own organization only', async () => {
    const requests: URL[] = [];
    server.use(
      http.get('*/tiles/zones_tiles_mvt', ({ request }) =>
        request.headers.get('authorization')?.startsWith('Bearer ')
          ? HttpResponse.json({
              tilejson: '3.0.0',
              tiles: ['http://localhost/tiles/zones_tiles_mvt/{z}/{x}/{y}'],
            })
          : new HttpResponse(null, { status: 401 }),
      ),
      zonesGeojson(requests),
    );
    renderWithProviders(<ZonesLayer />);

    await waitFor(() =>
      expect(registered.get('live-zones-global')).toMatchObject({ type: 'vector' }),
    );
    await waitFor(() =>
      expect(featuresOf('live-zones-org').map((f) => f.properties.kind)).toEqual(['anchorage']),
    );
    expect(requests.at(-1)?.searchParams.get('orgId')).toBe(TEST_IDS.orgA);
  });

  it('falls back to GeoJSON when the tile server cannot be reached', async () => {
    const requests: URL[] = [];
    server.use(
      http.get('*/tiles/zones_tiles_mvt', () => HttpResponse.error()),
      zonesGeojson(requests),
    );
    renderWithProviders(<ZonesLayer />);

    await waitFor(() =>
      expect(featuresOf('live-zones-org').some((f) => f.properties.kind === 'pipeline')).toBe(true),
    );
    expect(registered.get('live-zones-global')).toBeNull();
  });
});
