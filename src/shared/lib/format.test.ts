import { describe, expect, it } from 'vitest';

import { durationParts } from './format';

describe('durationParts', () => {
  it('splits a duration in minutes into whole days, hours and minutes', () => {
    expect(durationParts(0)).toEqual({ days: 0, hours: 0, minutes: 0 });
    expect(durationParts(1505)).toEqual({ days: 1, hours: 1, minutes: 5 });
    expect(durationParts(59.6)).toEqual({ days: 0, hours: 1, minutes: 0 });
    expect(durationParts(-3)).toEqual({ days: 0, hours: 0, minutes: 0 });
  });
});
