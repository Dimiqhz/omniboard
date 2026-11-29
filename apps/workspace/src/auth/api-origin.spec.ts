import { InvalidApiOriginError, parseApiOrigin } from './api-origin';

describe('parseApiOrigin', () => {
  it.each(['http://127.0.0.1:3000', 'https://api.omniboard.devstand24.ru'])(
    'принимает чистый origin %s',
    (origin) => {
      expect(parseApiOrigin(origin)).toBe(origin);
    },
  );

  it.each([
    ['не задан', undefined],
    ['пустая строка', ''],
    ['не URL', 'api.omniboard.devstand24.ru'],
    ['слэш в конце', 'https://api.omniboard.devstand24.ru/'],
    ['путь', 'https://api.omniboard.devstand24.ru/v1'],
    ['query', 'https://api.omniboard.devstand24.ru?a=1'],
    ['userinfo', 'https://user:pass@api.omniboard.devstand24.ru'],
    ['схема javascript', 'javascript:alert(1)'],
    ['схема ftp', 'ftp://api.omniboard.devstand24.ru'],
  ])('отвергает: %s', (_name, raw) => {
    expect(() => parseApiOrigin(raw)).toThrow(InvalidApiOriginError);
  });
});
