import { db } from '../db/database';
import type { Interaction, InsertInteraction } from '../types';

// Interactions ordered newest-first for the history view.
export function findByContactId(contactId: number): Interaction[] {
  return db.getAllSync<Interaction>(
    'SELECT * FROM interactions WHERE contact_id = ? ORDER BY created_at DESC',
    [contactId]
  );
}

// Returns the new interaction id.
// After logging an interaction, the caller (useInteractionLogger hook in Phase 3)
// must also call ContactRepository.updateLastContacted() to keep last_contacted_at
// in sync — that field drives the call list algorithm.
export function create(interaction: InsertInteraction): number {
  const result = db.runSync(
    `INSERT INTO interactions (contact_id, type, note, created_at)
     VALUES (?, ?, ?, ?)`,
    [
      interaction.contact_id,
      interaction.type,
      interaction.note ?? null,
      interaction.created_at,
    ]
  );
  return result.lastInsertRowId;
}

export function remove(id: number): void {
  db.runSync('DELETE FROM interactions WHERE id = ?', [id]);
}

// Counts per type — feeds the History stats screen (Phase 5).
export function countByType(): { type: string; count: number }[] {
  return db.getAllSync<{ type: string; count: number }>(
    `SELECT type, COUNT(*) as count
     FROM interactions
     GROUP BY type`
  );
}

// All interaction dates (just created_at), used by streak calculator (Phase 5).
export function findAllDates(): { created_at: string }[] {
  return db.getAllSync<{ created_at: string }>(
    'SELECT created_at FROM interactions ORDER BY created_at DESC'
  );
}

// Lightweight projection for the History stats hook — created_at + type
// only, no notes. Avoids loading the full row set for tally counts.
export function findAllForStats(): { created_at: string; type: string }[] {
  return db.getAllSync<{ created_at: string; type: string }>(
    'SELECT created_at, type FROM interactions'
  );
}
