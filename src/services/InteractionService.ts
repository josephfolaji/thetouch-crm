// Cross-table domain operation: logging an interaction must atomically
// (1) insert the row in `interactions` AND (2) bump
// `contacts.last_contacted_at` (and updated_at). If only step 1 commits,
// the call-list algorithm in Phase 4 won't deprioritize the contact, so
// the user sees the same name on Today the next morning. Wrapping both
// writes in `withTransactionSync` is the architectural reason this lives
// in `services/` and not directly in a hook or repo.

import { db } from '../db/database';
import * as InteractionRepository from '../repositories/InteractionRepository';
import * as ContactRepository from '../repositories/ContactRepository';
import type { InteractionType } from '../types';

export type LogInteractionInput = {
  contactId: number;
  type: InteractionType;
  note?: string | null;
  // Override timestamp for tests / back-dating; defaults to now().
  at?: string;
};

export type LogInteractionResult = {
  interactionId: number;
  loggedAt: string;
};

export function logInteraction(input: LogInteractionInput): LogInteractionResult {
  const at = input.at ?? new Date().toISOString();
  let interactionId = 0;

  db.withTransactionSync(() => {
    interactionId = InteractionRepository.create({
      contact_id: input.contactId,
      type: input.type,
      note: input.note ?? null,
      created_at: at,
    });
    ContactRepository.updateLastContacted(input.contactId, at);
  });

  return { interactionId, loggedAt: at };
}
