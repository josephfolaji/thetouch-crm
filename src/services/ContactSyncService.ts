// Pure sync engine. No React, no UI. Two entry points:
//   - syncFull(onProgress)   for first-launch import (with progress UI)
//   - syncIncremental()       for app-resume silent reconciliation
//
// Both diff the device contact book against the contacts table.
// Re-link by fingerprint runs before insertion so a phone restore that
// changed device_contact_id rehydrates the user's data instead of
// creating a duplicate row + orphan.

import * as Contacts from 'expo-contacts';
import { db } from '../db/database';
import * as ContactRepository from '../repositories/ContactRepository';
import * as SettingsRepository from '../repositories/SettingsRepository';
import { fingerprintOf } from '../lib/fingerprint';
import type { Contact, InsertContact } from '../types';

// 200 inserts per transaction is a sweet spot — large enough that the
// per-transaction overhead is amortized, small enough that the UI can
// repaint between chunks on slower Android hardware.
const CHUNK_SIZE = 200;

const CONTACT_FIELDS = [
  Contacts.Fields.Name,
  Contacts.Fields.PhoneNumbers,
  Contacts.Fields.Emails,
];

export type SyncProgress = { current: number; total: number };
export type ProgressCallback = (p: SyncProgress) => void;

export type SyncFullResult = {
  inserted: number;
  total: number;
};

export type SyncIncrementalResult = {
  inserted: number;
  reLinked: number;
  orphaned: number;
  updated: number;
};

// ── Permission ──────────────────────────────────────────────────────────────

export async function ensurePermission(): Promise<Contacts.PermissionResponse> {
  const current = await Contacts.getPermissionsAsync();
  if (current.status === 'granted') return current;
  return Contacts.requestPermissionsAsync();
}

// ── Field extraction helpers ────────────────────────────────────────────────

// expo-contacts returns multiple phones/emails. Pick the primary one when
// flagged, otherwise fall back to the first entry. Normalization happens
// later (in the repository / fingerprint generator), not here.
function primaryPhone(c: Contacts.Contact): string | null {
  const phones = c.phoneNumbers;
  if (!phones || phones.length === 0) return null;
  const primary = phones.find((p) => p.isPrimary);
  return (primary?.number ?? phones[0].number) ?? null;
}

function primaryEmail(c: Contacts.Contact): string | null {
  const emails = c.emails;
  if (!emails || emails.length === 0) return null;
  const primary = emails.find((e) => e.isPrimary);
  return (primary?.email ?? emails[0].email) ?? null;
}

function toInsertContact(c: Contacts.ExistingContact, now: string): InsertContact {
  const phone = primaryPhone(c);
  const rawName = c.name ?? '';
  return {
    device_contact_id: c.id,
    // Display uses a placeholder so the list isn't blank. The
    // fingerprint hashes the RAW name — using the placeholder would
    // make every nameless contact collide AND would invalidate the
    // relink path if the user later adds a name (placeholder hash !=
    // real-name hash → orphan can't be matched).
    display_name: rawName.trim() || '(No name)',
    phone_number: phone,
    email: primaryEmail(c),
    fingerprint: fingerprintOf(rawName, phone),
    priority: 'none',
    is_favourite: 0,
    is_orphaned: 0,
    note: null,
    last_contacted_at: null,
    created_at: now,
    updated_at: now,
  };
}

// ── Full sync (first-launch import) ─────────────────────────────────────────

export async function syncFull(onProgress?: ProgressCallback): Promise<SyncFullResult> {
  const perm = await ensurePermission();
  if (perm.status !== 'granted') {
    throw new Error('Contacts permission denied');
  }

  const { data } = await Contacts.getContactsAsync({ fields: CONTACT_FIELDS });
  // ExistingContact[] from getContactsAsync — id is guaranteed by the type.
  const total = data.length;
  const now = new Date().toISOString();

  let inserted = 0;
  for (let i = 0; i < data.length; i += CHUNK_SIZE) {
    const chunk = data.slice(i, i + CHUNK_SIZE);
    db.withTransactionSync(() => {
      for (const dc of chunk) {
        const result = ContactRepository.insertOrIgnore(toInsertContact(dc, now));
        if (result > 0) inserted++;
      }
    });
    onProgress?.({ current: Math.min(i + chunk.length, total), total });
    // Yield so the JS thread can repaint the progress bar.
    await new Promise((r) => setTimeout(r, 0));
  }

  SettingsRepository.set('last_sync_at', now);
  return { inserted, total };
}

// ── Incremental sync (resume) ───────────────────────────────────────────────
// Three-way diff:
//   1. Device contact exists in DB by device_contact_id  → maybe update fields
//   2. Device contact missing in DB                       → try fingerprint
//      relink (recover from device restore) else insert new
//   3. DB contact whose device_contact_id is no longer
//      on device                                          → mark orphaned

export async function syncIncremental(): Promise<SyncIncrementalResult> {
  const perm = await Contacts.getPermissionsAsync();
  if (perm.status !== 'granted') {
    throw new Error('Contacts permission denied');
  }

  const { data } = await Contacts.getContactsAsync({ fields: CONTACT_FIELDS });
  const dbRows = ContactRepository.findAllIncludingOrphans();

  const dbByDeviceId = new Map<string, Contact>();
  const orphansByFingerprint = new Map<string, Contact>();
  for (const row of dbRows) {
    dbByDeviceId.set(row.device_contact_id, row);
    if (row.is_orphaned === 1 && row.fingerprint) {
      orphansByFingerprint.set(row.fingerprint, row);
    }
  }

  const seenDeviceIds = new Set<string>();
  let inserted = 0;
  let reLinked = 0;
  let updated = 0;
  let orphaned = 0;
  const now = new Date().toISOString();

  db.withTransactionSync(() => {
    for (const dc of data) {
      seenDeviceIds.add(dc.id);

      const existing = dbByDeviceId.get(dc.id);
      const phone = primaryPhone(dc);
      const email = primaryEmail(dc);
      const rawName = dc.name ?? '';
      const name = rawName.trim() || '(No name)';
      // Fingerprint hashes raw name (not placeholder) — see toInsertContact.
      const fp = fingerprintOf(rawName, phone);

      if (existing) {
        // Same device id we already have — refresh cached fields if they drifted.
        const drifted =
          existing.display_name !== name ||
          existing.phone_number !== phone ||
          existing.email !== email ||
          existing.fingerprint !== fp;
        if (drifted) {
          ContactRepository.updateCachedInfo(existing.id, name, phone, email, fp);
          updated++;
        }
        if (existing.is_orphaned === 1) {
          // Edge case: same device id reappeared (e.g. account toggle).
          ContactRepository.unmarkOrphaned(existing.id, dc.id);
          reLinked++;
        }
        continue;
      }

      // Unknown device id — try to recover an orphan with the same
      // fingerprint (the device-restore path that risk #1 mitigates).
      // Skip when fingerprint is null: that means the contact has no
      // name and no phone, and every such contact would hash to the
      // same bucket — relinking would re-attach to an arbitrary orphan.
      const orphan = fp !== null ? orphansByFingerprint.get(fp) : undefined;
      if (orphan && fp !== null) {
        ContactRepository.unmarkOrphaned(orphan.id, dc.id);
        ContactRepository.updateCachedInfo(orphan.id, name, phone, email, fp);
        // Remove from the map so two device contacts can't claim the same
        // DB row in a single pass.
        orphansByFingerprint.delete(fp);
        reLinked++;
        continue;
      }

      const insertedId = ContactRepository.insertOrIgnore(toInsertContact(dc, now));
      if (insertedId > 0) inserted++;
    }

    // Anything in the DB whose device id wasn't seen this pass and isn't
    // already an orphan → mark orphaned. Preserves user data.
    for (const row of dbRows) {
      if (row.is_orphaned === 0 && !seenDeviceIds.has(row.device_contact_id)) {
        ContactRepository.markOrphaned(row.id);
        orphaned++;
      }
    }
  });

  SettingsRepository.set('last_sync_at', now);
  return { inserted, reLinked, orphaned, updated };
}
