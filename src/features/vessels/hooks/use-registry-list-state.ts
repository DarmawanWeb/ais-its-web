import { useCallback, useMemo } from 'react';
import { useSearchParams } from 'react-router';

import {
  type RegistryListState,
  registryStateFromSearch,
  registryStateToSearch,
} from '../lib/registry-browse';

/** Registry browser filters, sort and page kept in the URL (shareable, survives reloads). */
export function useRegistryListState() {
  const [searchParams, setSearchParams] = useSearchParams();
  const key = searchParams.toString();
  const state = useMemo(() => registryStateFromSearch(new URLSearchParams(key)), [key]);
  const update = useCallback(
    (patch: Partial<RegistryListState>) => {
      setSearchParams(
        (current) => {
          const merged = { ...registryStateFromSearch(current), ...patch };
          // Any filter or sort change starts again at the first page.
          if (!('page' in patch)) merged.page = 1;
          return registryStateToSearch(merged, current);
        },
        { replace: true },
      );
    },
    [setSearchParams],
  );
  return { state, update };
}
