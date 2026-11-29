import { type BBox, formatBBox } from '@darmawanweb/ais-its-contracts/domain';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useEffect } from 'react';

import { usePermission } from '@/shared/auth/hooks';
import { fetchSeedPositions, fetchSeedSafety } from '@/shared/realtime';
import { realtime } from '@/shared/realtime/client';
import { isRealtimePosition, isRealtimeSafetyState } from '@/shared/realtime/guards';

import { type MapDataKey, useLiveMapStore } from './use-live-map-store';

/**
 * Publishes the failure of one data source of the live map (status bar, layer panel) while
 * `failed`, with its retry; cleared when it recovers, is hidden or unmounts.
 */
export function useReportFailure(key: MapDataKey, failed: boolean, retry: () => unknown): void {
  const setFailure = useLiveMapStore((state) => state.setFailure);
  useEffect(() => {
    if (!failed) return;
    setFailure(key, () => void retry());
    return () => setFailure(key, null);
  }, [key, failed, retry, setFailure]);
}

/** Viewport key of the seed (same rounding as the realtime viewport hook). */
export function seedKey(bbox: BBox | null | undefined): string | null {
  return bbox ? formatBBox(bbox.map((value) => Number(value.toFixed(5))) as unknown as BBox) : null;
}

/**
 * Initial state of the viewport from REST (spec §9): `GET /ais/latest?bbox` and
 * `GET /safety/vessels?bbox` into the live store, which the socket then keeps current. Unlike
 * the realtime hook's built-in seed (`useViewportPositions(…, { seed: false })` here), loading
 * and failures are visible: the status bar says "loading positions" and offers a retry when a
 * request failed (an empty map then means "failed", not "no vessels"). Both requests use the
 * live store's 30-minute window (`since`, the same as its prune) and the services' maximum page;
 * a cut list (`X-Truncated`, a full safety page) asks the user to zoom in.
 */
export function useViewportSeed(bbox: BBox | null | undefined): void {
  const key = seedKey(bbox);
  const canSafety = usePermission('safety:read');
  const setSeedPending = useLiveMapStore((state) => state.setSeedPending);
  const setSeedTruncated = useLiveMapStore((state) => state.setSeedTruncated);
  const positions = useQuery({
    queryKey: ['map', 'seed', 'positions', key],
    queryFn: async ({ signal }) => {
      const page = await fetchSeedPositions(key ?? '', signal);
      const rows = page.rows.filter(isRealtimePosition);
      realtime.vessels.upsertPositions(rows);
      return { count: rows.length, truncated: page.truncated };
    },
    enabled: key !== null,
    staleTime: 10_000,
    refetchOnWindowFocus: false,
    // Panning keeps the drawn vessels: only the first load of the page reads as "loading".
    placeholderData: keepPreviousData,
  });
  const safety = useQuery({
    queryKey: ['map', 'seed', 'safety', key],
    queryFn: async ({ signal }) => {
      const page = await fetchSeedSafety(key ?? '', signal);
      const rows = page.rows.filter(isRealtimeSafetyState);
      realtime.vessels.upsertSafetyStates(rows);
      return { count: rows.length, truncated: page.truncated };
    },
    enabled: key !== null && canSafety,
    staleTime: 10_000,
    refetchOnWindowFocus: false,
    placeholderData: keepPreviousData,
  });
  useEffect(() => {
    setSeedPending(positions.isPending && positions.fetchStatus === 'fetching');
    return () => setSeedPending(false);
  }, [positions.isPending, positions.fetchStatus, setSeedPending]);
  const truncated = !!(positions.data?.truncated || (canSafety && safety.data?.truncated));
  useEffect(() => {
    setSeedTruncated(truncated);
    return () => setSeedTruncated(false);
  }, [truncated, setSeedTruncated]);
  useReportFailure('positions', positions.isError, positions.refetch);
  useReportFailure('safety', canSafety && safety.isError, safety.refetch);
}
