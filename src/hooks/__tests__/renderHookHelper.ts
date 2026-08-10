// Minimal renderHook utility that runs in node (no jsdom, no RN env).
// Built directly on react-test-renderer so the only dependency is React
// itself — `@testing-library/react-native` would force the RN test env,
// which clashes with our DB tests' node env and breaks the harness.
//
// Use this to assert hook contracts that are too easy to get wrong by
// hand:
//   - the `refresh` function identity stays stable across re-renders
//     (caller's useFocusEffect dep array won't loop)
//   - the return object's identity is stable when inputs haven't changed
//     (callers can safely pass the whole object as a dep)

import { createElement, type FC } from 'react';
import TestRenderer, { act } from 'react-test-renderer';

export type HookHandle<T> = {
  result: { current: T };
  rerender: () => void;
  unmount: () => void;
};

export function renderHook<T>(callback: () => T): HookHandle<T> {
  const result = { current: undefined as unknown as T };
  const Probe: FC = () => {
    result.current = callback();
    return null;
  };
  let renderer!: TestRenderer.ReactTestRenderer;
  act(() => {
    renderer = TestRenderer.create(createElement(Probe));
  });
  return {
    result,
    rerender: () => {
      act(() => {
        renderer.update(createElement(Probe));
      });
    },
    unmount: () => {
      act(() => {
        renderer.unmount();
      });
    },
  };
}
