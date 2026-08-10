import * as SQLite from 'expo-sqlite';
import { applySchema, type SchemaDb } from './schema';

// Module-level singleton — opened once when this module is first imported.
// All repositories import `db` from here; they never call openDatabaseSync.
export const db = SQLite.openDatabaseSync('thetouch.db');

// Tiny adapter that casts between expo-sqlite's strict bind-param type and
// the wider unknown[] surface SchemaDb declares. We keep SchemaDb wide so
// it also fits sql.js in the verify-dbinit script — both APIs accept the
// same primitive bind values, but their TS types disagree on the surface.
const schemaAdapter: SchemaDb = {
  execSync: (sql) => db.execSync(sql),
  runSync: (sql, params) =>
    db.runSync(sql, params as SQLite.SQLiteBindParams),
  getAllSync: (sql, params = []) =>
    db.getAllSync(sql, params as SQLite.SQLiteBindParams),
};

// Apply schema at module load — BEFORE the first repository call.
//
// Why not from `_layout.tsx`'s useEffect: child effects run before parent
// effects, AND render-phase queries (e.g. `useState(() => repo.findAll())`
// in useTags / useSettings) run even earlier — during render. If schema
// application were deferred to the parent's effect, a cold start with no
// pre-existing DB file would crash on the first screen render with
// "no such table". Running here guarantees any import of `db` already
// has tables, indexes, and default settings.
//
// All statements use IF NOT EXISTS / INSERT OR IGNORE / ensureColumn,
// so re-running is safe (useful during Expo hot-reload).
applySchema(schemaAdapter);

// Kept exported as a no-op so existing callers (e.g. _layout.tsx) don't
// have to change. New code should not call this — schema is already
// applied by the time `db` is imported.
export function initDatabase(): void {
  /* no-op: schema applied at module load. */
}
