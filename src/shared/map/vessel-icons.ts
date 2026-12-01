import { useQuery } from '@tanstack/react-query';

import {
  SAFETY_COLORS,
  VESSEL_TYPE_COLORS,
  VESSEL_TYPE_GROUPS,
  type VesselTypeGroup,
} from '@/shared/theme/tokens';

/**
 * Vessel icon atlas built at runtime from the legacy ship-type icons in public/ships
 * (50×50 PNG arrows pointing north). Icon names follow the legacy `icon` codes, which match
 * the 12 IMO CII ship types; fleet vessel type codes are mapped through aliases.
 */
export const VESSEL_ICON_NAMES = [
  'bulkca',
  'combin',
  'contai',
  'cruise',
  'gascar',
  'genera',
  'lngcar',
  'refrig',
  'ro-roc',
  'ro-rop',
  'ro-rov',
  'tanker',
  'unknown',
] as const;

export type VesselIconName = (typeof VESSEL_ICON_NAMES)[number];

/** Dashed ring of medium collision risk (drawn into the same atlas). */
export const DASHED_RING_ICON = 'ring-dashed';

const ICON_ALIASES: Readonly<Record<string, VesselIconName>> = {
  bulk: 'bulkca',
  bulk_carrier: 'bulkca',
  combination: 'combin',
  combination_carrier: 'combin',
  container: 'contai',
  container_ship: 'contai',
  cruise: 'cruise',
  cruise_passenger_ship: 'cruise',
  passenger: 'ro-rop',
  gas: 'gascar',
  gas_carrier: 'gascar',
  lng: 'lngcar',
  lng_carrier: 'lngcar',
  general_cargo: 'genera',
  general_cargo_ship: 'genera',
  cargo: 'genera',
  refrigerated: 'refrig',
  refrigerated_cargo_carrier: 'refrig',
  reefer: 'refrig',
  ro_ro_cargo: 'ro-roc',
  ro_ro_cargo_ship: 'ro-roc',
  ro_ro_passenger: 'ro-rop',
  ro_ro_passenger_ship: 'ro-rop',
  ro_pax: 'ro-rop',
  ro_ro_cargo_ship_vc: 'ro-rov',
  vehicle_carrier: 'ro-rov',
  ro_ro_vehicle: 'ro-rov',
  tanker: 'tanker',
  oil_tanker: 'tanker',
  chemical_tanker: 'tanker',
  // Type codes of the fleet registry (IMO CII ship types with their size bands).
  bulk_carrier_279k_plus: 'bulkca',
  gas_carrier_65k_plus: 'gascar',
  general_cargo_20k_plus: 'genera',
  refrigerated_cargo: 'refrig',
  lng_carrier_100k_plus: 'lngcar',
  lng_carrier_65k_100k: 'lngcar',
  lng_carrier_below_65k: 'lngcar',
  roro_vehicle_57700_plus: 'ro-rov',
  roro_vehicle_30k_57700: 'ro-rov',
  roro_vehicle_below_30k: 'ro-rov',
  roro_cargo: 'ro-roc',
  roro_passenger: 'ro-rop',
  high_speed_craft: 'ro-rop',
  cruise_passenger: 'cruise',
};

const NAMES = new Set<string>(VESSEL_ICON_NAMES);

/** Icon of a vessel type code / legacy icon code (unknown → "unknown"). */
export function vesselIconName(code: string | null | undefined): VesselIconName {
  if (!code) return 'unknown';
  const lower = code.trim().toLowerCase();
  if (NAMES.has(lower)) return lower as VesselIconName;
  const normalized = lower.replace(/[\s-]+/g, '_');
  return ICON_ALIASES[normalized] ?? 'unknown';
}

/** Type group of each legacy icon (the IMO CII ship types). */
const ICON_GROUPS: Readonly<Record<VesselIconName, VesselTypeGroup>> = {
  bulkca: 'cargo',
  combin: 'cargo',
  contai: 'cargo',
  genera: 'cargo',
  refrig: 'cargo',
  'ro-roc': 'cargo',
  'ro-rov': 'cargo',
  tanker: 'tanker',
  gascar: 'tanker',
  lngcar: 'tanker',
  cruise: 'passenger',
  'ro-rop': 'passenger',
  unknown: 'unknown',
};

/**
 * Other type codes and registry type names by keyword, first match wins. Names that only
 * differ in wording or spelling share a group ("Trawler", "Fish Carrier" and "Whale Catcher"
 * are fishing; "TANGKER", "FSO" and "Bunkering Tanker" tankers; "Crane Ship", "Pipe Layer" and
 * "Crew Boat" service). Tank cleaning, waste and pollution control vessels are service ships,
 * not tankers.
 */
const GROUP_PATTERNS: readonly (readonly [VesselTypeGroup, RegExp])[] = [
  ['service', /tank_cleaning|waste|pollution/],
  ['tanker', /tanke|tangker|(^|_|\/)(oil|chemical|gas|lng|lpg|fso|fpso|fsu)(_|\/|$)/],
  ['passenger', /passeng|passang|cruise|ferry|high_speed|hydrofoil|(^|_)(ro_?pax|pax|hsc)(_|$)/],
  ['fishing', /fish|trawl|seiner|longliner|whale|seal_catcher/],
  [
    'service',
    /tug|towing|pusher|pilot|dredg|hopper|supply|support|standby|safety|rescue|(^|_)sar(_|$)|salvage|offshore|tender|patrol|icebreak|buoy|research|survey|utility|crew_boat|work|repair|fire|mooring|anchor|well_stim|pipe|cable|trench|dive|diving|crane|drill|production|platform|floating_dock|hospital|training|power_station|mining|accommodation|heavy_lift/,
  ],
  [
    'cargo',
    /cargo|bulk|container|reefer|refrig|vehicle|ro_?ro|barge|pontoon|landing_craft|freight|carrier|trans_?shipment|dry_storage|livestock|timber|cement|aggregates/,
  ],
];

/** Type names that say nothing about the ship ("Unknown", "Vessel (function unknown)", "-"). */
const UNKNOWN_TYPE =
  /^(_*|unknown|unspecified|other|n\/a|none|vessel_\(function_unknown\))$|function_unknown/;

/**
 * Colour group of a vessel type code (fleet registry `typeCode` or legacy icon code): cargo,
 * tanker, passenger, fishing, service (tugs, pilots, SAR, offshore…), other (a known type
 * outside those: pleasure craft, sailing, military…) or unknown (no type).
 */
export function vesselTypeGroup(code: string | null | undefined): VesselTypeGroup {
  if (!code) return 'unknown';
  const icon = vesselIconName(code);
  if (icon !== 'unknown') return ICON_GROUPS[icon];
  const normalized = code
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '_');
  if (UNKNOWN_TYPE.test(normalized)) return 'unknown';
  for (const [group, pattern] of GROUP_PATTERNS) if (pattern.test(normalized)) return group;
  return 'other';
}

/** Slim ship marker of a type group (pre-coloured, in the same atlas). */
export type ShipIconName = `ship-${VesselTypeGroup}`;
export function shipIconName(group: VesselTypeGroup): ShipIconName {
  return `ship-${group}`;
}

/**
 * The ship marker: a hull pointing north, SHIP_WIDTH × SHIP_LENGTH px (about 2.5 : 1) with a
 * dark outline, drawn about three times its largest map size so it stays crisp scaled down.
 * Its icon size is the hull length (the mapping is cropped to the hull).
 */
export const SHIP_LENGTH = 64;
export const SHIP_WIDTH = 26;
const SHIP_PAD = 4;

export interface IconMappingEntry {
  x: number;
  y: number;
  width: number;
  height: number;
  anchorX: number;
  anchorY: number;
  mask: boolean;
}

export interface VesselIconAtlas {
  /** PNG data URL of the packed atlas. */
  url: string;
  mapping: Record<VesselIconName | typeof DASHED_RING_ICON | ShipIconName, IconMappingEntry>;
}

const ICON_SIZE = 50;
const CELL = 58;
const PADDING = (CELL - ICON_SIZE) / 2;
/** The dashed ring: a RING_RADIUS circle in a RING_CELL square (scaled by the layer). */
export const RING_CELL = 64;
export const RING_RADIUS = 26;

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error(`Could not load ${src}`));
    image.src = src;
  });
}

function drawFallbackArrow(context: CanvasRenderingContext2D, x: number, y: number): void {
  context.save();
  context.fillStyle = '#94a3b8';
  context.beginPath();
  context.moveTo(x + ICON_SIZE / 2, y + 4);
  context.lineTo(x + ICON_SIZE - 12, y + ICON_SIZE - 6);
  context.lineTo(x + ICON_SIZE / 2, y + ICON_SIZE - 14);
  context.lineTo(x + 12, y + ICON_SIZE - 6);
  context.closePath();
  context.fill();
  context.restore();
}

/** Ten dashes with a dark outline, so the ring reads on light and dark basemaps alike. */
function drawDashedRing(
  context: CanvasRenderingContext2D,
  x: number,
  [r, g, b]: readonly number[],
): void {
  const center = x + RING_CELL / 2;
  const segment = (2 * Math.PI * RING_RADIUS) / 10;
  context.save();
  context.beginPath();
  context.arc(center, RING_CELL / 2, RING_RADIUS, 0, 2 * Math.PI);
  context.fillStyle = `rgba(${r}, ${g}, ${b}, 0.18)`;
  context.fill();
  context.setLineDash([segment * 0.62, segment * 0.38]);
  context.lineWidth = 7;
  context.strokeStyle = 'rgba(7, 13, 23, 0.7)';
  context.stroke();
  context.lineWidth = 4;
  context.strokeStyle = `rgb(${r}, ${g}, ${b})`;
  context.stroke();
  context.restore();
}

/** Hull with a pointed bow (top), straight sides and a rounded stern, filled and outlined. */
function drawShip(
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  [r, g, b]: readonly number[],
): void {
  const w = SHIP_WIDTH;
  const h = SHIP_LENGTH;
  const c = x + w / 2;
  context.save();
  context.beginPath();
  context.moveTo(c, y + 2);
  context.quadraticCurveTo(x + w - 2, y + 14, x + w - 2, y + 26);
  context.lineTo(x + w - 2, y + h - 8);
  context.quadraticCurveTo(x + w - 2, y + h - 2, x + w - 8, y + h - 2);
  context.lineTo(x + 8, y + h - 2);
  context.quadraticCurveTo(x + 2, y + h - 2, x + 2, y + h - 8);
  context.lineTo(x + 2, y + 26);
  context.quadraticCurveTo(x + 2, y + 14, c, y + 2);
  context.closePath();
  context.fillStyle = `rgb(${r}, ${g}, ${b})`;
  context.fill();
  context.lineJoin = 'round';
  context.lineWidth = 4;
  context.strokeStyle = 'rgba(7, 13, 23, 0.88)';
  context.stroke();
  context.restore();
}

export async function buildVesselIconAtlas(baseUrl = '/ships'): Promise<VesselIconAtlas> {
  const canvas = document.createElement('canvas');
  const shipCell = SHIP_WIDTH + 2 * SHIP_PAD;
  canvas.width = CELL * VESSEL_ICON_NAMES.length + RING_CELL + shipCell * VESSEL_TYPE_GROUPS.length;
  canvas.height = Math.max(CELL, RING_CELL, SHIP_LENGTH + 2 * SHIP_PAD);
  const context = canvas.getContext('2d');
  if (!context) throw new Error('2D canvas is not available');
  const mapping = {} as VesselIconAtlas['mapping'];
  const images = await Promise.allSettled(
    VESSEL_ICON_NAMES.map((name) => loadImage(`${baseUrl}/${name}.png`)),
  );
  VESSEL_ICON_NAMES.forEach((name, index) => {
    const x = index * CELL + PADDING;
    const result = images[index];
    if (result?.status === 'fulfilled')
      context.drawImage(result.value, x, PADDING, ICON_SIZE, ICON_SIZE);
    else drawFallbackArrow(context, x, PADDING);
    mapping[name] = {
      x,
      y: PADDING,
      width: ICON_SIZE,
      height: ICON_SIZE,
      anchorX: ICON_SIZE / 2,
      anchorY: ICON_SIZE / 2,
      mask: false,
    };
  });
  const ringX = CELL * VESSEL_ICON_NAMES.length;
  drawDashedRing(context, ringX, SAFETY_COLORS.collisionMedium);
  mapping[DASHED_RING_ICON] = {
    x: ringX,
    y: 0,
    width: RING_CELL,
    height: RING_CELL,
    anchorX: RING_CELL / 2,
    anchorY: RING_CELL / 2,
    mask: false,
  };
  VESSEL_TYPE_GROUPS.forEach((group, index) => {
    const x = ringX + RING_CELL + index * shipCell + SHIP_PAD;
    drawShip(context, x, SHIP_PAD, VESSEL_TYPE_COLORS[group]);
    mapping[shipIconName(group)] = {
      x,
      y: SHIP_PAD,
      width: SHIP_WIDTH,
      height: SHIP_LENGTH,
      anchorX: SHIP_WIDTH / 2,
      anchorY: SHIP_LENGTH / 2,
      mask: false,
    };
  });
  return { url: canvas.toDataURL('image/png'), mapping };
}

/** The atlas, built once per session. */
export function useVesselIconAtlas() {
  return useQuery({
    queryKey: ['map', 'vessel-icon-atlas'],
    queryFn: () => buildVesselIconAtlas(),
    staleTime: Number.POSITIVE_INFINITY,
    gcTime: Number.POSITIVE_INFINITY,
    retry: 1,
  });
}
