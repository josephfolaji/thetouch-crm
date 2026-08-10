// Thin wrapper over expo-notifications permission APIs. The hook reads
// status on mount and re-reads after a request. Components own when to
// call request() — CLAUDE.md is firm that we DO NOT ask at app launch.

import { useCallback, useEffect, useMemo, useState } from 'react';
import * as NotificationService from '../services/NotificationService';

export type NotificationPermissionStatus =
  | 'undetermined'
  | 'granted'
  | 'denied';

export function useNotificationPermission() {
  const [status, setStatus] = useState<NotificationPermissionStatus>('undetermined');
  const [loading, setLoading] = useState(false);

  const refresh = useCallback(async () => {
    const res = await NotificationService.getPermissionStatus();
    setStatus(
      res.granted ? 'granted' : res.canAskAgain ? 'undetermined' : 'denied'
    );
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  // Returns the resolved status so callers can branch immediately
  // without waiting for the state update to render.
  const request = useCallback(async (): Promise<NotificationPermissionStatus> => {
    setLoading(true);
    try {
      const res = await NotificationService.requestPermission();
      const next: NotificationPermissionStatus = res.granted
        ? 'granted'
        : res.canAskAgain
        ? 'undetermined'
        : 'denied';
      setStatus(next);
      return next;
    } finally {
      setLoading(false);
    }
  }, []);

  return useMemo(
    () => ({ status, loading, request, refresh }),
    [status, loading, request, refresh]
  );
}
