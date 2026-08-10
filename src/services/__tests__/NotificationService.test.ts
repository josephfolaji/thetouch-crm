/**
 * @jest-environment node
 */
// Pure-logic tests for the notification scheduler. Pin the iOS-cap
// budget, the 60-day window, the days-before offset, and the
// "don't fire in the past" rule. Side-effecting code paths (applyPlan,
// reschedule) need a real expo-notifications native module and are
// covered by manual QA, not unit tests.

// Stub expo-notifications so importing NotificationService doesn't pull
// in the native module. Only the pure functions are exercised here.
jest.mock('expo-notifications', () => ({
  cancelAllScheduledNotificationsAsync: jest.fn(),
  scheduleNotificationAsync: jest.fn(),
  getPermissionsAsync: jest.fn(),
  requestPermissionsAsync: jest.fn(),
}));

// The transitive imports (SettingsRepository, SpecialDateRepository) pull
// in the real expo-sqlite via db/database.ts. We don't exercise the DB
// here — buildSchedulePlan takes specials as an argument — so stub the
// module with a typed-but-unused shape.
jest.mock('../../db/database', () => ({
  db: {},
  initDatabase: () => {},
}));

import {
  buildSchedulePlan,
  MAX_PENDING_NOTIFICATIONS,
  type ScheduledItem,
} from '../NotificationService';
import type { NotifiableSpecialDate } from '../../repositories/SpecialDateRepository';
import type { Settings } from '../../types';

const NOW = new Date(2026, 4, 19, 8, 0, 0); // May 19, 8am — before 9am default

function makeSettings(overrides: Partial<Settings> = {}): Settings {
  return {
    freq_A: 7,
    freq_B: 30,
    freq_C: 90,
    freq_D: 180,
    daily_reminder_time: '09:00',
    daily_reminder_enabled: false,
    special_date_reminder_days_before: 0,
    max_daily_contacts: 5,
    last_sync_at: null,
    ...overrides,
  };
}

function makeSpecial(
  id: number,
  month: number,
  day: number,
  overrides: Partial<NotifiableSpecialDate> = {}
): NotifiableSpecialDate {
  return {
    id,
    contact_id: 1,
    label: 'Birthday',
    month,
    day,
    year: null,
    notify: 1,
    notification_id: null,
    contact_name: `Person ${id}`,
    ...overrides,
  };
}

function getDailyItem(items: ScheduledItem[]) {
  return items.find((i) => i.kind === 'daily');
}

function getSpecialItems(items: ScheduledItem[]) {
  return items.filter(
    (i): i is Extract<ScheduledItem, { kind: 'special' }> => i.kind === 'special'
  );
}

describe('buildSchedulePlan — daily reminder', () => {
  test('disabled by default → no daily item', () => {
    const plan = buildSchedulePlan(makeSettings(), [], NOW);
    expect(getDailyItem(plan.items)).toBeUndefined();
  });

  test('enabled → one daily item with parsed time', () => {
    const plan = buildSchedulePlan(
      makeSettings({ daily_reminder_enabled: true, daily_reminder_time: '07:30' }),
      [],
      NOW
    );
    const daily = getDailyItem(plan.items);
    expect(daily).toBeDefined();
    expect(daily).toMatchObject({ kind: 'daily', hour: 7, minute: 30 });
  });

  test('handles single-digit HH:MM ("9:5")', () => {
    const plan = buildSchedulePlan(
      makeSettings({ daily_reminder_enabled: true, daily_reminder_time: '9:5' }),
      [],
      NOW
    );
    expect(getDailyItem(plan.items)).toMatchObject({ hour: 9, minute: 5 });
  });

  test('falls back to 09:00 on malformed time', () => {
    const plan = buildSchedulePlan(
      makeSettings({ daily_reminder_enabled: true, daily_reminder_time: 'noon' }),
      [],
      NOW
    );
    expect(getDailyItem(plan.items)).toMatchObject({ hour: 9, minute: 0 });
  });
});

describe('buildSchedulePlan — special dates window', () => {
  test('includes a date within 60-day window', () => {
    const plan = buildSchedulePlan(
      makeSettings(),
      [makeSpecial(1, 5, 25)], // May 25, 6 days from May 19
      NOW
    );
    expect(getSpecialItems(plan.items)).toHaveLength(1);
  });

  test('excludes a date past the 60-day window', () => {
    const plan = buildSchedulePlan(
      makeSettings(),
      [makeSpecial(1, 8, 1)], // Aug 1, ~74 days out
      NOW
    );
    expect(getSpecialItems(plan.items)).toHaveLength(0);
  });

  test('items are sorted by fire time', () => {
    const specials = [
      makeSpecial(1, 6, 15), // ~27 days
      makeSpecial(2, 5, 25), // 6 days
      makeSpecial(3, 7, 1), // ~43 days
    ];
    const plan = buildSchedulePlan(makeSettings(), specials, NOW);
    const fireTimes = getSpecialItems(plan.items).map((s) => s.fireAt.getTime());
    const sorted = [...fireTimes].sort((a, b) => a - b);
    expect(fireTimes).toEqual(sorted);
  });
});

describe('buildSchedulePlan — daysBefore offset', () => {
  test('daysBefore=3 fires 3 calendar days early', () => {
    const plan = buildSchedulePlan(
      makeSettings({ special_date_reminder_days_before: 3 }),
      [makeSpecial(1, 5, 25)], // May 25 — fire on May 22
      NOW
    );
    const items = getSpecialItems(plan.items);
    expect(items).toHaveLength(1);
    expect(items[0].fireAt.getMonth()).toBe(4); // May
    expect(items[0].fireAt.getDate()).toBe(22);
  });

  test('daysBefore would put fire in the past → drop', () => {
    // Today is May 19. Special date is May 20. daysBefore=5 → fire May 15 (past).
    const plan = buildSchedulePlan(
      makeSettings({ special_date_reminder_days_before: 5 }),
      [makeSpecial(1, 5, 20)],
      NOW
    );
    expect(getSpecialItems(plan.items)).toHaveLength(0);
  });

  test('daysBefore=0 fires on the day at reminder time', () => {
    const plan = buildSchedulePlan(
      makeSettings({ daily_reminder_time: '10:00' }),
      [makeSpecial(1, 5, 25)],
      NOW
    );
    const items = getSpecialItems(plan.items);
    expect(items[0].fireAt.getDate()).toBe(25);
    expect(items[0].fireAt.getHours()).toBe(10);
    expect(items[0].fireAt.getMinutes()).toBe(0);
  });
});

describe('buildSchedulePlan — "fire time already passed today"', () => {
  test('special date today, but reminder time already passed → drop', () => {
    const lateMorning = new Date(2026, 4, 19, 11, 0, 0); // 11am, default reminder 9am
    const plan = buildSchedulePlan(
      makeSettings(),
      [makeSpecial(1, 5, 19)], // today
      lateMorning
    );
    expect(getSpecialItems(plan.items)).toHaveLength(0);
  });

  test('special date today, reminder time still in future → schedule', () => {
    const earlyMorning = new Date(2026, 4, 19, 6, 0, 0); // 6am, default reminder 9am
    const plan = buildSchedulePlan(
      makeSettings(),
      [makeSpecial(1, 5, 19)], // today
      earlyMorning
    );
    expect(getSpecialItems(plan.items)).toHaveLength(1);
  });
});

describe('buildSchedulePlan — iOS pending-notification cap', () => {
  test('cap is 60 total (4-slot OS buffer below the hard 64)', () => {
    expect(MAX_PENDING_NOTIFICATIONS).toBe(60);
  });

  test('daily enabled + 70 eligible specials → 1 daily + 59 specials, 11 dropped', () => {
    // Generate 70 specials spread across the 60-day window.
    const specials: NotifiableSpecialDate[] = [];
    for (let i = 0; i < 70; i++) {
      // Day offsets 1..60 cycling; pack multiples on the same day.
      const offset = (i % 60) + 1;
      const target = new Date(NOW);
      target.setDate(target.getDate() + offset);
      specials.push(
        makeSpecial(i + 1, target.getMonth() + 1, target.getDate())
      );
    }
    const plan = buildSchedulePlan(
      makeSettings({ daily_reminder_enabled: true }),
      specials,
      NOW
    );
    expect(plan.items).toHaveLength(60);
    expect(getDailyItem(plan.items)).toBeDefined();
    expect(getSpecialItems(plan.items)).toHaveLength(59);
    expect(plan.droppedDueToCap).toBe(11);
  });

  test('daily disabled + 70 eligible specials → 60 specials, 10 dropped', () => {
    const specials: NotifiableSpecialDate[] = [];
    for (let i = 0; i < 70; i++) {
      const offset = (i % 60) + 1;
      const target = new Date(NOW);
      target.setDate(target.getDate() + offset);
      specials.push(
        makeSpecial(i + 1, target.getMonth() + 1, target.getDate())
      );
    }
    const plan = buildSchedulePlan(makeSettings(), specials, NOW);
    expect(plan.items).toHaveLength(60);
    expect(plan.droppedDueToCap).toBe(10);
  });

  test('cap drops furthest-out items first (nearest dates win)', () => {
    // Two specials: one in 5 days, one in 59 days. Cap to 1 slot via daily.
    // Use 60 dailies via a trick — actually we only have 1 daily max.
    // Instead: stuff 60 specials in slots 1..60, plus one in 61 (outside window).
    // That tests window pruning, not cap. For cap behavior:
    const settings = makeSettings({ daily_reminder_enabled: true }); // 1 slot
    const specials: NotifiableSpecialDate[] = [];
    for (let i = 1; i <= 60; i++) {
      // 60 dates inside the window
      const target = new Date(NOW);
      target.setDate(target.getDate() + i);
      specials.push(
        makeSpecial(i, target.getMonth() + 1, target.getDate())
      );
    }
    const plan = buildSchedulePlan(settings, specials, NOW);
    // 1 daily + 59 nearest specials. The 60th-furthest (largest offset) is dropped.
    const kept = getSpecialItems(plan.items);
    expect(kept).toHaveLength(59);
    // The dropped specialDateId is the one with the largest offset (id=60).
    const keptIds = kept.map((k) => k.specialDateId).sort((a, b) => a - b);
    expect(keptIds).toEqual(Array.from({ length: 59 }, (_, i) => i + 1));
    expect(plan.droppedDueToCap).toBe(1);
  });
});

describe('buildSchedulePlan — content', () => {
  test('special body includes contact name + label', () => {
    const plan = buildSchedulePlan(
      makeSettings(),
      [makeSpecial(1, 5, 25, { label: 'Birthday', contact_name: 'Mom' })],
      NOW
    );
    const item = getSpecialItems(plan.items)[0];
    expect(item.title).toBe('Birthday');
    expect(item.body).toContain('Mom');
    expect(item.body).toContain('Birthday');
  });

  test('daily body is the static "Time to check in" copy', () => {
    const plan = buildSchedulePlan(
      makeSettings({ daily_reminder_enabled: true }),
      [],
      NOW
    );
    const daily = getDailyItem(plan.items);
    expect(daily?.body).toBe('Time to check in with people');
  });
});
