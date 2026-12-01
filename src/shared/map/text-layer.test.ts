import { describe, expect, it, vi } from 'vitest';

import { textLayerIfAny } from './text-layer';

describe('textLayerIfAny', () => {
  it('creates the layer only when there is data', () => {
    const create = vi.fn(() => 'layer');
    expect(textLayerIfAny([], create)).toEqual([]);
    expect(create).not.toHaveBeenCalled();
    expect(textLayerIfAny(['a'], create)).toEqual(['layer']);
    expect(textLayerIfAny({ length: 2 }, create)).toEqual(['layer']);
  });
});
