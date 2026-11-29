import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';

import { durationParts } from '@/shared/lib/format';

/**
 * Formats a duration in minutes in the UI language as days, hours and minutes
 * ("1 hr 4 j 12 mnt" / "1 d 4 h 12 min"); zero parts are left out, "0 mnt" stays.
 */
export function useFormatDuration(): (minutes: number) => string {
  const { t } = useTranslation();
  return useCallback(
    (minutes: number) => {
      const parts = durationParts(minutes);
      return [
        parts.days > 0 ? t('domain.duration.days', { count: parts.days }) : null,
        parts.hours > 0 ? t('domain.duration.hours', { count: parts.hours }) : null,
        parts.minutes > 0 || (parts.days === 0 && parts.hours === 0)
          ? t('domain.duration.minutes', { count: parts.minutes })
          : null,
      ]
        .filter(Boolean)
        .join(' ');
    },
    [t],
  );
}
