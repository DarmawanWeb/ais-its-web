import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useRef, useState } from 'react';

import {
  getAlertsControllerListQueryKey,
  getAlertsControllerSummaryQueryKey,
} from '@/shared/api/generated/notification/alerts/alerts';
import type {
  AlertPageDto,
  AlertsControllerListParams,
} from '@/shared/api/generated/notification/model';
import { useAlertStream } from '@/shared/realtime/hooks';
import { useAlertTextOf } from '@/shared/domain-ui/alert-text';

import { prependToPage, syncAlertPush } from '../lib/alert-cache';
import { type AlertFilters, matchesFilters } from '../lib/alert-filters';

const HIGHLIGHT_MS = 12_000;

/** Ids highlighted for a while (new alerts, alerts just resolved). */
function useHighlights() {
  const [ids, setIds] = useState<ReadonlySet<string>>(() => new Set());
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  useEffect(() => {
    const pending = timers.current;
    return () => {
      for (const timer of pending.values()) clearTimeout(timer);
      pending.clear();
    };
  }, []);
  const mark = useCallback((id: string) => {
    setIds((current) => new Set(current).add(id));
    const previous = timers.current.get(id);
    if (previous) clearTimeout(previous);
    timers.current.set(
      id,
      setTimeout(() => {
        timers.current.delete(id);
        setIds((current) => {
          const next = new Set(current);
          next.delete(id);
          return next;
        });
      }, HIGHLIGHT_MS),
    );
  }, []);
  return [ids, mark] as const;
}

/**
 * Realtime inbox (spec §9): `alert:raised` alerts of the current filters appear at the top of
 * the first page (highlighted as new); on later pages they are counted so the user can jump
 * back; `alert:updated` patches the row wherever it is cached — a resolution (by a user or by
 * the detector's `alert.resolved.v1`) stays in place, marked "just resolved", and its detail is
 * fetched again for the resolver and the reason. The open counts are refreshed.
 */
export function useLiveAlerts({
  filters,
  params,
  firstPage,
}: {
  filters: AlertFilters;
  /** Params of the current list query (including the cursor). */
  params: AlertsControllerListParams;
  firstPage: boolean;
}) {
  const queryClient = useQueryClient();
  const textOf = useAlertTextOf();
  const [freshIds, markFresh] = useHighlights();
  const [resolvedIds, markResolved] = useHighlights();
  const [missed, setMissed] = useState(0);
  const [announcement, setAnnouncement] = useState<{ id: string; title: string } | null>(null);
  /** Resolutions already highlighted (a later push of a resolved alert changes nothing). */
  const seenResolutions = useRef(new Set<string>());

  useAlertStream((alert, kind) => {
    void queryClient.invalidateQueries({ queryKey: getAlertsControllerSummaryQueryKey() });
    const { dto } = syncAlertPush(queryClient, alert, kind);
    // Independent of the cache (the top bar's handler may have patched it already).
    if (
      kind === 'updated' &&
      alert.status === 'resolved' &&
      !seenResolutions.current.has(alert.id)
    ) {
      seenResolutions.current.add(alert.id);
      markResolved(alert.id);
      setAnnouncement({ id: alert.id, title: textOf(alert).title });
    }
    if (kind === 'updated') return;
    if (!matchesFilters(alert, filters)) return;
    if (!firstPage) {
      setMissed((count) => count + 1);
      return;
    }
    queryClient.setQueryData<AlertPageDto>(getAlertsControllerListQueryKey(params), (page) =>
      prependToPage(page, dto, params.limit ?? 25),
    );
    markFresh(alert.id);
  });

  const clearMissed = useCallback(() => setMissed(0), []);
  return { freshIds, resolvedIds, announcement, missed, clearMissed };
}
