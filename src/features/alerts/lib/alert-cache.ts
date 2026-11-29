import type { RealtimeAlert } from '@darmawanweb/ais-its-contracts/realtime';

import type { AlertEventKind } from '@/shared/realtime';
import type { QueryClient } from '@tanstack/react-query';

import {
  getAlertsControllerGetQueryKey,
  getAlertsControllerGetQueryOptions,
  getAlertsControllerListQueryKey,
} from '@/shared/api/generated/notification/alerts/alerts';
import type { AlertDto, AlertPageDto } from '@/shared/api/generated/notification/model';

/**
 * Pure helpers that keep the TanStack Query caches of the alert inbox in step with
 * acknowledgements (optimistic updates) and the realtime stream (spec §9: `alert:raised` /
 * `alert:updated` carry a `RealtimeAlert`, a subset of `AlertDto`).
 */

/** `AlertDto` of a realtime alert; fields the push does not carry come from `previous`. */
export function alertFromRealtime(alert: RealtimeAlert, previous?: AlertDto | null): AlertDto {
  const now = new Date().toISOString();
  // Since contracts 0.4.2 a push may carry the text key and the resolution (notification fills
  // them); `undefined` = a producer on 0.4.1, then the cached values (or placeholders) are kept.
  const carried = <K extends keyof RealtimeAlert & keyof AlertDto>(
    key: K,
    fallback: AlertDto[K],
  ): AlertDto[K] => (alert[key] === undefined ? fallback : (alert[key] as AlertDto[K]));
  return {
    orgId: previous?.orgId ?? null,
    dedupKey: previous?.dedupKey ?? '',
    source: previous?.source ?? alert.domain,
    acknowledgedBy: previous?.acknowledgedBy ?? null,
    acknowledgedAt:
      previous?.acknowledgedAt ?? (alert.status === 'acknowledged' ? alert.lastOccurredAt : null),
    // A resolution push of an older producer carries neither the resolver nor the end of the
    // condition: placeholders until the detail is fetched again (`syncAlertPush`).
    resolvedBy: carried('resolvedBy', previous?.resolvedBy ?? null),
    resolvedAt: carried(
      'resolvedAt',
      previous?.resolvedAt ?? (alert.status === 'resolved' ? now : null),
    ),
    updatedAt: now,
    messageKey: carried('messageKey', previous?.messageKey ?? null),
    messageParams: carried('messageParams', previous?.messageParams ?? {}),
    resolutionReason: carried('resolutionReason', previous?.resolutionReason ?? null),
    resolutionMessageKey: carried('resolutionMessageKey', previous?.resolutionMessageKey ?? null),
    resolutionMessageParams: carried(
      'resolutionMessageParams',
      previous?.resolutionMessageParams ?? {},
    ),
    resolutionEventId: carried('resolutionEventId', previous?.resolutionEventId ?? null),
    id: alert.id,
    type: alert.type,
    domain: alert.domain,
    severity: alert.severity,
    status: alert.status,
    mmsi: alert.mmsi,
    relatedMmsi: alert.relatedMmsi,
    title: alert.title,
    message: alert.message,
    lat: alert.lat,
    lon: alert.lon,
    zoneId: alert.zoneId,
    methodId: alert.methodId,
    data: alert.data,
    occurrences: alert.occurrences,
    occurredAt: alert.occurredAt,
    lastOccurredAt: alert.lastOccurredAt,
  };
}

/** The cached alert of that id (detail, then any list page), if any. */
export function findCachedAlert(queryClient: QueryClient, id: string): AlertDto | undefined {
  const detail = queryClient.getQueryData<AlertDto>(getAlertsControllerGetQueryKey(id));
  if (detail) return detail;
  for (const [, page] of queryClient.getQueriesData<AlertPageDto>({
    queryKey: getAlertsControllerListQueryKey(),
  })) {
    const found = page?.data?.find((alert) => alert.id === id);
    if (found) return found;
  }
  return undefined;
}

/** Merges `patch` into the alert of that id in every list page and in its detail. */
export function patchAlertCaches(
  queryClient: QueryClient,
  patch: Partial<AlertDto> & { id: string },
): void {
  queryClient.setQueriesData<AlertPageDto>(
    { queryKey: getAlertsControllerListQueryKey() },
    (page) =>
      page?.data?.some((alert) => alert.id === patch.id)
        ? {
            ...page,
            data: page.data.map((alert) =>
              alert.id === patch.id ? { ...alert, ...patch } : alert,
            ),
          }
        : page,
  );
  queryClient.setQueryData<AlertDto>(getAlertsControllerGetQueryKey(patch.id), (current) =>
    current ? { ...current, ...patch } : current,
  );
}

/** Whether a push moved the alert to resolved (it was cached unresolved, or not cached). */
export function resolvedByPush(alert: RealtimeAlert, previous?: AlertDto): boolean {
  return alert.status === 'resolved' && previous?.status !== 'resolved';
}

/** Whether a resolved push carries its resolution (notification on contracts ≥ 0.4.2). */
export function carriesResolution(alert: RealtimeAlert): boolean {
  return alert.resolvedAt !== undefined && alert.resolutionEventId !== undefined;
}

/**
 * Keeps every cached copy of a pushed alert in step (list pages and detail, spec §9). When the
 * push resolved it and does not carry the resolution (a producer on contracts 0.4.1: who resolved
 * it, when the condition ended and why — `resolvedBy`, `resolvedAt`, `resolutionReason`, …), the
 * detail is fetched once and every copy patched with it; a push that carries them needs no fetch.
 */
export function syncAlertPush(
  queryClient: QueryClient,
  alert: RealtimeAlert,
  kind: AlertEventKind,
): { previous: AlertDto | undefined; dto: AlertDto; resolved: boolean } {
  const previous = findCachedAlert(queryClient, alert.id);
  const dto = alertFromRealtime(alert, previous);
  if (kind === 'updated' || previous) patchAlertCaches(queryClient, dto);
  const resolved = kind === 'updated' && resolvedByPush(alert, previous);
  if (resolved && !carriesResolution(alert)) {
    // staleTime 0: the cached copy was just patched (it looks fresh) but lacks the resolution.
    queryClient
      .fetchQuery({ ...getAlertsControllerGetQueryOptions(alert.id), staleTime: 0 })
      .then((fresh) => patchAlertCaches(queryClient, fresh))
      .catch(() => undefined); // the placeholder stays until the next refetch
  }
  return { previous, dto, resolved };
}

/** Puts `alert` first in a cached page (replacing an older copy), keeping the page size. */
export function prependToPage(page: AlertPageDto | undefined, alert: AlertDto, limit: number) {
  if (!page) return page;
  const rest = page.data.filter((item) => item.id !== alert.id);
  return { ...page, data: [alert, ...rest].slice(0, limit) };
}

/** Snapshot of every alert cache, for the rollback of an optimistic update. */
export interface AlertCacheSnapshot {
  lists: [readonly unknown[], AlertPageDto | undefined][];
  detail: [readonly unknown[], AlertDto | undefined];
}

export function snapshotAlertCaches(queryClient: QueryClient, id: string): AlertCacheSnapshot {
  const detailKey = getAlertsControllerGetQueryKey(id);
  return {
    lists: queryClient.getQueriesData<AlertPageDto>({
      queryKey: getAlertsControllerListQueryKey(),
    }),
    detail: [detailKey, queryClient.getQueryData<AlertDto>(detailKey)],
  };
}

export function restoreAlertCaches(queryClient: QueryClient, snapshot: AlertCacheSnapshot): void {
  for (const [key, data] of snapshot.lists) queryClient.setQueryData(key, data);
  const [detailKey, detail] = snapshot.detail;
  if (detail) queryClient.setQueryData(detailKey, detail);
}
