// AppState listener that triggers NotificationService.reschedule on
// foreground transitions, throttled to once per 5 minutes. Same mount
// rule as useAppResumeSync: root layout only, never in a tab — tabs
// unmount on navigation and would miss resume events.
//
// The hook is also the only place that triggers an initial reschedule
// at mount. After that, writes from useSpecialDates / settings UI
// call NotificationService.reschedule directly. AppState transitions
// catch the "OS-killed-the-app, woke back up" case.

import { useEffect, useRef } from 'react';
import { AppState, type AppStateStatus } from 'react-native';
import * as NotificationService from '../services/NotificationService';

const THROTTLE_MS = 5 * 60_000;

export function useNotificationReschedule(): void {
  // Lock prevents concurrent reschedules — applyPlan is a sequence of
  // awaits and two interleaved runs could double-schedule.
  const inFlight = useRef(false);
  const lastRunAt = useRef(0);

  useEffect(() => {
    let lastState: AppStateStatus = AppState.currentState;

    async function maybeReschedule(force: boolean) {
      if (inFlight.current) return;
      const now = Date.now();
      if (!force && now - lastRunAt.current < THROTTLE_MS) return;

      inFlight.current = true;
      lastRunAt.current = now;
      try {
        await NotificationService.reschedule();
      } finally {
        inFlight.current = false;
      }
    }

    // Initial pass on mount. Force-bypass the throttle so a cold launch
    // immediately syncs the OS's pending-notification queue with the
    // current DB state. If permission isn't granted yet, reschedule is
    // a silent no-op.
    void maybeReschedule(true);

    const sub = AppState.addEventListener('change', (nextState) => {
      if (lastState.match(/inactive|background/) && nextState === 'active') {
        void maybeReschedule(false);
      }
      lastState = nextState;
    });

    return () => sub.remove();
  }, []);
}
