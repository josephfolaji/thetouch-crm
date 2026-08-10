// Editor modal for one special date — used for both create and edit on
// the Contact Detail screen.
//
// Inputs are kept deliberately simple (no native picker dependency): a
// segmented preset (Birthday / Anniversary / Custom), a horizontal
// month scroller, a clamped day stepper, an optional year toggle, and
// a notify toggle. Submitting hands a plain object to the caller — the
// modal doesn't talk to the DB.

import { useMemo, useState } from 'react';
import {
  Modal,
  ScrollView,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { SpecialDate } from '../types';

export type SpecialDateDraft = {
  label: string;
  month: number; // 1–12
  day: number;   // 1–31 (clamped per month)
  year: number | null;
  notify: number; // 0 | 1
};

const MONTHS_SHORT = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];

// Days in each month, with February treated as 29 — users can enter
// Feb 29 for leap-year birthdays. The scheduler resolves the next
// occurrence via JS Date rollover (Feb 29 → Mar 1 in non-leap years),
// which is the rule documented in lib/dates.ts.
const DAYS_IN_MONTH = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

type Preset = 'Birthday' | 'Anniversary' | 'Custom';
const PRESETS: Preset[] = ['Birthday', 'Anniversary', 'Custom'];

function presetFromLabel(label: string): Preset {
  if (label === 'Birthday') return 'Birthday';
  if (label === 'Anniversary') return 'Anniversary';
  return 'Custom';
}

export function SpecialDateEditorModal({
  visible,
  initial,
  onClose,
  onSubmit,
  onDelete,
}: {
  visible: boolean;
  // null = create mode; an existing row = edit mode (delete button visible).
  initial: SpecialDate | null;
  onClose: () => void;
  onSubmit: (draft: SpecialDateDraft) => void;
  onDelete?: () => void;
}) {
  // Remount the body on each open so form state resets between contacts.
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View className="flex-1 items-center justify-center bg-black/80 px-6">
        <View className="bg-zinc-900 rounded-2xl px-5 py-5 w-full max-w-sm">
          {visible ? (
            <Body
              key={initial?.id ?? 'create'}
              initial={initial}
              onCancel={onClose}
              onSubmit={onSubmit}
              onDelete={onDelete}
            />
          ) : null}
        </View>
      </View>
    </Modal>
  );
}

function Body({
  initial,
  onCancel,
  onSubmit,
  onDelete,
}: {
  initial: SpecialDate | null;
  onCancel: () => void;
  onSubmit: (draft: SpecialDateDraft) => void;
  onDelete?: () => void;
}) {
  const [preset, setPreset] = useState<Preset>(() =>
    initial ? presetFromLabel(initial.label) : 'Birthday'
  );
  const [customLabel, setCustomLabel] = useState<string>(
    initial && presetFromLabel(initial.label) === 'Custom' ? initial.label : ''
  );
  const [month, setMonth] = useState<number>(initial?.month ?? new Date().getMonth() + 1);
  const [day, setDay] = useState<number>(initial?.day ?? new Date().getDate());
  const [year, setYear] = useState<number | null>(initial?.year ?? null);
  const [yearText, setYearText] = useState<string>(
    initial?.year !== undefined && initial?.year !== null ? String(initial.year) : ''
  );
  const [notify, setNotify] = useState<boolean>(
    initial ? initial.notify === 1 : true
  );

  const maxDay = DAYS_IN_MONTH[month - 1];
  // Clamp day if month changes to a shorter one.
  const safeDay = Math.min(day, maxDay);

  const resolvedLabel = preset === 'Custom' ? customLabel.trim() : preset;
  const canSave =
    resolvedLabel.length > 0 &&
    month >= 1 && month <= 12 &&
    safeDay >= 1 && safeDay <= maxDay;

  const yearParsed = useMemo(() => {
    if (yearText.trim() === '') return null;
    const n = Number(yearText);
    if (!Number.isFinite(n)) return null;
    if (n < 1900 || n > 2200) return null;
    return Math.floor(n);
  }, [yearText]);

  const submit = () => {
    if (!canSave) return;
    onSubmit({
      label: resolvedLabel,
      month,
      day: safeDay,
      year: yearParsed,
      notify: notify ? 1 : 0,
    });
  };

  return (
    <>
      <Text className="text-white text-lg font-semibold">
        {initial ? 'Edit special date' : 'New special date'}
      </Text>

      {/* Preset */}
      <Text className="text-zinc-400 text-xs uppercase tracking-widest mt-4 mb-2">
        Type
      </Text>
      <View className="flex-row gap-2">
        {PRESETS.map((p) => {
          const on = p === preset;
          return (
            <TouchableOpacity
              key={p}
              onPress={() => setPreset(p)}
              className="px-3 py-1.5 rounded-full"
              style={{
                backgroundColor: on ? '#6366f1' : '#27272a',
                borderWidth: 1,
                borderColor: on ? '#6366f1' : '#3f3f46',
              }}
            >
              <Text
                className="text-xs font-semibold"
                style={{ color: on ? '#ffffff' : '#a1a1aa' }}
              >
                {p}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {/* Custom label */}
      {preset === 'Custom' ? (
        <TextInput
          value={customLabel}
          onChangeText={setCustomLabel}
          placeholder="e.g. Sobriety, First date, …"
          placeholderTextColor="#52525b"
          className="bg-zinc-800 text-white rounded-xl px-3 py-2.5 text-sm mt-3"
          autoFocus
        />
      ) : null}

      {/* Month */}
      <Text className="text-zinc-400 text-xs uppercase tracking-widest mt-4 mb-2">
        Month
      </Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        <View className="flex-row gap-2 pr-2">
          {MONTHS_SHORT.map((m, i) => {
            const value = i + 1;
            const on = value === month;
            return (
              <TouchableOpacity
                key={m}
                onPress={() => {
                  setMonth(value);
                  // Clamp the day immediately so the UI doesn't show
                  // an invalid combo (e.g. Feb 30).
                  if (day > DAYS_IN_MONTH[i]) setDay(DAYS_IN_MONTH[i]);
                }}
                className="px-3 py-1.5 rounded-full"
                style={{
                  backgroundColor: on ? '#6366f1' : '#27272a',
                  borderWidth: 1,
                  borderColor: on ? '#6366f1' : '#3f3f46',
                }}
              >
                <Text
                  className="text-xs font-semibold"
                  style={{ color: on ? '#ffffff' : '#a1a1aa' }}
                >
                  {m}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </ScrollView>

      {/* Day */}
      <Text className="text-zinc-400 text-xs uppercase tracking-widest mt-4 mb-2">
        Day
      </Text>
      <View className="flex-row items-center gap-2">
        <TouchableOpacity
          onPress={() => setDay(Math.max(1, safeDay - 1))}
          className="w-8 h-8 items-center justify-center rounded-full bg-zinc-800 active:bg-zinc-700"
          accessibilityLabel="Decrease day"
        >
          <Text className="text-white text-base font-bold leading-none">−</Text>
        </TouchableOpacity>
        <Text className="text-white font-semibold text-sm w-12 text-center">
          {safeDay}
        </Text>
        <TouchableOpacity
          onPress={() => setDay(Math.min(maxDay, safeDay + 1))}
          className="w-8 h-8 items-center justify-center rounded-full bg-zinc-800 active:bg-zinc-700"
          accessibilityLabel="Increase day"
        >
          <Text className="text-white text-base font-bold leading-none">+</Text>
        </TouchableOpacity>
        <Text className="text-zinc-500 text-xs ml-2">
          (1–{maxDay})
        </Text>
      </View>

      {/* Year (optional) */}
      <Text className="text-zinc-400 text-xs uppercase tracking-widest mt-4 mb-2">
        Year (optional)
      </Text>
      <View className="flex-row items-center gap-2">
        <TextInput
          value={yearText}
          onChangeText={setYearText}
          placeholder="e.g. 1990"
          placeholderTextColor="#52525b"
          keyboardType="number-pad"
          maxLength={4}
          className="bg-zinc-800 text-white rounded-xl px-3 py-2 text-sm w-28"
        />
        {yearText.trim() !== '' && yearParsed === null ? (
          <Text className="text-amber-400 text-xs">Not a valid year</Text>
        ) : null}
      </View>

      {/* Notify */}
      <View className="flex-row items-center mt-5">
        <TouchableOpacity
          onPress={() => setNotify((v) => !v)}
          className="flex-row items-center"
        >
          <View
            className="w-10 h-6 rounded-full justify-center px-0.5"
            style={{ backgroundColor: notify ? '#6366f1' : '#3f3f46' }}
          >
            <View
              className="w-5 h-5 rounded-full bg-white"
              style={{ transform: [{ translateX: notify ? 16 : 0 }] }}
            />
          </View>
          <Text className="text-white text-sm ml-3">Remind me</Text>
        </TouchableOpacity>
      </View>

      {/* Actions */}
      <View className="flex-row items-center mt-6">
        {initial && onDelete ? (
          <TouchableOpacity onPress={onDelete} className="flex-row items-center pr-3">
            <Ionicons name="trash-outline" size={16} color="#ef4444" />
            <Text className="text-red-500 text-sm font-medium ml-1.5">Delete</Text>
          </TouchableOpacity>
        ) : null}
        <View className="flex-1" />
        <TouchableOpacity onPress={onCancel} className="px-4 py-2">
          <Text className="text-zinc-400 text-sm">Cancel</Text>
        </TouchableOpacity>
        <TouchableOpacity
          onPress={submit}
          disabled={!canSave}
          className="px-4 py-2 rounded-full bg-indigo-500 active:bg-indigo-600"
          style={{ opacity: canSave ? 1 : 0.4 }}
        >
          <Text className="text-white text-sm font-semibold">Save</Text>
        </TouchableOpacity>
      </View>
    </>
  );
}
