import { db } from '../db/database';
import type { Tag } from '../types';

export function findAll(): Tag[] {
  return db.getAllSync<Tag>(
    'SELECT * FROM tags ORDER BY name COLLATE NOCASE ASC'
  );
}

export function findById(id: number): Tag | null {
  return db.getFirstSync<Tag>('SELECT * FROM tags WHERE id = ?', [id]);
}

// Returns the new tag id.
export function create(name: string, color: string | null): number {
  const result = db.runSync(
    'INSERT INTO tags (name, color, created_at) VALUES (?, ?, ?)',
    [name, color ?? null, new Date().toISOString()]
  );
  return result.lastInsertRowId;
}

export function update(id: number, name: string, color: string | null): void {
  db.runSync(
    'UPDATE tags SET name = ?, color = ? WHERE id = ?',
    [name, color ?? null, id]
  );
}

// Deleting a tag cascades to contact_tags (FK + CASCADE DELETE on that table).
export function remove(id: number): void {
  db.runSync('DELETE FROM tags WHERE id = ?', [id]);
}
