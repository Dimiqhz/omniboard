export const THEMES = ['dark', 'light'] as const;
export type Theme = (typeof THEMES)[number];

/** The default theme is dark. */
export const DEFAULT_THEME: Theme = 'dark';

/** `localStorage` key shared by both clients and the API sign-in pages. */
export const THEME_STORAGE_KEY = 'ob-theme';

/** Converts a stored value to a theme; returns null for anything unknown. */
export function parseTheme(value: unknown): Theme | null {
  return THEMES.find((theme) => theme === value) ?? null;
}
