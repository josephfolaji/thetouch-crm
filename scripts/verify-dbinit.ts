// Run the same schema/migration logic the app uses, against an in-memory
// sql.js database. Catches:
//   - DDL syntax errors                    (CREATE TABLE / INDEX malformed)
//   - Idempotency bugs                     (re-running fails)
//   - PRAGMA table_info parsing mistakes   (in ensureColumn)
//   - Default settings drift               (missing or duplicated keys)
//
// Does NOT catch the "added a column to CREATE TABLE but forgot the
// matching ensureColumn" trap — there's no way to detect that statically
// without a baseline. Discipline rule lives in CLAUDE.md and ERRORS.md.
//
// Run via: npm run verify:dbinit
//   (tsx executes this TS file directly; no compilation step.)

import { createRequire } from 'node:module';
import initSqlJs, { type Database } from 'sql.js';
import { applySchema, type SchemaDb } from '../src/db/schema';

// sql.js needs the path to its WASM blob at runtime. Resolve via the
// Node module graph so this works regardless of cwd.
const require = createRequire(import.meta.url);
const wasmPath = require.resolve('sql.js/dist/sql-wasm.wasm');

function adapt(sqlDb: Database): SchemaDb {
  return {
    execSync(sql) {
      sqlDb.exec(sql);
    },
    runSync(sql, params) {
      // sql.js's run() takes BindParams; cast through unknown to satisfy
      // the wider unknown[] surface that SchemaDb declares.
      sqlDb.run(sql, params as unknown as initSqlJs.BindParams);
    },
    getAllSync<T>(sql: string, params: unknown[] = []): T[] {
      const stmt = sqlDb.prepare(sql);
      try {
        if (params.length > 0) {
          stmt.bind(params as unknown as initSqlJs.BindParams);
        }
        const rows: T[] = [];
        while (stmt.step()) {
          rows.push(stmt.getAsObject() as T);
        }
        return rows;
      } finally {
        stmt.free();
      }
    },
  };
}

const EXPECTED_TABLES = [
  'contact_tags',
  'contacts',
  'interactions',
  'settings',
  'special_dates',
  'tags',
];

const EXPECTED_CONTACT_COLUMNS = [
  'id',
  'device_contact_id',
  'display_name',
  'phone_number',
  'email',
  'fingerprint',
  'priority',
  'is_favourite',
  'is_orphaned',
  'note',
  'last_contacted_at',
  'created_at',
  'updated_at',
];

const EXPECTED_INDEXES = [
  'idx_contact_tags_contact',
  'idx_contact_tags_tag',
  'idx_contacts_device_id',
  'idx_contacts_fingerprint',
  'idx_contacts_is_orphaned',
  'idx_contacts_last_contacted',
  'idx_contacts_priority',
  'idx_interactions_contact',
  'idx_special_dates_upcoming',
];

const EXPECTED_SETTING_KEYS = [
  'daily_reminder_enabled',
  'daily_reminder_time',
  'freq_A',
  'freq_B',
  'freq_C',
  'freq_D',
  'last_sync_at',
  'max_daily_contacts',
  'special_date_reminder_days_before',
];

function fail(msg: string): never {
  console.error(`✗ ${msg}`);
  process.exit(1);
}

async function main(): Promise<void> {
  const SQL = await initSqlJs({ locateFile: () => wasmPath });
  const sqlDb = new SQL.Database();
  const db = adapt(sqlDb);

  // First pass — fresh DB. Catches DDL syntax and missing dependencies.
  applySchema(db);
  // Second pass — same connection. Catches non-idempotent statements
  // (e.g. forgetting INSERT OR IGNORE on the defaults).
  applySchema(db);

  // ── Tables ────────────────────────────────────────────────────────────
  const tables = db
    .getAllSync<{ name: string }>(
      "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name"
    )
    .map((r) => r.name);
  for (const t of EXPECTED_TABLES) {
    if (!tables.includes(t)) fail(`Missing table: ${t}`);
  }

  // ── contacts columns ──────────────────────────────────────────────────
  const cols = db
    .getAllSync<{ name: string }>('PRAGMA table_info(contacts)')
    .map((r) => r.name);
  for (const c of EXPECTED_CONTACT_COLUMNS) {
    if (!cols.includes(c)) fail(`Missing contacts column: ${c}`);
  }

  // ── Indexes ───────────────────────────────────────────────────────────
  const indexes = db
    .getAllSync<{ name: string }>(
      "SELECT name FROM sqlite_master WHERE type='index' AND name NOT LIKE 'sqlite_%' ORDER BY name"
    )
    .map((r) => r.name);
  for (const i of EXPECTED_INDEXES) {
    if (!indexes.includes(i)) fail(`Missing index: ${i}`);
  }

  // ── Settings defaults ─────────────────────────────────────────────────
  const settings = db
    .getAllSync<{ key: string; value: string }>(
      'SELECT key, value FROM settings ORDER BY key'
    )
    .map((r) => r.key);
  for (const k of EXPECTED_SETTING_KEYS) {
    if (!settings.includes(k)) fail(`Missing default setting: ${k}`);
  }
  if (settings.length !== EXPECTED_SETTING_KEYS.length) {
    fail(
      `Settings count mismatch: expected ${EXPECTED_SETTING_KEYS.length}, got ${settings.length} (${settings.join(', ')})`
    );
  }

  console.log('✓ Schema init clean (fresh + idempotent re-run)');
  console.log(`  Tables:   ${tables.length}`);
  console.log(`  Indexes:  ${indexes.length}`);
  console.log(`  Contacts: ${cols.length} columns`);
  console.log(`  Settings: ${settings.length} default keys`);

  sqlDb.close();
}

main().catch((e) => {
  console.error('✗ Schema init failed:');
  console.error(e);
  process.exit(1);
});
