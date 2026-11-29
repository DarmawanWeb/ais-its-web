import type { AlertDto } from '@/shared/api/generated/notification/model';

/**
 * Resolution of an inbox alert (notification 0.2, `alert.resolved.v1`): who ended it and why.
 * A detector resolution has no user (`resolvedBy` null) and the id of the resolving event
 * (`resolutionEventId`); `resolvedAt` is then the end of the condition, not the time of a click.
 */
export interface AlertResolution {
  /**
   * `unknown` only for a copy patched from an `alert:updated` push (which carries no resolver)
   * until the detail is fetched again.
   */
  by: 'detector' | 'user' | 'unknown';
  at: string | null;
  userId: string | null;
  /** English reason of the detector (`resolutionReason`), null for a user's resolution. */
  reason: string | null;
  /** Localizable key of the reason (`resolutionMessageKey`) and its values. */
  messageKey: string | null;
  messageParams: Record<string, string | number | boolean>;
}

type ResolutionFields = Pick<
  AlertDto,
  | 'status'
  | 'resolvedAt'
  | 'resolvedBy'
  | 'resolutionReason'
  | 'resolutionMessageKey'
  | 'resolutionMessageParams'
  | 'resolutionEventId'
>;

/** The resolution of a resolved alert, `null` while it is open or acknowledged. */
export function alertResolution(alert: ResolutionFields): AlertResolution | null {
  if (alert.status !== 'resolved') return null;
  return {
    by:
      alert.resolutionEventId !== null
        ? 'detector'
        : alert.resolvedBy !== null
          ? 'user'
          : 'unknown',
    at: alert.resolvedAt,
    userId: alert.resolvedBy,
    reason: alert.resolutionReason,
    messageKey: alert.resolutionMessageKey,
    messageParams: flatParams(alert.resolutionMessageParams),
  };
}

function flatParams(value: unknown): Record<string, string | number | boolean> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  return Object.fromEntries(
    Object.entries(value).filter(([, item]) =>
      ['string', 'number', 'boolean'].includes(typeof item),
    ),
  );
}

/**
 * English reasons of the surveillance detectors (their `alert.resolved.v1` carries a `data.code`
 * but no `messageKey`, and notification exposes the reason only), by resolution code
 * (surveillance README "Resolution codes"). Unknown reasons are shown as sent.
 */
const SURVEILLANCE_REASON_CODES: Readonly<Record<string, string>> = {
  escalated: 'escalated',
  'AIS reports resumed': 'ais_resumed',
  'navigational status consistent again': 'navstatus_consistent',
  'left the zone': 'left_zone',
  'loitering pattern ended': 'loitering_ended',
  'analysis no longer positive': 'analysis_negative',
  'pair no longer observed together': 'pair_separated',
  'zone deleted': 'zone_deleted',
  'zone no longer alerts on entry': 'zone_no_longer_alerts',
  legacy_import: 'legacy_import',
};

/** Translation key (namespace `alerts`) of a resolution's reason, if the app knows it. */
export function resolutionReasonKey(
  resolution: Pick<AlertResolution, 'messageKey' | 'reason'>,
  exists: (key: string) => boolean,
): string | null {
  if (resolution.messageKey) {
    const key = `resolution.reasons.${resolution.messageKey}`;
    if (exists(key)) return key;
  }
  const code = resolution.reason ? SURVEILLANCE_REASON_CODES[resolution.reason] : undefined;
  if (code) {
    const key = `resolution.reasons.surveillance.${code}`;
    if (exists(key)) return key;
  }
  return null;
}

/** `t` of the `alerts` namespace (keys built at run time). */
export type Translate = (key: string, options?: Record<string, string>) => string;

/**
 * The reason of a resolution in the UI language: the producer's key when the app translates it
 * (values such as `risk` or `exclusion` translated too, numbers formatted), else the English
 * reason as the detector wrote it, else null (a user's resolution).
 */
export function resolutionReasonText(
  t: Translate,
  resolution: Pick<AlertResolution, 'messageKey' | 'reason' | 'messageParams'>,
  exists: (key: string) => boolean,
  formatNumber: (value: number, digits?: number) => string,
): { text: string; translated: boolean } | null {
  const key = resolutionReasonKey(resolution, exists);
  if (key) {
    const params: Record<string, string> = {};
    for (const [name, value] of Object.entries(resolution.messageParams)) {
      const vocabulary = `resolution.values.${name}.${String(value)}`;
      params[name] =
        typeof value === 'number' && !/mmsi/i.test(name)
          ? formatNumber(value, name.endsWith('Nm') ? 2 : name.endsWith('Min') ? 1 : 0)
          : typeof value === 'string' && exists(vocabulary)
            ? t(vocabulary)
            : String(value);
    }
    // TCPA is absent without relative motion ("n/a" in the English sentence).
    if (resolution.messageKey === 'safety.collision.resolved_risk' && !('tcpaMin' in params))
      params.tcpaMin = t('resolution.notAvailable');
    return { text: t(key, params), translated: true };
  }
  return resolution.reason ? { text: resolution.reason, translated: false } : null;
}
