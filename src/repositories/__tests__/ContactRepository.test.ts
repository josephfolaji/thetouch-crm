/**
 * @jest-environment node
 */
// Targets the bug-prone surfaces called out in CLAUDE.md / ERRORS.md:
//   - INSERT OR IGNORE on duplicate device_contact_id (must not throw)
//   - Passing undefined for optional params (the repo coerces to null)
//   - is_orphaned round-trip + findAll filtering orphans out
//   - updateLastContacted drives the call-list algorithm — must persist

jest.mock('../../db/database', () => {
  const { mockDb } = require('../../db/__tests__/testDb');
  return { db: mockDb, initDatabase: () => {} };
});

import { initTestDb } from '../../db/__tests__/testDb';
import * as ContactRepository from '../ContactRepository';
import type { InsertContact } from '../../types';

const NOW = '2026-01-01T00:00:00.000Z';

function makeContact(overrides: Partial<InsertContact> = {}): InsertContact {
  return {
    device_contact_id: 'dev-1',
    display_name: 'Ada Lovelace',
    phone_number: '+15551234567',
    email: 'ada@example.com',
    fingerprint: 'fp-1',
    priority: 'B',
    is_favourite: 0,
    is_orphaned: 0,
    note: null,
    last_contacted_at: null,
    created_at: NOW,
    updated_at: NOW,
    ...overrides,
  };
}

beforeEach(async () => {
  await initTestDb();
});

describe('ContactRepository', () => {
  test('insertOrIgnore returns the new row id', () => {
    const id = ContactRepository.insertOrIgnore(makeContact());
    expect(id).toBeGreaterThan(0);
    expect(ContactRepository.count()).toBe(1);
  });

  test('insertOrIgnore on duplicate device_contact_id returns -1 and does not throw', () => {
    // Real-world hit: re-running contact sync after a partial import would
    // crash on UNIQUE without OR IGNORE. This test pins that contract.
    ContactRepository.insertOrIgnore(makeContact());
    const dupe = ContactRepository.insertOrIgnore(makeContact());
    expect(dupe).toBe(-1);
    expect(ContactRepository.count()).toBe(1);
  });

  test('insertOrIgnore coerces undefined optionals to null', () => {
    // expo-sqlite throws on undefined params. The repo's ?? null guards are
    // load-bearing — exercise them explicitly.
    const id = ContactRepository.insertOrIgnore(
      makeContact({
        phone_number: undefined as unknown as null,
        email: undefined as unknown as null,
        fingerprint: undefined as unknown as null,
        note: undefined as unknown as null,
        last_contacted_at: undefined as unknown as null,
      })
    );
    const row = ContactRepository.findById(id);
    expect(row).not.toBeNull();
    expect(row!.phone_number).toBeNull();
    expect(row!.email).toBeNull();
    expect(row!.fingerprint).toBeNull();
    expect(row!.note).toBeNull();
    expect(row!.last_contacted_at).toBeNull();
  });

  test('findAll filters orphans; findAllIncludingOrphans includes them', () => {
    ContactRepository.insertOrIgnore(makeContact({ device_contact_id: 'd1' }));
    const id2 = ContactRepository.insertOrIgnore(
      makeContact({ device_contact_id: 'd2', display_name: 'Orphan' })
    );
    ContactRepository.markOrphaned(id2);

    expect(ContactRepository.findAll()).toHaveLength(1);
    expect(ContactRepository.findAllIncludingOrphans()).toHaveLength(2);
    expect(ContactRepository.findOrphans()).toHaveLength(1);
    expect(ContactRepository.findOrphans()[0].display_name).toBe('Orphan');
  });

  test('unmarkOrphaned clears the flag and rebinds device_contact_id', () => {
    const id = ContactRepository.insertOrIgnore(makeContact());
    ContactRepository.markOrphaned(id);
    ContactRepository.unmarkOrphaned(id, 'dev-1-restored');

    const row = ContactRepository.findById(id);
    expect(row!.is_orphaned).toBe(0);
    expect(row!.device_contact_id).toBe('dev-1-restored');
  });

  test('updateLastContacted persists the timestamp (feeds call-list ranking)', () => {
    const id = ContactRepository.insertOrIgnore(makeContact());
    const ts = '2026-02-15T12:00:00.000Z';
    ContactRepository.updateLastContacted(id, ts);

    expect(ContactRepository.findById(id)!.last_contacted_at).toBe(ts);
  });

  test('search is case-insensitive and excludes orphans', () => {
    ContactRepository.insertOrIgnore(
      makeContact({ device_contact_id: 'a', display_name: 'Grace Hopper' })
    );
    const orphanId = ContactRepository.insertOrIgnore(
      makeContact({ device_contact_id: 'b', display_name: 'Grace Murray' })
    );
    ContactRepository.markOrphaned(orphanId);

    const hits = ContactRepository.search('grace');
    expect(hits).toHaveLength(1);
    expect(hits[0].display_name).toBe('Grace Hopper');
  });
});
