// Notification scheduling. Split into:
//
//   - buildSchedulePlan(settings, specials, now)  → pure, testable
//   - applyPlan(plan)                              → talks to expo-notifications
//   - reschedule()                                 → read DB + run both
//
// iOS allows 64 pending local notifications per app, TOTAL. Daily reminder
// (1 slot) + special-date reminders share that budget. We reserve a 4-slot
// buffer for the OS — MAX_PENDING_NOTIFICATIONS = 60. The reschedule pass
// cancels everything we've scheduled and rebuilds from a rolling 60-day
// window: items further out get dropped if we'd exceed the cap.
//
// Daily reminder body is STATIC ("Time to check in with people"). Local
// notifications fire when the JS bridge is dead — we can't compute "X
// people due" at fire time, and pre-computed counts go stale fast.

import * as Notifications from 'expo-notifications';
import { SchedulableTriggerInputTypes } from 'expo-notifications';
import * as SettingsRepository from '../repositories/SettingsRepository';
import * as SpecialDateRepository from '../repositories/SpecialDateRepository';
import { daysUntilNextOccurrence, parseTimeOfDay } from '../lib/dates';
import type { Settings } from '../types';
import type { NotifiableSpecialDate } from '../repositories/SpecialDateRepository';

export const MAX_PENDING_NOTIFICATIONS = 60;
const WINDOW_DAYS = 60;
const DAILY_BODY = 'Time to check in with people';
const DAILY_TITLE = 'TheTouch CRM';

// ── Pure plan builder ────────────────────────────────────────────────────────

export type DailyScheduledItem = {
  kind: 'daily';
  hour: number;
  minute: number;
  title: string;
  body: string;
};

export type SpecialScheduledItem = {
  kind: 'special';
  specialDateId: number;
  fireAt: Date;
  title: string;
  body: string;
};

export type ScheduledItem = DailyScheduledItem | SpecialScheduledItem;

export type SchedulePlan = {
  items: ScheduledItem[];
  droppedDueToCap: number;
};

export function buildSchedulePlan(
  settings: Settings,
  specials: NotifiableSpecialDate[],
  now: Date = new Date()
): SchedulePlan {
  const items: ScheduledItem[] = [];
  const { hour, minute } = parseTimeOfDay(settings.daily_reminder_time);

  // 1. Daily reminder — 1 slot, repeats forever.
  if (settings.daily_reminder_enabled) {
    items.push({
      kind: 'daily',
      hour,
      minute,
      title: DAILY_TITLE,
      body: DAILY_BODY,
    });
  }

  // 2. Special-date reminders.
  const daysBefore = Math.max(0, settings.special_date_reminder_days_before);

  const candidates: SpecialScheduledItem[] = [];
  for (const sd of specials) {
    const daysUntil = daysUntilNextOccurrence(sd.month, sd.day, now);
    // Schedule fires `daysBefore` days early. If the early-fire date is
    // already in the past, skip — we don't surprise the user with a
    // reminder for a date that's already passed for them this year.
    const fireDayOffset = daysUntil - daysBefore;
    if (fireDayOffset < 0) continue;
    if (fireDayOffset > WINDOW_DAYS) continue;

    const fireAt = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate() + fireDayOffset,
      hour,
      minute,
      0,
      0
    );
    // If today is the fire day and `now` is already past the reminder
    // time, drop it: scheduling a Date in the past fires immediately on
    // most platforms, and "ding" the moment a user enables notifications
    // is bad UX.
    if (fireAt.getTime() <= now.getTime()) continue;

    candidates.push({
      kind: 'special',
      specialDateId: sd.id,
      fireAt,
      title: sd.label,
      body: `${sd.contact_name} — ${sd.label}`,
    });
  }

  candidates.sort((a, b) => a.fireAt.getTime() - b.fireAt.getTime());

  const remaining = MAX_PENDING_NOTIFICATIONS - items.length;
  const taken = candidates.slice(0, Math.max(0, remaining));
  const droppedDueToCap = candidates.length - taken.length;
  items.push(...taken);

  return { items, droppedDueToCap };
}

// ── Side-effecting apply ─────────────────────────────────────────────────────

// Cancels every notification this app has scheduled, then re-schedules
// the plan. (iOS sandboxes scheduled notifications per-app, so the
// cancel only touches ours.)
export async function applyPlan(plan: SchedulePlan): Promise<void> {
  await Notifications.cancelAllScheduledNotificationsAsync();
  for (const item of plan.items) {
    if (item.kind === 'daily') {
      await Notifications.scheduleNotificationAsync({
        content: { title: item.title, body: item.body },
        trigger: {
          type: SchedulableTriggerInputTypes.DAILY,
          hour: item.hour,
          minute: item.minute,
        },
      });
    } else {
      await Notifications.scheduleNotificationAsync({
        content: { title: item.title, body: item.body },
        trigger: {
          type: SchedulableTriggerInputTypes.DATE,
          date: item.fireAt,
        },
      });
    }
  }
}

// ── Coordinator ──────────────────────────────────────────────────────────────

// Module-level coalescing lock. Rapid writes (toggle daily, then save a
// special date, then change daysBefore) would otherwise issue overlapping
// reschedules whose cancel-all phases can race the schedule loops. We:
//   - Reject concurrent calls while one is in-flight, but
//   - Remember that a follow-up is pending and re-run once when the
//     current pass finishes (so the last caller's data still lands).
let inFlight: Promise<void> | null = null;
let pendingRerun = false;

async function runReschedule(): Promise<void> {
  try {
    const perm = await Notifications.getPermissionsAsync();
    if (!perm.granted) {
      // Cancel any leftovers — covers the "user revoked permission in
      // OS settings" path so the queue actually clears.
      await Notifications.cancelAllScheduledNotificationsAsync();
      return;
    }
    const settings = SettingsRepository.getAll();
    const specials = SpecialDateRepository.findAllNotifiableWithContact();
    const plan = buildSchedulePlan(settings, specials);
    await applyPlan(plan);
  } catch (e) {
    // Notifications are best-effort: never crash the app on a scheduling
    // failure. Log so dev builds show it.
    // eslint-disable-next-line no-console
    console.warn('[TheTouch CRM] Notification reschedule failed:', e);
  }
}

// Read settings + specials, build a fresh plan, apply it. Safe to call
// from anywhere (fire-and-forget). Reschedules are serialized via an
// in-module promise so concurrent callers don't interleave.
export async function reschedule(): Promise<void> {
  if (inFlight) {
    // Another reschedule is already running. Mark that we want a follow-
    // up pass with the latest data when it finishes.
    pendingRerun = true;
    return inFlight;
  }
  inFlight = (async () => {
    try {
      await runReschedule();
      // If callers piled up while we ran, do exactly ONE follow-up pass
      // — that captures the latest state without spawning a chain.
      while (pendingRerun) {
        pendingRerun = false;
        await runReschedule();
      }
    } finally {
      inFlight = null;
    }
  })();
  return inFlight;
}

// ── Permission helpers (small wrappers so callers don't import the
// native module directly) ──────────────────────────────────────────────────

export async function getPermissionStatus(): Promise<Notifications.NotificationPermissionsStatus> {
  return Notifications.getPermissionsAsync();
}

export async function requestPermission(): Promise<Notifications.NotificationPermissionsStatus> {
  return Notifications.requestPermissionsAsync();
}
