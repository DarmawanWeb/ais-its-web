import 'maplibre-gl/dist/maplibre-gl.css';
// First: registers the MapLibre worker URL before any map is created.
import { exposeMapForTests } from './maplibre-setup';

import { MapboxOverlay } from '@deck.gl/mapbox';
import {
  AttributionControl,
  Map as MapLibreMap,
  NavigationControl,
  ScaleControl,
  type RequestParameters,
} from 'maplibre-gl';
import { MapPinOff } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useMatches } from 'react-router';

import { getAccessToken } from '@/shared/auth/session';
import { appConfig, type BasemapId } from '@/shared/config/env';
import type { AppRouteHandle } from '@/shared/feature';
import { EmptyState } from '@/shared/domain-ui/feedback';
import { cn } from '@/shared/lib/utils';
import { useUiStore } from '@/shared/stores/ui-store';
import { useResolvedTheme } from '@/shared/theme/theme';

import { BasemapSwitcher } from './basemap-switcher';
import { basemapAttribution, basemapStyle, resolveBasemap } from './basemaps';
import { DEFAULT_CENTER, DEFAULT_ZOOM } from './constants';
import { MapContext, type MapContextValue } from './context';
import { MapLayerRegistry } from './layer-registry';
import { mapUiLocale } from './ui-locale';

function supportsWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') ?? canvas.getContext('webgl');
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
    return !!gl;
  } catch {
    return false;
  }
}

/** Sends the access token with requests for the gateway's vector tiles (/tiles, spec §12). */
function transformRequest(url: string): RequestParameters {
  try {
    const parsed = new URL(url, window.location.href);
    if (
      parsed.origin === window.location.origin &&
      parsed.pathname.startsWith(appConfig.tilesBaseUrl)
    ) {
      const token = getAccessToken();
      if (token) return { url, headers: { Authorization: `Bearer ${token}` } };
    }
  } catch {
    // not a URL MapLibre can fetch: leave it alone
  }
  return { url };
}

/**
 * `full`: every gesture moves the map (map pages). `embedded`: the page keeps the mouse wheel
 * and one-finger drags — Ctrl/⌘ + scroll zooms and two fingers pan (MapLibre cooperative
 * gestures, with a localized hint), so a map inside a scrolling page never traps the scroll.
 */
export type MapInteraction = 'full' | 'embedded';

/** Default interaction: `full` on full-bleed routes (map pages, zone editor), else `embedded`. */
function useDefaultInteraction(): MapInteraction {
  const matches = useMatches();
  return matches.some(
    (match) => (match.handle as AppRouteHandle | undefined)?.layout === 'full-bleed',
  )
    ? 'full'
    : 'embedded';
}

export interface MapViewProps {
  /** [lon, lat]; defaults to Batam (legacy default view). */
  initialCenter?: [number, number];
  initialZoom?: number;
  /** Controlled basemap; defaults to the user's last choice. */
  basemap?: BasemapId;
  onBasemapChange?: (basemap: BasemapId) => void;
  showBasemapSwitcher?: boolean;
  showNavigation?: boolean;
  showScale?: boolean;
  className?: string;
  /** Rendered inside the map context: layer components and absolutely positioned overlays. */
  children?: ReactNode;
  ariaLabel?: string;
  /** Gesture handling; defaults to `full` on full-bleed routes and `embedded` elsewhere. */
  interaction?: MapInteraction;
  onMapReady?: (context: MapContextValue) => void;
}

/**
 * MapLibre GL map with a deck.gl overlay.
 *
 * Integration: `@deck.gl/mapbox` MapboxOverlay in overlaid mode (interleaved: false) added
 * as a MapLibre control — deck layers survive basemap (style) switches and are managed by
 * the layer registry (useDeckLayers / useMapLibreLayers). Attributions are always visible
 * (non-compact AttributionControl).
 */
export function MapView({
  initialCenter = DEFAULT_CENTER,
  initialZoom = DEFAULT_ZOOM,
  basemap: basemapProp,
  onBasemapChange,
  showBasemapSwitcher = true,
  showNavigation = true,
  showScale = true,
  className,
  children,
  ariaLabel,
  interaction: interactionProp,
  onMapReady,
}: MapViewProps) {
  const { t, i18n } = useTranslation();
  const defaultInteraction = useDefaultInteraction();
  const interaction = interactionProp ?? defaultInteraction;
  const theme = useResolvedTheme();
  const storedBasemap = useUiStore((state) => state.basemap);
  const setStoredBasemap = useUiStore((state) => state.setBasemap);
  const basemap = resolveBasemap(basemapProp ?? storedBasemap);
  const setBasemap = onBasemapChange ?? setStoredBasemap;

  const containerRef = useRef<HTMLDivElement>(null);
  const appliedStyle = useRef<string | null>(null);
  const attributionRef = useRef<AttributionControl | null>(null);
  const navigationRef = useRef<NavigationControl | null>(null);
  const appliedLanguage = useRef<string | null>(null);
  const [webgl] = useState(supportsWebGL);
  const [failed, setFailed] = useState(false);
  const [initial] = useState(() => ({
    basemap,
    theme,
    center: initialCenter,
    zoom: initialZoom,
    interaction,
    language: i18n.language,
    locale: mapUiLocale(t),
  }));
  const [instance, setInstance] = useState<Pick<
    MapContextValue,
    'map' | 'overlay' | 'registry'
  > | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || !webgl) return;
    let map: MapLibreMap;
    try {
      map = new MapLibreMap({
        container,
        style: basemapStyle(initial.basemap, initial.theme),
        center: initial.center,
        zoom: initial.zoom,
        attributionControl: false,
        transformRequest,
        maxPitch: 60,
        fadeDuration: 120,
        locale: initial.locale,
        cooperativeGestures: initial.interaction === 'embedded',
      });
    } catch (error) {
      console.error('[map] MapLibre could not start', error);
      void Promise.resolve().then(() => setFailed(true));
      return;
    }
    appliedStyle.current = `${initial.basemap}:${initial.theme}`;
    appliedLanguage.current = initial.language;
    const attribution = new AttributionControl({
      compact: false,
      customAttribution: basemapAttribution(initial.basemap),
    });
    attributionRef.current = attribution;
    map.addControl(attribution, 'bottom-right');
    if (showNavigation) {
      navigationRef.current = new NavigationControl({ visualizePitch: true });
      map.addControl(navigationRef.current, 'top-right');
    }
    if (showScale)
      map.addControl(new ScaleControl({ unit: 'nautical', maxWidth: 120 }), 'bottom-left');

    const overlay = new MapboxOverlay({ interleaved: false, layers: [] });
    map.addControl(overlay);
    const unexpose = exposeMapForTests(map);
    const registry = new MapLayerRegistry(map, overlay);
    overlay.setProps({ getTooltip: (info) => registry.tooltip(info) });

    let ready = false;
    const markReady = () => {
      if (ready) return;
      ready = true;
      setInstance({ map, overlay, registry });
    };
    map.once('style.load', markReady);
    map.once('load', markReady);
    // Tile errors (offline, blocked hosts) are expected and must not flood the console; a
    // listener replaces MapLibre's default console.error reporting.
    map.on('error', () => undefined);

    return () => {
      unexpose();
      registry.dispose();
      overlay.finalize();
      map.remove();
      attributionRef.current = null;
      navigationRef.current = null;
      appliedStyle.current = null;
      appliedLanguage.current = null;
    };
  }, [webgl, initial, showNavigation, showScale]);

  // Basemap or theme switch: swap the style; the registry re-adds MapLibre layers.
  // Language switch: MapLibre reads its UI strings when a control is added, so the locale is
  // patched in place and the controls, the canvas label and the gesture hint are rebuilt.
  useEffect(() => {
    if (!instance) return;
    const { map } = instance;
    const styleKey = `${basemap}:${theme}`;
    const styleChanged = appliedStyle.current !== styleKey;
    const languageChanged = appliedLanguage.current !== i18n.language;
    if (!styleChanged && !languageChanged) return;
    appliedStyle.current = styleKey;
    appliedLanguage.current = i18n.language;
    if (styleChanged) map.setStyle(basemapStyle(basemap, theme));
    if (languageChanged) {
      const locale = mapUiLocale(t);
      Object.assign(map._locale, locale);
      map.getCanvas().setAttribute('aria-label', locale['Map.Title'] ?? '');
      const navigation = navigationRef.current;
      if (navigation) {
        map.removeControl(navigation);
        navigationRef.current = new NavigationControl({ visualizePitch: true });
        map.addControl(navigationRef.current, 'top-right');
      }
      if (map.cooperativeGestures.isEnabled()) {
        map.cooperativeGestures.disable();
        map.cooperativeGestures.enable();
      }
    }
    const previous = attributionRef.current;
    if (previous) map.removeControl(previous);
    const attribution = new AttributionControl({
      compact: false,
      customAttribution: basemapAttribution(basemap),
    });
    attributionRef.current = attribution;
    map.addControl(attribution, 'bottom-right');
  }, [instance, basemap, theme, i18n.language, t]);

  const context = useMemo<MapContextValue | null>(
    () => (instance ? { ...instance, basemap, setBasemap } : null),
    [instance, basemap, setBasemap],
  );

  useEffect(() => {
    if (context) onMapReady?.(context);
    // only when the map becomes ready
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [context?.map]);

  return (
    <div className={cn('relative h-full w-full overflow-hidden bg-map-water', className)}>
      {/* size-full, not absolute: maplibre-gl.css sets position: relative on its container (unlayered CSS wins over Tailwind utilities). */}
      <div
        ref={containerRef}
        className="size-full"
        role="region"
        aria-label={ariaLabel ?? t('map.vessels')}
        data-testid="map-canvas"
      />
      {(!webgl || failed) && (
        <div className="absolute inset-0 flex items-center justify-center bg-background/80">
          <EmptyState
            icon={MapPinOff}
            title={t('map.noWebgl')}
            description={t('map.noWebglDescription')}
          />
        </div>
      )}
      {context && (
        <MapContext.Provider value={context}>
          {showBasemapSwitcher && <BasemapSwitcher />}
          {children}
        </MapContext.Provider>
      )}
    </div>
  );
}
