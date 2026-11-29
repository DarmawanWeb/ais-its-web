import { alertTypeLabel } from '@darmawanweb/ais-its-contracts/domain';
import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';

import { type SurveillanceType, TYPE_PATH } from '../lib/types';

/**
 * Short name of a surveillance detector: the one name the sidebar, the tabs, the breadcrumb and
 * the overview cards use (`nav.<type>`; only a page's h1 adds a qualifier). Types without a page
 * of their own (geofence) keep the contracts alert-type label.
 */
export function useSurveillanceTypeName(): (type: SurveillanceType) => string {
  const { t, i18n } = useTranslation('surveillance');
  const locale = i18n.language === 'en' ? 'en' : 'id';
  return useCallback(
    (type: SurveillanceType) => (TYPE_PATH[type] ? t(`nav.${type}`) : alertTypeLabel(type, locale)),
    [t, locale],
  );
}
