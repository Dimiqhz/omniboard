import { buildLoginUrl } from './login-redirect';

describe('buildLoginUrl', () => {
  it('кодирует текущий адрес в параметр redirect', () => {
    const url = buildLoginUrl(
      'https://api.omniboard.devstand24.ru',
      'https://admin.omniboard.devstand24.ru/users?role=owner&page=2#top',
    );

    expect(url).toBe(
      'https://api.omniboard.devstand24.ru/auth/login?redirect=' +
        'https%3A%2F%2Fadmin.omniboard.devstand24.ru%2Fusers%3Frole%3Downer%26page%3D2%23top',
    );
  });

  it('возвращает исходный адрес при разборе параметра', () => {
    const href = 'http://127.0.0.1:4200/?a=1&b=2';

    const parsed = new URL(buildLoginUrl('http://127.0.0.1:3000', href));

    expect(parsed.pathname).toBe('/auth/login');
    expect(parsed.searchParams.get('redirect')).toBe(href);
  });
});
