import { endOfDay } from 'date-fns';
import { describe, expect, it } from 'vitest';

import { inclusiveRange, presetRange, toIsoRange } from './date-range-picker';

describe('toIsoRange', () => {
  it('includes the last picked day of a calendar range', () => {
    const from = new Date(2026, 9, 20);
    const to = new Date(2026, 9, 22);
    expect(toIsoRange({ from, to })).toEqual({
      from: from.toISOString(),
      to: endOfDay(new Date(2026, 9, 22)).toISOString(),
    });
  });

  it('covers the whole day of a single-day pick (from = to)', () => {
    const day = new Date(2026, 9, 20);
    const { from, to } = toIsoRange({ from: day, to: day });
    expect(from).toBe(day.toISOString());
    expect(Date.parse(to!) - Date.parse(from!)).toBe(86_400_000 - 1);
  });

  it('keeps an end with a time of day (presets, URL values)', () => {
    const now = new Date(2026, 10, 29, 10, 42, 5);
    const range = presetRange('last24h', now);
    expect(toIsoRange(range).to).toBe(now.toISOString());
    expect(inclusiveRange(range)).toEqual(range);
  });

  it('leaves open ranges open', () => {
    expect(toIsoRange(undefined)).toEqual({});
    const from = new Date(2026, 9, 20);
    expect(toIsoRange({ from, to: undefined })).toEqual({ from: from.toISOString() });
  });
});
