// All schema/migration logic lives here, with NO expo-sqlite import.
// `applySchema` accepts any object that satisfies the SchemaDb interface,
// so it runs both against a real expo-sqlite database (in the app) and
// against an in-memory sql.js database (in scripts/verify-dbinit.ts).
//
// If you add a new column to a CREATE TABLE block, you MUST also add an
// `ensureColumn(...)` line in the migrations block — fresh installs get
// the column from CREATE TABLE, but existing devices need ALTER TABLE.
// `npm run verify:dbinit` simulates this by running applySchema twice
// against an in-memory DB to catch syntax errors and idempotency bugs.

// Minimal subset of the expo-sqlite SQLiteDatabase API that this module
// depends on. Both expo-sqlite's database and our sql.js shim implement it.
export interface SchemaDb {
  execSync(sql: string): void;
  runSync(sql: string, params: unknown[]): void;
  getAllSync<T>(sql: string, params?: unknown[]): T[];
}

// Idempotent column-adder. CREATE TABLE IF NOT EXISTS is a no-op against
// an existing table, so columns added in later versions of the schema must
// be applied with ALTER TABLE. Wrap every additive change in this helper.
function ensureColumn(
  db: SchemaDb,
  table: string,
  column: string,
  definition: string
): void {
  const cols = db.getAllSync<{ name: string }>(`PRAGMA table_info(${table})`);
  if (!cols.some((c) => c.name === column)) {
    db.execSync(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
}

export function applySchema(db: SchemaDb): void {
  // Foreign key support is OFF by default in SQLite. Must be enabled per
  // connection. Without this, CASCADE DELETEs on contact deletion silently fail.
  db.execSync('PRAGMA foreign_keys = ON;');

  // ── Schema ──────────────────────────────────────────────────────────────
  // execSync supports multiple statements separated by semicolons.
  db.execSync(`
    CREATE TABLE IF NOT EXISTS contacts (
      id                INTEGER PRIMARY KEY AUTOINCREMENT,
      device_contact_id TEXT    UNIQUE NOT NULL,
      display_name      TEXT    NOT NULL,
      phone_number      TEXT,
      email             TEXT,
      fingerprint       TEXT,
      priority          TEXT    NOT NULL DEFAULT 'none',
      is_favourite      INTEGER NOT NULL DEFAULT 0,
      is_orphaned       INTEGER NOT NULL DEFAULT 0,
      note              TEXT,
      last_contacted_at TEXT,
      created_at        TEXT    NOT NULL,
      updated_at        TEXT    NOT NULL
    );

    CREATE TABLE IF NOT EXISTS tags (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      name       TEXT UNIQUE NOT NULL,
      color      TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS contact_tags (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      contact_id INTEGER NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
      tag_id     INTEGER NOT NULL REFERENCES tags(id)    ON DELETE CASCADE,
      UNIQUE(contact_id, tag_id)
    );

    CREATE TABLE IF NOT EXISTS interactions (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      contact_id INTEGER NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
      type       TEXT    NOT NULL,
      note       TEXT,
      created_at TEXT    NOT NULL
    );

    CREATE TABLE IF NOT EXISTS special_dates (
      id              INTEGER PRIMARY KEY AUTOINCREMENT,
      contact_id      INTEGER NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
      label           TEXT    NOT NULL,
      month           INTEGER NOT NULL,
      day             INTEGER NOT NULL,
      year            INTEGER,
      notify          INTEGER NOT NULL DEFAULT 1,
      notification_id TEXT
    );

    CREATE TABLE IF NOT EXISTS settings (
      key   TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
  `);

  // ── Migrations (additive column adds) ───────────────────────────────────
  // Order: every additive change goes here, in chronological order. Indexes
  // that depend on these columns must come AFTER this block.
  ensureColumn(db, 'contacts', 'is_orphaned', 'INTEGER NOT NULL DEFAULT 0');

  // ── Indexes ──────────────────────────────────────────────────────────────
  // Critical for call list generation performance (see technical plan §4.8).
  db.execSync(`
    CREATE INDEX IF NOT EXISTS idx_contacts_priority
      ON contacts(priority);
    CREATE INDEX IF NOT EXISTS idx_contacts_is_orphaned
      ON contacts(is_orphaned);
    CREATE INDEX IF NOT EXISTS idx_contacts_last_contacted
      ON contacts(last_contacted_at);
    CREATE INDEX IF NOT EXISTS idx_contacts_device_id
      ON contacts(device_contact_id);
    CREATE INDEX IF NOT EXISTS idx_contacts_fingerprint
      ON contacts(fingerprint);
    CREATE INDEX IF NOT EXISTS idx_interactions_contact
      ON interactions(contact_id, created_at);
    CREATE INDEX IF NOT EXISTS idx_contact_tags_contact
      ON contact_tags(contact_id);
    CREATE INDEX IF NOT EXISTS idx_contact_tags_tag
      ON contact_tags(tag_id);
    CREATE INDEX IF NOT EXISTS idx_special_dates_upcoming
      ON special_dates(month, day);
  `);

  // ── Default settings ─────────────────────────────────────────────────────
  // INSERT OR IGNORE means existing user customisations are never overwritten.
  // Values are JSON-encoded so SettingsRepository.getAll() can JSON.parse them.
  const defaults: [string, unknown][] = [
    ['freq_A',                              7],
    ['freq_B',                              30],
    ['freq_C',                              90],
    ['freq_D',                              180],
    ['daily_reminder_time',                 '09:00'],
    ['daily_reminder_enabled',              false],
    ['special_date_reminder_days_before',   0],
    ['max_daily_contacts',                  5],
    ['last_sync_at',                        null],
  ];

  for (const [key, value] of defaults) {
    db.runSync(
      'INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)',
      [key, JSON.stringify(value)]
    );
  }
}
