import { useCallback, useLayoutEffect, useRef } from 'react';

/**
 * Returns a referentially stable function that always calls the latest `callback`, avoiding
 * needless re-renders of memoized components.
 */
export function useStableCallback<Args extends unknown[], Result>(
  callback: (...args: Args) => Result,
): (...args: Args) => Result {
  const latest = useRef(callback);
  useLayoutEffect(() => {
    latest.current = callback;
  });
  return useCallback((...args: Args) => latest.current(...args), []);
}
