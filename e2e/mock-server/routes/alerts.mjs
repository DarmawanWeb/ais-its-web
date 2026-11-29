// Notification service (spec §13.9, services/notification/README.md): the alert inbox of the
// alerts feature — `GET /alerts` (cursor pages, filters), `GET /alerts/summary` (open counts,
// replacing the base default with counts derived from these alerts), `GET /alerts/:id`,
// `POST /alerts/:id/ack|resolve` (pushing `alert:updated`), the delivery log of an alert, and the
// consumer of `alert.resolved.v1` (`events`, fed by `publishMockEvent`): a detector resolution
// resolves the unresolved alert of its dedupKey and pushes `alert:updated`, like notification 0.2.
// The initial open alerts match the base summary (1 critical, 2 warning) the smoke test reads.
import { cursorPageOf, MockHttpError, nowIso } from '../lib.mjs';

const MINUTE = 60_000;

const ago = (minutes) => new Date(Date.now() - minutes * MINUTE).toISOString();
/** Grammar of a message key (notification `MESSAGE_KEY_PATTERN`); used while seeding. */
const MESSAGE_KEY = /^[a-z0-9_]+(\.[a-z0-9_]+)+$/;

/** [id suffix, type, domain, severity, status, mmsi, relatedMmsi, title, message, lat, lon, minutes ago, occurrences, data]. */
const SEED = [
  [
    'a1e01',
    'ews',
    'safety',
    'critical',
    'open',
    525005223,
    null,
    'Bahaya EWS: KM Bahari Nusantara',
    'KM Bahari Nusantara diprediksi berlabuh jangkar 103 m dari Pipa Gas Batam (bahaya di bawah 500 m).',
    1.152,
    103.902,
    6,
    3,
    {
      methodId: 'ews.pipeline_distance_status',
      ewsStatus: 0,
      pipelineDistanceM: 102.6,
      zoneId: '0192f0c8-7d3a-7c2e-9a1d-000000000001',
      thresholds: { dangerM: 500, warningM: 1750 },
    },
  ],
  [
    'a1e02',
    'collision',
    'safety',
    'warning',
    'open',
    525019004,
    563012345,
    'Risiko tubrukan: TB Pelita 5 ↔ Lion City Spirit',
    'CPA 0,06 nm dalam 11,5 menit (pita sedang).',
    1.131,
    103.87,
    14,
    2,
    {
      methodId: 'collision.cpa_tcpa',
      risk: 'medium',
      cpaNm: 0.064,
      tcpaMin: 11.5,
      rangeNm: 8.4,
      encounterId: '0192f0c8-7d3a-7c2e-9a1e-00000000e002',
      thresholds: {
        high: { cpaNm: 0.25, tcpaMin: 6 },
        medium: { cpaNm: 0.5, tcpaMin: 12 },
        low: { cpaNm: 1, tcpaMin: 20 },
        hysteresis: 0.2,
      },
    },
  ],
  [
    'a1e03',
    'dark',
    'surveillance',
    'warning',
    'open',
    538007788,
    null,
    // As surveillance raises it (README "Localizable texts"): English text plus the key the web
    // translates (Indonesian UI: "AIS terputus: Ocean Bulk Star").
    'AIS gap of 538007788',
    'Vessel 538007788 stopped reporting at 2026-11-20T03:12:00.000Z while under way at 10.9 kn (silent for 42 min)',
    1.07,
    103.71,
    48,
    1,
    {
      methodId: 'dark.ais_gap',
      gapMinutes: 42,
      sogKn: 10.9,
      messageKey: 'surveillance.dark.ais_gap',
      messageParams: {
        mmsi: 538007788,
        vesselName: 'Ocean Bulk Star',
        lastSeenAt: ago(90),
        lastSogKn: 10.9,
        gapMin: 42,
      },
    },
  ],
  [
    'a1e04',
    'ews',
    'safety',
    'warning',
    'acknowledged',
    525019003,
    null,
    'Peringatan EWS: KM Kepri Indah',
    'KM Kepri Indah diprediksi berlabuh jangkar 610 m dari Pipa Gas Batam (peringatan di bawah 1.750 m).',
    1.095,
    103.96,
    95,
    4,
    {
      methodId: 'ews.pipeline_distance_status',
      ewsStatus: 1,
      pipelineDistanceM: 610.4,
      thresholds: { dangerM: 500, warningM: 1750 },
    },
  ],
  [
    'a1e05',
    'transhipment',
    'surveillance',
    'critical',
    'acknowledged',
    563045678,
    525019007,
    'Dugaan transhipment ilegal',
    'Pacific Reefer dan MT Gas Riau berdampingan 38 menit di area transhipment Batam (akurasi 87 %).',
    1.226,
    103.962,
    180,
    1,
    { methodId: 'transhipment.accuracy', accuracy: 0.87 },
  ],
  [
    'a1e06',
    'anomaly',
    'surveillance',
    'info',
    'resolved',
    525019006,
    null,
    'Anomali status navigasi: KM Rempang',
    'Melaporkan berlabuh jangkar sambil bergerak 16,4 kn selama 3 posisi.',
    1.02,
    103.93,
    260,
    3,
    { methodId: 'anomaly.navstatus_mismatch' },
  ],
  [
    'a1e07',
    'collision',
    'safety',
    'critical',
    'resolved',
    525019002,
    538007788,
    'Risiko tubrukan tinggi: MT Selat Jaya ↔ Ocean Bulk Star',
    'CPA 0,14 nm dalam 2,4 menit (pita tinggi).',
    1.138,
    103.82,
    180,
    5,
    {
      methodId: 'collision.cpa_tcpa',
      risk: 'high',
      cpaNm: 0.14,
      tcpaMin: 2.4,
      rangeNm: 0.9,
      encounterId: '0192f0c8-7d3a-7c2e-9a1e-00000000e003',
    },
  ],
  [
    'a1e11',
    'collision',
    'safety',
    'critical',
    'acknowledged',
    525019001,
    525019005,
    'Risiko tubrukan tinggi: MV Batam Express ↔ LNG Natuna',
    'CPA 0,06 nm dalam 5,8 menit (pita tinggi).',
    1.205,
    103.83,
    3,
    4,
    {
      methodId: 'collision.cpa_tcpa',
      risk: 'high',
      cpaNm: 0.06,
      tcpaMin: 5.8,
      rangeNm: 3.2,
      encounterId: '0192f0c8-7d3a-7c2e-9a1e-00000000e001',
    },
  ],
  [
    'a1e08',
    'geofence',
    'surveillance',
    'warning',
    'resolved',
    636019900,
    null,
    'Masuk zona terlarang',
    'Car Carrier Aurora memasuki zona terbatas Pulau Nipa.',
    1.164,
    104.05,
    720,
    1,
    { methodId: 'geo.geofence_enter' },
  ],
  [
    'a1e09',
    'fishing',
    'surveillance',
    'info',
    'resolved',
    525019009,
    null,
    'Pola penangkapan ikan',
    'Pola loitering 35 menit di daerah penangkapan ikan Natuna.',
    1.06,
    103.82,
    1500,
    1,
    { methodId: 'fishing.loitering' },
  ],
  [
    'a1e10',
    'ews',
    'safety',
    'warning',
    'resolved',
    525019004,
    null,
    'Peringatan EWS: TB Pelita 5',
    'TB Pelita 5 diprediksi berlabuh jangkar 1.240 m dari Pipa Gas Batam.',
    1.131,
    103.87,
    2900,
    2,
    { methodId: 'ews.pipeline_distance_status', ewsStatus: 1, pipelineDistanceM: 1240 },
  ],
];

const USER_ID = '0192f0c8-7d3a-7c2e-9a1b-1f2e3d4c5b6b';

/**
 * Seeded alerts their detector resolved (`alert.resolved.v1`): English reason, the producer's
 * localizable key (safety; surveillance resolutions carry none) and the end of the condition in
 * minutes after the last occurrence.
 */
const DETECTOR_RESOLUTIONS = {
  a1e07: {
    reason: 'risk low (CPA 1.02 nm, TCPA 11.8 min)',
    messageKey: 'safety.collision.resolved_risk',
    messageParams: { risk: 'low', cpaM: 1889, cpaNm: 1.02, tcpaMin: 11.8 },
    afterMin: 4,
  },
  a1e08: { reason: 'left the zone', messageKey: null, messageParams: null, afterMin: 25 },
  a1e09: { reason: 'loitering pattern ended', messageKey: null, messageParams: null, afterMin: 40 },
  a1e10: {
    reason: 'safe: not at anchor within the warning distance',
    messageKey: 'safety.ews.resolved_safe',
    messageParams: {},
    afterMin: 18,
  },
};

function build() {
  return SEED.map(
    ([
      suffix,
      type,
      domain,
      severity,
      status,
      mmsi,
      relatedMmsi,
      title,
      message,
      lat,
      lon,
      minutesAgo,
      occurrences,
      data,
    ]) => {
      const occurredAt = ago(minutesAgo + occurrences * 3);
      const lastOccurredAt = ago(minutesAgo);
      const detector = status === 'resolved' ? DETECTOR_RESOLUTIONS[suffix] : undefined;
      return {
        id: `0192f0c8-7d3a-7c2e-9a1b-0000000${suffix}`,
        type,
        domain,
        severity,
        status,
        mmsi,
        relatedMmsi,
        orgId: '0192f0c8-7d3a-7c2e-9a1b-000000000001',
        title,
        message,
        lat,
        lon,
        zoneId: data.zoneId ?? null,
        methodId: data.methodId,
        dedupKey: relatedMmsi
          ? `${type}:${Math.min(mmsi, relatedMmsi)}:${Math.max(mmsi, relatedMmsi)}`
          : `${type}:${mmsi}`,
        data,
        source: domain,
        occurrences,
        occurredAt,
        lastOccurredAt,
        acknowledgedBy: status === 'open' || detector ? null : USER_ID,
        acknowledgedAt: status === 'open' || detector ? null : ago(minutesAgo - 2),
        resolvedBy: status === 'resolved' && !detector ? USER_ID : null,
        resolvedAt:
          status === 'resolved' ? ago(minutesAgo - (detector ? detector.afterMin : 5)) : null,
        // notification 0.2: localizable texts (`data.messageKey`, a1e03 only) and the
        // detector's resolution (`alert.resolved.v1`).
        messageKey: localizable(data).key,
        messageParams: localizable(data).params,
        resolutionReason: detector?.reason ?? null,
        resolutionMessageKey: detector?.messageKey ?? null,
        resolutionMessageParams: detector?.messageKey ? detector.messageParams : null,
        resolutionEventId: detector ? `0192f0c8-7d3a-7c2e-9a1b-00000000${suffix}f` : null,
        updatedAt: lastOccurredAt,
      };
    },
  );
}

let alerts = build();

/** Read marks of `GET /alerts/unread-count` (notification 0.2): per user and active organization. */
let readMarks = new Map();

const markKey = (claims) => `${claims?.sub ?? ''}:${claims?.org ?? ''}`;

/** Open alerts stored or changed after the user's read mark (all open alerts before the first). */
function unreadOf(claims) {
  const readUpTo = readMarks.get(markKey(claims)) ?? null;
  const unread = alerts.filter(
    (a) => a.status === 'open' && (!readUpTo || Date.parse(a.updatedAt) > Date.parse(readUpTo)),
  ).length;
  return { unread, readUpTo };
}

export function reset() {
  alerts = build();
  readMarks = new Map();
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function findAlert(id) {
  if (!UUID.test(id)) {
    throw new MockHttpError(400, 'VALIDATION_FAILED', 'Validation failed', {
      errors: [{ field: 'id', message: 'must be a UUID' }],
    });
  }
  const alert = alerts.find((a) => a.id === id);
  if (!alert) {
    throw new MockHttpError(404, 'ALERT_NOT_FOUND', 'Alert not found', {
      detail: `No alert ${id}`,
    });
  }
  return alert;
}

/** Fields of an `AlertDto` that the realtime push (`RealtimeAlert`, spec §9) does not carry. */
const NOT_PUSHED = ['orgId', 'dedupKey', 'source', 'acknowledgedBy', 'acknowledgedAt', 'updatedAt'];
// Since contracts 0.4.2 `RealtimeAlert` also carries messageKey / messageParams, resolvedAt,
// resolvedBy and the resolution* members (notification fills them), so they are pushed.

/** `messageKey` / `messageParams` of event data as notification exposes them (else nulls). */
function localizable(data) {
  const key = data?.messageKey;
  const params = data?.messageParams ?? {};
  const flat =
    params !== null &&
    typeof params === 'object' &&
    !Array.isArray(params) &&
    Object.values(params).every((value) => ['string', 'number', 'boolean'].includes(typeof value));
  return typeof key === 'string' && key.length <= 128 && MESSAGE_KEY.test(key) && flat
    ? { key, params }
    : { key: null, params: null };
}

/**
 * `alert.resolved.v1` as notification consumes it (README "Resolutions"): resolves the
 * unresolved alert of the dedupKey by the system — unless it merged an occurrence later than
 * `resolvedAt` — and pushes `alert:updated`; idempotent by event id.
 */
function consumeResolution(event, realtime) {
  if (alerts.some((a) => a.resolutionEventId === event.id)) return { outcome: 'duplicate' };
  const alert = alerts.find((a) => a.dedupKey === event.dedupKey && a.status !== 'resolved');
  if (!alert) return { outcome: 'not_found' };
  if (Date.parse(alert.lastOccurredAt) > Date.parse(event.resolvedAt)) {
    return { outcome: 'later_occurrence', alertId: alert.id };
  }
  const text = localizable(event.data);
  Object.assign(alert, {
    status: 'resolved',
    resolvedBy: null,
    resolvedAt: event.resolvedAt,
    resolutionReason: event.reason,
    resolutionMessageKey: text.key,
    resolutionMessageParams: text.params,
    resolutionEventId: event.id,
    updatedAt: nowIso(),
  });
  realtime.alert(realtimeOf(alert), { kind: 'updated' });
  return { outcome: 'resolved', alertId: alert.id };
}

/** @type {Record<string, import('../lib.mjs').MockEventHandler>} */
export const events = {
  'alert.resolved.v1': (event, { realtime }) => consumeResolution(event, realtime),
};

/** `RealtimeAlert` of an alert (spec §9). */
function realtimeOf(alert) {
  return Object.fromEntries(Object.entries(alert).filter(([key]) => !NOT_PUSHED.includes(key)));
}

const DELIVERIES = [
  ['d01', 'a1e01', 'telegram', '-1001234567890', 'sent', 1, null],
  ['d02', 'a1e01', 'email', 'ops@pelni.test', 'queued', 1, null],
  [
    'd03',
    'a1e02',
    'webhook',
    'https://ops.pelni.test/hooks/ais',
    'failed',
    5,
    'HTTP 503 from the receiver',
  ],
];

/** @type {import('../lib.mjs').MockRoute[]} */
export const routes = [
  {
    method: 'GET',
    path: '/api/v2/alerts',
    permission: 'alert:read',
    handler: ({ url, send }) => {
      const q = url.searchParams;
      const mmsi = q.get('mmsi') ? Number(q.get('mmsi')) : null;
      const from = q.get('from') ? Date.parse(q.get('from')) : null;
      const to = q.get('to') ? Date.parse(q.get('to')) : null;
      for (const [key, value] of [
        ['from', from],
        ['to', to],
      ]) {
        if (value !== null && Number.isNaN(value)) {
          throw new MockHttpError(400, 'VALIDATION_FAILED', 'Validation failed', {
            errors: [{ field: key, message: 'must be an ISO-8601 date-time' }],
          });
        }
      }
      const items = alerts
        .filter(
          (a) =>
            (!q.get('status') || a.status === q.get('status')) &&
            (!q.get('type') || a.type === q.get('type')) &&
            (!q.get('domain') || a.domain === q.get('domain')) &&
            (!q.get('severity') || a.severity === q.get('severity')) &&
            (mmsi === null || a.mmsi === mmsi || a.relatedMmsi === mmsi) &&
            (from === null || Date.parse(a.occurredAt) >= from) &&
            (to === null || Date.parse(a.occurredAt) <= to),
        )
        .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt));
      const params = new URL(url);
      for (const key of ['status', 'type', 'domain', 'severity', 'mmsi', 'from', 'to'])
        params.searchParams.delete(key);
      send(200, cursorPageOf(items, params));
    },
  },
  {
    method: 'GET',
    path: '/api/v2/alerts/:id/occurrences',
    permission: 'alert:read',
    handler: ({ params, url, send }) => {
      const alert = findAlert(params.id);
      const count = Math.max(1, alert.occurrences ?? 1);
      const first = Date.parse(alert.occurredAt);
      const last = Date.parse(alert.lastOccurredAt ?? alert.occurredAt);
      const step = count > 1 ? (last - first) / (count - 1) : 0;
      // Newest first: the repeats (merged) and the raise that opened the alert.
      const items = Array.from({ length: count }, (_, index) => {
        const at = new Date(last - index * step).toISOString();
        const raised = index === count - 1;
        return {
          eventId: raised ? alert.id : `${alert.id.slice(0, 24)}${String(index).padStart(12, '0')}`,
          occurredAt: at,
          outcome: raised ? 'raised' : 'merged',
          severity: alert.severity,
          title: alert.title,
          message: alert.message,
          messageKey: null,
          messageParams: null,
          lat: alert.lat ?? null,
          lon: alert.lon ?? null,
          relatedMmsi: alert.relatedMmsi ?? null,
          zoneId: alert.zoneId ?? null,
          methodId: alert.methodId,
          data: alert.data ?? {},
          receivedAt: at,
        };
      });
      send(200, cursorPageOf(items, url));
    },
  },
  {
    method: 'GET',
    path: '/api/v2/alerts/export.csv',
    permission: 'alert:read',
    handler: ({ req, url, send }) => {
      const q = url.searchParams;
      const mmsi = q.get('mmsi') ? Number(q.get('mmsi')) : null;
      const from = q.get('from') ? Date.parse(q.get('from')) : null;
      const to = q.get('to') ? Date.parse(q.get('to')) : null;
      const items = alerts
        .filter(
          (a) =>
            (!q.get('status') || a.status === q.get('status')) &&
            (!q.get('type') || a.type === q.get('type')) &&
            (!q.get('domain') || a.domain === q.get('domain')) &&
            (!q.get('severity') || a.severity === q.get('severity')) &&
            (mmsi === null || a.mmsi === mmsi || a.relatedMmsi === mmsi) &&
            (from === null || Date.parse(a.occurredAt) >= from) &&
            (to === null || Date.parse(a.occurredAt) <= to),
        )
        .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt));
      const english = /^en\b/i.test(req.headers['accept-language'] ?? '');
      const columns = [
        ['id', 'ID', 'ID'],
        ['occurredAt', 'Pertama terjadi', 'First occurred'],
        ['lastOccurredAt', 'Terakhir terjadi', 'Last occurred'],
        ['type', 'Tipe', 'Type'],
        ['domain', 'Domain', 'Domain'],
        ['severity', 'Tingkat', 'Severity'],
        ['status', 'Status', 'Status'],
        ['mmsi', 'MMSI', 'MMSI'],
        ['relatedMmsi', 'MMSI terkait', 'Related MMSI'],
        ['title', 'Judul', 'Title'],
        ['message', 'Pesan', 'Message'],
      ];
      const cell = (value) => {
        const text = value === null || value === undefined ? '' : String(value);
        const safe = /^[=+\-@]/.test(text) ? `'${text}` : text;
        return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
      };
      const lines = [
        columns.map(([, id, en]) => (english ? en : id)).join(','),
        ...items.map((a) => columns.map(([key]) => cell(a[key])).join(',')),
      ];
      const stamp = new Date().toISOString().replace(/[-:]/g, '').slice(0, 13).replace('T', '-');
      send(200, `${lines.join('\r\n')}\r\n`, {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="alerts-${stamp}.csv"`,
        'Content-Language': english ? 'en' : 'id',
        'X-Truncated': 'false',
        'Access-Control-Expose-Headers': 'Content-Disposition, Content-Language, X-Truncated',
      });
    },
  },
  {
    method: 'GET',
    path: '/api/v2/alerts/stats/series',
    permission: 'alert:read',
    handler: ({ url, send }) => send(200, alertSeries(alerts, url)),
  },
  {
    method: 'GET',
    path: '/api/v2/alerts/unread-count',
    permission: 'alert:read',
    handler: ({ claims, send }) => send(200, unreadOf(claims)),
  },
  {
    method: 'POST',
    path: '/api/v2/alerts/read',
    permission: 'alert:read',
    handler: async ({ claims, body, send }) => {
      const input = await body();
      const now = Date.now();
      let upTo = now;
      if (input?.upTo !== undefined) {
        const at = typeof input.upTo === 'string' ? Date.parse(input.upTo) : Number.NaN;
        if (Number.isNaN(at)) {
          throw new MockHttpError(400, 'VALIDATION_FAILED', 'Validation failed', {
            errors: [{ field: 'upTo', message: 'must be an ISO 8601 date-time' }],
          });
        }
        upTo = Math.min(at, now); // default and maximum: now
      }
      const previous = readMarks.get(markKey(claims));
      // the mark never moves backwards
      if (!previous || Date.parse(previous) < upTo)
        readMarks.set(markKey(claims), new Date(upTo).toISOString());
      send(200, unreadOf(claims));
    },
  },
  {
    method: 'GET',
    path: '/api/v2/alerts/summary',
    permission: 'alert:read',
    handler: ({ send }) => {
      const open = alerts.filter((a) => a.status === 'open');
      const count = (key, value) => open.filter((a) => a[key] === value).length;
      const byType = Object.fromEntries(
        ['ews', 'collision', 'transhipment', 'anomaly', 'dark', 'geofence', 'fishing'].map((t) => [
          t,
          count('type', t),
        ]),
      );
      send(200, {
        total: open.length,
        bySeverity: {
          info: count('severity', 'info'),
          warning: count('severity', 'warning'),
          critical: count('severity', 'critical'),
        },
        byDomain: {
          safety: count('domain', 'safety'),
          surveillance: count('domain', 'surveillance'),
        },
        byType,
      });
    },
  },
  {
    method: 'GET',
    path: '/api/v2/alerts/:id',
    permission: 'alert:read',
    handler: ({ params, send }) => send(200, findAlert(params.id)),
  },
  {
    method: 'POST',
    path: '/api/v2/alerts/:id/ack',
    permission: 'alert:ack',
    handler: ({ params, claims, send, realtime }) => {
      const alert = findAlert(params.id);
      if (alert.status === 'resolved') {
        throw new MockHttpError(409, 'ALERT_ALREADY_RESOLVED', 'Alert already resolved', {
          detail: `Alert ${alert.id} is resolved`,
        });
      }
      if (alert.status === 'open') {
        Object.assign(alert, {
          status: 'acknowledged',
          acknowledgedBy: claims?.sub ?? null,
          acknowledgedAt: nowIso(),
          updatedAt: nowIso(),
        });
        realtime.alert(realtimeOf(alert), { kind: 'updated' });
      }
      send(200, alert);
    },
  },
  {
    method: 'POST',
    path: '/api/v2/alerts/:id/resolve',
    permission: 'alert:ack',
    handler: ({ params, claims, send, realtime }) => {
      const alert = findAlert(params.id);
      if (alert.status !== 'resolved') {
        Object.assign(alert, {
          status: 'resolved',
          resolvedBy: claims?.sub ?? null,
          resolvedAt: nowIso(),
          resolutionReason: null,
          resolutionMessageKey: null,
          resolutionMessageParams: null,
          resolutionEventId: null,
          updatedAt: nowIso(),
        });
        realtime.alert(realtimeOf(alert), { kind: 'updated' });
      }
      send(200, alert);
    },
  },
  {
    // RegExp: a fallback the alert-rules feature may replace with its own delivery log.
    method: 'GET',
    path: /^\/api\/v2\/notifications\/deliveries$/,
    permission: 'alert_rule:write',
    handler: ({ url, send }) => {
      const alertId = url.searchParams.get('alertId');
      const items = DELIVERIES.filter(([, alert]) => !alertId || alertId.endsWith(alert)).map(
        ([suffix, alert, channel, target, status, attempts, error]) => {
          const parent = alerts.find((a) => a.id.endsWith(alert));
          return {
            id: `0192f0c8-7d3a-7c2e-9a1f-0000000${suffix}00`,
            alertId: parent?.id ?? alert,
            ruleId: '0192f0c8-7d3a-7c2e-9a20-000000000001',
            channel,
            target,
            severity: parent?.severity ?? 'warning',
            status,
            attempts,
            error,
            nextAttemptAt: parent?.lastOccurredAt ?? nowIso(),
            lastAttemptAt: parent?.lastOccurredAt ?? null,
            sentAt: status === 'sent' ? (parent?.lastOccurredAt ?? null) : null,
            createdAt: parent?.lastOccurredAt ?? nowIso(),
          };
        },
      );
      const params = new URL(url);
      for (const key of ['alertId', 'ruleId', 'status']) params.searchParams.delete(key);
      send(200, cursorPageOf(items, params));
    },
  },
];

const SERIES_KEYS = {
  severity: ['info', 'warning', 'critical'],
  domain: ['safety', 'surveillance'],
  type: ['ews', 'collision', 'transhipment', 'anomaly', 'dark', 'geofence', 'fishing'],
};

/** Offset (ms) of an IANA time zone from UTC at an instant (whole minutes). */
function zoneOffset(timeZone, at) {
  const local = new Date(new Date(at).toLocaleString('en-US', { timeZone }));
  const utc = new Date(new Date(at).toLocaleString('en-US', { timeZone: 'UTC' }));
  return local.getTime() - utc.getTime();
}

/** `GET /alerts/stats/series`: alerts per bucket by first occurrence, local to `tz`. */
function alertSeries(items, url) {
  const q = url.searchParams;
  const bucket = q.get('bucket') ?? '1d';
  const groupBy = q.get('groupBy') ?? 'severity';
  const timeZone = q.get('tz') ?? 'UTC';
  const size = bucket === '1h' ? 3_600_000 : 86_400_000;
  if (!SERIES_KEYS[groupBy] || !['1h', '1d'].includes(bucket)) {
    throw new MockHttpError(400, 'VALIDATION_FAILED', 'Validation failed', {
      errors: [{ field: SERIES_KEYS[groupBy] ? 'bucket' : 'groupBy', message: 'invalid value' }],
    });
  }
  const to = q.get('to') ? Date.parse(q.get('to')) : Date.now();
  const from = q.get('from') ? Date.parse(q.get('from')) : to - 7 * 86_400_000;
  const offset = zoneOffset(timeZone, from);
  const floor = (time) => Math.floor((time + offset) / size) * size - offset;
  const keys = SERIES_KEYS[groupBy];
  const buckets = [];
  for (let start = floor(from); start < to; start += size) {
    const end = start + size;
    const inBucket = items.filter((a) => {
      const at = Date.parse(a.occurredAt);
      return (
        at >= Math.max(start, from) &&
        at < Math.min(end, to) &&
        (!q.get('status') || a.status === q.get('status')) &&
        (!q.get('domain') || a.domain === q.get('domain')) &&
        (!q.get('type') || a.type === q.get('type'))
      );
    });
    buckets.push({
      from: new Date(start).toISOString(),
      to: new Date(end).toISOString(),
      total: inBucket.length,
      counts: Object.fromEntries(
        keys.map((key) => [key, inBucket.filter((a) => a[groupBy] === key).length]),
      ),
    });
  }
  return {
    from: new Date(from).toISOString(),
    to: new Date(to).toISOString(),
    bucket,
    groupBy,
    timeZone,
    keys,
    buckets,
  };
}
