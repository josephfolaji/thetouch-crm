// Business logic hook for reading and writing app settings.
// Components import this hook — never SettingsRepository directly.

import { useState, useCallback, useMemo } from 'react';
import * as SettingsRepository from '../repositories/SettingsRepository';
import type { Settings } from '../types';

type FreqPriority = 'A' | 'B' | 'C' | 'D';

// Map from priority letter to the Settings key, kept as a const to
// satisfy TypeScript's key-of checks without string interpolation casts.
const FREQ_KEY: Record<FreqPriority, keyof Settings> = {
  A: 'freq_A',
  B: 'freq_B',
  C: 'freq_C',
  D: 'freq_D',
};

export function useSettings() {
  // Lazy initializer reads from SQLite once on mount.
  // The DB is guaranteed ready because initDatabase() ran in _layout.tsx
  // before any screen component renders.
  const [settings, setSettings] = useState<Settings>(
    () => SettingsRepository.getAll()
  );

  const updateFrequency = useCallback((priority: FreqPriority, days: number) => {
    const key = FREQ_KEY[priority];
    SettingsRepository.set(key as string, days);
    setSettings(prev => ({ ...prev, [key]: days }));
  }, []);

  const updateMaxContacts = useCallback((max: number) => {
    SettingsRepository.set('max_daily_contacts', max);
    setSettings(prev => ({ ...prev, max_daily_contacts: max }));
  }, []);

  // Generic updater for any settings key — used by Phase 5 reminder settings.
  const updateSetting = useCallback(
    <K extends keyof Settings>(key: K, value: Settings[K]) => {
      SettingsRepository.set(key as string, value);
      setSettings(prev => ({ ...prev, [key]: value }));
    },
    []
  );

  // Convenience getter that avoids TypeScript string-interpolation issues
  // when accessing freq_A / freq_B / freq_C / freq_D dynamically.
  const getFrequency = useCallback(
    (priority: FreqPriority): number => settings[FREQ_KEY[priority]] as number,
    [settings]
  );

  return useMemo(
    () => ({ settings, updateFrequency, updateMaxContacts, updateSetting, getFrequency }),
    [settings, updateFrequency, updateMaxContacts, updateSetting, getFrequency]
  );
}
