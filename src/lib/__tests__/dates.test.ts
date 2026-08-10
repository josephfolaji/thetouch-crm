/**
 * @jest-environment node
 */
// Pin date-helper behavior, especially the calendar-day arithmetic that
// drives Phase 5's special-date reminders. The previous wall-clock-ms
// implementation was off-by-one near midnight (11pm today vs midnight
// tomorrow returned 0 instead of 1) — these tests guard against a
// regression.

import {
  localDayKey,
  todayKey,
  yesterdayKey,
  daysUntilNextOccurrence,
} from '../dates';

describe('localDayKey', () => {
  test('returns YYYY-MM-DD for a Date', () => {
    const d = new Date(2026, 4, 18, 15, 0, 0);
    expect(localDayKey(d)).toBe('2026-05-18');
  });

  test('accepts ISO strings', () => {
    // Construct via local components so the round-trip is timezone-stable.
    const d = new Date(2026, 4, 18, 15, 0, 0);
    expect(localDayKey(d.toISOString())).toBe('2026-05-18');
  });
});

describe('todayKey / yesterdayKey', () => {
  test('today and yesterday differ by exactly one calendar day', () => {
    // Can't pin "today" without mocking Date globally; just assert the
    // structural contract: both are YYYY-MM-DD and they're consecutive
    // when parsed via the same parser.
    const t = todayKey();
    const y = yesterdayKey();
    expect(t).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(y).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    const [ty, tm, td] = t.split('-').map(Number);
    const [yy, ym, yd] = y.split('-').map(Number);
    const tDate = new Date(ty, tm - 1, td);
    const yDate = new Date(yy, ym - 1, yd);
    expect((tDate.getTime() - yDate.getTime()) / 86_400_000).toBe(1);
  });
});

describe('daysUntilNextOccurrence', () => {
  // Anchor times deliberately chosen to stress the off-by-one fixes:
  //   - late evening (11pm) vs midnight crossover
  //   - same calendar day
  //   - year-boundary roll forward

  test('same calendar day → 0', () => {
    const now = new Date(2026, 4, 18, 15, 0, 0); // May 18, 3pm
    expect(daysUntilNextOccurrence(5, 18, now)).toBe(0);
  });

  test('tomorrow → 1 even when "now" is late evening (the wall-clock bug)', () => {
    const now = new Date(2026, 4, 18, 23, 0, 0); // May 18, 11pm
    expect(daysUntilNextOccurrence(5, 19, now)).toBe(1);
  });

  test('yesterday → rolls to next year', () => {
    const now = new Date(2026, 4, 18, 12, 0, 0); // May 18
    // May 17 has passed → expect ~ a year minus a day.
    const result = daysUntilNextOccurrence(5, 17, now);
    expect(result).toBeGreaterThan(360);
    expect(result).toBeLessThan(370);
  });

  test('a week away → 7', () => {
    const now = new Date(2026, 4, 18, 10, 0, 0); // May 18
    expect(daysUntilNextOccurrence(5, 25, now)).toBe(7);
  });

  test('boundary: midnight today returns 0', () => {
    const now = new Date(2026, 4, 18, 0, 0, 0); // May 18, midnight
    expect(daysUntilNextOccurrence(5, 18, now)).toBe(0);
  });

  test('Feb 29 in non-leap year: JS rolls to Mar 1 (documented behavior)', () => {
    const now = new Date(2026, 1, 27, 12, 0, 0); // Feb 27, 2026 (non-leap)
    // target = new Date(2026, 1, 29) === Mar 1 2026. Mar 1 - Feb 27 = 2.
    expect(daysUntilNextOccurrence(2, 29, now)).toBe(2);
  });

  test('Feb 29 in leap year: stays Feb 29', () => {
    const now = new Date(2028, 1, 27, 12, 0, 0); // Feb 27, 2028 (leap)
    expect(daysUntilNextOccurrence(2, 29, now)).toBe(2);
  });

  test('year boundary: Dec 31 anchor, Jan 1 target → 1', () => {
    const now = new Date(2026, 11, 31, 12, 0, 0); // Dec 31
    expect(daysUntilNextOccurrence(1, 1, now)).toBe(1);
  });
});
