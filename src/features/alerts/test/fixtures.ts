import type { RealtimeAlert } from '@darmawanweb/ais-its-contracts/realtime';

import type {
  AlertDto,
  AlertPageDto,
  AlertSummaryDto,
} from '@/shared/api/generated/notification/model';

/** Fixtures of the alerts feature tests, typed with the generated DTOs (contract changes fail). */
export const ALERT: AlertDto = {
  id: '0192f0c8-7d3a-7c2e-9a1b-0000000a1e01',
  type: 'ews',
  domain: 'safety',
  severity: 'critical',
  status: 'open',
  mmsi: 525005223,
  relatedMmsi: null,
  orgId: '0192f0c8-7d3a-7c2e-9a1b-000000000001',
  title: 'Bahaya EWS: KM Bahari Nusantara',
  message: '103 m dari pipa',
  lat: 1.152,
  lon: 103.902,
  zoneId: null,
  methodId: 'ews.pipeline_distance_status',
  dedupKey: 'ews:525005223',
  messageKey: null,
  messageParams: {},
  resolutionReason: null,
  resolutionMessageKey: null,
  resolutionMessageParams: {},
  resolutionEventId: null,
  data: { ewsStatus: 0, pipelineDistanceM: 102.6, methodId: 'ews.pipeline_distance_status' },
  source: 'safety',
  occurrences: 3,
  occurredAt: '2026-11-22T10:00:00.000Z',
  lastOccurredAt: '2026-11-22T10:10:00.000Z',
  acknowledgedBy: null,
  acknowledgedAt: null,
  resolvedBy: null,
  resolvedAt: null,
  updatedAt: '2026-11-22T10:10:00.000Z',
};

export const WARNING_ALERT: AlertDto = {
  ...ALERT,
  id: '0192f0c8-7d3a-7c2e-9a1b-0000000a1e02',
  type: 'collision',
  severity: 'warning',
  mmsi: 525019004,
  relatedMmsi: 563012345,
  title: 'Risiko tubrukan: TB Pelita 5 ↔ Lion City Spirit',
  message: 'CPA 0,06 nm dalam 11,5 menit',
  methodId: 'collision.cpa_tcpa',
  data: { risk: 'medium', cpaNm: 0.064, tcpaMin: 11.5 },
  occurrences: 1,
} satisfies AlertDto;

export const pageOf = (data: AlertDto[], nextCursor: string | null = null): AlertPageDto => ({
  data,
  page: { nextCursor, limit: 25 },
});

export const SUMMARY: AlertSummaryDto = {
  total: 2,
  bySeverity: { info: 0, warning: 1, critical: 1 },
  byDomain: { safety: 2, surveillance: 0 },
  byType: { ews: 1, collision: 1 },
};

/** `ALERT` once its detector resolved it (`alert.resolved.v1` consumed by notification 0.2). */
export const RESOLVED_BY_DETECTOR: AlertDto = {
  ...ALERT,
  status: 'resolved',
  resolvedAt: '2026-11-22T10:42:00.000Z',
  resolutionReason: 'safe: not at anchor within the warning distance',
  resolutionMessageKey: 'safety.ews.resolved_safe',
  resolutionMessageParams: {},
  resolutionEventId: '0192f0c8-7d3a-7c2e-9a1b-0000000a1e1f',
  updatedAt: '2026-11-22T10:45:00.000Z',
};

/** The `RealtimeAlert` the notification service pushes for an alert (spec §9). */
export function realtimeOf(alert: AlertDto): RealtimeAlert {
  return {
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
    occurredAt: alert.occurredAt,
    lastOccurredAt: alert.lastOccurredAt,
    occurrences: alert.occurrences,
    data: alert.data,
  };
}

/** A push of notification on contracts ≥ 0.4.2: text key and resolution included. */
export function realtimeWithResolutionOf(alert: AlertDto): RealtimeAlert {
  return {
    ...realtimeOf(alert),
    messageKey: alert.messageKey,
    messageParams: alert.messageParams,
    resolvedAt: alert.resolvedAt,
    resolvedBy: alert.resolvedBy,
    resolutionEventId: alert.resolutionEventId,
    resolutionReason: alert.resolutionReason,
    resolutionMessageKey: alert.resolutionMessageKey,
    resolutionMessageParams: alert.resolutionMessageParams,
  };
}
