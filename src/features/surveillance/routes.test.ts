import { describe, expect, it } from 'vitest';

import type { AppRouteHandle } from '@/shared/feature';

import id from './i18n/id.json';
import { feature } from './routes';

describe('surveillance detector names', () => {
  it('uses one short name per detector in the sidebar and the breadcrumb', () => {
    const detectorNav = (feature.nav ?? []).filter((item) => item.path !== '/surveillance');
    expect(detectorNav).toHaveLength(4);
    for (const item of detectorNav) {
      const route = feature.routes?.find((r) => `/${r.path}` === item.path);
      const handle = route?.handle as AppRouteHandle | undefined;
      expect(handle?.titleKey, item.path).toBe(item.labelKey);
    }
    // Indonesian names, not the English jargon of earlier releases.
    expect(id.nav).toMatchObject({
      fishing: 'Penangkapan Ikan Ilegal',
      dark: 'Kapal Gelap',
      anomaly: 'Anomali Status Navigasi',
    });
  });
});
