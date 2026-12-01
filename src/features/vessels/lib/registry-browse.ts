import { vesselTypeGroup } from '@/shared/map/vessel-icons';
import type { ApiProblem } from '@/shared/api/problem';
import type { VesselTypeGroup } from '@/shared/theme/tokens';

import {
  REGISTRY_MISSING_FIELDS,
  type RegistryEntryDto,
  type RegistryListParams,
  type RegistryMissingField,
  type RegistrySort,
} from '../api/registry';

/** Columns the registry can be sorted by (the API's allow-list, without `updatedAt`). */
export const REGISTRY_SORTS = ['name', 'built', 'gt', 'dwt'] as const satisfies RegistrySort[];
export type RegistrySortKey = (typeof REGISTRY_SORTS)[number];

export type MmsiFilter = '' | 'with' | 'without';

/** Registry browser state kept in the URL (`?q&type&flag&mmsi&incomplete&sort&order&page&size`). */
export interface RegistryListState {
  search: string;
  typeName: string;
  flagName: string;
  mmsi: MmsiFilter;
  incomplete: boolean;
  sort: RegistrySortKey | '';
  order: 'asc' | 'desc';
  page: number;
  pageSize: number;
}

const PAGE_SIZES = [10, 20, 50, 100];
const FACET_MAX = 120;

export function registryStateFromSearch(params: URLSearchParams): RegistryListState {
  const page = Number(params.get('page') ?? 1);
  const size = Number(params.get('size') ?? 20);
  const sort = params.get('sort') ?? '';
  const mmsi = params.get('mmsi');
  return {
    search: (params.get('q') ?? '').slice(0, 100),
    typeName: (params.get('type') ?? '').slice(0, FACET_MAX),
    flagName: (params.get('flag') ?? '').slice(0, FACET_MAX),
    mmsi: mmsi === 'with' || mmsi === 'without' ? mmsi : '',
    incomplete: params.get('incomplete') === '1',
    sort: (REGISTRY_SORTS as readonly string[]).includes(sort) ? (sort as RegistrySortKey) : '',
    order: params.get('order') === 'desc' ? 'desc' : 'asc',
    page: Number.isInteger(page) && page >= 1 && page <= 1_000_000 ? page : 1,
    pageSize: PAGE_SIZES.includes(size) ? size : 20,
  };
}

/** Writes the state into a copy of `base` (defaults omitted). */
export function registryStateToSearch(
  state: RegistryListState,
  base: URLSearchParams,
): URLSearchParams {
  const next = new URLSearchParams(base);
  const set = (key: string, value: string | null) =>
    value === null ? next.delete(key) : next.set(key, value);
  set('q', state.search.trim() || null);
  set('type', state.typeName || null);
  set('flag', state.flagName || null);
  set('mmsi', state.mmsi || null);
  set('incomplete', state.incomplete ? '1' : null);
  set('sort', state.sort || null);
  set('order', state.sort && state.order === 'desc' ? 'desc' : null);
  set('page', state.page > 1 ? String(state.page) : null);
  set('size', state.pageSize !== 20 ? String(state.pageSize) : null);
  return next;
}

/** Query of `GET /registry` for a state (no sort: name order, or best match with a search). */
export function registryListParams(state: RegistryListState): RegistryListParams {
  const q = state.search.trim();
  return {
    page: state.page,
    pageSize: state.pageSize,
    ...(q ? { q } : {}),
    ...(state.typeName ? { typeName: state.typeName } : {}),
    ...(state.flagName ? { flagName: state.flagName } : {}),
    ...(state.mmsi ? { hasMmsi: state.mmsi === 'with' ? 'true' : 'false' } : {}),
    ...(state.incomplete ? { incomplete: 'true' } : {}),
    ...(state.sort ? { sort: state.sort, order: state.order } : {}),
  };
}

/** The known missing fields of an entry, in the service's order. */
export function missingFieldsOf(
  entry: Pick<RegistryEntryDto, 'missingFields'>,
): RegistryMissingField[] {
  const missing = new Set(entry.missingFields);
  return REGISTRY_MISSING_FIELDS.filter((field) => missing.has(field));
}

/** Live-map colour group of a registry entry (its type name, else its type code). */
export function registryTypeGroup(
  entry: Pick<RegistryEntryDto, 'typeName' | 'type'>,
): VesselTypeGroup {
  return vesselTypeGroup(entry.typeName ?? entry.type);
}

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

/**
 * The other registry entry a `409` names (its id in a problem member or in `detail`), so the
 * page can link to it; null when the problem does not name one.
 */
export function conflictingEntryId(problem: ApiProblem, ownId: string): string | null {
  const candidates = [
    ...Object.values(problem.extensions).filter(
      (value): value is string => typeof value === 'string',
    ),
    problem.detail ?? '',
  ];
  for (const text of candidates) {
    const id = UUID.exec(text)?.[0];
    if (id && id.toLowerCase() !== ownId.toLowerCase()) return id.toLowerCase();
  }
  return null;
}

/** The form field a `409` points at (MMSI or IMO number). */
export function conflictField(problem: ApiProblem): 'mmsi' | 'imo' | null {
  const text = `${problem.code} ${problem.title} ${problem.detail ?? ''}`.toUpperCase();
  if (text.includes('MMSI')) return 'mmsi';
  if (text.includes('IMO')) return 'imo';
  return null;
}
