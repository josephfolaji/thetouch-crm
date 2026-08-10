/**
 * @jest-environment node
 */
// Identity-stability tests for hooks consumed inside useFocusEffect /
// useEffect dependency arrays. The "Maximum update depth exceeded" loops
// in app/(tabs)/index.tsx and app/(tabs)/history.tsx both came down to:
//   1. the hook returned a fresh object literal every render, and/or
//   2. `refresh` was an unmemoized inline function.
//
// A caller depending on either re-fires its effect every render, calls
// refresh inside it, triggers state update, re-renders, loops.
//
// These tests pin both contracts so a future regression surfaces here
// instead of in dev with a stack trace.

jest.mock('../../db/database', () => {
  const { mockDb } = require('../../db/__tests__/testDb');
  return { db: mockDb, initDatabase: () => {} };
});

import { initTestDb } from '../../db/__tests__/testDb';
import { renderHook } from './renderHookHelper';
import { useHistoryStats } from '../useHistoryStats';
import { useStreakCalculator } from '../useStreakCalculator';
import { useCallList } from '../useCallList';

beforeEach(async () => {
  await initTestDb();
});

describe('hook return identity stability', () => {
  test('useHistoryStats.refresh is the same function across re-renders', () => {
    const { result, rerender, unmount } = renderHook(() => useHistoryStats());
    const first = result.current.refresh;
    rerender();
    rerender();
    expect(result.current.refresh).toBe(first);
    unmount();
  });

  test('useHistoryStats return object is stable when inputs do not change', () => {
    const { result, rerender, unmount } = renderHook(() => useHistoryStats());
    const first = result.current;
    rerender();
    expect(result.current).toBe(first);
    unmount();
  });

  test('useStreakCalculator.refresh is the same function across re-renders', () => {
    const { result, rerender, unmount } = renderHook(() => useStreakCalculator());
    const first = result.current.refresh;
    rerender();
    rerender();
    expect(result.current.refresh).toBe(first);
    unmount();
  });

  test('useStreakCalculator return object is stable when inputs do not change', () => {
    const { result, rerender, unmount } = renderHook(() => useStreakCalculator());
    const first = result.current;
    rerender();
    expect(result.current).toBe(first);
    unmount();
  });

  test('useCallList.refresh is the same function across re-renders', () => {
    const { result, rerender, unmount } = renderHook(() =>
      useCallList({ kind: 'common' })
    );
    const first = result.current.refresh;
    rerender();
    rerender();
    expect(result.current.refresh).toBe(first);
    unmount();
  });

  test('useCallList return object is stable when inputs do not change', () => {
    const { result, rerender, unmount } = renderHook(() =>
      useCallList({ kind: 'common' })
    );
    const first = result.current;
    rerender();
    expect(result.current).toBe(first);
    unmount();
  });
});
