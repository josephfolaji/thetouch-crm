// Global tag list + CRUD. Used by app/tags.tsx (Tag management screen).
// Per-contact assignment lives in useContactTags — keep them split so the
// detail screen doesn't pull the whole tag list into its render path.

import { useCallback, useMemo, useState } from 'react';
import * as TagRepository from '../repositories/TagRepository';
import type { Tag } from '../types';

// Surfaces a tag-name uniqueness violation in a typed way so the UI can
// render a useful inline error rather than the raw SQLite UNIQUE message.
export class TagNameConflictError extends Error {
  constructor(public readonly name: string) {
    super(`Tag "${name}" already exists`);
    this.name = 'TagNameConflictError';
  }
}

function nameMatches(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.trim().toLowerCase();
}

// SQLite surfaces UNIQUE collisions with a string error message. We
// catch the in-memory check first, but if a concurrent render produced
// a stale `tags` snapshot, the DB write is the source of truth — wrap
// the raw error so the UI can render `TagNameConflictError` uniformly.
function isUniqueViolation(e: unknown): boolean {
  if (e instanceof Error) {
    return /UNIQUE constraint failed: tags\.name/i.test(e.message);
  }
  return false;
}

export function useTags() {
  const [tags, setTags] = useState<Tag[]>(() => TagRepository.findAll());

  const refresh = useCallback(() => {
    setTags(TagRepository.findAll());
  }, []);

  const createTag = useCallback(
    (name: string, color: string | null): number => {
      const trimmed = name.trim();
      if (!trimmed) throw new Error('Tag name required');
      if (tags.some((t) => nameMatches(t.name, trimmed))) {
        throw new TagNameConflictError(trimmed);
      }
      try {
        const id = TagRepository.create(trimmed, color);
        setTags(TagRepository.findAll());
        return id;
      } catch (e) {
        if (isUniqueViolation(e)) throw new TagNameConflictError(trimmed);
        throw e;
      }
    },
    [tags]
  );

  const updateTag = useCallback(
    (id: number, name: string, color: string | null): void => {
      const trimmed = name.trim();
      if (!trimmed) throw new Error('Tag name required');
      if (tags.some((t) => t.id !== id && nameMatches(t.name, trimmed))) {
        throw new TagNameConflictError(trimmed);
      }
      try {
        TagRepository.update(id, trimmed, color);
        setTags(TagRepository.findAll());
      } catch (e) {
        if (isUniqueViolation(e)) throw new TagNameConflictError(trimmed);
        throw e;
      }
    },
    [tags]
  );

  const removeTag = useCallback((id: number): void => {
    // FK CASCADE on contact_tags removes assignments automatically.
    TagRepository.remove(id);
    setTags(TagRepository.findAll());
  }, []);

  return useMemo(
    () => ({ tags, createTag, updateTag, removeTag, refresh }),
    [tags, createTag, updateTag, removeTag, refresh]
  );
}
