// Junction table operations for the many-to-many contacts ↔ tags relationship.
// UNIQUE(contact_id, tag_id) is enforced at the DB level, so assigning the
// same tag twice is a no-op (INSERT OR IGNORE).

import { db } from '../db/database';
import type { Contact, Tag } from '../types';

// All tags assigned to a single contact.
export function findTagsByContactId(contactId: number): Tag[] {
  return db.getAllSync<Tag>(
    `SELECT t.*
     FROM tags t
     INNER JOIN contact_tags ct ON ct.tag_id = t.id
     WHERE ct.contact_id = ?
     ORDER BY t.name COLLATE NOCASE ASC`,
    [contactId]
  );
}

// All non-orphaned contacts that have a specific tag. Used for the
// tag-filtered call list (Phase 4) and any tag-driven UI. Orphans are
// filtered here so callers don't have to remember.
export function findContactsByTagId(tagId: number): Contact[] {
  return db.getAllSync<Contact>(
    `SELECT c.*
     FROM contacts c
     INNER JOIN contact_tags ct ON ct.contact_id = c.id
     WHERE ct.tag_id = ? AND c.is_orphaned = 0
     ORDER BY c.display_name COLLATE NOCASE ASC`,
    [tagId]
  );
}

export function assign(contactId: number, tagId: number): void {
  db.runSync(
    'INSERT OR IGNORE INTO contact_tags (contact_id, tag_id) VALUES (?, ?)',
    [contactId, tagId]
  );
}

export function unassign(contactId: number, tagId: number): void {
  db.runSync(
    'DELETE FROM contact_tags WHERE contact_id = ? AND tag_id = ?',
    [contactId, tagId]
  );
}

// Remove all tag assignments for a contact (e.g. before re-assigning).
export function removeAllForContact(contactId: number): void {
  db.runSync('DELETE FROM contact_tags WHERE contact_id = ?', [contactId]);
}
