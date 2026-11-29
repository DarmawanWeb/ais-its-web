import { http as mswHttp, HttpResponse } from 'msw';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { server } from '@/test/msw/server';

import { SEED_POSITION_LIMIT, SEED_SAFETY_LIMIT, seedSince, seedViewport } from './seed';
import { DEFAULT_STALE_AFTER_MS, VesselLiveStore } from './vessel-store';

const NOW = Date.parse('2026-11-29T08:00:00Z');

function position(mmsi: number) {
  return {
    mmsi,
    time: new Date(NOW - 60_000).toISOString(),
    lat: 1.14,
    lon: 103.85,
    sog: 10,
    cog: 90,
    hdg: 92,
    navstatus: 0,
    predictedNavstatus: 0,
    source: 'primary',
  };
}

describe('seedViewport', () => {
  afterEach(() => vi.useRealTimers());

  it('asks for the store window and the services’ maximum page, and reports truncation', async () => {
    vi.useFakeTimers({ now: NOW, toFake: ['Date'] });
    const seen: URL[] = [];
    server.use(
      mswHttp.get('*/api/v2/ais/latest', ({ request }) => {
        seen.push(new URL(request.url));
        return HttpResponse.json([position(525005223)], { headers: { 'X-Truncated': 'true' } });
      }),
      mswHttp.get('*/api/v2/safety/vessels', ({ request }) => {
        seen.push(new URL(request.url));
        return HttpResponse.json([]);
      }),
    );
    const store = new VesselLiveStore();
    const result = await seedViewport(store, [103, 0.5, 104.5, 1.8]);

    expect(result.positions).toEqual({ count: 1, truncated: true });
    expect(result.safety).toEqual({ count: 0, truncated: false });
    const since = new Date(NOW - DEFAULT_STALE_AFTER_MS).toISOString();
    const latest = seen.find((url) => url.pathname.endsWith('/ais/latest'))!;
    expect(latest.searchParams.get('limit')).toBe(String(SEED_POSITION_LIMIT));
    expect(latest.searchParams.get('since')).toBe(since);
    const safety = seen.find((url) => url.pathname.endsWith('/safety/vessels'))!;
    expect(safety.searchParams.get('limit')).toBe(String(SEED_SAFETY_LIMIT));
    expect(safety.searchParams.get('since')).toBe(since);
    expect(seedSince(NOW)).toBe(since);
    expect(store.get(525005223)).toBeDefined();
  });

  it('reports a failed request as null and still seeds the other one', async () => {
    server.use(
      mswHttp.get('*/api/v2/ais/latest', () => HttpResponse.json([position(525005224)])),
      mswHttp.get('*/api/v2/safety/vessels', () => new HttpResponse(null, { status: 503 })),
    );
    const store = new VesselLiveStore();
    const result = await seedViewport(store, [103, 0.5, 104.5, 1.8]);
    expect(result.positions).toEqual({ count: 1, truncated: false });
    expect(result.safety).toBeNull();
  });
});
