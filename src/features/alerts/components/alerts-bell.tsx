import {
  ALERT_STATUS_LABELS,
  alertTypeShortLabel,
  type AlertStatus,
} from '@darmawanweb/ais-its-contracts/domain';
import { useQueryClient } from '@tanstack/react-query';
import { Bell, BellRing, ChevronRight } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router';

import {
  getAlertsControllerListQueryKey,
  getAlertsControllerSummaryQueryKey,
  getAlertsControllerUnreadCountQueryKey,
  useAlertsControllerList,
  useAlertsControllerMarkRead,
  useAlertsControllerSummary,
  useAlertsControllerUnreadCount,
} from '@/shared/api/generated/notification/alerts/alerts';
import { usePermission } from '@/shared/auth/hooks';
import { formatRelativeTime } from '@/shared/lib/format';
import { cn } from '@/shared/lib/utils';
import { useAlertStream } from '@/shared/realtime/hooks';
import { Button } from '@/shared/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/shared/ui/popover';
import { Skeleton } from '@/shared/ui/skeleton';
import { toast } from '@/shared/ui/sonner';

import { useAppLanguage } from '@/shared/i18n';
import { useAlertTextOf } from '@/shared/domain-ui/alert-text';
import { syncAlertPush } from '../lib/alert-cache';
import { badgeCount } from '../lib/format';
import { readMarkPlan } from '../lib/read-mark';
import { AlertTypeLabel, SeverityDot } from './alert-badges';

// Open alerts only: the badge counts unread *open* alerts, and only what is shown may be marked.
const LATEST_PARAMS = { limit: 6, status: 'open' } as const;

/**
 * Top bar alert bell (shell slot `topbar.alerts`): the unread open alerts of the user
 * (`GET /alerts/unread-count`, the user's read mark in the active organization; the open count
 * of `GET /alerts/summary` when the service cannot tell), a popover with the latest open alerts
 * that marks them read (`POST /alerts/read` up to the newest change shown) only when they are all
 * the unread ones — the mark is a watermark, so otherwise it would also mark alerts never shown;
 * then the remaining count and an explicit "mark all as read" are offered — and the realtime
 * listener that raises a toast for new or escalated critical alerts on every page.
 * Kept light: two small queries, the list only while the popover is open.
 */
export function AlertsBell() {
  const { t, i18n } = useTranslation('alerts');
  const textOf = useAlertTextOf();
  const locale = useAppLanguage();
  const canRead = usePermission('alert:read');
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const severities = useRef(new Map<string, string>());
  /** Alerts whose critical raise was announced by a toast in this tab. */
  const toasted = useRef(new Set<string>());

  const summary = useAlertsControllerSummary({
    query: { enabled: canRead, staleTime: 30_000, refetchInterval: 60_000 },
  });
  const unread = useAlertsControllerUnreadCount({
    query: { enabled: canRead, staleTime: 30_000, refetchInterval: 60_000 },
  });
  const latest = useAlertsControllerList(LATEST_PARAMS, {
    query: { enabled: canRead && open, staleTime: 15_000 },
  });
  const { mutate: markRead } = useAlertsControllerMarkRead({
    mutation: {
      onSuccess: (count) =>
        queryClient.setQueryData(getAlertsControllerUnreadCountQueryKey(), count),
    },
  });

  // Server times throughout (`updatedAt`, `readUpTo`): a skewed local clock does not matter.
  const unreadCount = unread.data?.unread ?? 0;
  const plan = useMemo(
    () =>
      unread.isSuccess && latest.isSuccess
        ? readMarkPlan(latest.data.data, unread.data.unread, unread.data.readUpTo)
        : null,
    [unread.isSuccess, unread.data, latest.isSuccess, latest.data],
  );
  const markedUpTo = useRef<string | null>(null);
  const upTo = plan?.upTo ?? null;
  useEffect(() => {
    if (!open || upTo === null) return;
    if (markedUpTo.current !== null && markedUpTo.current >= upTo) return;
    markedUpTo.current = upTo;
    markRead({ data: { upTo } });
  }, [open, upTo, markRead]);
  // Fresh counts when the popover opens: the plan compares them with the list it shows.
  const refetchUnread = unread.refetch;
  useEffect(() => {
    if (open && canRead) void refetchUnread();
  }, [open, canRead, refetchUnread]);

  useAlertStream((alert, kind) => {
    void queryClient.invalidateQueries({ queryKey: getAlertsControllerSummaryQueryKey() });
    void queryClient.invalidateQueries({ queryKey: getAlertsControllerUnreadCountQueryKey() });
    void queryClient.invalidateQueries({
      queryKey: getAlertsControllerListQueryKey(LATEST_PARAMS),
      exact: true,
    });
    // The bell is mounted wherever the user may read alerts: it keeps every cached copy of the
    // alert (inbox, vessel panels, vessel alert tab, detail) in step with the push, so their
    // status badges show a resolution at once.
    syncAlertPush(queryClient, alert, kind);
    // (Not syncAlertPush's `resolved`: another stream handler may have patched the cache first.)
    if (kind === 'updated' && alert.status === 'resolved') {
      severities.current.delete(alert.id);
      if (toasted.current.delete(alert.id)) {
        toast.dismiss(`alert-${alert.id}`);
        toast.success(t('resolution.toast', { title: textOf(alert).title }), {
          id: `alert-resolved-${alert.id}`,
          duration: 8_000,
        });
      }
      return;
    }
    const before = severities.current.get(alert.id);
    severities.current.set(alert.id, alert.severity);
    if (severities.current.size > 500) {
      const oldest = severities.current.keys().next().value;
      if (oldest) severities.current.delete(oldest);
    }
    const escalated = kind === 'updated' && before !== undefined && before !== 'critical';
    if (alert.severity !== 'critical' || alert.status !== 'open') return;
    if (kind !== 'raised' && !escalated) return;
    toasted.current.add(alert.id);
    if (toasted.current.size > 200) {
      const oldest = toasted.current.values().next().value;
      if (oldest) toasted.current.delete(oldest);
    }
    const text = textOf(alert);
    toast.error(text.title, {
      id: `alert-${alert.id}`,
      description: `${alertTypeShortLabel(alert.type, locale)} · MMSI ${alert.mmsi} — ${text.message}`,
      duration: 12_000,
      action: {
        label: t('bell.view'),
        onClick: () => void navigate(`/alerts?alert=${encodeURIComponent(alert.id)}&status=all`),
      },
    });
  });

  const openCount = summary.data?.total ?? 0;
  const critical = summary.data?.bySeverity.critical ?? 0;
  const warning = summary.data?.bySeverity.warning ?? 0;
  // unread when the service has read marks (notification 0.2), else every open alert
  const badge = unread.isSuccess ? unread.data.unread : openCount;
  const label =
    badge === 0
      ? t('bell.label')
      : unread.isSuccess
        ? t('bell.labelUnread', { count: badge })
        : t('bell.labelCount', { count: badge });

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={label}
          data-testid="alerts-bell"
          className="relative"
        >
          {badge > 0 ? <BellRing /> : <Bell />}
          {badge > 0 && (
            <span
              aria-hidden
              data-testid="alerts-bell-count"
              className={cn(
                'absolute -top-0.5 -right-0.5 flex h-4 min-w-4 items-center justify-center rounded-full px-1 font-mono text-[10px] leading-none font-bold text-white ring-2 ring-background',
                critical > 0 ? 'bg-danger' : 'bg-warning text-warning-foreground',
              )}
            >
              {badgeCount(badge)}
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[min(22rem,calc(100vw-1.5rem))] p-0">
        <div className="flex items-center justify-between gap-2 border-b px-4 py-3">
          <div className="min-w-0">
            <p className="text-sm font-semibold">{t('bell.title')}</p>
            <p className="text-xs text-muted-foreground">
              {summary.isError
                ? t('bell.summaryUnavailable')
                : t('bell.openSummary', { count: openCount })}
            </p>
          </div>
          <div className="flex shrink-0 gap-1.5 text-[11px] font-medium">
            <span className="inline-flex items-center gap-1 rounded-md bg-danger/15 px-1.5 py-0.5 text-danger">
              <SeverityDot severity="critical" /> {critical}
              <span className="sr-only">{t('bell.critical')}</span>
            </span>
            <span className="inline-flex items-center gap-1 rounded-md bg-warning/15 px-1.5 py-0.5 text-warning">
              <SeverityDot severity="warning" /> {warning}
              <span className="sr-only">{t('bell.warning')}</span>
            </span>
          </div>
        </div>
        <div className="max-h-[min(24rem,60vh)] overflow-y-auto">
          {latest.isPending ? (
            <div className="space-y-2 p-3">
              {[0, 1, 2].map((index) => (
                <Skeleton key={index} className="h-12 w-full" />
              ))}
            </div>
          ) : latest.isError ? (
            <p className="px-4 py-6 text-center text-sm text-muted-foreground">
              {t('bell.listUnavailable')}
            </p>
          ) : latest.data.data.length === 0 ? (
            <div className="flex flex-col items-center gap-2 px-4 py-8 text-center">
              <span className="flex size-10 items-center justify-center rounded-full bg-muted text-muted-foreground">
                <BellRing className="size-4" aria-hidden />
              </span>
              <p className="text-sm font-medium">{t('bell.empty')}</p>
              <p className="text-xs text-muted-foreground">{t('bell.emptyHint')}</p>
            </div>
          ) : (
            <ul className="divide-y" aria-label={t('bell.latest')}>
              {latest.data.data.map((alert) => (
                <li key={alert.id}>
                  <Link
                    to={`/alerts?alert=${encodeURIComponent(alert.id)}&status=all`}
                    onClick={() => setOpen(false)}
                    className="group flex items-start gap-3 px-4 py-3 transition-colors hover:bg-accent focus-visible:bg-accent focus-visible:outline-none"
                  >
                    <SeverityDot severity={alert.severity} className="mt-1.5" />
                    <span className="min-w-0 flex-1">
                      <span className="line-clamp-1 text-sm font-medium">
                        {textOf(alert).title}
                      </span>
                      <span className="mt-0.5 flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
                        <AlertTypeLabel
                          type={alert.type}
                          domain={alert.domain}
                          className="min-w-0 flex-1"
                        />
                        <time
                          dateTime={alert.lastOccurredAt}
                          className="shrink-0 whitespace-nowrap"
                        >
                          {formatRelativeTime(alert.lastOccurredAt, i18n.language)}
                        </time>
                      </span>
                      {alert.status !== 'open' && (
                        <span className="mt-0.5 block text-[11px] text-muted-foreground">
                          {alert.status in ALERT_STATUS_LABELS
                            ? ALERT_STATUS_LABELS[alert.status as AlertStatus][locale]
                            : alert.status}
                        </span>
                      )}
                    </span>
                    <ChevronRight
                      className="mt-1 size-3.5 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100"
                      aria-hidden
                    />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
        {unreadCount > 0 && plan && plan.hidden > 0 && (
          <div
            className="flex items-center justify-between gap-2 border-t px-4 py-2 text-xs"
            data-testid="alerts-bell-hidden"
          >
            <span className="text-muted-foreground">
              {t('bell.moreUnread', { count: plan.hidden })}
            </span>
            <Button
              variant="link"
              size="xs"
              className="h-6 shrink-0 px-1"
              onClick={() => markRead({ data: {} })}
            >
              {t('bell.markAllRead')}
            </Button>
          </div>
        )}
        <div className="border-t p-2">
          <Button variant="ghost" size="sm" className="w-full" asChild>
            <Link to="/alerts" onClick={() => setOpen(false)}>
              {t('common:shell.alerts.viewAll')}
            </Link>
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
