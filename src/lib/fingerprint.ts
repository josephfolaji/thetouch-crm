// Stable identity for a device contact, used to re-link CRM data
// (priority, tags, interactions, notes) when device_contact_id changes
// after a phone restore or account migration (technical plan §6, risk #1).
//
// MUST be deterministic and MUST normalize inputs the same way every time —
// otherwise re-link by fingerprint silently fails and we leak orphans.

import { normalizePhone } from './phone';

// Lowercase + collapse whitespace so 'John  Smith' and 'john smith'
// produce the same fingerprint.
function normalizeName(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, ' ');
}

// FNV-1a 32-bit. Cheap, deterministic, no crypto dep — good enough since
// fingerprint is only used as a secondary lookup, not a security primitive.
function fnv1a(str: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

// Returns null when both inputs are empty/missing — every such contact
// would otherwise hash to the same value (`fnv1a("|")`) and the
// orphan-relink path could match them to each other. Callers store
// null, and the sync engine skips the relink lookup when fingerprint
// is null.
export function fingerprintOf(
  displayName: string,
  primaryPhone: string | null | undefined
): string | null {
  const name = normalizeName(displayName);
  const phone = normalizePhone(primaryPhone);
  if (name === '' && phone === '') return null;
  return fnv1a(`${name}|${phone}`);
}
