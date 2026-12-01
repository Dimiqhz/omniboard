import { DEFAULT_THEME, THEME_STORAGE_KEY, parseTheme, type Theme } from '@omniboard/tokens';

/** The window's `localStorage`, or null if accessing it throws (cookies blocked). */
export function browserStorage(doc: Document): Storage | null {
  try {
    return doc.defaultView?.localStorage ?? null;
  } catch {
    return null;
  }
}

function readStoredTheme(storage: Storage | null): Theme | null {
  try {
    return parseTheme(storage?.getItem(THEME_STORAGE_KEY));
  } catch {
    return null;
  }
}

/** Sets `data-theme` on `<html>` before first paint: the saved theme, or dark by default. */
export function initTheme(doc: Document, storage: Storage | null): Theme {
  const theme = readStoredTheme(storage) ?? DEFAULT_THEME;
  doc.documentElement.dataset['theme'] = theme;
  return theme;
}

export function currentTheme(doc: Document): Theme {
  return parseTheme(doc.documentElement.dataset['theme']) ?? DEFAULT_THEME;
}

export function applyTheme(doc: Document, storage: Storage | null, theme: Theme): void {
  doc.documentElement.dataset['theme'] = theme;
  try {
    storage?.setItem(THEME_STORAGE_KEY, theme);
  } catch {}
}
