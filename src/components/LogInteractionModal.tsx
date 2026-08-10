// Shared "Log interaction" modal. Used by:
//   - Contact Detail screen ("Log interaction" pill in History section)
//   - Today screen ("✓" mark-as-done on a call-list row)
//
// Behaviour: pick a type, optionally add a note, tap "Log". The modal
// itself is presentation-only — it doesn't write to the DB. Callers
// receive (type, note) in onSubmit and decide how to log (typically
// via InteractionService.logInteraction inside the contact's hook).
//
// We re-key the inner Body on every open so reopening for a different
// contact resets the form state.

import { useState } from 'react';
import { Modal, ScrollView, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { InteractionType } from '../types';

export type InteractionKind = {
  value: InteractionType;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
};

export const INTERACTION_KINDS: InteractionKind[] = [
  { value: 'call', label: 'Call', icon: 'call' },
  { value: 'message', label: 'Message', icon: 'chatbubble' },
  { value: 'email', label: 'Email', icon: 'mail' },
  { value: 'in_person', label: 'In person', icon: 'people' },
  { value: 'other', label: 'Other', icon: 'ellipsis-horizontal-circle' },
];

export function LogInteractionModal({
  visible,
  onClose,
  onSubmit,
  title = 'Log interaction',
  submitLabel = 'Log',
}: {
  visible: boolean;
  onClose: () => void;
  onSubmit: (type: InteractionType, note: string | null) => void;
  title?: string;
  submitLabel?: string;
}) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View className="flex-1 items-center justify-center bg-black/80 px-6">
        <View className="bg-zinc-900 rounded-2xl px-5 py-5 w-full max-w-sm">
          {visible ? (
            <Body
              key={String(visible)}
              title={title}
              submitLabel={submitLabel}
              onCancel={onClose}
              onSubmit={onSubmit}
            />
          ) : null}
        </View>
      </View>
    </Modal>
  );
}

function Body({
  title,
  submitLabel,
  onCancel,
  onSubmit,
}: {
  title: string;
  submitLabel: string;
  onCancel: () => void;
  onSubmit: (type: InteractionType, note: string | null) => void;
}) {
  const [type, setType] = useState<InteractionType>('call');
  const [note, setNote] = useState('');

  return (
    <>
      <Text className="text-white text-lg font-semibold">{title}</Text>

      <Text className="text-zinc-400 text-xs uppercase tracking-widest mt-4 mb-2">
        Type
      </Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        <View className="flex-row gap-2 pr-2">
          {INTERACTION_KINDS.map((k) => {
            const selected = k.value === type;
            return (
              <TouchableOpacity
                key={k.value}
                onPress={() => setType(k.value)}
                className="flex-row items-center px-3 py-2 rounded-full"
                style={{
                  backgroundColor: selected ? '#6366f1' : '#27272a',
                  borderWidth: 1,
                  borderColor: selected ? '#6366f1' : '#3f3f46',
                }}
              >
                <Ionicons name={k.icon} size={14} color="#ffffff" />
                <Text className="text-white text-xs font-medium ml-1.5">{k.label}</Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </ScrollView>

      <Text className="text-zinc-400 text-xs uppercase tracking-widest mt-4 mb-2">
        Note (optional)
      </Text>
      <TextInput
        value={note}
        onChangeText={setNote}
        placeholder="What did you talk about?"
        placeholderTextColor="#52525b"
        multiline
        className="bg-zinc-800 text-white rounded-xl px-3 py-3 text-sm min-h-[60px]"
        textAlignVertical="top"
      />

      <View className="flex-row justify-end gap-3 mt-6">
        <TouchableOpacity onPress={onCancel} className="px-4 py-2">
          <Text className="text-zinc-400 text-sm">Cancel</Text>
        </TouchableOpacity>
        <TouchableOpacity
          onPress={() => onSubmit(type, note.trim() || null)}
          className="px-4 py-2 rounded-full bg-indigo-500 active:bg-indigo-600"
        >
          <Text className="text-white text-sm font-semibold">{submitLabel}</Text>
        </TouchableOpacity>
      </View>
    </>
  );
}
