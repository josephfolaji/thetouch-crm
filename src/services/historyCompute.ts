// Pure aggregation logic for the History tab. Lives in services/ so it's
// testable without a React renderer. Two functions:
//   - computeStats   → today / week / month / total + per-type counts
//   - computeStreak  → current streak (today-or-yesterday grace window)
//                      + longest streak + total unique days logged
//
// Streak rule reminder (CLAUDE.md §Phase 5): a "day" is a local calendar
// day. The streak stays alive while today is unlogged — it only breaks
// when both yesterday and today have zero logs. "Broke streak before
// noon" is a UX bug we explicitly avoid.

import { addDays } from 'date-fns';
import {
  localDayKey,
  todayKey,
  startOfThisWeek,
  startOfThisMonth,
} from '../lib/dates';
import type { InteractionType } from '../types';

export type HistoryStats = {
  today: number;
  thisWeek: number;
  thisMonth: number;
  total: number;
  byType: Record<InteractionType, number>;
};

export type StreakSummary = {
  currentStreak: number;
  longestStreak: number;
  totalDaysLogged: number;
};

function parseLocalDayKey(key: string): Date {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d);
}

const EMPTY_BY_TYPE: Record<InteractionType, number> = {
  call: 0,
  message: 0,
  email: 0,
  in_person: 0,
  other: 0,
};

export function computeStats(
  rows: { created_at: string; type: string }[],
  now: Date = new Date()
): HistoryStats {
  const today = localDayKey(now);
  const weekStart = startOfThisWeek().getTime();
  const monthStart = startOfThisMonth().getTime();
  const byType: Record<InteractionType, number> = { ...EMPTY_BY_TYPE };
  let todayCount = 0;
  let weekCount = 0;
  let monthCount = 0;

  for (const r of rows) {
    const t = new Date(r.created_at).getTime();
    if (localDayKey(r.created_at) === today) todayCount++;
    if (t >= weekStart) weekCount++;
    if (t >= monthStart) monthCount++;
    if (r.type in byType) {
      byType[r.type as InteractionType]++;
    } else {
      // Legacy types that were renamed/removed get tallied as 'other'
      // so the per-type totals still reconcile with the grand total.
      byType.other++;
    }
  }

  return {
    today: todayCount,
    thisWeek: weekCount,
    thisMonth: monthCount,
    total: rows.length,
    byType,
  };
}

export function computeStreak(
  dates: { created_at: string }[],
  now: Date = new Date()
): StreakSummary {
  if (dates.length === 0) {
    return { currentStreak: 0, longestStreak: 0, totalDaysLogged: 0 };
  }

  // Unique local days, sorted ascending.
  const dayKeys = Array.from(
    new Set(dates.map((d) => localDayKey(d.created_at)))
  ).sort();
  const daySet = new Set(dayKeys);

  // ── currentStreak ────────────────────────────────────────────────────
  // Anchor: if today is logged, count from today. If only yesterday is
  // logged, count from yesterday (grace period). If neither, streak is 0.
  const today = localDayKey(now);
  const yesterday = localDayKey(addDays(now, -1));

  let cursor: Date | null = null;
  if (daySet.has(today)) cursor = now;
  else if (daySet.has(yesterday)) cursor = addDays(now, -1);

  let currentStreak = 0;
  while (cursor !== null && daySet.has(localDayKey(cursor))) {
    currentStreak++;
    cursor = addDays(cursor, -1);
  }

  // ── longestStreak ────────────────────────────────────────────────────
  // Parse the YYYY-MM-DD key as local midnight, not UTC midnight.
  // `new Date('2026-05-17')` would interpret as UTC, which in any
  // negative-offset timezone shifts the day before formatting and the
  // increment check silently fails (longestStreak frozen at 1).
  let longestStreak = 0;
  let runLength = 0;
  let prevKey: string | null = null;
  for (const key of dayKeys) {
    if (prevKey === null) {
      runLength = 1;
    } else {
      const expectedNext = localDayKey(addDays(parseLocalDayKey(prevKey), 1));
      runLength = key === expectedNext ? runLength + 1 : 1;
    }
    if (runLength > longestStreak) longestStreak = runLength;
    prevKey = key;
  }

  return {
    currentStreak,
    longestStreak,
    totalDaysLogged: dayKeys.length,
  };
}

// Re-export so callers don't need to dig into lib/dates for the same key.
export { todayKey };
