import { keepPreviousData, useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo } from 'react';

import type { ReadingsControllerSeries200 } from '@/shared/api/generated/telemetry/model';
import {
  getReadingsControllerSeriesQueryKey,
  getReadingsControllerStatusQueryKey,
  getReadingsControllerSummaryQueryKey,
  getReadingsControllerVesselsQueryKey,
  readingsControllerSeries,
  useReadingsControllerVessels,
} from '@/shared/api/generated/telemetry/readings/readings';

import type { Bucket, TimeRange } from '../lib/range';

/** Vessels of the organization with their telemetry state (`GET /telemetry/vessels`). */
export function useTelemetryVessels() {
  return useReadingsControllerVessels(
    { pageSize: 100 },
    { query: { refetchInterval: 60_000, placeholderData: keepPreviousData } },
  );
}

export const SERIES_PAGE_LIMIT = 500;
/** At most 4 pages (2 000 points) are loaded for the chart and the table (the CSV has all). */
export const SERIES_MAX_PAGES = 4;

/** Oldest first, from pages read newest first (`order=desc`). */
export function chronological<T>(pages: readonly { data: readonly T[] }[] | undefined): T[] {
  return (pages ?? []).flatMap((page) => page.data).reverse();
}

/**
 * Readings of a vessel in a range (`GET /telemetry/vessels/:mmsi/readings`), returned oldest
 * first for the chart. The pages are read newest first (`order=desc`, 500 per page, up to
 * {@link SERIES_MAX_PAGES}): when a long range holds more points than that, what is shown is the
 * most recent part of the range (from `shownFrom`), the readings an operator needs.
 */
export function useSeries(mmsi: number | null, range: TimeRange, bucket: Bucket) {
  const params = { from: range.from, to: range.to, bucket, order: 'desc' as const };
  const query = useInfiniteQuery({
    queryKey: [...getReadingsControllerSeriesQueryKey(String(mmsi ?? 0), params), 'pages'],
    queryFn: ({ pageParam, signal }) =>
      readingsControllerSeries(
        String(mmsi ?? 0),
        { ...params, limit: SERIES_PAGE_LIMIT, ...(pageParam ? { cursor: pageParam } : {}) },
        undefined,
        signal,
      ),
    initialPageParam: null as string | null,
    getNextPageParam: (page: ReadingsControllerSeries200) => page.page.nextCursor,
    enabled: mmsi !== null,
    staleTime: 30_000,
    placeholderData: keepPreviousData,
  });
  const loaded = query.data?.pages.length ?? 0;
  const { hasNextPage, isFetchingNextPage, fetchNextPage, isError } = query;
  useEffect(() => {
    if (hasNextPage && !isFetchingNextPage && !isError && loaded < SERIES_MAX_PAGES) {
      void fetchNextPage();
    }
  }, [hasNextPage, isFetchingNextPage, isError, loaded, fetchNextPage]);
  const pages = query.data?.pages;
  const points = useMemo(() => chronological(pages), [pages]);
  const truncated = loaded >= SERIES_MAX_PAGES && Boolean(hasNextPage);
  return {
    query,
    points,
    truncated,
    /** Time of the oldest point shown when the range is cut (the newest points are kept). */
    shownFrom: truncated ? (points[0]?.time ?? null) : null,
    loadingMore: Boolean(hasNextPage) && loaded < SERIES_MAX_PAGES,
  };
}

/** Re-reads everything a new reading changes (series, summary, status, the vessels list). */
export function useInvalidateTelemetry() {
  const queryClient = useQueryClient();
  return useCallback(
    (mmsi: number) => {
      void queryClient.invalidateQueries({
        queryKey: getReadingsControllerSeriesQueryKey(String(mmsi)),
      });
      void queryClient.invalidateQueries({
        queryKey: getReadingsControllerSummaryQueryKey(String(mmsi)),
      });
      void queryClient.invalidateQueries({
        queryKey: getReadingsControllerStatusQueryKey(String(mmsi)),
      });
      void queryClient.invalidateQueries({ queryKey: getReadingsControllerVesselsQueryKey() });
    },
    [queryClient],
  );
}
