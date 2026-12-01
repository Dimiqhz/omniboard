import { DEFAULT_THEME, THEME_STORAGE_KEY, parseTheme, type Theme } from '@omniboard/tokens';

function readStoredTheme(storage: Storage): Theme | null {
  try {
    return parseTheme(storage.getItem(THEME_STORAGE_KEY));
  } catch {
    return null;
  }
}

/** Sets `data-theme` on `<html>` before first paint, using the saved theme or dark. */
export function initTheme(doc: Document, storage: Storage): Theme {
  const theme = readStoredTheme(storage) ?? DEFAULT_THEME;
  doc.documentElement.dataset.theme = theme;
  return theme;
}

export function currentTheme(doc: Document): Theme {
  return parseTheme(doc.documentElement.dataset.theme) ?? DEFAULT_THEME;
}

export function setTheme(doc: Document, storage: Storage, theme: Theme): void {
  doc.documentElement.dataset.theme = theme;
  try {
    storage.setItem(THEME_STORAGE_KEY, theme);
  } catch {}
}
