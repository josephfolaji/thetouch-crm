import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  TextInput,
  Alert,
  Modal,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { formatDistanceToNowStrict } from 'date-fns';
import * as ContactRepository from '../../src/repositories/ContactRepository';
import { callPhone, smsPhone, emailAddress } from '../../src/lib/linking';
import { useTags } from '../../src/hooks/useTags';
import { useContactTags } from '../../src/hooks/useContactTags';
import { useInteractionLogger } from '../../src/hooks/useInteractionLogger';
import { useInteractionHistory } from '../../src/hooks/useInteractionHistory';
import { useSpecialDates } from '../../src/hooks/useSpecialDates';
import {
  LogInteractionModal,
  INTERACTION_KINDS,
} from '../../src/components/LogInteractionModal';
import {
  SpecialDateEditorModal,
  type SpecialDateDraft,
} from '../../src/components/SpecialDateEditorModal';
import { daysUntilNextOccurrence } from '../../src/lib/dates';
import type {
  Contact,
  Interaction,
  InteractionType,
  Priority,
  SpecialDate,
  Tag,
} from '../../src/types';

const PRIORITIES: { value: Priority; label: string; color: string }[] = [
  { value: 'A', label: 'A', color: '#ef4444' },
  { value: 'B', label: 'B', color: '#f97316' },
  { value: 'C', label: 'C', color: '#eab308' },
  { value: 'D', label: 'D', color: '#3b82f6' },
  { value: 'none', label: '—', color: '#3f3f46' },
];

const HISTORY_PREVIEW_COUNT = 10;

export default function ContactDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const contactId = Number(id);

  const [contact, setContact] = useState<Contact | null>(null);
  const [noteDraft, setNoteDraft] = useState('');

  const reload = useCallback(() => {
    if (!Number.isFinite(contactId)) return;
    const row = ContactRepository.findById(contactId);
    setContact(row);
    setNoteDraft(row?.note ?? '');
  }, [contactId]);

  useEffect(() => {
    reload();
  }, [reload]);

  // Tags + interactions hooks must be called unconditionally — use the
  // numeric contact id even if the row hasn't loaded yet, the hooks
  // bail out internally on non-finite ids.
  const tagsHook = useTags();
  const contactTags = useContactTags(contactId);
  const interactionLogger = useInteractionLogger(contactId);
  const interactionHistory = useInteractionHistory(contactId);
  const specialDates = useSpecialDates(contactId);

  if (contact === null) {
    return (
      <SafeAreaView className="flex-1 bg-black">
        <Header onBack={() => router.back()} />
        <View className="flex-1 items-center justify-center px-8">
          <Text className="text-zinc-500 text-sm">Contact not found</Text>
        </View>
      </SafeAreaView>
    );
  }

  // Each write reloads from the DB rather than spreading the closure-
  // captured `contact`. If a resume sync (or any other code path) wrote
  // the row between mount and the user's tap, the closure would be
  // stale and the spread would clobber the fresher fields in React
  // state. The repo round-trip is one indexed SELECT — negligible cost.
  const setPriority = (next: Priority) => {
    ContactRepository.updatePriority(contact.id, next);
    reload();
  };

  const toggleFavourite = () => {
    const next = contact.is_favourite === 1 ? 0 : 1;
    ContactRepository.updateFavourite(contact.id, next === 1);
    reload();
  };

  const saveNote = () => {
    const trimmed = noteDraft.trim();
    const next = trimmed.length === 0 ? null : trimmed;
    if (next === contact.note) return;
    ContactRepository.updateNote(contact.id, next);
    reload();
  };

  const handleAction = async (kind: 'call' | 'sms' | 'email') => {
    let ok = false;
    if (kind === 'call' && contact.phone_number) ok = await callPhone(contact.phone_number);
    if (kind === 'sms' && contact.phone_number) ok = await smsPhone(contact.phone_number);
    if (kind === 'email' && contact.email) ok = await emailAddress(contact.email);
    if (!ok) {
      Alert.alert('Unavailable', `Cannot ${kind} from this device.`);
    }
  };

  const handleLogInteraction = (type: InteractionType, note: string | null) => {
    interactionLogger.log(type, note);
    interactionHistory.refresh();
    // Refresh the local contact row so the displayed last_contacted_at
    // (Phase 5 will surface this) reflects the new write.
    reload();
  };

  const isOrphaned = contact.is_orphaned === 1;

  return (
    <SafeAreaView className="flex-1 bg-black">
      <Header onBack={() => router.back()} />
      <ScrollView contentContainerStyle={{ paddingBottom: 48 }}>
        {/* Identity */}
        <View className="px-6 pt-2 pb-6">
          <View className="flex-row items-start">
            <View className="flex-1">
              <Text className="text-white text-2xl font-bold">{contact.display_name}</Text>
              {contact.phone_number ? (
                <Text className="text-zinc-400 text-sm mt-1">{contact.phone_number}</Text>
              ) : null}
              {contact.email ? (
                <Text className="text-zinc-400 text-sm">{contact.email}</Text>
              ) : null}
            </View>
            <TouchableOpacity onPress={toggleFavourite} className="p-2">
              <Ionicons
                name={contact.is_favourite === 1 ? 'heart' : 'heart-outline'}
                size={26}
                color={contact.is_favourite === 1 ? '#ef4444' : '#71717a'}
              />
            </TouchableOpacity>
          </View>
          {isOrphaned ? (
            <View className="mt-3 px-3 py-2 rounded-lg bg-amber-950">
              <Text className="text-amber-400 text-xs">
                This contact was removed from your device. Your priority,
                notes, and history are preserved here.
              </Text>
            </View>
          ) : null}
        </View>

        {/* Quick actions */}
        <View className="flex-row justify-around px-6 pb-2">
          <ActionButton
            icon="call"
            label="Call"
            disabled={!contact.phone_number || isOrphaned}
            onPress={() => handleAction('call')}
          />
          <ActionButton
            icon="chatbubble"
            label="Message"
            disabled={!contact.phone_number || isOrphaned}
            onPress={() => handleAction('sms')}
          />
          <ActionButton
            icon="mail"
            label="Email"
            disabled={!contact.email || isOrphaned}
            onPress={() => handleAction('email')}
          />
        </View>

        {/* Priority */}
        <SectionLabel title="Priority" />
        <View className="mx-4 bg-zinc-900 rounded-2xl overflow-hidden p-4">
          <View className="flex-row justify-around">
            {PRIORITIES.map((p) => {
              const selected = contact.priority === p.value;
              return (
                <TouchableOpacity
                  key={p.value}
                  onPress={() => setPriority(p.value)}
                  className="items-center"
                >
                  <View
                    style={{
                      backgroundColor: selected ? p.color : 'transparent',
                      borderColor: p.color,
                    }}
                    className="w-12 h-12 rounded-full items-center justify-center border-2"
                  >
                    <Text
                      className="text-base font-bold"
                      style={{ color: selected ? '#ffffff' : p.color }}
                    >
                      {p.label}
                    </Text>
                  </View>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>

        {/* Note */}
        <SectionLabel title="Note" />
        <View className="mx-4 bg-zinc-900 rounded-2xl overflow-hidden p-4">
          <TextInput
            value={noteDraft}
            onChangeText={setNoteDraft}
            onBlur={saveNote}
            placeholder="Anything worth remembering…"
            placeholderTextColor="#52525b"
            multiline
            className="text-white text-sm min-h-[80px]"
            textAlignVertical="top"
          />
        </View>

        {/* Tags */}
        <SectionLabel title="Tags" />
        <TagsSection
          allTags={tagsHook.tags}
          assigned={contactTags.assigned}
          onApply={contactTags.setAssignedSet}
          onCreateTagShortcut={() => router.push('/tags')}
        />

        {/* History */}
        <SectionLabel title="History" />
        <HistorySection
          interactions={interactionHistory.interactions}
          onLog={handleLogInteraction}
        />

        {/* Special dates */}
        <SectionLabel title="Special dates" />
        <SpecialDatesSection
          dates={specialDates.dates}
          onAdd={(draft) => specialDates.add(draft)}
          onUpdate={(id, draft) => specialDates.update(id, draft)}
          onDelete={(id) => specialDates.remove(id)}
        />
      </ScrollView>
    </SafeAreaView>
  );
}

// ── Tags section ────────────────────────────────────────────────────────────

function TagsSection({
  allTags,
  assigned,
  onApply,
  onCreateTagShortcut,
}: {
  allTags: Tag[];
  assigned: Tag[];
  onApply: (next: Set<number>) => void;
  onCreateTagShortcut: () => void;
}) {
  const [pickerOpen, setPickerOpen] = useState(false);

  return (
    <>
      <View className="mx-4 bg-zinc-900 rounded-2xl overflow-hidden p-4">
        {assigned.length === 0 ? (
          <Text className="text-zinc-500 text-sm">No tags assigned</Text>
        ) : (
          <View className="flex-row flex-wrap gap-2">
            {assigned.map((tag) => (
              <TagChip key={tag.id} tag={tag} />
            ))}
          </View>
        )}
        <View className="flex-row mt-3">
          <TouchableOpacity
            onPress={() => {
              if (allTags.length === 0) onCreateTagShortcut();
              else setPickerOpen(true);
            }}
            className="px-3 py-1.5 rounded-full bg-zinc-800 active:bg-zinc-700 flex-row items-center"
          >
            <Ionicons name="pricetag-outline" size={14} color="#a1a1aa" />
            <Text className="text-zinc-300 text-xs font-medium ml-1.5">
              {allTags.length === 0 ? 'Create your first tag' : 'Edit tags'}
            </Text>
          </TouchableOpacity>
        </View>
      </View>

      <TagPickerModal
        visible={pickerOpen}
        allTags={allTags}
        initialSelected={new Set(assigned.map((t) => t.id))}
        onClose={() => setPickerOpen(false)}
        onApply={(next) => {
          onApply(next);
          setPickerOpen(false);
        }}
      />
    </>
  );
}

function TagChip({ tag }: { tag: Tag }) {
  return (
    <View
      className="px-3 py-1 rounded-full"
      style={{ backgroundColor: tag.color ?? '#52525b' }}
    >
      <Text className="text-white text-xs font-semibold">{tag.name}</Text>
    </View>
  );
}

function TagPickerModal({
  visible,
  allTags,
  initialSelected,
  onClose,
  onApply,
}: {
  visible: boolean;
  allTags: Tag[];
  initialSelected: Set<number>;
  onClose: () => void;
  onApply: (next: Set<number>) => void;
}) {
  // Drift a local set during the modal session; only commit on Apply.
  // Re-keys the inner component so reopening for a different contact
  // resets to that contact's currently-assigned tags.
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View className="flex-1 items-center justify-center bg-black/80 px-6">
        <View className="bg-zinc-900 rounded-2xl px-5 py-5 w-full max-w-sm">
          {visible ? (
            <TagPickerBody
              key={Array.from(initialSelected).sort().join(',')}
              allTags={allTags}
              initialSelected={initialSelected}
              onCancel={onClose}
              onApply={onApply}
            />
          ) : null}
        </View>
      </View>
    </Modal>
  );
}

function TagPickerBody({
  allTags,
  initialSelected,
  onCancel,
  onApply,
}: {
  allTags: Tag[];
  initialSelected: Set<number>;
  onCancel: () => void;
  onApply: (next: Set<number>) => void;
}) {
  const [selected, setSelected] = useState<Set<number>>(() => new Set(initialSelected));

  const toggle = (id: number) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  return (
    <>
      <Text className="text-white text-lg font-semibold">Tags</Text>
      <Text className="text-zinc-500 text-xs mt-1">Tap to add or remove</Text>

      <ScrollView className="mt-4 max-h-80">
        <View className="flex-row flex-wrap gap-2">
          {allTags.map((tag) => {
            const on = selected.has(tag.id);
            return (
              <TouchableOpacity
                key={tag.id}
                onPress={() => toggle(tag.id)}
                className="px-3 py-1.5 rounded-full flex-row items-center"
                style={{
                  backgroundColor: on ? (tag.color ?? '#52525b') : '#27272a',
                  borderWidth: 1,
                  borderColor: on ? (tag.color ?? '#52525b') : '#3f3f46',
                }}
              >
                <Text
                  className="text-xs font-semibold"
                  style={{ color: on ? '#ffffff' : '#a1a1aa' }}
                >
                  {tag.name}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </ScrollView>

      <View className="flex-row justify-end gap-3 mt-6">
        <TouchableOpacity onPress={onCancel} className="px-4 py-2">
          <Text className="text-zinc-400 text-sm">Cancel</Text>
        </TouchableOpacity>
        <TouchableOpacity
          onPress={() => onApply(selected)}
          className="px-4 py-2 rounded-full bg-indigo-500 active:bg-indigo-600"
        >
          <Text className="text-white text-sm font-semibold">Apply</Text>
        </TouchableOpacity>
      </View>
    </>
  );
}

// ── History section ─────────────────────────────────────────────────────────

function HistorySection({
  interactions,
  onLog,
}: {
  interactions: Interaction[];
  onLog: (type: InteractionType, note: string | null) => void;
}) {
  const [showAll, setShowAll] = useState(false);
  const [loggerOpen, setLoggerOpen] = useState(false);

  const visible = useMemo(
    () => (showAll ? interactions : interactions.slice(0, HISTORY_PREVIEW_COUNT)),
    [interactions, showAll]
  );
  const hasMore = interactions.length > HISTORY_PREVIEW_COUNT;

  return (
    <>
      <View className="mx-4 bg-zinc-900 rounded-2xl overflow-hidden p-4">
        {interactions.length === 0 ? (
          <Text className="text-zinc-500 text-sm">No interactions logged yet</Text>
        ) : (
          <View>
            {visible.map((it, i) => (
              <InteractionRow
                key={it.id}
                interaction={it}
                isLast={i === visible.length - 1}
              />
            ))}
            {hasMore && !showAll ? (
              <TouchableOpacity onPress={() => setShowAll(true)} className="pt-3">
                <Text className="text-indigo-400 text-xs font-medium">
                  View all {interactions.length}
                </Text>
              </TouchableOpacity>
            ) : null}
          </View>
        )}

        <View className="flex-row mt-3">
          <TouchableOpacity
            onPress={() => setLoggerOpen(true)}
            className="px-3 py-1.5 rounded-full bg-indigo-500 active:bg-indigo-600 flex-row items-center"
          >
            <Ionicons name="add" size={14} color="#ffffff" />
            <Text className="text-white text-xs font-semibold ml-1">
              Log interaction
            </Text>
          </TouchableOpacity>
        </View>
      </View>

      <LogInteractionModal
        visible={loggerOpen}
        onClose={() => setLoggerOpen(false)}
        onSubmit={(type, note) => {
          onLog(type, note);
          setLoggerOpen(false);
        }}
      />
    </>
  );
}

function InteractionRow({
  interaction,
  isLast,
}: {
  interaction: Interaction;
  isLast: boolean;
}) {
  const kind = INTERACTION_KINDS.find((k) => k.value === interaction.type);
  const label = kind?.label ?? interaction.type;
  const icon = kind?.icon ?? 'ellipsis-horizontal-circle';
  // formatDistanceToNowStrict: "5 min", "2 hours", "3 days" — never relative
  // tense ("ago"). Cleaner for a list.
  const when = formatDistanceToNowStrict(new Date(interaction.created_at), {
    addSuffix: true,
  });

  return (
    <View className={`flex-row items-start py-2 ${isLast ? '' : 'border-b border-zinc-800'}`}>
      <View className="w-8 items-center pt-1">
        <Ionicons name={icon} size={16} color="#818cf8" />
      </View>
      <View className="flex-1">
        <View className="flex-row items-center justify-between">
          <Text className="text-white text-sm font-medium">{label}</Text>
          <Text className="text-zinc-500 text-xs">{when}</Text>
        </View>
        {interaction.note ? (
          <Text className="text-zinc-400 text-xs mt-0.5">{interaction.note}</Text>
        ) : null}
      </View>
    </View>
  );
}

// ── Shared sub-components ───────────────────────────────────────────────────

function Header({ onBack }: { onBack: () => void }) {
  return (
    <View className="flex-row items-center px-4 pt-2 pb-1">
      <TouchableOpacity onPress={onBack} className="p-2 -ml-2">
        <Ionicons name="chevron-back" size={26} color="#ffffff" />
      </TouchableOpacity>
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

function ActionButton({
  icon,
  label,
  disabled,
  onPress,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  disabled: boolean;
  onPress: () => void;
}) {
  return (
    <TouchableOpacity
      onPress={onPress}
      disabled={disabled}
      className="items-center"
      style={{ opacity: disabled ? 0.4 : 1 }}
    >
      <View className="w-14 h-14 rounded-full bg-zinc-900 active:bg-zinc-800 items-center justify-center">
        <Ionicons name={icon} size={22} color="#818cf8" />
      </View>
      <Text className="text-zinc-300 text-xs mt-2">{label}</Text>
    </TouchableOpacity>
  );
}

// ── Special dates section ───────────────────────────────────────────────────

const MONTH_SHORT_NAMES = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];

function formatSpecialDate(sd: SpecialDate): string {
  return `${MONTH_SHORT_NAMES[sd.month - 1]} ${sd.day}${
    sd.year ? `, ${sd.year}` : ''
  }`;
}

function formatDaysUntil(daysUntil: number): string {
  if (daysUntil === 0) return 'Today';
  if (daysUntil === 1) return 'Tomorrow';
  return `in ${daysUntil} days`;
}

type EditorState =
  | { kind: 'closed' }
  | { kind: 'create' }
  | { kind: 'edit'; date: SpecialDate };

function SpecialDatesSection({
  dates,
  onAdd,
  onUpdate,
  onDelete,
}: {
  dates: SpecialDate[];
  onAdd: (draft: SpecialDateDraft) => void;
  onUpdate: (id: number, draft: SpecialDateDraft) => void;
  onDelete: (id: number) => void;
}) {
  const [editor, setEditor] = useState<EditorState>({ kind: 'closed' });

  const close = () => setEditor({ kind: 'closed' });

  return (
    <>
      <View className="mx-4 bg-zinc-900 rounded-2xl overflow-hidden">
        {dates.length === 0 ? (
          <View className="px-4 py-4">
            <Text className="text-zinc-500 text-sm">
              No special dates yet. Add a birthday or anniversary to get a
              reminder before it arrives.
            </Text>
          </View>
        ) : (
          dates.map((sd, i) => (
            <TouchableOpacity
              key={sd.id}
              onPress={() => setEditor({ kind: 'edit', date: sd })}
              className={`flex-row items-center px-4 py-3 active:bg-zinc-800 ${
                i < dates.length - 1 ? 'border-b border-zinc-800' : ''
              }`}
            >
              <View className="w-8 items-center">
                <Ionicons
                  name={
                    sd.label === 'Birthday'
                      ? 'gift-outline'
                      : sd.label === 'Anniversary'
                      ? 'heart-outline'
                      : 'star-outline'
                  }
                  size={18}
                  color="#818cf8"
                />
              </View>
              <View className="flex-1 ml-2">
                <Text className="text-white text-sm font-medium">
                  {sd.label}
                </Text>
                <Text className="text-zinc-500 text-xs mt-0.5">
                  {formatSpecialDate(sd)} ·{' '}
                  {formatDaysUntil(daysUntilNextOccurrence(sd.month, sd.day))}
                  {sd.notify === 0 ? ' · muted' : ''}
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={16} color="#52525b" />
            </TouchableOpacity>
          ))
        )}
        <View className="px-4 py-3 border-t border-zinc-800">
          <TouchableOpacity
            onPress={() => setEditor({ kind: 'create' })}
            className="flex-row items-center"
          >
            <Ionicons name="add" size={16} color="#818cf8" />
            <Text className="text-indigo-400 text-xs font-semibold ml-1">
              Add special date
            </Text>
          </TouchableOpacity>
        </View>
      </View>

      <SpecialDateEditorModal
        visible={editor.kind !== 'closed'}
        initial={editor.kind === 'edit' ? editor.date : null}
        onClose={close}
        onSubmit={(draft) => {
          if (editor.kind === 'edit') onUpdate(editor.date.id, draft);
          else if (editor.kind === 'create') onAdd(draft);
          close();
        }}
        onDelete={
          editor.kind === 'edit'
            ? () => {
                onDelete(editor.date.id);
                close();
              }
            : undefined
        }
      />
    </>
  );
}
