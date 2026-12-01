import { keepPreviousData, type QueryClient, useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';

import type {
  RegistryControllerListParams,
  RegistryControllerListSort,
  RegistryEntryDto,
  RegistryEntryDtoMissingFieldsItem,
  RegistryFacetDto,
  RegistryFacetsDto,
  UpdateRegistryEntryDto,
} from '@/shared/api/generated/fleet/model';
import {
  getRegistryControllerGetEntryQueryKey,
  useRegistryControllerFacets,
  useRegistryControllerGetEntry,
  useRegistryControllerList,
  useRegistryControllerRemoveEntryPhoto,
  useRegistryControllerUpdateEntry,
  useRegistryControllerUploadEntryPhoto,
} from '@/shared/api/generated/fleet/registry/registry';

/**
 * Ship registry browser (fleet service, `GET /registry`, `/registry/facets`,
 * `/registry/entries/:id`). The registry is the platform's global reference list (161 000 legacy
 * entries): readable with `vessel:read`, editable with `reference:write` (super_admin).
 */

export type { RegistryEntryDto, RegistryFacetDto, RegistryFacetsDto, UpdateRegistryEntryDto };
export type RegistryListParams = RegistryControllerListParams;
export type RegistrySort = RegistryControllerListSort;
export type RegistryMissingField = RegistryEntryDtoMissingFieldsItem;

/** Particulars the service lists as missing (`missingFields`), in its order. */
export const REGISTRY_MISSING_FIELDS = [
  'mmsi',
  'imo',
  'typeName',
  'flagName',
  'built',
  'gt',
  'dwt',
  'loa',
  'beam',
] as const satisfies readonly RegistryMissingField[];

const REGISTRY_PATH = '/api/v2/registry';
const isRegistryKey = (key: readonly unknown[]) =>
  typeof key[0] === 'string' && key[0].startsWith(REGISTRY_PATH);

/** One page of the registry; keeps the previous page while the next one loads. */
export function useRegistryList(params: RegistryListParams) {
  return useRegistryControllerList(params, {
    query: { placeholderData: keepPreviousData, staleTime: 30_000 },
  });
}

/** Ship types and flags of the registry with their counts (filters, edit suggestions). */
export function useRegistryFacets() {
  return useRegistryControllerFacets({ query: { staleTime: 10 * 60_000 } });
}

/** A registry entry by id (`null`: nothing to load). */
export function useRegistryEntry(id: string | null) {
  return useRegistryControllerGetEntry(id ?? '', {
    query: { enabled: id !== null, staleTime: 30_000 },
  });
}

/** `PATCH /registry/entries/:id` (`reference:write`). */
export const useUpdateRegistryEntry = () => useRegistryControllerUpdateEntry();
/** `POST /registry/entries/:id/photo` (`reference:write`). */
export const useUploadRegistryPhoto = () => useRegistryControllerUploadEntryPhoto();
/** `DELETE /registry/entries/:id/photo` (`reference:write`). */
export const useRemoveRegistryPhoto = () => useRegistryControllerRemoveEntryPhoto();

/** Re-reads every registry query (lists, facets, entries, lookups) — e.g. after a vessel write. */
export function invalidateRegistry(queryClient: QueryClient) {
  return queryClient.invalidateQueries({ predicate: (query) => isRegistryKey(query.queryKey) });
}

/** Keeps the registry caches in step after a write (the entry, lists, facets, lookups). */
export function useRegistryCache() {
  const queryClient = useQueryClient();
  return useCallback(
    (entry: RegistryEntryDto) => {
      const entryKey = getRegistryControllerGetEntryQueryKey(entry.id);
      queryClient.setQueryData(entryKey, entry);
      void queryClient.invalidateQueries({
        predicate: (query) => isRegistryKey(query.queryKey) && query.queryKey[0] !== entryKey[0],
      });
    },
    [queryClient],
  );
}
