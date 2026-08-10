// UI-side wrapper around ContactSyncService.syncFull(). Handles permission
// flow, progress state, and error display for the Contacts tab's import UI.
// The silent-resume path lives in useAppResumeSync — keep them separate so
// neither has to know about the other's UX needs.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as Contacts from 'expo-contacts';
import * as ContactSyncService from '../services/ContactSyncService';
import * as SettingsRepository from '../repositories/SettingsRepository';
import type { SyncProgress } from '../services/ContactSyncService';

export type SyncStatus =
  | 'idle'
  | 'requesting_permission'
  | 'permission_denied'
  | 'syncing'
  | 'done'
  | 'error';

export type UseContactSync = {
  status: SyncStatus;
  progress: SyncProgress;
  errorMessage: string | null;
  lastSyncAt: string | null;
  startFullSync: () => Promise<void>;
  reset: () => void;
  refreshLastSyncAt: () => void;
};

export function useContactSync(): UseContactSync {
  const [status, setStatus] = useState<SyncStatus>('idle');
  const [progress, setProgress] = useState<SyncProgress>({ current: 0, total: 0 });
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [lastSyncAt, setLastSyncAt] = useState<string | null>(
    () => SettingsRepository.getAll().last_sync_at
  );

  // Lock against double-tap on the Refresh button. Two concurrent
  // startFullSync runs would interleave their setProgress calls and
  // produce a thrashing UI (the DB writes are exclusive via
  // withTransactionSync, so data stays consistent — only the UI hurts).
  const inFlight = useRef(false);

  const startFullSync = useCallback(async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    setErrorMessage(null);
    setStatus('requesting_permission');
    try {
      const perm = await ContactSyncService.ensurePermission();
      if (perm.status !== 'granted') {
        setStatus('permission_denied');
        return;
      }
      setStatus('syncing');
      setProgress({ current: 0, total: 0 });
      await ContactSyncService.syncFull(setProgress);
      setLastSyncAt(SettingsRepository.getAll().last_sync_at);
      setStatus('done');
    } catch (e) {
      setErrorMessage(e instanceof Error ? e.message : String(e));
      setStatus('error');
    } finally {
      inFlight.current = false;
    }
  }, []);

  const reset = useCallback(() => {
    setStatus('idle');
    setErrorMessage(null);
    setProgress({ current: 0, total: 0 });
  }, []);

  // Refresh last_sync_at when the silent resume sync runs in the
  // background. Cheap to re-read the settings row on status change.
  useEffect(() => {
    if (status === 'idle' || status === 'done') {
      setLastSyncAt(SettingsRepository.getAll().last_sync_at);
    }
  }, [status]);

  // Imperative re-read for the Contacts tab to call on focus — picks
  // up writes from useAppResumeSync that happened while another tab
  // was active.
  const refreshLastSyncAt = useCallback(() => {
    setLastSyncAt(SettingsRepository.getAll().last_sync_at);
  }, []);

  return useMemo(
    () => ({
      status,
      progress,
      errorMessage,
      lastSyncAt,
      startFullSync,
      reset,
      refreshLastSyncAt,
    }),
    [
      status,
      progress,
      errorMessage,
      lastSyncAt,
      startFullSync,
      reset,
      refreshLastSyncAt,
    ]
  );
}

// Re-export so screens don't need to know the permission API surface
// just to render an "Open Settings" button when access is denied.
export { Contacts };
