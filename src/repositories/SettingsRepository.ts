// Settings are stored as key-value pairs with JSON-encoded values.
// This lets us store numbers, booleans, strings, and null in one table
// without needing separate columns for each setting.

import { db } from '../db/database';
import type { Settings } from '../types';

// Read one setting value, parsed from JSON.
// Returns null if the key does not exist.
export function get<T>(key: string): T | null {
  const row = db.getFirstSync<{ value: string }>(
    'SELECT value FROM settings WHERE key = ?',
    [key]
  );
  if (row === null) return null;
  return JSON.parse(row.value) as T;
}

// Write (upsert) one setting value, JSON-encoded.
export function set(key: string, value: unknown): void {
  db.runSync(
    'INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)',
    [key, JSON.stringify(value)]
  );
}

// Read all settings at once and return them as a typed Settings object.
// Any missing key falls back to its hardcoded default so the caller
// never receives undefined.
export function getAll(): Settings {
  const rows = db.getAllSync<{ key: string; value: string }>(
    'SELECT key, value FROM settings'
  );
  const map: Record<string, unknown> = {};
  for (const row of rows) {
    map[row.key] = JSON.parse(row.value);
  }

  return {
    freq_A:                            (map.freq_A                            as number)  ?? 7,
    freq_B:                            (map.freq_B                            as number)  ?? 30,
    freq_C:                            (map.freq_C                            as number)  ?? 90,
    freq_D:                            (map.freq_D                            as number)  ?? 180,
    daily_reminder_time:               (map.daily_reminder_time               as string)  ?? '09:00',
    daily_reminder_enabled:            (map.daily_reminder_enabled            as boolean) ?? false,
    special_date_reminder_days_before: (map.special_date_reminder_days_before as number)  ?? 0,
    max_daily_contacts:                (map.max_daily_contacts                as number)  ?? 5,
    last_sync_at:                      (map.last_sync_at                      as string | null) ?? null,
  };
}
