/**
 * @jest-environment node
 */
// Pure-function tests for the History tab's aggregation logic. These ran
// inside the hook files before, where they couldn't be reached from a
// unit test. Extracting to services/ keeps the hooks small and gives us
// coverage on the rules that are easy to get wrong:
//   - local-timezone day bucketing (NOT UTC — see lib/dates.ts)
//   - streak grace period: today-unlogged-yet ≠ broken streak
//   - unknown interaction types fold into 'other'

import { computeStats, computeStreak } from '../historyCompute';

// Anchor "now" mid-afternoon so weekStart/monthStart math is unambiguous.
const NOW = new Date('2026-05-18T15:00:00');

// Pin Date.now() via a controllable Date so startOfThisWeek/Month see
// our NOW. (date-fns reads `new Date()` internally.)
const realDate = Date;
beforeEach(() => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  (global as any).Date = class extends realDate {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    constructor(...args: any[]) {
      if (args.length === 0) {
        super(NOW.getTime());
      } else {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        super(...(args as [any]));
      }
    }
    static now(): number {
      return NOW.getTime();
    }
  };
});
afterEach(() => {
  global.Date = realDate;
});

function iso(date: string): string {
  return new Date(date).toISOString();
}

describe('computeStats', () => {
  test('zero rows → all zero', () => {
    const s = computeStats([], NOW);
    expect(s.today).toBe(0);
    expect(s.thisWeek).toBe(0);
    expect(s.thisMonth).toBe(0);
    expect(s.total).toBe(0);
    expect(s.byType.call).toBe(0);
    expect(s.byType.message).toBe(0);
    expect(s.byType.email).toBe(0);
    expect(s.byType.in_person).toBe(0);
    expect(s.byType.other).toBe(0);
  });

  test('buckets today vs this week vs this month vs all', () => {
    const s = computeStats(
      [
        { created_at: iso('2026-05-18T08:00:00'), type: 'call' }, // today
        { created_at: iso('2026-05-17T10:00:00'), type: 'message' }, // this week (Sun-anchored)
        { created_at: iso('2026-05-05T10:00:00'), type: 'email' }, // this month
        { created_at: iso('2026-04-01T10:00:00'), type: 'in_person' }, // all-time only
      ],
      NOW
    );
    expect(s.today).toBe(1);
    expect(s.thisWeek).toBeGreaterThanOrEqual(1);
    expect(s.thisMonth).toBeGreaterThanOrEqual(2);
    expect(s.total).toBe(4);
  });

  test('per-type breakdown sums to total', () => {
    const s = computeStats(
      [
        { created_at: iso('2026-05-18T08:00:00'), type: 'call' },
        { created_at: iso('2026-05-18T09:00:00'), type: 'call' },
        { created_at: iso('2026-05-18T10:00:00'), type: 'in_person' },
      ],
      NOW
    );
    const sum = Object.values(s.byType).reduce((a, b) => a + b, 0);
    expect(sum).toBe(s.total);
    expect(s.byType.call).toBe(2);
    expect(s.byType.in_person).toBe(1);
  });

  test('unknown types fold into "other" (legacy type rename safety)', () => {
    const s = computeStats(
      [
        { created_at: iso('2026-05-18T08:00:00'), type: 'voicemail' },
        { created_at: iso('2026-05-18T09:00:00'), type: 'gibberish' },
      ],
      NOW
    );
    expect(s.byType.other).toBe(2);
    expect(s.total).toBe(2);
  });
});

describe('computeStreak', () => {
  test('zero rows → zero everything', () => {
    expect(computeStreak([], NOW)).toEqual({
      currentStreak: 0,
      longestStreak: 0,
      totalDaysLogged: 0,
    });
  });

  test('multiple logs the same day count as one streak day', () => {
    const s = computeStreak(
      [
        { created_at: iso('2026-05-18T08:00:00') },
        { created_at: iso('2026-05-18T15:00:00') },
        { created_at: iso('2026-05-18T22:00:00') },
      ],
      NOW
    );
    expect(s.totalDaysLogged).toBe(1);
    expect(s.currentStreak).toBe(1);
    expect(s.longestStreak).toBe(1);
  });

  test('today-unlogged-yet keeps streak alive (yesterday grace period)', () => {
    // Only yesterday is logged; today has nothing yet. The rule says
    // the streak is alive — we never want "broke streak at 9am".
    const s = computeStreak(
      [{ created_at: iso('2026-05-17T20:00:00') }],
      NOW
    );
    expect(s.currentStreak).toBe(1);
  });

  test('current streak counts consecutive days back from anchor', () => {
    const s = computeStreak(
      [
        { created_at: iso('2026-05-18T10:00:00') }, // today
        { created_at: iso('2026-05-17T10:00:00') }, // -1
        { created_at: iso('2026-05-16T10:00:00') }, // -2
        { created_at: iso('2026-05-14T10:00:00') }, // -4 (gap at -3)
      ],
      NOW
    );
    expect(s.currentStreak).toBe(3);
    expect(s.longestStreak).toBe(3);
    expect(s.totalDaysLogged).toBe(4);
  });

  test('no log today AND no log yesterday → currentStreak is 0', () => {
    const s = computeStreak(
      [
        { created_at: iso('2026-05-15T10:00:00') }, // 3 days ago
        { created_at: iso('2026-05-14T10:00:00') },
      ],
      NOW
    );
    expect(s.currentStreak).toBe(0);
    expect(s.longestStreak).toBe(2);
  });

  test('longestStreak finds the longest run anywhere in history', () => {
    const s = computeStreak(
      [
        // 5-day run a month ago
        { created_at: iso('2026-04-01T10:00:00') },
        { created_at: iso('2026-04-02T10:00:00') },
        { created_at: iso('2026-04-03T10:00:00') },
        { created_at: iso('2026-04-04T10:00:00') },
        { created_at: iso('2026-04-05T10:00:00') },
        // 2-day current run
        { created_at: iso('2026-05-17T10:00:00') },
        { created_at: iso('2026-05-18T10:00:00') },
      ],
      NOW
    );
    expect(s.longestStreak).toBe(5);
    expect(s.currentStreak).toBe(2);
  });
});
