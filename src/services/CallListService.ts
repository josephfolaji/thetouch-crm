// Pure call-list generation. Runs in JS over a single repository read —
// keeps the algorithm testable and side-steps SQLite-dialect traps
// (alias-in-WHERE, NULLS-FIRST portability) that a SQL-side query would
// have to navigate. With ≤5000 contacts the JS pass is sub-millisecond.
//
// Inclusion rule:
//   priority != 'none'         (no schedule for un-prioritized contacts)
//   AND is_orphaned == 0       (don't surface deleted device contacts)
//   AND (last_contacted_at is null OR days_since >= freq[priority])
//
// Sort: priority A→D, then days_overdue DESC (most behind first).
// Cap:  settings.max_daily_contacts.

import * as ContactRepository from '../repositories/ContactRepository';
import * as ContactTagRepository from '../repositories/ContactTagRepository';
import type { Contact, Priority, Settings } from '../types';

export type CallListFilter =
  | { kind: 'common' }
  | { kind: 'tag'; tagId: number };

export type CallListEntry = {
  contact: Contact;
  daysSinceContact: number | null; // null = never contacted
  daysOverdue: number;             // days past frequency window; 0 if never
  frequency: number;               // resolved freq for this contact's priority
};

const PRIORITY_RANK: Record<Priority, number> = {
  A: 0,
  B: 1,
  C: 2,
  D: 3,
  none: 99, // never selected — included for type completeness
};

const FREQ_KEY: Record<Exclude<Priority, 'none'>, keyof Settings> = {
  A: 'freq_A',
  B: 'freq_B',
  C: 'freq_C',
  D: 'freq_D',
};

const MS_PER_DAY = 86_400_000;

// Pulled out so unit tests can pin "now" without mocking Date globally.
function daysBetween(fromIso: string, nowMs: number): number {
  const ms = nowMs - new Date(fromIso).getTime();
  return Math.floor(ms / MS_PER_DAY);
}

function sourceContacts(filter: CallListFilter): Contact[] {
  if (filter.kind === 'tag') {
    // Repo already filters orphans for this query.
    return ContactTagRepository.findContactsByTagId(filter.tagId);
  }
  // findAll already filters orphans.
  return ContactRepository.findAll();
}

export function generate(
  filter: CallListFilter,
  settings: Settings,
  nowMs: number = Date.now()
): CallListEntry[] {
  const rows = sourceContacts(filter);
  const cap = Math.max(1, settings.max_daily_contacts);
  const entries: CallListEntry[] = [];

  for (const c of rows) {
    if (c.priority === 'none') continue;

    const freq = settings[FREQ_KEY[c.priority]] as number;
    const daysSince =
      c.last_contacted_at === null
        ? null
        : daysBetween(c.last_contacted_at, nowMs);

    const isDue = daysSince === null || daysSince >= freq;
    if (!isDue) continue;

    entries.push({
      contact: c,
      daysSinceContact: daysSince,
      daysOverdue: daysSince === null ? 0 : Math.max(0, daysSince - freq),
      frequency: freq,
    });
  }

  entries.sort((a, b) => {
    const pa = PRIORITY_RANK[a.contact.priority];
    const pb = PRIORITY_RANK[b.contact.priority];
    if (pa !== pb) return pa - pb;
    // Within a priority bucket: never-contacted first (treated as +∞ overdue),
    // then most-overdue first.
    const aOver = a.daysSinceContact === null ? Infinity : a.daysOverdue;
    const bOver = b.daysSinceContact === null ? Infinity : b.daysOverdue;
    return bOver - aOver;
  });

  return entries.slice(0, cap);
}
