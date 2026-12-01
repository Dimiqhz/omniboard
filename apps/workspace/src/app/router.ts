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

function readPathname(): string {
  return window.location.pathname;
}

export function navigate(path: string, options: { readonly replace?: boolean } = {}): void {
  if (path === readPathname()) return;
  if (options.replace === true) window.history.replaceState(null, '', path);
  else window.history.pushState(null, '', path);
  listeners.forEach((listener) => {
    listener();
  });
}

export function usePathname(): string {
  return useSyncExternalStore(subscribe, readPathname);
}
