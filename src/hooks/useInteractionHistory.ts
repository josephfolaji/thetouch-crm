// Read-only side of interaction tracking. Loads the full per-contact
// history; consumers slice client-side for a "last 10" + "view all"
// pattern. With idx_interactions_contact (contact_id, created_at) the
// SELECT is O(log n) — no need for a paginated repo helper until we see
// real usage pressure.

import { useCallback, useEffect, useMemo, useState } from 'react';
import * as InteractionRepository from '../repositories/InteractionRepository';
import type { Interaction } from '../types';

export function useInteractionHistory(contactId: number) {
  const [interactions, setInteractions] = useState<Interaction[]>(() =>
    Number.isFinite(contactId)
      ? InteractionRepository.findByContactId(contactId)
      : []
  );

  const refresh = useCallback(() => {
    if (!Number.isFinite(contactId)) return;
    setInteractions(InteractionRepository.findByContactId(contactId));
  }, [contactId]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  return useMemo(
    () => ({ interactions, refresh }),
    [interactions, refresh]
  );
}
