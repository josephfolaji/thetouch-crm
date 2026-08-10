/**
 * @jest-environment node
 */
// Junction-table tests. The bug-prone surfaces here are:
//   - UNIQUE(contact_id, tag_id) — duplicate assign must be a silent no-op
//   - FK CASCADE on contact delete — orphaned join rows would break queries
//   - FK CASCADE on tag delete — same on the other side
//   - findContactsByTagId filters orphans (call-list correctness)

jest.mock('../../db/database', () => {
  const { mockDb } = require('../../db/__tests__/testDb');
  return { db: mockDb, initDatabase: () => {} };
});

import { initTestDb, mockDb } from '../../db/__tests__/testDb';
import * as ContactRepository from '../ContactRepository';
import * as TagRepository from '../TagRepository';
import * as ContactTagRepository from '../ContactTagRepository';
import type { InsertContact } from '../../types';

const NOW = '2026-01-01T00:00:00.000Z';

function makeContact(overrides: Partial<InsertContact> = {}): InsertContact {
  return {
    device_contact_id: `dev-${Math.random()}`,
    display_name: 'Person',
    phone_number: null,
    email: null,
    fingerprint: null,
    priority: 'none',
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

describe('ContactTagRepository', () => {
  test('assign + findTagsByContactId round-trips', () => {
    const cid = ContactRepository.insertOrIgnore(makeContact());
    const tid = TagRepository.create('Family', '#6366f1');

    ContactTagRepository.assign(cid, tid);
    const tags = ContactTagRepository.findTagsByContactId(cid);
    expect(tags).toHaveLength(1);
    expect(tags[0].name).toBe('Family');
  });

  test('assigning the same (contact, tag) twice is a silent no-op (UNIQUE)', () => {
    const cid = ContactRepository.insertOrIgnore(makeContact());
    const tid = TagRepository.create('Friends', null);

    ContactTagRepository.assign(cid, tid);
    expect(() => ContactTagRepository.assign(cid, tid)).not.toThrow();
    expect(ContactTagRepository.findTagsByContactId(cid)).toHaveLength(1);
  });

  test('unassign removes a specific (contact, tag) edge only', () => {
    const cid = ContactRepository.insertOrIgnore(makeContact());
    const t1 = TagRepository.create('Work', null);
    const t2 = TagRepository.create('Gym', null);
    ContactTagRepository.assign(cid, t1);
    ContactTagRepository.assign(cid, t2);

    ContactTagRepository.unassign(cid, t1);
    const remaining = ContactTagRepository.findTagsByContactId(cid);
    expect(remaining).toHaveLength(1);
    expect(remaining[0].name).toBe('Gym');
  });

  test('deleting a contact cascades to contact_tags (FK ON DELETE CASCADE)', () => {
    // Smoke-tests the PRAGMA foreign_keys = ON line in schema.ts. If it
    // ever drops, this test fails immediately.
    const cid = ContactRepository.insertOrIgnore(makeContact());
    const tid = TagRepository.create('Family', null);
    ContactTagRepository.assign(cid, tid);

    mockDb.runSync('DELETE FROM contacts WHERE id = ?', [cid]);

    const orphanedJoinRows = mockDb.getAllSync<{ n: number }>(
      'SELECT COUNT(*) AS n FROM contact_tags WHERE contact_id = ?',
      [cid]
    );
    expect(orphanedJoinRows[0].n).toBe(0);
  });

  test('deleting a tag cascades to contact_tags', () => {
    const cid = ContactRepository.insertOrIgnore(makeContact());
    const tid = TagRepository.create('Family', null);
    ContactTagRepository.assign(cid, tid);

    TagRepository.remove(tid);

    expect(ContactTagRepository.findTagsByContactId(cid)).toHaveLength(0);
  });

  test('findContactsByTagId excludes orphaned contacts', () => {
    const alive = ContactRepository.insertOrIgnore(
      makeContact({ device_contact_id: 'a', display_name: 'Alive' })
    );
    const dead = ContactRepository.insertOrIgnore(
      makeContact({ device_contact_id: 'b', display_name: 'Dead' })
    );
    const tid = TagRepository.create('Family', null);
    ContactTagRepository.assign(alive, tid);
    ContactTagRepository.assign(dead, tid);
    ContactRepository.markOrphaned(dead);

    const found = ContactTagRepository.findContactsByTagId(tid);
    expect(found).toHaveLength(1);
    expect(found[0].display_name).toBe('Alive');
  });

  test('removeAllForContact clears every tag assignment for that contact', () => {
    const cid = ContactRepository.insertOrIgnore(makeContact());
    ContactTagRepository.assign(cid, TagRepository.create('A', null));
    ContactTagRepository.assign(cid, TagRepository.create('B', null));
    ContactTagRepository.assign(cid, TagRepository.create('C', null));

    ContactTagRepository.removeAllForContact(cid);
    expect(ContactTagRepository.findTagsByContactId(cid)).toHaveLength(0);
  });
});
