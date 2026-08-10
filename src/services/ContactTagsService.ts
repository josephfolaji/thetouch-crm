// Cross-table reconciliation for the tag-picker on Contact Detail.
// Wrapping the assign/unassign pair in a single transaction means a
// crash mid-loop can't leave a contact in a half-applied state — same
// architectural reason InteractionService owns logInteraction instead
// of doing two separate repo writes.

import { db } from '../db/database';
import * as ContactTagRepository from '../repositories/ContactTagRepository';

export function setAssigned(
  contactId: number,
  currentTagIds: Iterable<number>,
  nextTagIds: Set<number>
): void {
  const current = new Set(currentTagIds);

  db.withTransactionSync(() => {
    for (const id of nextTagIds) {
      if (!current.has(id)) ContactTagRepository.assign(contactId, id);
    }
    for (const id of current) {
      if (!nextTagIds.has(id)) ContactTagRepository.unassign(contactId, id);
    }
  });
}
