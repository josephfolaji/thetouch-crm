// Streak counter over interaction history.
//
// Rule (DO NOT "fix" later):
//   - A "day" is a local-timezone calendar day (see lib/dates.ts).
//   - Multiple logs the same day count as one streak day.
//   - The streak is ALIVE while today has no log yet — the rule is
//     "consecutive days ending at today OR yesterday." It only breaks
//     when a full local day passes with zero logs (i.e. neither
//     yesterday nor today have any). Avoids "broke streak before noon".
//
// Pure compute lives in `src/services/historyCompute.ts` — testable
// without React.

import { useCallback, useEffect, useMemo, useState } from 'react';
import * as InteractionRepository from '../repositories/InteractionRepository';
import { computeStreak, type StreakSummary } from '../services/historyCompute';

export type UseStreakCalculator = StreakSummary & { refresh: () => void };

export function useStreakCalculator(): UseStreakCalculator {
  const [dates, setDates] = useState(() => InteractionRepository.findAllDates());

  const refresh = useCallback(() => {
    setDates(InteractionRepository.findAllDates());
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const summary = useMemo(() => computeStreak(dates), [dates]);
  return useMemo(() => ({ ...summary, refresh }), [summary, refresh]);
}
