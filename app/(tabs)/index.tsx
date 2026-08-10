import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  FlatList,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { formatDistanceToNowStrict } from 'date-fns';
import { useCallList } from '../../src/hooks/useCallList';
import { useTags } from '../../src/hooks/useTags';
import * as InteractionService from '../../src/services/InteractionService';
import { LogInteractionModal } from '../../src/components/LogInteractionModal';
import type { CallListEntry, CallListFilter } from '../../src/services/CallListService';
import type { InteractionType, Priority } from '../../src/types';

const PRIORITY_COLOR: Record<Priority, string> = {
  A: '#ef4444',
  B: '#f97316',
  C: '#eab308',
  D: '#3b82f6',
  none: 'transparent',
};

type Mode = 'common' | 'tag';

export default function TodayScreen() {
  const router = useRouter();
  const [mode, setMode] = useState<Mode>('common');
  const { tags } = useTags();
  const [activeTagId, setActiveTagId] = useState<number | null>(null);

  // First time the user lands on the Tags mode, default to the first tag
  // (if any) so they see a list immediately instead of an empty picker.
  if (mode === 'tag' && activeTagId === null && tags.length > 0) {
    setActiveTagId(tags[0].id);
  }

  // Reset the active tag if it gets deleted from the Tags screen — the
  // id would otherwise point to nothing and the call list would render
  // empty for no obvious reason.
  useEffect(() => {
    if (activeTagId === null) return;
    if (!tags.some((t) => t.id === activeTagId)) {
      setActiveTagId(tags[0]?.id ?? null);
    }
  }, [tags, activeTagId]);

  const filter: CallListFilter =
    mode === 'tag' && activeTagId !== null
      ? { kind: 'tag', tagId: activeTagId }
      : { kind: 'common' };

  const callList = useCallList(filter);
  const { refresh } = callList;

  // Refresh when returning to Today (e.g. after editing priority on a
  // contact's detail screen). Depend on `refresh` (stable via useCallback
  // in the hook), not `callList` — the wrapper object is a new literal
  // every render and would loop the focus effect.
  useFocusEffect(
    useCallback(() => {
      refresh();
    }, [refresh])
  );

  // Mark-as-done flow.
  const [logTarget, setLogTarget] = useState<CallListEntry | null>(null);

  const handleLog = (type: InteractionType, note: string | null) => {
    if (logTarget) {
      InteractionService.logInteraction({
        contactId: logTarget.contact.id,
        type,
        note,
      });
    }
    setLogTarget(null);
    callList.refresh();
  };

  const showTagBar = mode === 'tag';

  return (
    <SafeAreaView className="flex-1 bg-black">
      {/* Header */}
      <View className="flex-row items-center justify-between px-6 pt-4 pb-3">
        <Text className="text-white text-2xl font-bold">Today</Text>
        <TouchableOpacity
          onPress={callList.refresh}
          className="px-3 py-1.5 rounded-full bg-zinc-800 active:bg-zinc-700"
        >
          <Text className="text-white text-xs font-medium">Refresh</Text>
        </TouchableOpacity>
      </View>

      {/* Mode tabs */}
      <View className="flex-row mx-4 mb-2 bg-zinc-900 rounded-xl p-1">
        <ModeTab label="Common" active={mode === 'common'} onPress={() => setMode('common')} />
        <ModeTab label="Tags" active={mode === 'tag'} onPress={() => setMode('tag')} />
      </View>

      {/* Tag picker (only in Tags mode) */}
      {showTagBar ? (
        tags.length === 0 ? (
          <View className="mx-4 mt-2 mb-3 bg-zinc-900 rounded-xl px-4 py-3">
            <Text className="text-zinc-400 text-xs">
              No tags yet — create one in Settings → Manage tags.
            </Text>
          </View>
        ) : (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ paddingHorizontal: 16 }}
            className="mb-2"
          >
            <View className="flex-row gap-2 py-1">
              {tags.map((tag) => {
                const on = tag.id === activeTagId;
                return (
                  <TouchableOpacity
                    key={tag.id}
                    onPress={() => setActiveTagId(tag.id)}
                    className="px-3 py-1.5 rounded-full"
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
        )
      ) : null}

      {/* List */}
      {callList.entries.length === 0 ? (
        <EmptyState mode={mode} hasTags={tags.length > 0} />
      ) : (
        <FlatList
          data={callList.entries}
          keyExtractor={(e) => String(e.contact.id)}
          renderItem={({ item }) => (
            <CallListRow
              entry={item}
              onPress={() =>
                router.push({
                  pathname: '/contact/[id]',
                  params: { id: String(item.contact.id) },
                })
              }
              onMarkDone={() => setLogTarget(item)}
            />
          )}
          contentContainerStyle={{ paddingBottom: 32 }}
          initialNumToRender={20}
          removeClippedSubviews
        />
      )}

      <LogInteractionModal
        visible={logTarget !== null}
        onClose={() => setLogTarget(null)}
        onSubmit={handleLog}
        title={logTarget ? `Log: ${logTarget.contact.display_name}` : 'Log interaction'}
      />
    </SafeAreaView>
  );
}

// ── Sub-components ──────────────────────────────────────────────────────────

function ModeTab({
  label,
  active,
  onPress,
}: {
  label: string;
  active: boolean;
  onPress: () => void;
}) {
  return (
    <TouchableOpacity
      onPress={onPress}
      className="flex-1 items-center py-2 rounded-lg"
      style={{ backgroundColor: active ? '#3f3f46' : 'transparent' }}
    >
      <Text
        className="text-sm font-semibold"
        style={{ color: active ? '#ffffff' : '#71717a' }}
      >
        {label}
      </Text>
    </TouchableOpacity>
  );
}

function CallListRow({
  entry,
  onPress,
  onMarkDone,
}: {
  entry: CallListEntry;
  onPress: () => void;
  onMarkDone: () => void;
}) {
  const c = entry.contact;
  const subtitle = useMemo(() => {
    if (entry.daysSinceContact === null) return 'Never contacted';
    if (entry.daysSinceContact === 0) return 'Last: today';
    const ago = formatDistanceToNowStrict(
      new Date(c.last_contacted_at ?? Date.now()),
      { addSuffix: true }
    );
    return `Last: ${ago}`;
  }, [entry.daysSinceContact, c.last_contacted_at]);

  return (
    <TouchableOpacity
      onPress={onPress}
      className="flex-row items-center px-6 py-3 active:bg-zinc-900"
    >
      <View
        style={{ backgroundColor: PRIORITY_COLOR[c.priority] }}
        className="w-2 h-2 rounded-full mr-3"
      />
      <View className="flex-1">
        <View className="flex-row items-center">
          <Text className="text-white text-base font-medium">{c.display_name}</Text>
          {c.is_favourite === 1 ? (
            <Ionicons name="heart" size={12} color="#ef4444" style={{ marginLeft: 6 }} />
          ) : null}
        </View>
        <Text className="text-zinc-500 text-xs mt-0.5">
          {subtitle} · Priority {c.priority}
        </Text>
      </View>
      <TouchableOpacity
        onPress={onMarkDone}
        hitSlop={8}
        className="w-9 h-9 rounded-full bg-zinc-800 active:bg-indigo-500 items-center justify-center ml-2"
      >
        <Ionicons name="checkmark" size={18} color="#ffffff" />
      </TouchableOpacity>
    </TouchableOpacity>
  );
}

function EmptyState({ mode, hasTags }: { mode: Mode; hasTags: boolean }) {
  if (mode === 'tag' && !hasTags) {
    // The tag-empty case is already shown in the tag picker bar above;
    // bail out so we don't double up.
    return null;
  }
  return (
    <View className="flex-1 items-center justify-center px-8">
      <Ionicons name="checkmark-circle-outline" size={64} color="#3f3f46" />
      <Text className="text-white text-lg font-semibold mt-4 text-center">
        All caught up
      </Text>
      <Text className="text-zinc-500 text-sm mt-2 text-center">
        No one is due for a call right now. Set priorities on your
        contacts to start populating Today.
      </Text>
    </View>
  );
}
