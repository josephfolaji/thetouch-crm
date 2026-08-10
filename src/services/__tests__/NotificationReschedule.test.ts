/**
 * @jest-environment node
 */
// Side-effect tests for NotificationService.reschedule and applyPlan.
// We mock expo-notifications + the repos so the coordinator's branches
// (permission-denied, granted, concurrent calls) can be exercised
// without touching native code.
//
// Mock factories are created with INLINE jest.fn() values — referencing
// outer `const` mocks from the factory does not work because jest hoists
// jest.mock above all const declarations and the bindings are unresolved
// when the factory runs. We grab handles to the mocks *after* importing.

jest.mock('expo-notifications', () => ({
  cancelAllScheduledNotificationsAsync: jest.fn(),
  scheduleNotificationAsync: jest.fn(),
  getPermissionsAsync: jest.fn(),
  requestPermissionsAsync: jest.fn(),
  SchedulableTriggerInputTypes: {
    CALENDAR: 'calendar',
    DAILY: 'daily',
    WEEKLY: 'weekly',
    MONTHLY: 'monthly',
    YEARLY: 'yearly',
    DATE: 'date',
    TIME_INTERVAL: 'timeInterval',
  },
}));

jest.mock('../../db/database', () => ({
  db: {},
  initDatabase: () => {},
}));

jest.mock('../../repositories/SettingsRepository', () => ({
  getAll: jest.fn(),
}));

jest.mock('../../repositories/SpecialDateRepository', () => ({
  findAllNotifiableWithContact: jest.fn(),
}));

import * as Notifications from 'expo-notifications';
import * as NotificationService from '../NotificationService';
import * as SettingsRepository from '../../repositories/SettingsRepository';
import * as SpecialDateRepository from '../../repositories/SpecialDateRepository';

const mockCancelAll = Notifications.cancelAllScheduledNotificationsAsync as jest.Mock;
const mockSchedule = Notifications.scheduleNotificationAsync as jest.Mock;
const mockGetPermissions = Notifications.getPermissionsAsync as jest.Mock;
const mockGetAll = SettingsRepository.getAll as jest.Mock;
const mockFindSpecials =
  SpecialDateRepository.findAllNotifiableWithContact as jest.Mock;

const defaultSettings = {
  freq_A: 7,
  freq_B: 30,
  freq_C: 90,
  freq_D: 180,
  daily_reminder_time: '09:00',
  daily_reminder_enabled: true,
  special_date_reminder_days_before: 0,
  max_daily_contacts: 5,
  last_sync_at: null,
};

beforeEach(() => {
  mockCancelAll.mockReset().mockResolvedValue(undefined);
  mockSchedule.mockReset().mockResolvedValue('id');
  mockGetPermissions.mockReset();
  mockGetAll.mockReset().mockReturnValue(defaultSettings);
  mockFindSpecials.mockReset().mockReturnValue([]);
});

describe('NotificationService.reschedule — permission gating', () => {
  test('permission not granted → cancel any leftovers and bail (no schedule calls)', async () => {
    mockGetPermissions.mockResolvedValue({ granted: false, canAskAgain: true });

    await NotificationService.reschedule();

    expect(mockCancelAll).toHaveBeenCalledTimes(1);
    expect(mockSchedule).not.toHaveBeenCalled();
  });

  test('permission granted → cancel + schedule the daily reminder', async () => {
    mockGetPermissions.mockResolvedValue({ granted: true, canAskAgain: false });

    await NotificationService.reschedule();

    expect(mockCancelAll).toHaveBeenCalledTimes(1);
    expect(mockSchedule).toHaveBeenCalledTimes(1);
    expect(mockSchedule.mock.calls[0][0].trigger).toMatchObject({
      type: 'daily',
      hour: 9,
      minute: 0,
    });
  });

  test('schedules a date trigger for each eligible special', async () => {
    mockGetPermissions.mockResolvedValue({ granted: true, canAskAgain: false });
    mockGetAll.mockReturnValue({
      ...defaultSettings,
      daily_reminder_enabled: false,
    });

    const future = new Date();
    future.setDate(future.getDate() + 10);
    mockFindSpecials.mockReturnValue([
      {
        id: 1,
        contact_id: 1,
        label: 'Birthday',
        month: future.getMonth() + 1,
        day: future.getDate(),
        year: null,
        notify: 1,
        notification_id: null,
        contact_name: 'Mom',
      },
    ]);

    await NotificationService.reschedule();

    expect(mockSchedule).toHaveBeenCalledTimes(1);
    expect(mockSchedule.mock.calls[0][0].trigger).toMatchObject({ type: 'date' });
    expect(mockSchedule.mock.calls[0][0].content.title).toBe('Birthday');
  });
});

describe('NotificationService.reschedule — concurrency lock', () => {
  test('concurrent calls coalesce: 5 rapid calls → at most 2 full passes', async () => {
    // Slow the permission check so several concurrent reschedules pile up.
    let resolveGate: () => void = () => {};
    const gate = new Promise<void>((r) => {
      resolveGate = r;
    });
    mockGetPermissions.mockImplementation(async () => {
      await gate;
      return { granted: true, canAskAgain: false };
    });

    // Fire 5 reschedules without awaiting. The first acquires the lock;
    // the rest see inFlight and mark pendingRerun = true (only one
    // follow-up pass should run, not four).
    const a = NotificationService.reschedule();
    const b = NotificationService.reschedule();
    const c = NotificationService.reschedule();
    const d = NotificationService.reschedule();
    const e = NotificationService.reschedule();

    resolveGate();
    await Promise.all([a, b, c, d, e]);

    expect(mockCancelAll.mock.calls.length).toBeLessThanOrEqual(2);
    expect(mockCancelAll.mock.calls.length).toBeGreaterThanOrEqual(1);
  });

  test('subsequent reschedule after lock release runs normally', async () => {
    mockGetPermissions.mockResolvedValue({ granted: true, canAskAgain: false });

    await NotificationService.reschedule();
    expect(mockCancelAll).toHaveBeenCalledTimes(1);

    await NotificationService.reschedule();
    expect(mockCancelAll).toHaveBeenCalledTimes(2);
  });
});
