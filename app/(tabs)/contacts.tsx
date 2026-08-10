import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  TextInput,
  SectionList,
  ActivityIndicator,
  Modal,
  Linking,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as ContactRepository from '../../src/repositories/ContactRepository';
import { useContactSync } from '../../src/hooks/useContactSync';
import type { Contact, Priority } from '../../src/types';

// Tag colour for the priority dot. Kept here (not in tailwind config) so
// non-tailwind props like SectionList row decoration share the same palette.
const PRIORITY_COLOR: Record<Priority, string> = {
  A: '#ef4444', // red-500
  B: '#f97316', // orange-500
  C: '#eab308', // yellow-500
  D: '#3b82f6', // blue-500
  none: 'transparent',
};

// Group rule: first letter (uppercased) when alphabetic, '#' otherwise.
// Matches the standard iOS / Android contacts list convention.
function sectionKeyOf(name: string): string {
  const ch = name.trim().charAt(0).toUpperCase();
  return /[A-Z]/.test(ch) ? ch : '#';
}

type Section = { title: string; data: Contact[] };

function groupByLetter(rows: Contact[]): Section[] {
  const buckets = new Map<string, Contact[]>();
  for (const row of rows) {
    const key = sectionKeyOf(row.display_name);
    const list = buckets.get(key) ?? [];
    list.push(row);
    buckets.set(key, list);
  }
  // Letter sections first (A–Z), '#' last so non-letter names group at the end.
  const letterKeys = Array.from(buckets.keys())
    .filter((k) => k !== '#')
    .sort();
  const ordered = [...letterKeys, ...(buckets.has('#') ? ['#'] : [])];
  return ordered.map((title) => ({ title, data: buckets.get(title)! }));
}

export default function ContactsScreen() {
  const router = useRouter();
  const sync = useContactSync();
  const [rows, setRows] = useState<Contact[]>([]);
  const [query, setQuery] = useState('');

  const loadRows = useCallback(() => {
    const trimmed = query.trim();
    setRows(trimmed ? ContactRepository.search(trimmed) : ContactRepository.findAll());
  }, [query]);

  // Reload when the search query changes — debounced via React's batching
  // since each keystroke just triggers one synchronous SQL read.
  useEffect(() => {
    loadRows();
  }, [loadRows]);

  // Reload when returning to the tab (e.g. coming back from Contact Detail
  // after the user changed a priority). Also re-read last_sync_at since
  // useAppResumeSync may have written it while another tab was active.
  const refreshLastSyncAt = sync.refreshLastSyncAt;
  useFocusEffect(
    useCallback(() => {
      loadRows();
      refreshLastSyncAt();
    }, [loadRows, refreshLastSyncAt])
  );

  // Reload once a sync completes so newly imported rows appear.
  useEffect(() => {
    if (sync.status === 'done') {
      loadRows();
      sync.reset();
    }
  }, [sync.status, sync.reset, loadRows]);

  const sections = useMemo(() => groupByLetter(rows), [rows]);
  const showEmptyState = sync.lastSyncAt === null && sync.status === 'idle';

  return (
    <SafeAreaView className="flex-1 bg-black">
      {/* Header */}
      <View className="flex-row items-center justify-between px-6 pt-4 pb-2">
        <Text className="text-white text-2xl font-bold">Contacts</Text>
        {sync.lastSyncAt !== null ? (
          <TouchableOpacity
            onPress={sync.startFullSync}
            className="px-3 py-1.5 rounded-full bg-zinc-800 active:bg-zinc-700"
          >
            <Text className="text-white text-xs font-medium">Refresh</Text>
          </TouchableOpacity>
        ) : null}
      </View>

      {showEmptyState ? (
        <EmptyState onImport={sync.startFullSync} />
      ) : sync.status === 'permission_denied' ? (
        <PermissionDenied onRetry={sync.startFullSync} />
      ) : sync.status === 'error' ? (
        <ErrorState message={sync.errorMessage ?? 'Unknown error'} onRetry={sync.startFullSync} />
      ) : (
        <>
          {/* Search */}
          <View className="px-4 pb-3">
            <View className="flex-row items-center bg-zinc-900 rounded-xl px-3 py-2">
              <Ionicons name="search" size={16} color="#71717a" />
              <TextInput
                value={query}
                onChangeText={setQuery}
                placeholder="Search"
                placeholderTextColor="#52525b"
                className="flex-1 text-white text-sm ml-2"
                autoCorrect={false}
                autoCapitalize="none"
                clearButtonMode="while-editing"
              />
            </View>
          </View>

          {/* List */}
          <SectionList
            sections={sections}
            keyExtractor={(item) => String(item.id)}
            renderItem={({ item }) => (
              <ContactRow
                item={item}
                onPress={() =>
                  router.push({ pathname: '/contact/[id]', params: { id: String(item.id) } })
                }
              />
            )}
            renderSectionHeader={({ section }) => (
              <View className="px-6 py-1 bg-black">
                <Text className="text-zinc-500 text-xs font-bold">{section.title}</Text>
              </View>
            )}
            stickySectionHeadersEnabled
            ListEmptyComponent={
              <View className="px-6 py-10">
                <Text className="text-zinc-500 text-sm text-center">
                  {query ? 'No matches' : 'No contacts yet'}
                </Text>
              </View>
            }
            contentContainerStyle={{ paddingBottom: 32 }}
            initialNumToRender={20}
            removeClippedSubviews
          />
        </>
      )}

      {/* Sync progress modal — covers requesting_permission too so the
          UI doesn't flash between states on grant. */}
      <Modal
        visible={sync.status === 'syncing' || sync.status === 'requesting_permission'}
        transparent
        animationType="fade"
      >
        <View className="flex-1 items-center justify-center bg-black/80 px-8">
          <View className="bg-zinc-900 rounded-2xl px-6 py-6 w-full max-w-sm items-center">
            <ActivityIndicator size="large" color="#818cf8" />
            <Text className="text-white text-base font-semibold mt-4">
              {sync.status === 'requesting_permission' ? 'Requesting access…' : 'Importing contacts…'}
            </Text>
            {sync.status === 'syncing' && sync.progress.total > 0 ? (
              <Text className="text-zinc-400 text-sm mt-1">
                {sync.progress.current} of {sync.progress.total}
              </Text>
            ) : null}
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

// ── Sub-components ──────────────────────────────────────────────────────────

function ContactRow({ item, onPress }: { item: Contact; onPress: () => void }) {
  return (
    <TouchableOpacity
      onPress={onPress}
      className="flex-row items-center px-6 py-3 active:bg-zinc-900"
    >
      <View
        style={{ backgroundColor: PRIORITY_COLOR[item.priority] }}
        className="w-2 h-2 rounded-full mr-3"
      />
      <Text className="flex-1 text-white text-base">{item.display_name}</Text>
      {item.is_favourite === 1 ? (
        <Ionicons name="heart" size={14} color="#ef4444" />
      ) : null}
    </TouchableOpacity>
  );
}

function EmptyState({ onImport }: { onImport: () => void }) {
  return (
    <View className="flex-1 items-center justify-center px-8">
      <Ionicons name="people-outline" size={64} color="#3f3f46" />
      <Text className="text-white text-lg font-semibold mt-4 text-center">
        Import your contacts
      </Text>
      <Text className="text-zinc-500 text-sm mt-2 text-center">
        TheTouch CRM reads your device contacts so you can prioritise them. Nothing
        leaves your device.
      </Text>
      <TouchableOpacity
        onPress={onImport}
        className="mt-6 px-6 py-3 bg-indigo-500 active:bg-indigo-600 rounded-full"
      >
        <Text className="text-white font-semibold">Import contacts</Text>
      </TouchableOpacity>
    </View>
  );
}

function PermissionDenied({ onRetry }: { onRetry: () => void }) {
  return (
    <View className="flex-1 items-center justify-center px-8">
      <Ionicons name="lock-closed-outline" size={56} color="#3f3f46" />
      <Text className="text-white text-lg font-semibold mt-4 text-center">
        Contacts access denied
      </Text>
      <Text className="text-zinc-500 text-sm mt-2 text-center">
        Enable Contacts in Settings to import. TheTouch CRM can't function without
        access — your data never leaves the device.
      </Text>
      <TouchableOpacity
        onPress={() => Linking.openSettings()}
        className="mt-6 px-6 py-3 bg-indigo-500 active:bg-indigo-600 rounded-full"
      >
        <Text className="text-white font-semibold">Open Settings</Text>
      </TouchableOpacity>
      <TouchableOpacity onPress={onRetry} className="mt-3 px-6 py-2">
        <Text className="text-zinc-400 text-sm">Try again</Text>
      </TouchableOpacity>
    </View>
  );
}

function ErrorState({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <View className="flex-1 items-center justify-center px-8">
      <Ionicons name="alert-circle-outline" size={56} color="#ef4444" />
      <Text className="text-white text-lg font-semibold mt-4 text-center">
        Sync failed
      </Text>
      <Text className="text-zinc-500 text-sm mt-2 text-center">{message}</Text>
      <TouchableOpacity
        onPress={onRetry}
        className="mt-6 px-6 py-3 bg-indigo-500 active:bg-indigo-600 rounded-full"
      >
        <Text className="text-white font-semibold">Retry</Text>
      </TouchableOpacity>
    </View>
  );
}
