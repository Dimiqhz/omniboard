import { buildLoginUrl } from './login-redirect';

describe('buildLoginUrl', () => {
  it('кодирует текущий адрес в параметр redirect', () => {
    const url = buildLoginUrl(
      'https://api.omniboard.devstand24.ru',
      'https://omniboard.devstand24.ru/boards/1?tab=a&x=b#card',
    );

    expect(url).toBe(
      'https://api.omniboard.devstand24.ru/auth/login?redirect=' +
        'https%3A%2F%2Fomniboard.devstand24.ru%2Fboards%2F1%3Ftab%3Da%26x%3Db%23card',
    );
  });

  it('возвращает исходный адрес при разборе параметра', () => {
    const href = 'http://127.0.0.1:5173/?a=1&b=2';

    const parsed = new URL(buildLoginUrl('http://127.0.0.1:3000', href));

    expect(parsed.origin).toBe('http://127.0.0.1:3000');
    expect(parsed.pathname).toBe('/auth/login');
    expect(parsed.searchParams.get('redirect')).toBe(href);
  });
});
