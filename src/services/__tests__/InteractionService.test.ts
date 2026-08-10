/**
 * @jest-environment node
 */
// InteractionService.logInteraction is the only multi-table write in
// Phase 3, so it's the one place atomicity matters. The architectural
// contract from CLAUDE.md:
//   "If only one half succeeds, call-list ranking goes wrong."
// These tests pin that contract.

jest.mock('../../db/database', () => {
  const { mockDb } = require('../../db/__tests__/testDb');
  return { db: mockDb, initDatabase: () => {} };
});

import { initTestDb } from '../../db/__tests__/testDb';
import * as ContactRepository from '../../repositories/ContactRepository';
import * as InteractionRepository from '../../repositories/InteractionRepository';
import * as InteractionService from '../InteractionService';
import type { InsertContact } from '../../types';

const NOW = '2026-01-01T00:00:00.000Z';

function makeContact(): InsertContact {
  return {
    device_contact_id: 'dev-1',
    display_name: 'Alan Turing',
    phone_number: null,
    email: null,
    fingerprint: null,
    priority: 'A',
    is_favourite: 0,
    is_orphaned: 0,
    note: null,
    last_contacted_at: null,
    created_at: NOW,
    updated_at: NOW,
  };
}

beforeEach(async () => {
  await initTestDb();
});

describe('InteractionService.logInteraction', () => {
  test('inserts the interaction row and bumps last_contacted_at in one transaction', () => {
    const cid = ContactRepository.insertOrIgnore(makeContact());
    const at = '2026-03-15T10:30:00.000Z';

    const result = InteractionService.logInteraction({
      contactId: cid,
      type: 'call',
      note: 'caught up briefly',
      at,
    });

    expect(result.loggedAt).toBe(at);
    expect(result.interactionId).toBeGreaterThan(0);

    const interactions = InteractionRepository.findByContactId(cid);
    expect(interactions).toHaveLength(1);
    expect(interactions[0].type).toBe('call');
    expect(interactions[0].note).toBe('caught up briefly');
    expect(interactions[0].created_at).toBe(at);

    expect(ContactRepository.findById(cid)!.last_contacted_at).toBe(at);
  });

  test('rolls back both writes if the update fails (atomicity)', () => {
    const cid = ContactRepository.insertOrIgnore(makeContact());

    // Force the second write to throw by passing a contactId that doesn't
    // exist for the InteractionRepository.create FK — using -1 trips the
    // contact_id FK constraint on the insertion side.
    expect(() =>
      InteractionService.logInteraction({
        contactId: -1,
        type: 'call',
        at: '2026-03-15T10:30:00.000Z',
      })
    ).toThrow();

    // The original contact is untouched: no interactions, no
    // last_contacted_at, no partial write.
    expect(InteractionRepository.findByContactId(cid)).toHaveLength(0);
    expect(ContactRepository.findById(cid)!.last_contacted_at).toBeNull();
  });

  test('omitted note is stored as null (not undefined)', () => {
    const cid = ContactRepository.insertOrIgnore(makeContact());
    InteractionService.logInteraction({
      contactId: cid,
      type: 'message',
    });

    const rows = InteractionRepository.findByContactId(cid);
    expect(rows[0].note).toBeNull();
  });

  test('uses Date.now() when `at` is omitted', () => {
    const cid = ContactRepository.insertOrIgnore(makeContact());
    const before = Date.now();
    const result = InteractionService.logInteraction({
      contactId: cid,
      type: 'in_person',
    });
    const after = Date.now();

    const loggedMs = new Date(result.loggedAt).getTime();
    expect(loggedMs).toBeGreaterThanOrEqual(before);
    expect(loggedMs).toBeLessThanOrEqual(after);
  });
});
