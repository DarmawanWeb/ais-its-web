import { type BBox, formatBBox } from '@darmawanweb/ais-its-contracts/domain';
import type { RealtimeSafetyState } from '@darmawanweb/ais-its-contracts/realtime';

import { http } from '@/shared/api/http';

import { isRealtimePosition, isRealtimeSafetyState } from './guards';
import { DEFAULT_STALE_AFTER_MS, type VesselLiveStore } from './vessel-store';

/*
 * Initial state comes from REST (spec §9): GET /api/v2/ais/latest?bbox=… and
 * GET /api/v2/safety/vessels?bbox=…; the socket then streams deltas. Failures are tolerated
 * (the service may not be deployed yet) — the socket fills the store anyway.
 *
 * Both requests use the store's window (`since` = now − 30 min, the age after which the store
 * prunes a record), so the seed never draws vessels that the next prune removes again, and the
 * services' maximum page (`limit`): a viewport with more vessels than that is reported as
 * truncated (processor `X-Truncated: true`; safety: a full page) so the map can ask to zoom in.
 */

/** Largest `limit` of `GET /ais/latest` (ais-processor). */
export const SEED_POSITION_LIMIT = 50_000;
/** Largest `limit` of `GET /safety/vessels` (safety). */
export const SEED_SAFETY_LIMIT = 10_000;

/** `since` of the seed requests: the live store's stale window (records older are pruned). */
export function seedSince(now = Date.now(), staleAfterMs = DEFAULT_STALE_AFTER_MS): string {
  return new Date(now - staleAfterMs).toISOString();
}

/** One seed request: its rows and whether the service cut the list. */
export interface SeedPage {
  rows: unknown[];
  truncated: boolean;
}

/** Outcome of a viewport seed (`null` = the request failed). */
export interface ViewportSeedResult {
  positions: { count: number; truncated: boolean } | null;
  safety: { count: number; truncated: boolean } | null;
}

function bboxParam(bbox: BBox | string): string {
  return typeof bbox === 'string' ? bbox : formatBBox(bbox);
}

/** `GET /ais/latest?bbox&since&limit` with the truncation signal (`X-Truncated`). */
export async function fetchSeedPositions(
  bbox: BBox | string,
  signal?: AbortSignal,
  now = Date.now(),
): Promise<SeedPage> {
  const response = await http.get<unknown>('/api/v2/ais/latest', {
    params: { bbox: bboxParam(bbox), since: seedSince(now), limit: SEED_POSITION_LIMIT },
    signal,
  });
  const truncated = String(response.headers['x-truncated'] ?? '').toLowerCase() === 'true';
  return { rows: listOf(response.data), truncated };
}

/** `GET /safety/vessels?bbox&since&limit`; a full page counts as truncated. */
export async function fetchSeedSafety(
  bbox: BBox | string,
  signal?: AbortSignal,
  now = Date.now(),
): Promise<SeedPage> {
  const response = await http.get<unknown>('/api/v2/safety/vessels', {
    params: { bbox: bboxParam(bbox), since: seedSince(now), limit: SEED_SAFETY_LIMIT },
    signal,
  });
  const rows = listOf(response.data);
  return { rows, truncated: rows.length >= SEED_SAFETY_LIMIT };
}
function listOf(data: unknown): unknown[] {
  if (Array.isArray(data)) return data;
  const wrapped = (data as { data?: unknown; items?: unknown } | null) ?? null;
  if (Array.isArray(wrapped?.data)) return wrapped.data;
  if (Array.isArray(wrapped?.items)) return wrapped.items;
  return [];
}

/** Safety states from REST may lack coordinates: place them at the vessel's known position. */
function locateSafety(store: VesselLiveStore, items: unknown[]): RealtimeSafetyState[] {
  return items.flatMap((item) => {
    if (isRealtimeSafetyState(item)) return [item];
    const record = item as Partial<RealtimeSafetyState> | null;
    const known = typeof record?.mmsi === 'number' ? store.get(record.mmsi) : undefined;
    if (!known || !record) return [];
    const located = { ...record, lat: known.lat, lon: known.lon };
    return isRealtimeSafetyState(located) ? [located] : [];
  });
}

function debug(message: string, error: unknown): void {
  if (import.meta.env.DEV) console.info(`[realtime] ${message}`, error);
}

export async function seedViewport(
  store: VesselLiveStore,
  bbox: BBox,
  signal?: AbortSignal,
): Promise<ViewportSeedResult> {
  const [latest, safety] = await Promise.allSettled([
    fetchSeedPositions(bbox, signal),
    fetchSeedSafety(bbox, signal),
  ]);
  const result: ViewportSeedResult = { positions: null, safety: null };
  if (signal?.aborted) return result;
  if (latest.status === 'fulfilled') {
    const rows = latest.value.rows.filter(isRealtimePosition);
    store.upsertPositions(rows);
    result.positions = { count: rows.length, truncated: latest.value.truncated };
  } else debug('GET /ais/latest failed', latest.reason);
  if (safety.status === 'fulfilled') {
    const states = locateSafety(store, safety.value.rows);
    store.upsertSafetyStates(states);
    result.safety = { count: states.length, truncated: safety.value.truncated };
  } else debug('GET /safety/vessels failed', safety.reason);
  return result;
}

export async function seedVessel(
  store: VesselLiveStore,
  mmsi: number,
  signal?: AbortSignal,
): Promise<void> {
  const [latest, safety] = await Promise.allSettled([
    http.get<unknown>(`/api/v2/ais/vessels/${mmsi}/latest`, { signal }),
    http.get<unknown>(`/api/v2/safety/vessels/${mmsi}`, { signal }),
  ]);
  if (signal?.aborted) return;
  if (latest.status === 'fulfilled' && isRealtimePosition(latest.value.data)) {
    store.upsertPositions([latest.value.data]);
  }
  if (safety.status === 'fulfilled') {
    store.upsertSafetyStates(locateSafety(store, [safety.value.data]));
  }
}
