import type { TFunction } from 'i18next';

/** MapLibre's own UI strings (control tooltips, canvas label, gesture hints) in the UI language. */
export function mapUiLocale(t: TFunction): Record<string, string> {
  return {
    'Map.Title': t('map.controls.title'),
    'NavigationControl.ZoomIn': t('map.zoomIn'),
    'NavigationControl.ZoomOut': t('map.zoomOut'),
    'NavigationControl.ResetBearing': t('map.controls.resetBearing'),
    'AttributionControl.ToggleAttribution': t('map.controls.toggleAttribution'),
    'CooperativeGesturesHandler.WindowsHelpText': t('map.controls.cooperativeWindows'),
    'CooperativeGesturesHandler.MacHelpText': t('map.controls.cooperativeMac'),
    'CooperativeGesturesHandler.MobileHelpText': t('map.controls.cooperativeMobile'),
  };
}
