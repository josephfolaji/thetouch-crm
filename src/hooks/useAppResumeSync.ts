// Silent incremental sync triggered by AppState transitions to 'active'.
// Mounted in app/_layout.tsx — never in a tab — so it survives navigation.
//
// Throttling: the OS can fire 'active' multiple times per second during
// quick switches. Skip if a sync ran in the last 30s. Also skip if the
// user has never imported (no last_sync_at) — there's nothing to reconcile
// before the first full import.

import { useEffect, useRef } from 'react';
import { AppState, type AppStateStatus } from 'react-native';
import * as Contacts from 'expo-contacts';
import * as ContactSyncService from '../services/ContactSyncService';
import * as SettingsRepository from '../repositories/SettingsRepository';

const RESUME_THROTTLE_MS = 30_000;

export function useAppResumeSync(): void {
  // Lock prevents concurrent runs if AppState fires while a previous
  // sync is still resolving (rare, but expo-sqlite would deadlock).
  const inFlight = useRef(false);

  useEffect(() => {
    // `lastState` starts at the current AppState — `'active'` on a cold
    // launch — so the inactive|background→active transition does NOT
    // fire for a cold launch. That's intentional: first-launch import
    // is the Contacts tab's job (empty-state → "Import contacts"),
    // and we don't want to race the user's first interaction with a
    // background sync. Resume sync only kicks in once the app has
    // been backgrounded at least once.
    let lastState: AppStateStatus = AppState.currentState;

    async function maybeSync() {
      if (inFlight.current) return;

      const lastSyncAt = SettingsRepository.getAll().last_sync_at;
      if (!lastSyncAt) return; // never imported — first-launch flow handles it

      const sinceLast = Date.now() - new Date(lastSyncAt).getTime();
      if (sinceLast < RESUME_THROTTLE_MS) return;

      const perm = await Contacts.getPermissionsAsync();
      if (perm.status !== 'granted') return;

      inFlight.current = true;
      try {
        await ContactSyncService.syncIncremental();
      } catch (e) {
        // Resume sync is silent — log but never surface to UI.
        console.warn('[TheTouch CRM] Resume sync failed:', e);
      } finally {
        inFlight.current = false;
      }
    }

    const sub = AppState.addEventListener('change', (nextState) => {
      if (lastState.match(/inactive|background/) && nextState === 'active') {
        void maybeSync();
      }
      lastState = nextState;
    });

    return () => sub.remove();
  }, []);
}
