/**
 * @jest-environment node
 */
// Settings store JSON-encoded values. The bug-prone areas are:
//   - falsy values (false, 0, null) round-tripping without being collapsed
//     to defaults by `??` or `||`
//   - daily_reminder_enabled specifically — CLAUDE.md flags this one
//   - getAll() returning sane defaults when keys are missing

jest.mock('../../db/database', () => {
  const { mockDb } = require('../../db/__tests__/testDb');
  return { db: mockDb, initDatabase: () => {} };
});

import { initTestDb } from '../../db/__tests__/testDb';
import * as SettingsRepository from '../SettingsRepository';

beforeEach(async () => {
  await initTestDb();
});

describe('SettingsRepository', () => {
  test('schema seeds all expected defaults', () => {
    const s = SettingsRepository.getAll();
    expect(s.freq_A).toBe(7);
    expect(s.freq_B).toBe(30);
    expect(s.freq_C).toBe(90);
    expect(s.freq_D).toBe(180);
    expect(s.daily_reminder_time).toBe('09:00');
    expect(s.daily_reminder_enabled).toBe(false);
    expect(s.max_daily_contacts).toBe(5);
    expect(s.special_date_reminder_days_before).toBe(0);
    expect(s.last_sync_at).toBeNull();
  });

  test('set/get round-trips a boolean false (the classic falsy-coalesce trap)', () => {
    SettingsRepository.set('daily_reminder_enabled', false);
    // get<T>() must return literal false, NOT null and NOT the default.
    expect(SettingsRepository.get<boolean>('daily_reminder_enabled')).toBe(false);
    expect(SettingsRepository.getAll().daily_reminder_enabled).toBe(false);
  });

  test('set/get round-trips boolean true', () => {
    SettingsRepository.set('daily_reminder_enabled', true);
    expect(SettingsRepository.get<boolean>('daily_reminder_enabled')).toBe(true);
    expect(SettingsRepository.getAll().daily_reminder_enabled).toBe(true);
  });

  test('set/get round-trips numbers, strings, and null', () => {
    SettingsRepository.set('freq_A', 14);
    SettingsRepository.set('daily_reminder_time', '07:30');
    SettingsRepository.set('last_sync_at', null);

    const s = SettingsRepository.getAll();
    expect(s.freq_A).toBe(14);
    expect(s.daily_reminder_time).toBe('07:30');
    expect(s.last_sync_at).toBeNull();
  });

  test('set acts as upsert (INSERT OR REPLACE)', () => {
    SettingsRepository.set('max_daily_contacts', 10);
    SettingsRepository.set('max_daily_contacts', 3);
    expect(SettingsRepository.getAll().max_daily_contacts).toBe(3);
  });

  test('get returns null for an unknown key (not undefined)', () => {
    // The repo's contract is null; downstream code does `row === null` checks.
    expect(SettingsRepository.get('does_not_exist')).toBeNull();
  });
});
