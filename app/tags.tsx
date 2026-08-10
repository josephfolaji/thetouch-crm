import { useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  TextInput,
  Modal,
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useTags, TagNameConflictError } from '../src/hooks/useTags';
import { TAG_PALETTE, defaultTagColor } from '../src/lib/tag-palette';
import type { Tag } from '../src/types';

type EditorState =
  | { mode: 'closed' }
  | { mode: 'create' }
  | { mode: 'edit'; tag: Tag };

export default function TagsScreen() {
  const router = useRouter();
  const { tags, createTag, updateTag, removeTag } = useTags();
  const [editor, setEditor] = useState<EditorState>({ mode: 'closed' });

  const handleDelete = (tag: Tag) => {
    Alert.alert(
      `Delete "${tag.name}"?`,
      'This removes the tag from every contact it was assigned to. Their other data is unaffected.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => removeTag(tag.id),
        },
      ]
    );
  };

  return (
    <SafeAreaView className="flex-1 bg-black">
      {/* Header */}
      <View className="flex-row items-center px-4 pt-2 pb-3">
        <TouchableOpacity onPress={() => router.back()} className="p-2 -ml-2">
          <Ionicons name="chevron-back" size={26} color="#ffffff" />
        </TouchableOpacity>
        <Text className="text-white text-2xl font-bold ml-2">Tags</Text>
        <View className="flex-1" />
        <TouchableOpacity
          onPress={() => setEditor({ mode: 'create' })}
          className="px-3 py-1.5 rounded-full bg-indigo-500 active:bg-indigo-600"
        >
          <Text className="text-white text-xs font-semibold">+ New</Text>
        </TouchableOpacity>
      </View>

      {tags.length === 0 ? (
        <View className="flex-1 items-center justify-center px-8">
          <Ionicons name="pricetags-outline" size={56} color="#3f3f46" />
          <Text className="text-white text-base font-semibold mt-4 text-center">
            No tags yet
          </Text>
          <Text className="text-zinc-500 text-sm mt-2 text-center">
            Tags help you group people — Family, Work, Climbing partners,
            anyone you want to call together.
          </Text>
          <TouchableOpacity
            onPress={() => setEditor({ mode: 'create' })}
            className="mt-6 px-6 py-3 bg-indigo-500 active:bg-indigo-600 rounded-full"
          >
            <Text className="text-white font-semibold">Create your first tag</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <ScrollView contentContainerStyle={{ paddingBottom: 32 }}>
          <View className="mx-4 bg-zinc-900 rounded-2xl overflow-hidden">
            {tags.map((tag, i) => (
              <TouchableOpacity
                key={tag.id}
                onPress={() => setEditor({ mode: 'edit', tag })}
                className={`flex-row items-center px-4 py-4 active:bg-zinc-800 ${
                  i < tags.length - 1 ? 'border-b border-zinc-800' : ''
                }`}
              >
                <View
                  style={{ backgroundColor: tag.color ?? '#52525b' }}
                  className="w-3 h-3 rounded-full mr-3"
                />
                <Text className="flex-1 text-white text-base">{tag.name}</Text>
                <TouchableOpacity
                  onPress={() => handleDelete(tag)}
                  hitSlop={10}
                  className="p-1"
                >
                  <Ionicons name="trash-outline" size={18} color="#71717a" />
                </TouchableOpacity>
              </TouchableOpacity>
            ))}
          </View>
        </ScrollView>
      )}

      <TagEditorModal
        state={editor}
        onClose={() => setEditor({ mode: 'closed' })}
        onSubmit={(name, color) => {
          try {
            if (editor.mode === 'create') createTag(name, color);
            else if (editor.mode === 'edit') updateTag(editor.tag.id, name, color);
            setEditor({ mode: 'closed' });
          } catch (e) {
            const msg =
              e instanceof TagNameConflictError
                ? e.message
                : e instanceof Error
                ? e.message
                : 'Could not save tag';
            Alert.alert('Cannot save', msg);
          }
        }}
      />
    </SafeAreaView>
  );
}

// ── Editor modal ────────────────────────────────────────────────────────────

function TagEditorModal({
  state,
  onClose,
  onSubmit,
}: {
  state: EditorState;
  onClose: () => void;
  onSubmit: (name: string, color: string) => void;
}) {
  const open = state.mode !== 'closed';
  const initialName = state.mode === 'edit' ? state.tag.name : '';
  const initialColor =
    state.mode === 'edit' && state.tag.color ? state.tag.color : defaultTagColor();

  // Local form state, reset whenever the modal reopens for a different tag.
  // Using state.mode/tag.id as key on the inner content forces a remount
  // when switching between create / edit / different tag.
  return (
    <Modal visible={open} transparent animationType="fade" onRequestClose={onClose}>
      <View className="flex-1 items-center justify-center bg-black/80 px-6">
        <View className="bg-zinc-900 rounded-2xl px-5 py-5 w-full max-w-sm">
          {open ? (
            <EditorBody
              key={state.mode === 'edit' ? `edit-${state.tag.id}` : 'create'}
              isEdit={state.mode === 'edit'}
              initialName={initialName}
              initialColor={initialColor}
              onCancel={onClose}
              onSubmit={onSubmit}
            />
          ) : null}
        </View>
      </View>
    </Modal>
  );
}

function EditorBody({
  isEdit,
  initialName,
  initialColor,
  onCancel,
  onSubmit,
}: {
  isEdit: boolean;
  initialName: string;
  initialColor: string;
  onCancel: () => void;
  onSubmit: (name: string, color: string) => void;
}) {
  const [name, setName] = useState(initialName);
  const [color, setColor] = useState(initialColor);

  const canSave = name.trim().length > 0;

  return (
    <>
      <Text className="text-white text-lg font-semibold">
        {isEdit ? 'Edit tag' : 'New tag'}
      </Text>

      <Text className="text-zinc-400 text-xs uppercase tracking-widest mt-4 mb-2">
        Name
      </Text>
      <TextInput
        value={name}
        onChangeText={setName}
        placeholder="Family, Work, Gym…"
        placeholderTextColor="#52525b"
        autoFocus
        className="bg-zinc-800 text-white rounded-xl px-3 py-3 text-base"
      />

      <Text className="text-zinc-400 text-xs uppercase tracking-widest mt-4 mb-2">
        Colour
      </Text>
      <View className="flex-row flex-wrap gap-3">
        {TAG_PALETTE.map((swatch) => {
          const selected = swatch === color;
          return (
            <TouchableOpacity
              key={swatch}
              onPress={() => setColor(swatch)}
              className="w-9 h-9 rounded-full items-center justify-center"
              style={{
                backgroundColor: swatch,
                borderWidth: selected ? 3 : 0,
                borderColor: '#ffffff',
              }}
              accessibilityLabel={`Color ${swatch}`}
            />
          );
        })}
      </View>

      <View className="flex-row justify-end gap-3 mt-6">
        <TouchableOpacity onPress={onCancel} className="px-4 py-2">
          <Text className="text-zinc-400 text-sm">Cancel</Text>
        </TouchableOpacity>
        <TouchableOpacity
          onPress={() => canSave && onSubmit(name, color)}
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
