import { Alert, Linking, View, Text, TouchableOpacity, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSettings } from '../../src/hooks/useSettings';
import { useNotificationPermission } from '../../src/hooks/useNotificationPermission';
import * as NotificationService from '../../src/services/NotificationService';
import { parseTimeOfDay } from '../../src/lib/dates';

// ── Stepper ───────────────────────────────────────────────────────────────
// Reusable +/- control. Defined at module level so React doesn't recreate
// it on every render of SettingsScreen.

type StepperProps = {
  value: number;
  suffix?: string;
  onChange: (next: number) => void;
  min?: number;
  max?: number;
  step?: number;
};

function Stepper({ value, suffix = '', onChange, min = 1, max = 365, step = 1 }: StepperProps) {
  return (
    <View className="flex-row items-center gap-2">
      <TouchableOpacity
        onPress={() => onChange(Math.max(min, value - step))}
        className="w-8 h-8 items-center justify-center rounded-full bg-zinc-800 active:bg-zinc-700"
        accessibilityLabel="Decrease"
      >
        <Text className="text-white text-base font-bold leading-none">−</Text>
      </TouchableOpacity>

      <Text className="text-white font-semibold text-sm w-20 text-center">
        {value}{suffix}
      </Text>

      <TouchableOpacity
        onPress={() => onChange(Math.min(max, value + step))}
        className="w-8 h-8 items-center justify-center rounded-full bg-zinc-800 active:bg-zinc-700"
        accessibilityLabel="Increase"
      >
        <Text className="text-white text-base font-bold leading-none">+</Text>
      </TouchableOpacity>
    </View>
  );
}

// ── Section components ────────────────────────────────────────────────────

function SectionLabel({ title, subtitle }: { title: string; subtitle?: string }) {
  return (
    <View className="px-6 pt-8 pb-3">
      <Text className="text-zinc-400 text-xs font-semibold tracking-widest uppercase">
        {title}
      </Text>
      {subtitle ? (
        <Text className="text-zinc-600 text-xs mt-1">{subtitle}</Text>
      ) : null}
    </View>
  );
}

function SettingRow({
  label,
  subtitle,
  isLast = false,
  children,
}: {
  label: string;
  subtitle?: string;
  isLast?: boolean;
  children: React.ReactNode;
}) {
  return (
    <View
      className={`flex-row items-center justify-between px-4 py-4 ${
        !isLast ? 'border-b border-zinc-800' : ''
      }`}
    >
      <View className="flex-1 mr-4">
        <Text className="text-white font-medium text-sm">{label}</Text>
        {subtitle ? (
          <Text className="text-zinc-500 text-xs mt-0.5">{subtitle}</Text>
        ) : null}
      </View>
      {children}
    </View>
  );
}

// ── Main screen ───────────────────────────────────────────────────────────

type FreqPriority = 'A' | 'B' | 'C' | 'D';

const PRIORITY_ROWS: {
  priority: FreqPriority;
  label: string;
  subtitle: string;
}[] = [
  { priority: 'A', label: 'Priority A', subtitle: 'Weekly (default 7 days)' },
  { priority: 'B', label: 'Priority B', subtitle: 'Monthly (default 30 days)' },
  { priority: 'C', label: 'Priority C', subtitle: 'Quarterly (default 90 days)' },
  { priority: 'D', label: 'Priority D', subtitle: 'Semi-annually (default 180 days)' },
];

export default function SettingsScreen() {
  const { settings, updateFrequency, updateMaxContacts, updateSetting, getFrequency } =
    useSettings();
  const router = useRouter();
  const permission = useNotificationPermission();

  // Toggle handler for the daily reminder. We request permission *here*,
  // when the user signals intent — never at app launch (CLAUDE.md rule).
  // After every write to a notification-related setting we kick a
  // reschedule so the OS queue reflects the new state immediately.
  const setDailyEnabled = async (next: boolean) => {
    if (next) {
      if (permission.status !== 'granted') {
        const result = await permission.request();
        if (result !== 'granted') {
          if (result === 'denied') {
            Alert.alert(
              'Notifications blocked',
              'Enable notifications for TheTouch CRM in your device Settings to receive reminders.',
              [
                { text: 'Cancel', style: 'cancel' },
                { text: 'Open Settings', onPress: () => Linking.openSettings() },
              ]
            );
          }
          return; // do not flip the setting if permission wasn't granted
        }
      }
    }
    updateSetting('daily_reminder_enabled', next);
    void NotificationService.reschedule();
  };

  const setDailyTime = (hhmm: string) => {
    updateSetting('daily_reminder_time', hhmm);
    void NotificationService.reschedule();
  };

  const setDaysBefore = (days: number) => {
    updateSetting('special_date_reminder_days_before', days);
    void NotificationService.reschedule();
  };

  return (
    <SafeAreaView className="flex-1 bg-black">
      <ScrollView
        className="flex-1"
        contentContainerStyle={{ paddingBottom: 48 }}
        showsVerticalScrollIndicator={false}
      >
        {/* Page header */}
        <Text className="text-white text-2xl font-bold px-6 pt-6 pb-2">
          Settings
        </Text>

        {/* ── Contact Frequency ── */}
        <SectionLabel
          title="Contact Frequency"
          subtitle="Minimum days between reaching out to each priority type"
        />
        <View className="mx-4 bg-zinc-900 rounded-2xl overflow-hidden">
          {PRIORITY_ROWS.map(({ priority, label, subtitle }, index) => (
            <SettingRow
              key={priority}
              label={label}
              subtitle={subtitle}
              isLast={index === PRIORITY_ROWS.length - 1}
            >
              <Stepper
                value={getFrequency(priority)}
                suffix=" days"
                onChange={days => updateFrequency(priority, days)}
                min={1}
                max={365}
              />
            </SettingRow>
          ))}
        </View>

        {/* ── Call List ── */}
        <SectionLabel
          title="Call List"
          subtitle="How many contacts appear on your Today screen"
        />
        <View className="mx-4 bg-zinc-900 rounded-2xl overflow-hidden">
          <SettingRow
            label="Max per day"
            subtitle="Contacts shown on the Today screen"
            isLast
          >
            <Stepper
              value={settings.max_daily_contacts}
              onChange={updateMaxContacts}
              min={1}
              max={20}
            />
          </SettingRow>
        </View>

        {/* ── Organisation ── */}
        <SectionLabel
          title="Organisation"
          subtitle="Group contacts however you think about them"
        />
        <View className="mx-4 bg-zinc-900 rounded-2xl overflow-hidden">
          <TouchableOpacity
            onPress={() => router.push('/tags')}
            className="flex-row items-center px-4 py-4 active:bg-zinc-800"
          >
            <Ionicons name="pricetags-outline" size={20} color="#a1a1aa" />
            <Text className="flex-1 text-white font-medium text-sm ml-3">
              Manage tags
            </Text>
            <Ionicons name="chevron-forward" size={18} color="#52525b" />
          </TouchableOpacity>
        </View>

        {/* ── Notifications ── */}
        <SectionLabel
          title="Notifications"
          subtitle="Daily reminders and special date alerts"
        />
        <View className="mx-4 bg-zinc-900 rounded-2xl overflow-hidden">
          <SettingRow
            label="Daily reminder"
            subtitle={
              permission.status === 'denied'
                ? 'Blocked in device Settings'
                : 'A nudge to check in with people'
            }
          >
            <Toggle
              value={settings.daily_reminder_enabled}
              onChange={setDailyEnabled}
              disabled={permission.loading}
            />
          </SettingRow>
          <SettingRow
            label="Reminder time"
            subtitle="When the daily reminder fires"
          >
            <TimeStepper value={settings.daily_reminder_time} onChange={setDailyTime} />
          </SettingRow>
          <SettingRow
            label="Special-date heads-up"
            subtitle="Days before a birthday/anniversary"
            isLast
          >
            <Stepper
              value={settings.special_date_reminder_days_before}
              suffix=" days"
              onChange={setDaysBefore}
              min={0}
              max={30}
            />
          </SettingRow>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

// ── Notifications-only controls ──────────────────────────────────────────────

function Toggle({
  value,
  onChange,
  disabled = false,
}: {
  value: boolean;
  onChange: (next: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <TouchableOpacity
      onPress={() => onChange(!value)}
      disabled={disabled}
      accessibilityLabel="Toggle"
      style={{ opacity: disabled ? 0.5 : 1 }}
    >
      <View
        className="w-11 h-6 rounded-full justify-center px-0.5"
        style={{ backgroundColor: value ? '#6366f1' : '#3f3f46' }}
      >
        <View
          className="w-5 h-5 rounded-full bg-white"
          style={{ transform: [{ translateX: value ? 20 : 0 }] }}
        />
      </View>
    </TouchableOpacity>
  );
}

// HH:MM stepper. Hour wraps 23 → 0; minute steps 15 minutes and wraps
// without carrying into hours (no-carry is intentional — the user
// adjusts each independently so a wrap doesn't surprise them).
function TimeStepper({
  value,
  onChange,
}: {
  value: string;
  onChange: (next: string) => void;
}) {
  const { hour: h, minute: m } = parseTimeOfDay(value);

  const set = (hour: number, minute: number) =>
    onChange(
      `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`
    );

  return (
    <View className="flex-row items-center gap-1">
      <TouchableOpacity
        onPress={() => set((h + 23) % 24, m)}
        className="w-7 h-7 items-center justify-center rounded-full bg-zinc-800 active:bg-zinc-700"
        accessibilityLabel="Hour down"
      >
        <Text className="text-white text-sm font-bold leading-none">−</Text>
      </TouchableOpacity>
      <Text className="text-white font-semibold text-sm w-7 text-center">
        {String(h).padStart(2, '0')}
      </Text>
      <TouchableOpacity
        onPress={() => set((h + 1) % 24, m)}
        className="w-7 h-7 items-center justify-center rounded-full bg-zinc-800 active:bg-zinc-700"
        accessibilityLabel="Hour up"
      >
        <Text className="text-white text-sm font-bold leading-none">+</Text>
      </TouchableOpacity>
      <Text className="text-white text-sm">:</Text>
      <TouchableOpacity
        onPress={() => set(h, (m + 45) % 60)}
        className="w-7 h-7 items-center justify-center rounded-full bg-zinc-800 active:bg-zinc-700"
        accessibilityLabel="Minute down"
      >
        <Text className="text-white text-sm font-bold leading-none">−</Text>
      </TouchableOpacity>
      <Text className="text-white font-semibold text-sm w-7 text-center">
        {String(m).padStart(2, '0')}
      </Text>
      <TouchableOpacity
        onPress={() => set(h, (m + 15) % 60)}
        className="w-7 h-7 items-center justify-center rounded-full bg-zinc-800 active:bg-zinc-700"
        accessibilityLabel="Minute up"
      >
        <Text className="text-white text-sm font-bold leading-none">+</Text>
      </TouchableOpacity>
    </View>
  );
}
