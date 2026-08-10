// Write-only side of interaction tracking. Wraps the transactional
// service so the UI doesn't have to know about the cross-table update
// (insert + last_contacted_at refresh).

import { useCallback, useMemo } from 'react';
import * as InteractionService from '../services/InteractionService';
import type { InteractionType } from '../types';

export function useInteractionLogger(contactId: number) {
  const log = useCallback(
    (type: InteractionType, note?: string | null) => {
      // Defensive consistency with the other per-contact hooks. The
      // calling screen already gates with "Contact not found", so this
      // is belt-and-braces — but a NaN contactId would otherwise
      // silently produce a row with NULL contact_id and trip the FK.
      if (!Number.isFinite(contactId)) return null;
      return InteractionService.logInteraction({
        contactId,
        type,
        note: note ?? null,
      });
    },
    [contactId]
  );

  return useMemo(() => ({ log }), [log]);
}
