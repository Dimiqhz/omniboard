import { describePermissionViolation } from './describe-permission-violation';

describe('describePermissionViolation', () => {
  it('текст как в прототипе: изменение холста требует просмотра холста', () => {
    expect(
      describePermissionViolation({ permission: 'canvas:update', requires: 'canvas:view' }),
    ).toBe('Изменение требует просмотра: включите просмотр раздела «Холст»');
  });

  it.each([
    [
      'projects:create',
      'projects:view',
      'Создание требует просмотра: включите просмотр раздела «Проекты»',
    ],
    ['ci:delete', 'ci:view', 'Удаление требует просмотра: включите просмотр раздела «CI/CD»'],
  ] as const)('%s', (permission, requires, expected) => {
    expect(describePermissionViolation({ permission, requires })).toBe(expected);
  });
});
