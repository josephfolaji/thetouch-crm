// Phone-number normalization. Used everywhere a phone number needs to be
// compared for equality (most importantly: fingerprint generation).
//
// Why this matters: the same number can come back from expo-contacts
// formatted differently across syncs ('+1 (415) 555-1234' vs '4155551234'
// vs '415.555.1234'). Without normalization, fingerprints don't match
// across syncs and we can't re-link a re-imported contact to its data.
//
// Rule: keep digits only, plus a leading '+' if present.
//   '+1 (415) 555-1234'  →  '+14155551234'
//   '415.555.1234'       →  '4155551234'
//   '(415) 555-1234'     →  '4155551234'
//   ''                   →  ''
//   null / undefined     →  ''

export function normalizePhone(input: string | null | undefined): string {
  if (!input) return '';
  const trimmed = input.trim();
  const hasPlus = trimmed.startsWith('+');
  const digits = trimmed.replace(/\D/g, '');
  return hasPlus ? `+${digits}` : digits;
}
