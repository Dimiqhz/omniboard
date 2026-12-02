import type { PermissionAction, PermissionSection } from '@omniboard/contracts';

export const PERMISSION_SECTION_LABELS: Readonly<Record<PermissionSection, string>> = {
  projects: 'Проекты',
  board: 'Доска',
  canvas: 'Холст',
  chat: 'Чат',
  users: 'Пользователи',
  billing: 'Биллинг',
  ci: 'CI/CD',
};

export const PERMISSION_ACTION_LABELS: Readonly<Record<PermissionAction, string>> = {
  view: 'Просмотр',
  create: 'Создание',
  update: 'Изменение',
  delete: 'Удаление',
};
