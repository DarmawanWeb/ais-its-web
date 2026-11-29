import type {
  PositionsControllerTrackParams,
  TrackPointDto,
} from '@/shared/api/generated/ais-processor/model';

/** Track ranges of the vessel panel (hours back from now). */
export const TRACK_RANGES = { '1h': 1, '6h': 6, '24h': 24, '3d': 72, '7d': 168 } as const;
export type TrackRange = keyof typeof TRACK_RANGES;

/**
 * Request of `GET /ais/vessels/:mmsi/track`: raw positions up to 24 h, the 1-minute aggregate
 * beyond (raw is limited to 7 days and gets heavy), Douglas–Peucker simplification on long
 * ranges (`geo.track_simplification`). `now` is rounded to the minute so the query key is stable.
 */
export function trackParams(
  range: TrackRange,
  anchor = Date.now(),
): PositionsControllerTrackParams {
  const end = Math.ceil(anchor / 60_000) * 60_000;
  const hours = TRACK_RANGES[range];
  const params: PositionsControllerTrackParams = {
    from: new Date(end - hours * 3_600_000).toISOString(),
    to: new Date(end).toISOString(),
    resolution: hours > 24 ? '1m' : 'raw',
  };
  if (hours > 24) params.simplify = 25;
  return params;
}

export interface TrackSample {
  time: number;
  lon: number;
  lat: number;
  cog: number;
  sog: number;
}

/** Points with valid times, oldest first. */
export function trackSamples(points: readonly TrackPointDto[]): TrackSample[] {
  return points
    .map((point) => ({
      time: Date.parse(point.time),
      lon: point.lon,
      lat: point.lat,
      cog: point.cog,
      sog: point.sog,
    }))
    .filter((sample) => Number.isFinite(sample.time))
    .sort((a, b) => a.time - b.time);
}

/** Interpolated position at `time` (clamped to the track), or null for an empty track. */
export function positionAt(samples: readonly TrackSample[], time: number): TrackSample | null {
  if (samples.length === 0) return null;
  const first = samples[0] as TrackSample;
  const last = samples[samples.length - 1] as TrackSample;
  if (time <= first.time) return first;
  if (time >= last.time) return last;
  let low = 0;
  let high = samples.length - 1;
  while (high - low > 1) {
    const middle = (low + high) >> 1;
    if ((samples[middle] as TrackSample).time <= time) low = middle;
    else high = middle;
  }
  const a = samples[low] as TrackSample;
  const b = samples[high] as TrackSample;
  const f = b.time === a.time ? 0 : (time - a.time) / (b.time - a.time);
  return {
    time,
    lon: a.lon + (b.lon - a.lon) * f,
    lat: a.lat + (b.lat - a.lat) * f,
    cog: f < 0.5 ? a.cog : b.cog,
    sog: a.sog + (b.sog - a.sog) * f,
  };
}

/** Index of the last sample at or before `time` (for the played part of the path). */
export function playedCount(samples: readonly TrackSample[], time: number): number {
  let low = 0;
  let high = samples.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if ((samples[middle] as TrackSample).time <= time) low = middle + 1;
    else high = middle;
  }
  return low;
}

/** Great-circle length of the track, nautical miles (haversine, R = 3 440.065 nm). */
export function trackLengthNm(samples: readonly TrackSample[]): number {
  let total = 0;
  for (let i = 1; i < samples.length; i++) {
    const a = samples[i - 1] as TrackSample;
    const b = samples[i] as TrackSample;
    const rad = Math.PI / 180;
    const dLat = (b.lat - a.lat) * rad;
    const dLon = (b.lon - a.lon) * rad;
    const h =
      Math.sin(dLat / 2) ** 2 +
      Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
    total += 2 * 3440.065 * Math.asin(Math.min(1, Math.sqrt(h)));
  }
  return total;
}

/** `[[west, south], [east, north]]` of a track, or null with fewer than two samples. */
export function trackBounds(
  samples: readonly TrackSample[],
): [[number, number], [number, number]] | null {
  if (samples.length < 2) return null;
  let west = Infinity;
  let south = Infinity;
  let east = -Infinity;
  let north = -Infinity;
  for (const { lon, lat } of samples) {
    west = Math.min(west, lon);
    east = Math.max(east, lon);
    south = Math.min(south, lat);
    north = Math.max(north, lat);
  }
  return [
    [west, south],
    [east, north],
  ];
}

/** Pixel rectangle (`DOMRect`-like) of an element. */
export interface PixelRect {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

/**
 * Padding of a camera fit so the framed area stays clear of the panels that float over the map
 * (the layer & filter panel on the left, top or bottom bars): for each overlay the side of the map
 * it covers is padded by its extent plus `margin`. Overlays covering most of the map's width (a
 * phone layout) pad the top or bottom instead, the panel is then above or below the content.
 */
export function overlayFitPadding(
  map: PixelRect,
  overlays: readonly PixelRect[],
  margin = 48,
): { top: number; right: number; bottom: number; left: number } {
  const width = map.right - map.left;
  const height = map.bottom - map.top;
  const padding = { top: margin, right: margin, bottom: margin, left: margin };
  for (const overlay of overlays) {
    const left = Math.max(overlay.left, map.left);
    const right = Math.min(overlay.right, map.right);
    const top = Math.max(overlay.top, map.top);
    const bottom = Math.min(overlay.bottom, map.bottom);
    if (right <= left || bottom <= top) continue; // outside the map
    if (right - left < width * 0.6) {
      if (left - map.left < map.right - right)
        padding.left = Math.max(padding.left, right - map.left + margin);
      else padding.right = Math.max(padding.right, map.right - left + margin);
    } else if (top - map.top < map.bottom - bottom) {
      padding.top = Math.max(padding.top, bottom - map.top + margin);
    } else {
      padding.bottom = Math.max(padding.bottom, map.bottom - top + margin);
    }
  }
  // Never pad more than leaves a quarter of the map for the content.
  const clamp = (value: number, extent: number) => Math.min(value, extent * 0.75);
  return {
    top: clamp(padding.top, height),
    bottom: clamp(padding.bottom, height),
    left: clamp(padding.left, width),
    right: clamp(padding.right, width),
  };
}
