export interface AdminSection {
  /** URL segment, e.g. `/users`. */
  readonly path: string;
  readonly label: string;
  /** Describes what will appear in the section; shown in the empty state. */
  readonly emptyText: string;
}

/** The admin screens A1–A5; the single source for routes and the side menu. */
export const ADMIN_SECTIONS: readonly AdminSection[] = [
  {
    path: 'users',
    label: 'Пользователи',
    emptyText: 'Здесь появится список участников организации: роли, статусы и приглашения.',
  },
  {
    path: 'roles',
    label: 'Роли',
    emptyText: 'Здесь появятся роли организации и права, которые они дают.',
  },
  {
    path: 'projects',
    label: 'Проекты',
    emptyText: 'Здесь появятся проекты организации и форма создания нового проекта.',
  },
  {
    path: 'billing',
    label: 'Биллинг',
    emptyText: 'Здесь появятся тариф, счета и история платежей. Раздел работает в демо-режиме.',
  },
  {
    path: 'analytics',
    label: 'Аналитика',
    emptyText:
      'Здесь появятся показатели команды: скорость задач, загрузка и динамика по проектам.',
  },
  {
    path: 'cicd',
    label: 'CI/CD',
    emptyText: 'Здесь появятся сборки и релизы, связанные с карточками проекта.',
  },
];

export const DEFAULT_SECTION_PATH = 'users';
