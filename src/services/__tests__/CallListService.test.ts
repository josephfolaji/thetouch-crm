/**
 * @jest-environment node
 */
// CallListService is pure JS over a single repo read, but it does drive
// the Today screen, so a regression here would be very visible. Coverage:
//   - inclusion rule (priority != 'none', not orphaned, due by frequency)
//   - sort (priority A→D, then most-overdue first within a bucket)
//   - cap (settings.max_daily_contacts)
//   - never-contacted contacts treated as "most overdue"
//   - tag filter goes through ContactTagRepository (which already filters orphans)

jest.mock('../../db/database', () => {
  const { mockDb } = require('../../db/__tests__/testDb');
  return { db: mockDb, initDatabase: () => {} };
});

import { initTestDb } from '../../db/__tests__/testDb';
import * as ContactRepository from '../../repositories/ContactRepository';
import * as TagRepository from '../../repositories/TagRepository';
import * as ContactTagRepository from '../../repositories/ContactTagRepository';
import * as CallListService from '../CallListService';
import type { InsertContact, Priority, Settings } from '../../types';

const NOW_ISO = '2026-05-18T12:00:00.000Z';
const NOW_MS = new Date(NOW_ISO).getTime();
const DAY = 86_400_000;

const SETTINGS: Settings = {
  freq_A: 7,
  freq_B: 30,
  freq_C: 90,
  freq_D: 180,
  daily_reminder_time: '09:00',
  daily_reminder_enabled: false,
  special_date_reminder_days_before: 0,
  max_daily_contacts: 5,
  last_sync_at: null,
};

function daysAgoIso(days: number): string {
  return new Date(NOW_MS - days * DAY).toISOString();
}

function seedContact(
  name: string,
  priority: Priority,
  daysSinceLast: number | null,
  overrides: Partial<InsertContact> = {}
): number {
  return ContactRepository.insertOrIgnore({
    device_contact_id: `dev-${name}`,
    display_name: name,
    phone_number: null,
    email: null,
    fingerprint: null,
    priority,
    is_favourite: 0,
    is_orphaned: 0,
    note: null,
    last_contacted_at: daysSinceLast === null ? null : daysAgoIso(daysSinceLast),
    created_at: NOW_ISO,
    updated_at: NOW_ISO,
    ...overrides,
  });
}

beforeEach(async () => {
  await initTestDb();
});

describe('CallListService.generate (common filter)', () => {
  test('excludes priority=none', () => {
    seedContact('Nobody', 'none', null);
    const list = CallListService.generate({ kind: 'common' }, SETTINGS, NOW_MS);
    expect(list).toHaveLength(0);
  });

  test('excludes orphaned contacts', () => {
    const id = seedContact('GhostA', 'A', 100);
    ContactRepository.markOrphaned(id);
    const list = CallListService.generate({ kind: 'common' }, SETTINGS, NOW_MS);
    expect(list).toHaveLength(0);
  });

  test('includes only contacts past their priority frequency window', () => {
    seedContact('FreshA', 'A', 3);   // not due (3 < 7)
    seedContact('DueA',   'A', 10);  // due (10 >= 7)
    seedContact('FreshB', 'B', 20);  // not due (20 < 30)
    seedContact('DueB',   'B', 45);  // due (45 >= 30)

    const list = CallListService.generate({ kind: 'common' }, SETTINGS, NOW_MS);
    const names = list.map((e) => e.contact.display_name);
    expect(names).toEqual(expect.arrayContaining(['DueA', 'DueB']));
    expect(names).not.toEqual(expect.arrayContaining(['FreshA', 'FreshB']));
  });

  test('never-contacted contacts are always included', () => {
    seedContact('NeverA', 'A', null);
    const list = CallListService.generate({ kind: 'common' }, SETTINGS, NOW_MS);
    expect(list).toHaveLength(1);
    expect(list[0].daysSinceContact).toBeNull();
  });

  test('sorts by priority A→D, then most-overdue first within a bucket', () => {
    seedContact('A_5overdue',  'A', 12); // 12 - 7 = 5 overdue
    seedContact('A_20overdue', 'A', 27); // 27 - 7 = 20 overdue
    seedContact('B_due',       'B', 30); // 0 overdue
    seedContact('D_due',       'D', 180);

    const list = CallListService.generate({ kind: 'common' }, SETTINGS, NOW_MS);
    expect(list.map((e) => e.contact.display_name)).toEqual([
      'A_20overdue',
      'A_5overdue',
      'B_due',
      'D_due',
    ]);
  });

  test('never-contacted ranks above merely-overdue within the same priority', () => {
    seedContact('A_never',     'A', null);
    seedContact('A_overdue',   'A', 100);

    const list = CallListService.generate({ kind: 'common' }, SETTINGS, NOW_MS);
    expect(list.map((e) => e.contact.display_name)).toEqual([
      'A_never',
      'A_overdue',
    ]);
  });

  test('caps the list at settings.max_daily_contacts', () => {
    for (let i = 0; i < 10; i++) {
      seedContact(`A${i}`, 'A', 100 + i);
    }
    const list = CallListService.generate(
      { kind: 'common' },
      { ...SETTINGS, max_daily_contacts: 3 },
      NOW_MS
    );
    expect(list).toHaveLength(3);
  });

  test('max_daily_contacts < 1 is coerced to 1 (never an empty cap)', () => {
    seedContact('A1', 'A', 100);
    seedContact('A2', 'A', 200);
    const list = CallListService.generate(
      { kind: 'common' },
      { ...SETTINGS, max_daily_contacts: 0 },
      NOW_MS
    );
    expect(list).toHaveLength(1);
  });
});

describe('CallListService.generate (tag filter)', () => {
  test('only includes contacts assigned to the chosen tag', () => {
    const cFamily = seedContact('Mom',     'A', 100);
    const cWork   = seedContact('Boss',    'A', 100);
    const family = TagRepository.create('Family', null);
    ContactTagRepository.assign(cFamily, family);
    void cWork;

    const list = CallListService.generate(
      { kind: 'tag', tagId: family },
      SETTINGS,
      NOW_MS
    );
    expect(list).toHaveLength(1);
    expect(list[0].contact.display_name).toBe('Mom');
  });

  test('tag filter still excludes orphans and priority=none', () => {
    const tagId = TagRepository.create('Family', null);
    const orphan = seedContact('Orphan', 'A', 100);
    const noPri  = seedContact('NoPri',  'none', 100);
    const ok     = seedContact('Ok',     'A', 100);
    ContactTagRepository.assign(orphan, tagId);
    ContactTagRepository.assign(noPri,  tagId);
    ContactTagRepository.assign(ok,     tagId);
    ContactRepository.markOrphaned(orphan);

    const list = CallListService.generate(
      { kind: 'tag', tagId },
      SETTINGS,
      NOW_MS
    );
    expect(list).toHaveLength(1);
    expect(list[0].contact.display_name).toBe('Ok');
  });
});
