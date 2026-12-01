import { initTheme, currentTheme, setTheme } from './theme';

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

describe('theme', () => {
  beforeEach(() => {
    window.localStorage.clear();
    delete document.documentElement.dataset.theme;
  });

  it('по умолчанию включает тёмную тему', () => {
    expect(initTheme(document, window.localStorage)).toBe('dark');
    expect(document.documentElement.dataset.theme).toBe('dark');
  });

  it('берёт сохранённую тему по ключу ob-theme', () => {
    window.localStorage.setItem('ob-theme', 'light');

    expect(initTheme(document, window.localStorage)).toBe('light');
    expect(document.documentElement.dataset.theme).toBe('light');
  });

  it('игнорирует незнакомое сохранённое значение', () => {
    window.localStorage.setItem('ob-theme', 'sepia');

    expect(initTheme(document, window.localStorage)).toBe('dark');
  });

  it('setTheme меняет атрибут и запоминает выбор', () => {
    setTheme(document, window.localStorage, 'light');

    expect(currentTheme(document)).toBe('light');
    expect(window.localStorage.getItem('ob-theme')).toBe('light');
  });

  it('при недоступном хранилище работает без запоминания', () => {
    const storage = new DeniedStorage();

    expect(initTheme(document, storage)).toBe('dark');
    expect(() => {
      setTheme(document, storage, 'light');
    }).not.toThrow();
    expect(currentTheme(document)).toBe('light');
  });
});
