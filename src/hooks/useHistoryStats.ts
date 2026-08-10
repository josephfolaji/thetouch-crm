// Aggregate stats for the History tab. Counts interactions across windows:
// today / this week / this month / total, plus a per-type breakdown.
// Pure compute over `interactions.created_at + type` lives in
// `src/services/historyCompute.ts` so it can be unit-tested without React.

import { useCallback, useEffect, useMemo, useState } from 'react';
import * as InteractionRepository from '../repositories/InteractionRepository';
import { computeStats, type HistoryStats } from '../services/historyCompute';

export type UseHistoryStats = HistoryStats & { refresh: () => void };

export function useHistoryStats(): UseHistoryStats {
  const [rows, setRows] = useState<{ created_at: string; type: string }[]>(
    () => InteractionRepository.findAllForStats()
  );

  // refresh MUST be memoized — callers depend on its identity in
  // useFocusEffect dep arrays, and a new function each render loops.
  const refresh = useCallback(() => {
    setRows(InteractionRepository.findAllForStats());
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const stats = useMemo(() => computeStats(rows), [rows]);

  // Memoize the return so the spread doesn't fabricate a new object every
  // render. Callers should still depend on `.refresh` specifically when
  // wiring useFocusEffect — see CLAUDE.md hook conventions.
  return useMemo(() => ({ ...stats, refresh }), [stats, refresh]);
}
