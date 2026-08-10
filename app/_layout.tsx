import { useEffect } from 'react';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { initDatabase } from '../src/db/database';
import { useAppResumeSync } from '../src/hooks/useAppResumeSync';
import { useNotificationReschedule } from '../src/hooks/useNotificationReschedule';
// This single import activates NativeWind for the entire app.
// It must appear exactly once, here in the root layout.
import './global.css';

// Hold the splash screen until initDatabase() finishes.
SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  useEffect(() => {
    // initDatabase() is synchronous (expo-sqlite v16 sync API).
    // It creates tables + indexes if they don't exist, and seeds
    // default settings. Safe to call multiple times (all ops are idempotent).
    try {
      initDatabase();
    } catch (e) {
      // In production you'd log this to a crash reporter.
      console.error('[TheTouch CRM] Database init failed:', e);
    } finally {
      SplashScreen.hideAsync();
    }
  }, []);

  // Mount AppState listener once at the root so resume-sync fires
  // regardless of which tab the user is on.
  useAppResumeSync();

  // Same root-mount rule for the notification rescheduler: throttled
  // 5min AppState listener + initial pass on cold launch. Silent no-op
  // until the user grants permission via the Settings toggle.
  useNotificationReschedule();

  return (
    <>
      <StatusBar style="light" />
      {/*
        headerShown: false — each screen manages its own safe-area header.
      */}
      <Stack screenOptions={{ headerShown: false }} />
    </>
  );
}
