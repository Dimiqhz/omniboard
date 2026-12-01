import { useSyncExternalStore } from 'react';

const listeners = new Set<() => void>();

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  window.addEventListener('popstate', listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('popstate', listener);
  };
}

function readSearch(): string {
  return window.location.search;
}

/** The current URL query string, e.g. `?assignee=…`; empty if there are no parameters. */
export function useBoardSearch(): string {
  return useSyncExternalStore(subscribe, readSearch);
}

/** Replaces only the query string without adding history entries. */
export function replaceBoardSearch(search: string): void {
  if (search === readSearch()) return;
  const { pathname, hash } = window.location;
  window.history.replaceState(null, '', `${pathname}${search}${hash}`);
  listeners.forEach((listener) => {
    listener();
  });
}
