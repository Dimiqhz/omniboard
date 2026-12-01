import { THEME_STORAGE_KEY } from '@omniboard/tokens';
import { applyTheme, browserStorage, currentTheme, initTheme } from './theme-storage';

class DeniedStorage implements Storage {
  readonly length = 0;

  clear(): void {
    throw new DOMException('denied', 'SecurityError');
  }

  getItem(): string | null {
    throw new DOMException('denied', 'SecurityError');
  }

  key(): string | null {
    throw new DOMException('denied', 'SecurityError');
  }

  removeItem(): void {
    throw new DOMException('denied', 'SecurityError');
  }

  setItem(): void {
    throw new DOMException('denied', 'SecurityError');
  }
}

describe('тема интерфейса', () => {
  afterEach(() => {
    document.documentElement.removeAttribute('data-theme');
    window.localStorage.clear();
  });

  it('без сохранённого значения ставит тёмную тему', () => {
    expect(initTheme(document, window.localStorage)).toBe('dark');
    expect(document.documentElement.dataset['theme']).toBe('dark');
  });

  it('берёт сохранённую светлую тему', () => {
    window.localStorage.setItem(THEME_STORAGE_KEY, 'light');

    expect(initTheme(document, window.localStorage)).toBe('light');
    expect(currentTheme(document)).toBe('light');
  });

  it.each(['', 'sepia', '"light"', 'LIGHT'])('сохранённое «%s» не тема: тёмная', (stored) => {
    window.localStorage.setItem(THEME_STORAGE_KEY, stored);

    expect(initTheme(document, window.localStorage)).toBe('dark');
  });

  it('applyTheme меняет data-theme и запоминает выбор', () => {
    applyTheme(document, window.localStorage, 'light');

    expect(document.documentElement.dataset['theme']).toBe('light');
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe('light');
  });

  it('недоступное хранилище не ломает ни чтение, ни переключение', () => {
    expect(initTheme(document, new DeniedStorage())).toBe('dark');

    applyTheme(document, new DeniedStorage(), 'light');

    expect(currentTheme(document)).toBe('light');
  });

  it('без хранилища (null) тема переключается, но не запоминается', () => {
    expect(initTheme(document, null)).toBe('dark');

    applyTheme(document, null, 'light');

    expect(currentTheme(document)).toBe('light');
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBeNull();
  });

  it('currentTheme при чужом значении атрибута возвращает тёмную', () => {
    document.documentElement.dataset['theme'] = 'neon';

    expect(currentTheme(document)).toBe('dark');
  });

  it('browserStorage возвращает localStorage окна', () => {
    expect(browserStorage(document)).toBe(window.localStorage);
  });
});
