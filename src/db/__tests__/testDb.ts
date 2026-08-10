// In-memory sql.js harness for repository/service tests.
//
// Why sql.js: expo-sqlite is a native module — jest-expo can't load it in
// Node. sql.js compiles SQLite to WASM and runs in any JS env, and we
// already depend on it for `npm run verify:dbinit`. Same engine, same SQL
// dialect, same FK/PRAGMA semantics.
//
// How tests use it:
//   jest.mock('../../db/database', () => {
//     const { mockDb } = require('../../db/__tests__/testDb');
//     return { db: mockDb, initDatabase: () => {} };
//   });
//   beforeEach(async () => { await initTestDb(); });
//
// The mock is a singleton — `initTestDb` resets the inner sql.js Database
// between tests, but every repository sees the same `mockDb` reference,
// so jest.mock only needs to fire once per file.

import type { BindParams, Database, SqlJsStatic } from 'sql.js';
import { applySchema, type SchemaDb } from '../schema';

// Use the asm.js build of sql.js, not the default WASM build. The WASM
// build fails to initialise inside Jest with a misleading "out of memory"
// error (likely an emscripten/Jest sandbox interaction). The asm.js build
// is pure JavaScript — slower but works everywhere. Tests don't care
// about speed for a few hundred rows. The app itself uses real
// expo-sqlite at runtime, so the choice of test backend doesn't affect
// production performance.
//
// eslint-disable-next-line @typescript-eslint/no-require-imports
const initSqlJs: () => Promise<SqlJsStatic> = require('sql.js/dist/sql-asm.js');

let SQL: SqlJsStatic | null = null;
let raw: Database | null = null;

function requireRaw(): Database {
  if (!raw) {
    throw new Error(
      'testDb not initialised — call await initTestDb() in beforeEach.'
    );
  }
  return raw;
}

// (Re)create a fresh in-memory DB and apply the schema.
// Call in beforeEach so each test starts from a known clean state.
export async function initTestDb(): Promise<void> {
  if (!SQL) {
    SQL = await initSqlJs();
  }
  if (raw) {
    raw.close();
    raw = null;
  }
  raw = new SQL.Database();
  applySchema(makeSchemaAdapter(raw));
}

// Adapter used only during applySchema — the wider mockDb below is what
// the repositories see.
function makeSchemaAdapter(d: Database): SchemaDb {
  return {
    execSync(sql) {
      d.exec(sql);
    },
    runSync(sql, params) {
      d.run(sql, params as unknown as BindParams);
    },
    getAllSync<T>(sql: string, params: unknown[] = []): T[] {
      const stmt = d.prepare(sql);
      try {
        if (params.length > 0) {
          stmt.bind(params as unknown as BindParams);
        }
        const rows: T[] = [];
        while (stmt.step()) rows.push(stmt.getAsObject() as T);
        return rows;
      } finally {
        stmt.free();
      }
    },
  };
}

function readMeta(d: Database): { changes: number; lastInsertRowId: number } {
  // changes() / last_insert_rowid() are connection-scoped and only mutated
  // by INSERT/UPDATE/DELETE, so reading them via a SELECT here is safe.
  const result = d.exec(
    'SELECT changes() AS changes, last_insert_rowid() AS last_id'
  )[0];
  return {
    changes: result.values[0][0] as number,
    lastInsertRowId: result.values[0][1] as number,
  };
}

// Mirrors the slice of the expo-sqlite SQLiteDatabase API that the app
// actually uses. Anything new the repos start calling must be added here
// or the tests will throw "is not a function" rather than catching real
// bugs.
export const mockDb = {
  execSync(sql: string): void {
    requireRaw().exec(sql);
  },

  runSync(
    sql: string,
    params: unknown[] = []
  ): { changes: number; lastInsertRowId: number } {
    const d = requireRaw();
    const stmt = d.prepare(sql);
    try {
      if (params.length > 0) {
        stmt.bind(params as unknown as BindParams);
      }
      stmt.step();
    } finally {
      stmt.free();
    }
    return readMeta(d);
  },

  getAllSync<T>(sql: string, params: unknown[] = []): T[] {
    const d = requireRaw();
    const stmt = d.prepare(sql);
    try {
      if (params.length > 0) {
        stmt.bind(params as unknown as BindParams);
      }
      const rows: T[] = [];
      while (stmt.step()) rows.push(stmt.getAsObject() as T);
      return rows;
    } finally {
      stmt.free();
    }
  },

  // expo-sqlite v16 returns the first row or null. Mirror that contract
  // exactly — returning undefined would silently break repo call sites
  // that check `row === null`.
  getFirstSync<T>(sql: string, params: unknown[] = []): T | null {
    const d = requireRaw();
    const stmt = d.prepare(sql);
    try {
      if (params.length > 0) {
        stmt.bind(params as unknown as BindParams);
      }
      if (stmt.step()) return stmt.getAsObject() as T;
      return null;
    } finally {
      stmt.free();
    }
  },

  // expo-sqlite's withTransactionSync wraps the callback in BEGIN/COMMIT
  // and rolls back if it throws. Tests rely on this for the
  // InteractionService atomicity case.
  withTransactionSync(fn: () => void): void {
    const d = requireRaw();
    d.exec('BEGIN');
    try {
      fn();
      d.exec('COMMIT');
    } catch (e) {
      d.exec('ROLLBACK');
      throw e;
    }
  },
};
