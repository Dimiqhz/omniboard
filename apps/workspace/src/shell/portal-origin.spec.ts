import { parseAdminOrigin } from './portal-origin';

describe('parseAdminOrigin', () => {
  it('принимает чистый origin', () => {
    expect(parseAdminOrigin('https://admin.omniboard.devstand24.ru')).toBe(
      'https://admin.omniboard.devstand24.ru',
    );
  });

  it.each([
    undefined,
    '',
    'admin.omniboard.devstand24.ru',
    'javascript:alert(1)',
    'https://admin.omniboard.devstand24.ru/path',
    'https://admin.omniboard.devstand24.ru/',
    'https://user:pass@admin.omniboard.devstand24.ru',
    'ftp://admin.omniboard.devstand24.ru',
  ])('для %j возвращает null: переход по непроверенному адресу не предлагается', (raw) => {
    expect(parseAdminOrigin(raw)).toBeNull();
  });
});
