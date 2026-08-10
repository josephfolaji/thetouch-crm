// All SQL that touches the `contacts` table lives here.
// Phase 2 will add findDueContacts() for call list generation and
// the full sync diff logic.

import { db } from '../db/database';
import type { Contact, InsertContact } from '../types';

// Default list excludes orphans — they're contacts whose device entry
// was deleted, kept around so the user's interactions/priority/tags survive
// a re-link. Surface them in a dedicated "Orphans" view, never the main list.
export function findAll(): Contact[] {
  return db.getAllSync<Contact>(
    'SELECT * FROM contacts WHERE is_orphaned = 0 ORDER BY display_name COLLATE NOCASE ASC'
  );
}

export function findOrphans(): Contact[] {
  return db.getAllSync<Contact>(
    'SELECT * FROM contacts WHERE is_orphaned = 1 ORDER BY display_name COLLATE NOCASE ASC'
  );
}

// Sync-only: includes orphans. The sync engine needs to see them so it can
// re-link by fingerprint. UI lists must use findAll() (orphans filtered).
export function findAllIncludingOrphans(): Contact[] {
  return db.getAllSync<Contact>('SELECT * FROM contacts');
}

export function findById(id: number): Contact | null {
  return db.getFirstSync<Contact>(
    'SELECT * FROM contacts WHERE id = ?',
    [id]
  );
}

export function findByDeviceContactId(deviceId: string): Contact | null {
  return db.getFirstSync<Contact>(
    'SELECT * FROM contacts WHERE device_contact_id = ?',
    [deviceId]
  );
}

// Phase 2: secondary lookup when device_contact_id changes after device restore.
export function findByFingerprint(fingerprint: string): Contact | null {
  return db.getFirstSync<Contact>(
    'SELECT * FROM contacts WHERE fingerprint = ?',
    [fingerprint]
  );
}

// Escape SQLite LIKE wildcards in user input so a literal '%' or '_' in
// a search box matches itself rather than acting as a wildcard. '\\' is
// the escape char declared via ESCAPE.
function escapeLike(input: string): string {
  return input.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

export function search(query: string): Contact[] {
  return db.getAllSync<Contact>(
    `SELECT * FROM contacts
     WHERE is_orphaned = 0 AND display_name LIKE ? ESCAPE '\\'
     ORDER BY display_name COLLATE NOCASE ASC`,
    [`%${escapeLike(query)}%`]
  );
}

// INSERT OR IGNORE: silently skips if device_contact_id already exists.
// Returns the new row id, or -1 if the row was ignored.
export function insertOrIgnore(contact: InsertContact): number {
  const result = db.runSync(
    `INSERT OR IGNORE INTO contacts
       (device_contact_id, display_name, phone_number, email, fingerprint,
        priority, is_favourite, is_orphaned, note, last_contacted_at,
        created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      contact.device_contact_id,
      contact.display_name,
      contact.phone_number ?? null,
      contact.email       ?? null,
      contact.fingerprint ?? null,
      contact.priority,
      contact.is_favourite,
      contact.is_orphaned,
      contact.note        ?? null,
      contact.last_contacted_at ?? null,
      contact.created_at,
      contact.updated_at,
    ]
  );
  return result.changes > 0 ? result.lastInsertRowId : -1;
}

// Batch insert inside a single exclusive transaction.
// Dramatically faster than individual inserts for large contact books.
export function insertBatch(contacts: InsertContact[]): void {
  // withTransactionSync is expo-sqlite v15's synchronous batch operation.
  // (withExclusiveTransactionAsync is the async variant — don't confuse them.)
  db.withTransactionSync(() => {
    for (const c of contacts) {
      insertOrIgnore(c);
    }
  });
}

// Orphan management — used by the incremental sync when a device contact
// disappears (deletion, account removal, restore mismatch). We never
// hard-delete, since interactions and priority are user data.
export function markOrphaned(id: number): void {
  db.runSync(
    'UPDATE contacts SET is_orphaned = 1, updated_at = ? WHERE id = ?',
    [new Date().toISOString(), id]
  );
}

export function unmarkOrphaned(id: number, newDeviceContactId: string): void {
  db.runSync(
    `UPDATE contacts
     SET is_orphaned = 0, device_contact_id = ?, updated_at = ?
     WHERE id = ?`,
    [newDeviceContactId, new Date().toISOString(), id]
  );
}

export function updatePriority(id: number, priority: Contact['priority']): void {
  db.runSync(
    'UPDATE contacts SET priority = ?, updated_at = ? WHERE id = ?',
    [priority, new Date().toISOString(), id]
  );
}

export function updateFavourite(id: number, isFavourite: boolean): void {
  db.runSync(
    'UPDATE contacts SET is_favourite = ?, updated_at = ? WHERE id = ?',
    [isFavourite ? 1 : 0, new Date().toISOString(), id]
  );
}

export function updateNote(id: number, note: string | null): void {
  db.runSync(
    'UPDATE contacts SET note = ?, updated_at = ? WHERE id = ?',
    [note ?? null, new Date().toISOString(), id]
  );
}

// Called by the sync engine when device contact name/phone/email changes.
export function updateCachedInfo(
  id: number,
  displayName: string,
  phone: string | null,
  email: string | null,
  fingerprint: string | null
): void {
  db.runSync(
    `UPDATE contacts
     SET display_name = ?, phone_number = ?, email = ?, fingerprint = ?, updated_at = ?
     WHERE id = ?`,
    [displayName, phone ?? null, email ?? null, fingerprint ?? null, new Date().toISOString(), id]
  );
}

export function updateLastContacted(id: number, timestamp: string): void {
  db.runSync(
    'UPDATE contacts SET last_contacted_at = ?, updated_at = ? WHERE id = ?',
    [timestamp, new Date().toISOString(), id]
  );
}

export function count(): number {
  const row = db.getFirstSync<{ n: number }>('SELECT COUNT(*) as n FROM contacts');
  return row?.n ?? 0;
}
