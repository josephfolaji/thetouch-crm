// Per-contact tag assignment. Used by the Contact Detail screen's Tags
// section. Kept separate from useTags so the detail screen doesn't pull
// the whole tag-CRUD surface area into its render path.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as ContactTagRepository from '../repositories/ContactTagRepository';
import * as ContactTagsService from '../services/ContactTagsService';
import type { Tag } from '../types';

export function useContactTags(contactId: number) {
  const [assigned, setAssigned] = useState<Tag[]>(() =>
    Number.isFinite(contactId) ? ContactTagRepository.findTagsByContactId(contactId) : []
  );

  const refresh = useCallback(() => {
    if (!Number.isFinite(contactId)) return;
    setAssigned(ContactTagRepository.findTagsByContactId(contactId));
  }, [contactId]);

  // Re-run when the route param changes (user navigates to a different contact).
  useEffect(() => {
    refresh();
  }, [refresh]);

  const assign = useCallback(
    (tagId: number) => {
      ContactTagRepository.assign(contactId, tagId);
      refresh();
    },
    [contactId, refresh]
  );

  const unassign = useCallback(
    (tagId: number) => {
      ContactTagRepository.unassign(contactId, tagId);
      refresh();
    },
    [contactId, refresh]
  );

  // `assigned` is read via a ref so setAssignedSet's identity stays
  // stable across renders that produced new `assigned` arrays. Without
  // this, putting setAssignedSet in a caller's useEffect dep array would
  // loop (the same identity-stability trap we've fixed elsewhere).
  const assignedRef = useRef(assigned);
  assignedRef.current = assigned;

  // Convenience for the picker UI: takes the desired final set of tag ids
  // and reconciles in one transaction (see ContactTagsService).
  const setAssignedSet = useCallback(
    (nextTagIds: Set<number>) => {
      const currentIds = assignedRef.current.map((t) => t.id);
      ContactTagsService.setAssigned(contactId, currentIds, nextTagIds);
      refresh();
    },
    [contactId, refresh]
  );

  return useMemo(
    () => ({ assigned, assign, unassign, setAssignedSet, refresh }),
    [assigned, assign, unassign, setAssignedSet, refresh]
  );
}
