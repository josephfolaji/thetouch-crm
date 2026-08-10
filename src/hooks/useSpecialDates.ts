// Per-contact special-dates list + CRUD. Used by Contact Detail.
// Writes trigger an opportunistic notification reschedule via
// NotificationService.reschedule — that call is a no-op when permission
// hasn't been granted yet, so it's always safe to call.

import { useCallback, useEffect, useMemo, useState } from 'react';
import * as SpecialDateRepository from '../repositories/SpecialDateRepository';
import * as NotificationService from '../services/NotificationService';
import type { SpecialDate } from '../types';

// What the editor modal hands us — the user-editable fields. The hook
// fills in contact_id (from its prop) and notification_id (null at
// create time; set later by NotificationService when scheduled).
export type SpecialDateDraft = {
  label: string;
  month: number;
  day: number;
  year: number | null;
  notify: number;
};

export type UseSpecialDates = {
  dates: SpecialDate[];
  add: (input: SpecialDateDraft) => number | null;
  update: (
    id: number,
    changes: Partial<Omit<SpecialDate, 'id' | 'contact_id'>>
  ) => void;
  remove: (id: number) => void;
  refresh: () => void;
};

export function useSpecialDates(contactId: number): UseSpecialDates {
  const [dates, setDates] = useState<SpecialDate[]>(() =>
    Number.isFinite(contactId)
      ? SpecialDateRepository.findByContactId(contactId)
      : []
  );

  const refresh = useCallback(() => {
    if (!Number.isFinite(contactId)) return;
    setDates(SpecialDateRepository.findByContactId(contactId));
  }, [contactId]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const add = useCallback(
    (input: SpecialDateDraft): number | null => {
      if (!Number.isFinite(contactId)) return null;
      const id = SpecialDateRepository.create({
        ...input,
        contact_id: contactId,
        notification_id: null,
      });
      refresh();
      // Fire-and-forget — reschedule is idempotent and silent on failure.
      void NotificationService.reschedule();
      return id;
    },
    [contactId, refresh]
  );

  const update = useCallback(
    (id: number, changes: Partial<Omit<SpecialDate, 'id' | 'contact_id'>>) => {
      SpecialDateRepository.update(id, changes);
      refresh();
      void NotificationService.reschedule();
    },
    [refresh]
  );

  const remove = useCallback(
    (id: number) => {
      SpecialDateRepository.remove(id);
      refresh();
      void NotificationService.reschedule();
    },
    [refresh]
  );

  return useMemo(
    () => ({ dates, add, update, remove, refresh }),
    [dates, add, update, remove, refresh]
  );
}
