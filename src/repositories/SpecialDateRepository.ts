import { db } from '../db/database';
import type { SpecialDate, InsertSpecialDate } from '../types';

export function findByContactId(contactId: number): SpecialDate[] {
  return db.getAllSync<SpecialDate>(
    'SELECT * FROM special_dates WHERE contact_id = ? ORDER BY month ASC, day ASC',
    [contactId]
  );
}

// All special dates with notify=1, ordered by upcoming calendar position.
// Used by the notification scheduler (Phase 5) to build the 60-day window.
export function findAllNotifiable(): SpecialDate[] {
  return db.getAllSync<SpecialDate>(
    'SELECT * FROM special_dates WHERE notify = 1 ORDER BY month ASC, day ASC'
  );
}

// Same as findAllNotifiable but joined with the contact's display name —
// the notification body needs "Mom's Birthday is in 3 days" and we'd
// rather not run a SELECT per special date. Filters orphaned contacts:
// no point scheduling a reminder for someone who no longer exists.
export type NotifiableSpecialDate = SpecialDate & { contact_name: string };

export function findAllNotifiableWithContact(): NotifiableSpecialDate[] {
  return db.getAllSync<NotifiableSpecialDate>(
    `SELECT sd.*, c.display_name AS contact_name
     FROM special_dates sd
     INNER JOIN contacts c ON c.id = sd.contact_id
     WHERE sd.notify = 1 AND c.is_orphaned = 0
     ORDER BY sd.month ASC, sd.day ASC`
  );
}

// Returns the new special date id.
export function create(specialDate: InsertSpecialDate): number {
  const result = db.runSync(
    `INSERT INTO special_dates
       (contact_id, label, month, day, year, notify, notification_id)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [
      specialDate.contact_id,
      specialDate.label,
      specialDate.month,
      specialDate.day,
      specialDate.year    ?? null,
      specialDate.notify,
      specialDate.notification_id ?? null,
    ]
  );
  return result.lastInsertRowId;
}

export function update(
  id: number,
  changes: Partial<Omit<SpecialDate, 'id' | 'contact_id'>>
): void {
  // Build a single dynamic SET clause so all changed columns commit
  // atomically. A multi-statement implementation could half-apply a
  // month/day change if the app died mid-write — the resulting row
  // would map to a real but wrong calendar slot, which the user
  // notices only when a reminder fires on the wrong day.
  const sets: string[] = [];
  // SQLite bind values are string | number | null. Note `notify` is the
  // 0/1 int, `year` is nullable, `notification_id` is nullable string —
  // all fit this union.
  const params: (string | number | null)[] = [];
  if (changes.label !== undefined) {
    sets.push('label = ?');
    params.push(changes.label);
  }
  if (changes.month !== undefined) {
    sets.push('month = ?');
    params.push(changes.month);
  }
  if (changes.day !== undefined) {
    sets.push('day = ?');
    params.push(changes.day);
  }
  if (changes.year !== undefined) {
    sets.push('year = ?');
    params.push(changes.year ?? null);
  }
  if (changes.notify !== undefined) {
    sets.push('notify = ?');
    params.push(changes.notify);
  }
  if (changes.notification_id !== undefined) {
    sets.push('notification_id = ?');
    params.push(changes.notification_id ?? null);
  }
  if (sets.length === 0) return;

  params.push(id);
  db.runSync(
    `UPDATE special_dates SET ${sets.join(', ')} WHERE id = ?`,
    params
  );
}

// Store the expo-notifications identifier so Phase 5 can cancel it on delete.
export function setNotificationId(id: number, notificationId: string | null): void {
  db.runSync(
    'UPDATE special_dates SET notification_id = ? WHERE id = ?',
    [notificationId ?? null, id]
  );
}

export function remove(id: number): void {
  db.runSync('DELETE FROM special_dates WHERE id = ?', [id]);
}
