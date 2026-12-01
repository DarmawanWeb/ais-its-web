import { describe, expect, it } from 'vitest';

import {
  alertSeriesRows,
  gradeShares,
  rateSeries,
  surveillanceColor,
  surveillanceRows,
} from './dashboard';

describe('dashboard helpers', () => {
  it('colours surveillance detectors by type, as the surveillance overview does', () => {
    // Same token per type whatever the row order (surveillance/lib/types.ts TYPE_COLOR).
    expect(surveillanceColor('transhipment')).toBe('var(--chart-1)');
    expect(surveillanceColor('fishing')).toBe('var(--chart-8)');
    expect(surveillanceColor('dark')).toBe('var(--chart-2)');
    expect(surveillanceColor('anomaly')).toBe('var(--chart-7)');
    expect(surveillanceColor('geofence')).toBe('var(--chart-6)');
    // Other types get colours the known types do not use.
    const known = ['transhipment', 'fishing', 'dark', 'anomaly', 'geofence'].map((type) =>
      surveillanceColor(type),
    );
    expect(known).not.toContain(surveillanceColor('spoofing', 0));
    expect(surveillanceColor('spoofing', 0)).not.toBe(surveillanceColor('other', 1));
  });

  it('maps alert series buckets to chart rows, missing keys as zero', () => {
    const rows = alertSeriesRows({
      buckets: [
        {
          from: '2026-11-21T17:00:00.000Z',
          to: '2026-11-22T17:00:00.000Z',
          total: 3,
          counts: { info: 1, warning: 0, critical: 2 },
        },
        {
          from: '2026-11-22T17:00:00.000Z',
          to: '2026-11-23T17:00:00.000Z',
          total: 1,
          counts: { warning: 1 },
        },
      ],
    });
    expect(rows).toEqual([
      { day: '2026-11-21T17:00:00.000Z', info: 1, warning: 0, critical: 2, total: 3 },
      { day: '2026-11-22T17:00:00.000Z', info: 0, warning: 1, critical: 0, total: 1 },
    ]);
  });

  it('orders surveillance types with zeros and keeps unknown ones', () => {
    expect(surveillanceRows({ dark: 2, spoofing: 1 })).toEqual([
      { type: 'transhipment', count: 0 },
      { type: 'fishing', count: 0 },
      { type: 'dark', count: 2 },
      { type: 'anomaly', count: 0 },
      { type: 'geofence', count: 0 },
      { type: 'spoofing', count: 1 },
    ]);
  });

  it('shares grades', () => {
    expect(gradeShares({ A: 1, B: 1, C: 2, D: 0, E: 0 })).toMatchObject({
      rated: 4,
      shares: { C: 0.5 },
    });
    expect(gradeShares({ A: 0, B: 0, C: 0, D: 0, E: 0 }).shares.A).toBe(0);
  });

  it('turns traffic buckets into messages per minute, skipping unsampled buckets', () => {
    const feed = (messages: number) => ({ messages, activeVessels: 1 });
    const samples = rateSeries({
      points: [
        {
          at: '2026-11-22T10:00:00.000Z',
          samples: 5,
          messages: 640,
          activeVessels: 14,
          bySource: { primary: feed(420), pusher: feed(220) },
        },
        {
          at: '2026-11-22T10:05:00.000Z',
          samples: 0,
          messages: 0,
          activeVessels: 0,
          bySource: { primary: feed(0), pusher: feed(0) },
        },
        {
          at: '2026-11-22T10:10:00.000Z',
          samples: 2,
          messages: 257,
          activeVessels: 14,
          bySource: { primary: feed(170), pusher: feed(80) },
        },
      ],
    });
    expect(samples).toEqual([
      { at: Date.parse('2026-11-22T10:00:00Z'), primary: 84, pusher: 44, total: 128 },
      // The total also counts older positions of the removed Batam feed (not in bySource).
      { at: Date.parse('2026-11-22T10:10:00Z'), primary: 85, pusher: 40, total: 128.5 },
    ]);
  });
});
