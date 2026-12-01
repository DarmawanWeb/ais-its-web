/**
 * Colour tokens for canvas renderers (deck.gl, MapLibre paint properties, recharts) that
 * cannot read CSS variables. Keep in sync with src/styles/globals.css.
 */
export type Rgba = [number, number, number, number];

/** CII rating grade colours (fixed in both themes). */
export const CII_GRADE_COLORS = {
  A: '#15803d',
  B: '#65a30d',
  C: '#ca8a04',
  D: '#ea580c',
  E: '#dc2626',
} as const;

/**
 * Safety state colours used by the vessel rings and legends. Medium collision risk differs
 * from high risk in hue (pink vs magenta, also apart in lightness) and in line style (dashed,
 * see SAFETY_RING_STYLES), so the two stay distinguishable with colour-vision deficiencies.
 */
export const SAFETY_COLORS = {
  ewsDanger: [239, 68, 68, 255] as Rgba,
  ewsWarning: [245, 158, 11, 255] as Rgba,
  collisionHigh: [217, 70, 239, 255] as Rgba,
  collisionMedium: [244, 114, 182, 255] as Rgba,
  selected: [56, 189, 248, 255] as Rgba,
} as const;

export type SafetyRingKind = 'ewsDanger' | 'ewsWarning' | 'collisionHigh' | 'collisionMedium';

/** Vessel type groups of the maps (`unknown`: no type, e.g. a vessel outside the registry). */
export const VESSEL_TYPE_GROUPS = [
  'cargo',
  'tanker',
  'passenger',
  'fishing',
  'service',
  'other',
  'unknown',
] as const;
export type VesselTypeGroup = (typeof VESSEL_TYPE_GROUPS)[number];

/**
 * Marker fill per vessel type group (both themes: every marker has a dark outline, which keeps
 * the light fills readable on light basemaps). The hues keep clear of SAFETY_COLORS (red,
 * amber, magenta, pink, sky blue), which are drawn on top as rings; checked for all pairs
 * under protanopia/deuteranopia (OKLab ΔE ≥ 9.5) and normal vision (ΔE ≥ 17.9).
 * `unknown` is the neutral light slate of the map dots.
 */
export const VESSEL_TYPE_COLORS: Readonly<Record<VesselTypeGroup, Rgba>> = {
  cargo: [55, 188, 64, 255],
  tanker: [156, 124, 11, 255],
  passenger: [50, 102, 228, 255],
  fishing: [205, 218, 45, 255],
  service: [14, 145, 156, 255],
  other: [164, 140, 236, 255],
  unknown: [226, 232, 240, 255],
};

/** Second visual channel of the safety rings (besides colour): line style and width (px). */
export const SAFETY_RING_STYLES: Readonly<
  Record<SafetyRingKind, { line: 'solid' | 'dashed'; width: number }>
> = {
  ewsDanger: { line: 'solid', width: 3 },
  ewsWarning: { line: 'solid', width: 2 },
  collisionHigh: { line: 'solid', width: 3 },
  collisionMedium: { line: 'dashed', width: 2 },
};

/** Categorical chart palette (CSS variables --chart-1 … --chart-8). */
export const CHART_COLORS = [
  'var(--chart-1)',
  'var(--chart-2)',
  'var(--chart-3)',
  'var(--chart-4)',
  'var(--chart-5)',
  'var(--chart-6)',
  'var(--chart-7)',
  'var(--chart-8)',
] as const;

export function rgbaToCss([r, g, b, a]: Rgba): string {
  return `rgba(${r}, ${g}, ${b}, ${(a / 255).toFixed(3)})`;
}
