import { useEffect, useRef } from 'react';

import { useMapContext } from '@/shared/map';

import { useSelectedTrack } from '../hooks/use-selected-track';
import { overlayFitPadding, type PixelRect, trackBounds } from '../lib/track';

/** The panels floating over the map (marked by MapPageLayout) as pixel rectangles. */
function overlayRects(container: HTMLElement): PixelRect[] {
  const root = container.closest('[data-map-layout]') ?? document;
  return [...root.querySelectorAll<HTMLElement>('[data-map-overlay]')]
    .map((element) => element.getBoundingClientRect())
    .filter((rect) => rect.width > 0 && rect.height > 0);
}

/**
 * Frames the track of the selected vessel once it is loaded (inside <MapView>): the whole track
 * in the part of the map that the layer & filter panel and the other overlays leave visible,
 * zooming in no further than the current zoom (at least 12). Once per vessel and range, so the
 * user's own panning while the track is shown is kept.
 */
export function TrackFit() {
  const { map } = useMapContext();
  const { mmsi, track, samples } = useSelectedTrack();
  const key = track.enabled && mmsi !== null ? `${mmsi}:${track.range}:${track.anchor}` : null;
  const fitted = useRef<string | null>(null);

  useEffect(() => {
    if (key === null) {
      fitted.current = null;
      return;
    }
    if (fitted.current === key) return;
    const bounds = trackBounds(samples);
    if (!bounds) return;
    fitted.current = key;
    const container = map.getContainer();
    map.fitBounds(bounds, {
      padding: overlayFitPadding(container.getBoundingClientRect(), overlayRects(container)),
      maxZoom: Math.max(map.getZoom(), 12),
      duration: 800,
      essential: true,
    });
  }, [key, samples, map]);

  return null;
}
