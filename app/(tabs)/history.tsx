import { useCallback } from 'react';
import { View, Text, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useStreakCalculator } from '../../src/hooks/useStreakCalculator';
import { useHistoryStats } from '../../src/hooks/useHistoryStats';
import type { InteractionType } from '../../src/types';

const TYPE_META: Record<
  InteractionType,
  { label: string; icon: keyof typeof Ionicons.glyphMap; color: string }
> = {
  call: { label: 'Calls', icon: 'call', color: '#22c55e' },
  message: { label: 'Messages', icon: 'chatbubble', color: '#3b82f6' },
  email: { label: 'Emails', icon: 'mail', color: '#f97316' },
  in_person: { label: 'In person', icon: 'people', color: '#8b5cf6' },
  other: { label: 'Other', icon: 'ellipsis-horizontal-circle', color: '#71717a' },
};

const TYPE_ORDER: InteractionType[] = ['call', 'message', 'email', 'in_person', 'other'];

export default function HistoryScreen() {
  const stats = useHistoryStats();
  const streak = useStreakCalculator();
  const statsRefresh = stats.refresh;
  const streakRefresh = streak.refresh;

  // Reload when the tab regains focus so freshly-logged interactions
  // (from Today's mark-as-done or Contact Detail) show up immediately.
  // Depend on the refresh callbacks directly (stable identity via the
  // hook's useCallback) — depending on the whole `stats` / `streak`
  // object would loop, since calling refresh updates state and produces
  // a new memoized return object next render.
  useFocusEffect(
    useCallback(() => {
      statsRefresh();
      streakRefresh();
    }, [statsRefresh, streakRefresh])
  );

  // Max byType count drives bar widths. Avoid div-by-zero for empty state.
  const maxByType = Math.max(1, ...TYPE_ORDER.map((t) => stats.byType[t]));

  return (
    <SafeAreaView className="flex-1 bg-black">
      <ScrollView contentContainerStyle={{ paddingBottom: 32 }}>
        <Text className="text-white text-2xl font-bold px-6 pt-6 pb-2">History</Text>

        {/* Stat cards row 1: today + this week */}
        <View className="flex-row mx-4 gap-3 mt-2">
          <StatCard label="Today" value={stats.today} icon="today" />
          <StatCard label="This week" value={stats.thisWeek} icon="calendar" />
        </View>

        {/* Stat cards row 2: this month + total */}
        <View className="flex-row mx-4 gap-3 mt-3">
          <StatCard label="This month" value={stats.thisMonth} icon="calendar-clear" />
          <StatCard label="All time" value={stats.total} icon="infinite" />
        </View>

        {/* Streak block */}
        <SectionLabel title="Streak" />
        <View className="mx-4 bg-zinc-900 rounded-2xl px-4 py-4 flex-row items-center">
          <View className="flex-1">
            <Text className="text-white text-3xl font-bold">
              {streak.currentStreak}
              <Text className="text-zinc-500 text-sm font-normal">
                {streak.currentStreak === 1 ? ' day' : ' days'}
              </Text>
            </Text>
            <Text className="text-zinc-500 text-xs mt-1">
              {streak.currentStreak > 0
                ? `Longest: ${streak.longestStreak} ${
                    streak.longestStreak === 1 ? 'day' : 'days'
                  }`
                : 'Log a call, message, or anything to start a streak.'}
            </Text>
          </View>
          <View className="w-12 h-12 rounded-full bg-amber-950 items-center justify-center">
            <Ionicons name="flame" size={24} color="#f59e0b" />
          </View>
        </View>

        {/* Per-type breakdown */}
        <SectionLabel title="By type" />
        {stats.total === 0 ? (
          <View className="mx-4 bg-zinc-900 rounded-2xl px-4 py-4">
            <Text className="text-zinc-500 text-sm text-center">
              Nothing logged yet. Open a contact and tap "Log interaction" — or
              check off names from the Today list.
            </Text>
          </View>
        ) : (
          <View className="mx-4 bg-zinc-900 rounded-2xl overflow-hidden">
            {TYPE_ORDER.map((t, i) => {
              const meta = TYPE_META[t];
              const count = stats.byType[t];
              const widthPct = (count / maxByType) * 100;
              return (
                <View
                  key={t}
                  className={`px-4 py-3 ${
                    i < TYPE_ORDER.length - 1 ? 'border-b border-zinc-800' : ''
                  }`}
                >
                  <View className="flex-row items-center mb-2">
                    <Ionicons name={meta.icon} size={14} color={meta.color} />
                    <Text className="text-white text-sm ml-2 flex-1">{meta.label}</Text>
                    <Text className="text-zinc-400 text-xs">{count}</Text>
                  </View>
                  <View className="h-1.5 rounded-full bg-zinc-800 overflow-hidden">
                    <View
                      style={{ width: `${widthPct}%`, backgroundColor: meta.color }}
                      className="h-full rounded-full"
                    />
                  </View>
                </View>
              );
            })}
          </View>
        )}

        {/* Phase-5 placeholder — special dates land here too */}
        <SectionLabel title="Reminders" />
        <View className="mx-4 bg-zinc-900 rounded-2xl px-4 py-4">
          <Text className="text-zinc-500 text-sm">
            Daily reminders and special-date alerts wire up next in this
            phase. Configure in Settings → Notifications.
          </Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

// ── Sub-components ──────────────────────────────────────────────────────────

function StatCard({
  label,
  value,
  icon,
}: {
  label: string;
  value: number;
  icon: keyof typeof Ionicons.glyphMap;
}) {
  return (
    <View className="flex-1 bg-zinc-900 rounded-2xl px-4 py-4">
      <View className="flex-row items-center justify-between">
        <Text className="text-zinc-500 text-xs uppercase tracking-widest">{label}</Text>
        <Ionicons name={icon} size={14} color="#52525b" />
      </View>
      <Text className="text-white text-3xl font-bold mt-2">{value}</Text>
    </View>
  );
}

function SectionLabel({ title }: { title: string }) {
  return (
    <Text className="text-zinc-400 text-xs font-semibold tracking-widest uppercase px-6 pt-6 pb-2">
      {title}
    </Text>
  );
}
