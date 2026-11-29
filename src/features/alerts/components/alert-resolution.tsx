import { Bot, CheckCheck, UserCheck } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import type { AlertDto } from '@/shared/api/generated/notification/model';
import { useSession } from '@/shared/auth/hooks';
import { formatDateTime, formatRelativeTime } from '@/shared/lib/format';
import { cn } from '@/shared/lib/utils';
import { Alert, AlertDescription, AlertTitle } from '@/shared/ui/alert';
import { Badge } from '@/shared/ui/badge';

import { shortId } from '../lib/format';
import { useResolutionReason } from '../hooks/use-resolution-reason';
import { alertResolution } from '../lib/resolution';

/**
 * Inbox chip of an alert its detector resolved (`alert.resolved.v1`), with the reason as its
 * accessible name and tooltip; nothing for open, acknowledged or user-resolved alerts.
 */
export function ResolutionChip({ alert, className }: { alert: AlertDto; className?: string }) {
  const { t } = useTranslation('alerts');
  const resolution = alertResolution(alert);
  const reason = useResolutionReason(resolution);
  if (resolution?.by !== 'detector') return null;
  const label = reason
    ? t('resolution.autoHint', { reason: reason.text })
    : t('resolution.autoHintNoReason');
  return (
    <Badge
      variant="muted"
      className={cn('gap-1', className)}
      title={label}
      aria-label={label}
      data-testid="alert-resolved-by-detector"
    >
      <Bot aria-hidden />
      {t('resolution.auto')}
    </Badge>
  );
}

/**
 * Resolution block of the alert detail: who ended the alert (its detector or a user), when
 * (for a detector the end of the condition) and why, in the UI language when the app knows the
 * producer's text, else in the detector's English words.
 */
export function AlertResolutionSummary({ alert }: { alert: AlertDto }) {
  const { t, i18n } = useTranslation('alerts');
  const { userId } = useSession();
  const resolution = alertResolution(alert);
  const reason = useResolutionReason(resolution);
  if (!resolution) return null;
  const detector = resolution.by === 'detector';
  const who =
    resolution.userId === null
      ? null
      : resolution.userId === userId
        ? t('detail.you')
        : shortId(resolution.userId);
  const Icon = detector ? Bot : resolution.by === 'user' ? UserCheck : CheckCheck;
  return (
    <Alert
      variant="success"
      data-testid="alert-resolution"
      data-resolved-by={resolution.by}
      aria-busy={resolution.by === 'unknown' || undefined}
    >
      <Icon aria-hidden />
      <AlertTitle className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span>
          {detector
            ? t('resolution.byDetector')
            : resolution.by === 'user'
              ? t('resolution.byUser', { who })
              : t('resolution.resolvedAt')}
        </span>
        {resolution.at && resolution.by !== 'unknown' && (
          <time
            dateTime={resolution.at}
            title={formatDateTime(resolution.at, i18n.language, 'dd MMM yyyy HH:mm:ss')}
            className="text-xs font-normal text-muted-foreground"
          >
            {detector ? t('resolution.conditionEnded') : t('resolution.resolvedAt')}{' '}
            {formatRelativeTime(resolution.at, i18n.language)}
          </time>
        )}
      </AlertTitle>
      {detector && (
        <AlertDescription>
          {reason ? (
            <p>
              <span className="text-muted-foreground">{t('resolution.reason')}: </span>
              {reason.translated ? (
                <span data-testid="alert-resolution-reason">{reason.text}</span>
              ) : (
                <span
                  lang="en"
                  title={t('resolution.originalText')}
                  data-testid="alert-resolution-reason"
                >
                  {reason.text}
                </span>
              )}
            </p>
          ) : (
            <p className="text-muted-foreground">{t('resolution.noReason')}</p>
          )}
        </AlertDescription>
      )}
    </Alert>
  );
}
