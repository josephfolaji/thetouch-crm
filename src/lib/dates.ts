// Local-timezone day helpers. Streak counting and "this week / this month"
// stats both bucket interactions into local calendar days — using UTC would
// shift day boundaries by up to 12 hours and cause off-by-one errors near
// midnight ("logged at 11pm last night doesn't count for yesterday").
//
// `localDayKey` is a stable string key per local day, comparable with === ,
// and sortable lexicographically. Format: 'YYYY-MM-DD'.

import { format, addDays, startOfWeek, startOfMonth } from 'date-fns';

export function localDayKey(iso: string | Date): string {
  const d = typeof iso === 'string' ? new Date(iso) : iso;
  return format(d, 'yyyy-MM-dd');
}

export function todayKey(): string {
  return localDayKey(new Date());
}

export function yesterdayKey(): string {
  return localDayKey(addDays(new Date(), -1));
}

// First-of-week: respects the device locale (Sunday vs Monday). For our
// stats display we just need a stable boundary; `weekStartsOn` defaults
// to 0 (Sunday) which matches US conventions.
export function startOfThisWeek(): Date {
  return startOfWeek(new Date());
}

export function startOfThisMonth(): Date {
  return startOfMonth(new Date());
}

// Parse the user-stored 'HH:MM' time-of-day into hour + minute integers.
// Accepts single-digit forms ('9:00', '9:5') and clamps to valid ranges.
// Falls back to 09:00 on malformed input — the daily reminder time is a
// non-critical default; we'd rather schedule "something sensible" than
// throw and lose the entire reschedule pass.
export function parseTimeOfDay(hhmm: string): { hour: number; minute: number } {
  const m = /^(\d{1,2}):(\d{1,2})$/.exec(hhmm.trim());
  if (!m) return { hour: 9, minute: 0 };
  return {
    hour: Math.max(0, Math.min(23, Number(m[1]))),
    minute: Math.max(0, Math.min(59, Number(m[2]))),
  };
}

// "Days until next occurrence of (month, day)" — birthdays/anniversaries.
// month is 1-indexed (1–12), day is 1–31. If today's date matches, returns 0.
//
// Counts CALENDAR DAYS between today and the next occurrence, not wall-
// clock 24h chunks. "11pm today vs midnight tomorrow" must return 1, not
// 0 — Phase 5's notification scheduler depends on this to fire on the
// right calendar day.
//
// Feb 29 in non-leap years: JavaScript's Date constructor rolls Feb 29
// forward to Mar 1. We accept that rule explicitly — a Feb-29 birthday
// reminds on Mar 1 in non-leap years. Documented here so the next reader
// doesn't "fix" it to Feb 28.
export function daysUntilNextOccurrence(
  month: number,
  day: number,
  now: Date = new Date()
): number {
  const thisYear = now.getFullYear();
  let target = new Date(thisYear, month - 1, day);
  // If today is already past this year's date, roll to next year.
  // Compare via local-day keys so the boundary is midnight local.
  if (localDayKey(target) < localDayKey(now)) {
    target = new Date(thisYear + 1, month - 1, day);
  }

  // Strip wall-clock time on both ends and diff in calendar days.
  const startOfToday = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate()
  ).getTime();
  const startOfTarget = new Date(
    target.getFullYear(),
    target.getMonth(),
    target.getDate()
  ).getTime();
  return Math.round((startOfTarget - startOfToday) / 86_400_000);
}
