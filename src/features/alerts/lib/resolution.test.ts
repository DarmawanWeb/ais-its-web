import { describe, expect, it } from 'vitest';

import { ALERT } from '../test/fixtures';
import {
  alertResolution,
  resolutionReasonKey,
  resolutionReasonText,
  type Translate,
} from './resolution';

const KNOWN = new Set([
  'resolution.reasons.safety.ews.resolved_safe',
  'resolution.reasons.safety.collision.resolved_risk',
  'resolution.reasons.safety.collision.resolved_excluded',
  'resolution.reasons.surveillance.left_zone',
  'resolution.values.risk.low',
  'resolution.values.exclusion.slow',
]);
const exists = (key: string) => KNOWN.has(key);
// A t() that shows the key and its values, so the tests see what would be translated.
const t = ((key: string, params?: Record<string, string>) =>
  params && Object.keys(params).length > 0
    ? `${key}(${Object.entries(params)
        .map(([name, value]) => `${name}=${value}`)
        .join(',')})`
    : key) satisfies Translate;
const format = (value: number, digits = 0) => value.toFixed(digits).replace('.', ',');

const RESOLVED = {
  ...ALERT,
  status: 'resolved' as const,
  resolvedAt: '2026-11-22T10:42:00.000Z',
};

describe('alertResolution', () => {
  it('is null until the alert is resolved', () => {
    expect(alertResolution(ALERT)).toBeNull();
    expect(alertResolution({ ...ALERT, status: 'acknowledged' })).toBeNull();
  });

  it('tells a detector resolution (alert.resolved.v1) from a user and a pushed placeholder', () => {
    const detector = alertResolution({
      ...RESOLVED,
      resolutionEventId: '0192f0c8-7d3a-7c2e-9a1b-00000000a1e1',
      resolutionReason: 'safe: not at anchor within the warning distance',
      resolutionMessageKey: 'safety.ews.resolved_safe',
      resolutionMessageParams: {},
    });
    expect(detector).toMatchObject({ by: 'detector', userId: null, at: RESOLVED.resolvedAt });
    expect(alertResolution({ ...RESOLVED, resolvedBy: 'u1' })).toMatchObject({
      by: 'user',
      userId: 'u1',
    });
    // An alert:updated push carries no resolver: unknown until the detail is fetched again.
    expect(alertResolution(RESOLVED)?.by).toBe('unknown');
  });
});

describe('resolution reasons', () => {
  it('prefers the producer key, falls back to the surveillance reason, then to the English text', () => {
    expect(
      resolutionReasonKey({ messageKey: 'safety.ews.resolved_safe', reason: 'safe' }, exists),
    ).toBe('resolution.reasons.safety.ews.resolved_safe');
    expect(resolutionReasonKey({ messageKey: null, reason: 'left the zone' }, exists)).toBe(
      'resolution.reasons.surveillance.left_zone',
    );
    expect(
      resolutionReasonKey({ messageKey: 'safety.ews.resolved_new', reason: 'new' }, exists),
    ).toBeNull();
    expect(
      resolutionReasonText(
        t,
        { messageKey: 'safety.ews.resolved_new', reason: 'something new', messageParams: {} },
        exists,
        format,
      ),
    ).toEqual({ text: 'something new', translated: false });
    expect(
      resolutionReasonText(
        t,
        { messageKey: null, reason: null, messageParams: {} },
        exists,
        format,
      ),
    ).toBeNull();
  });

  it('formats numbers by unit, translates vocabulary values and keeps MMSIs as they are', () => {
    expect(
      resolutionReasonText(
        t,
        {
          messageKey: 'safety.collision.resolved_risk',
          reason: 'risk low (CPA 1.02 nm, TCPA 11.8 min)',
          messageParams: { risk: 'low', cpaM: 1889, cpaNm: 1.02, tcpaMin: 11.8 },
        },
        exists,
        format,
      ),
    ).toEqual({
      text: 'resolution.reasons.safety.collision.resolved_risk(risk=resolution.values.risk.low,cpaM=1889,cpaNm=1,02,tcpaMin=11,8)',
      translated: true,
    });
    // Without relative motion the detector leaves TCPA out ("n/a").
    expect(
      resolutionReasonText(
        t,
        {
          messageKey: 'safety.collision.resolved_risk',
          reason: 'risk low (CPA 1.02 nm, TCPA n/a min)',
          messageParams: { risk: 'low', cpaNm: 1.02 },
        },
        exists,
        format,
      )?.text,
    ).toContain('tcpaMin=resolution.notAvailable');
    expect(
      resolutionReasonText(
        t,
        {
          messageKey: 'safety.collision.resolved_excluded',
          reason: 'vessel 525005223 excluded (slow)',
          messageParams: { mmsi: 525005223, exclusion: 'slow' },
        },
        exists,
        format,
      )?.text,
    ).toBe(
      'resolution.reasons.safety.collision.resolved_excluded(mmsi=525005223,exclusion=resolution.values.exclusion.slow)',
    );
  });
});
