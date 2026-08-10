// React-side wrapper around CallListService. Auto-generates the list on
// mount and on filter change; exposes a manual refresh for the
// post-mark-as-done flow and the "Refresh" button on the Today screen.
//
// Settings are read once per generation pass — that's intentional.
// Frequency or max-per-day changes show up on the next refresh, not as
// a live re-render storm.

import { useCallback, useEffect, useMemo, useState } from 'react';
import * as CallListService from '../services/CallListService';
import * as SettingsRepository from '../repositories/SettingsRepository';
import type { CallListEntry, CallListFilter } from '../services/CallListService';

export type UseCallList = {
  entries: CallListEntry[];
  refresh: () => void;
  generatedAt: number;
};

export function useCallList(filter: CallListFilter): UseCallList {
  const [entries, setEntries] = useState<CallListEntry[]>([]);
  const [generatedAt, setGeneratedAt] = useState<number>(0);

  // Stable identity of the filter for the effect dep array.
  // Object literals from the caller would re-fire every render; serializing
  // to a primitive avoids that without forcing the caller to memoize.
  const filterKey =
    filter.kind === 'common' ? 'common' : `tag:${filter.tagId}`;

  const refresh = useCallback(() => {
    const settings = SettingsRepository.getAll();
    const now = Date.now();
    setEntries(CallListService.generate(filter, settings, now));
    setGeneratedAt(now);
    // filter is captured via the key dependency below — including it
    // directly would trigger the eslint identity warning anyway.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filterKey]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  // Memoize the wrapper so callers can safely depend on the whole object
  // (e.g. `[callList]` in useFocusEffect) without re-firing every render.
  // Identity only changes when entries/refresh/generatedAt do.
  return useMemo(
    () => ({ entries, refresh, generatedAt }),
    [entries, refresh, generatedAt]
  );
}
