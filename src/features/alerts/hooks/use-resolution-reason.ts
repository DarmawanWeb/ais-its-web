import { useTranslation } from 'react-i18next';

import { formatNumber } from '@/shared/lib/format';

import { resolutionReasonText, type AlertResolution } from '../lib/resolution';

/** The reason of a resolution in the UI language (see `resolutionReasonText`). */
export function useResolutionReason(resolution: AlertResolution | null) {
  const { t, i18n } = useTranslation('alerts');
  if (!resolution) return null;
  return resolutionReasonText(
    (key, options = {}) => t(key, options),
    resolution,
    (key) => i18n.exists(key, { ns: 'alerts' }),
    (value, digits = 0) =>
      formatNumber(value, i18n.language, {
        minimumFractionDigits: digits,
        maximumFractionDigits: digits,
      }),
  );
}
