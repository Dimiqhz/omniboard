import type { MembershipRole, Permission } from '@omniboard/contracts';

/**
 * Demo team members: display name, local part of a reserved `.test` address and role; every system
 * role is covered.
 */
export const DEMO_PEOPLE = [
  { displayName: 'Анна Смирнова', emailLocal: 'anna.smirnova', role: 'owner' },
  { displayName: 'Павел Орлов', emailLocal: 'pavel.orlov', role: 'admin' },
  { displayName: 'Мария Козлова', emailLocal: 'maria.kozlova', role: 'member' },
  { displayName: 'Дмитрий Волков', emailLocal: 'dmitry.volkov', role: 'member' },
  { displayName: 'Елена Фёдорова', emailLocal: 'elena.fedorova', role: 'member' },
  { displayName: 'Игорь Никитин', emailLocal: 'igor.nikitin', role: 'member' },
  { displayName: 'Ольга Соколова', emailLocal: 'olga.sokolova', role: 'viewer' },
  { displayName: 'Андрей Морозов', emailLocal: 'andrey.morozov', role: 'viewer' },
] as const satisfies readonly {
  readonly displayName: string;
  readonly emailLocal: string;
  readonly role: MembershipRole;
}[];

export type DemoEmailLocal = (typeof DEMO_PEOPLE)[number]['emailLocal'];

export const DEMO_EMAIL_DOMAIN = 'demo.omniboard.test';

/** Demo email address of a person. */
export function demoEmailOf(person: { readonly emailLocal: DemoEmailLocal }): string {
  return `${person.emailLocal}@${DEMO_EMAIL_DOMAIN}`;
}

export const DEMO_TASK_VERBS: readonly string[] = [
  'Исправить',
  'Добавить',
  'Доработать',
  'Проверить',
  'Описать',
  'Покрыть тестами',
  'Оптимизировать',
  'Вынести в настройки',
];

/**
 * Task objects in the Russian accusative case, so each reads naturally after any of the demo verbs.
 */
export const DEMO_TASK_OBJECTS: readonly string[] = [
  'валидацию формы входа',
  'экспорт отчёта в CSV',
  'кэш списка досок',
  'пагинацию списка участников',
  'проверку прав при смене роли',
  'сообщение об ошибке при превышении лимита тарифа',
  'сортировку счетов по дате',
  'обновление курсоров на холсте',
  'перенос карточки между колонками',
  'отписку от комнаты при выходе',
  'загрузку истории чата',
  'повторную отправку сообщения после обрыва связи',
  'ограничение на размер описания карточки',
  'индекс по дате события карточки',
  'ротацию refresh-токена',
  'запрос списка пайплайнов',
  'статус сборки на странице проекта',
  'фильтр по роли в списке участников',
  'расчёт стоимости при смене тарифа',
  'шаблон письма-приглашения',
  'подсказку в редакторе ролей',
  'проверку уникальности названия роли',
  'график накопительного потока',
  'выбор периода в аналитике',
  'лимит карточек в колонке «В работе»',
  'режим тёмной темы на экране входа',
  'миграцию номеров карточек',
  'обработку отмены запроса при смене фильтра',
  'логирование неудачных попыток входа',
  'подсветку просроченных карточек',
];

export const DEMO_TASK_DESCRIPTIONS: readonly string[] = [
  'Нужно сверить поведение с макетом и описать крайние случаи.',
  'Воспроизводится у части пользователей, шаги в комментарии.',
  'Договорились сделать в этом спринте, оценка — до трёх дней.',
  'Сначала проверить на тестовых данных, потом на копии продакшена.',
];

export const DEMO_COLUMN_NAMES = {
  backlog: 'Бэклог',
  doing: 'В работе',
  review: 'Проверка',
  done: 'Готово',
} as const;

/** The only organization the seed command rewrites. */
export const DEMO_ORGANIZATION_PROFILE = {
  slug: 'demo-omniboard',
  name: 'Демо: Северный ветер',
  plan: 'team',
  seatCount: 10,
} as const;

/** Custom role on top of viewer that can also read billing, users and pipelines. */
export const DEMO_CUSTOM_ROLE: {
  readonly name: string;
  readonly holderEmailLocal: DemoEmailLocal;
  readonly permissions: readonly Permission[];
} = {
  name: 'Аналитик',
  holderEmailLocal: 'andrey.morozov',
  permissions: [
    'projects:view',
    'board:view',
    'canvas:view',
    'chat:view',
    'users:view',
    'billing:view',
    'ci:view',
  ],
};

export interface DemoCanvasBlueprint {
  readonly name: string;
  readonly versionLabel: string;
  readonly nodes: readonly {
    readonly kind: 'service' | 'database' | 'queue' | 'external';
    readonly label: string;
    readonly technology: string;
    readonly description: string;
    readonly column: number;
    readonly row: number;
  }[];
  readonly edges: readonly {
    readonly fromNodeIndex: number;
    readonly toNodeIndex: number;
    readonly label: string;
  }[];
}

export interface DemoProjectBlueprint {
  readonly key: string;
  readonly name: string;
  readonly boardName: string;
  readonly historySeed: number;
  readonly channelName: string;
  readonly ci: { readonly provider: 'github' | 'gitlab'; readonly repository: string };
  readonly messagesOldestFirst: readonly {
    readonly authorEmailLocal: DemoEmailLocal;
    readonly body: string;
  }[];
  readonly canvas: DemoCanvasBlueprint | null;
}

export const DEMO_PROJECTS: readonly DemoProjectBlueprint[] = [
  {
    key: 'PLT',
    name: 'Платформа',
    boardName: 'Разработка платформы',
    historySeed: 20_261_301,
    channelName: 'платформа',
    ci: { provider: 'github', repository: 'severny-veter/platform' },
    messagesOldestFirst: [
      {
        authorEmailLocal: 'anna.smirnova',
        body: 'Коллеги, на этой неделе закрываем лимиты по тарифам и ротацию токенов.',
      },
      {
        authorEmailLocal: 'maria.kozlova',
        body: 'Лимиты по доскам готовы, остался вывод ошибки в интерфейсе. Нужен ревью.',
      },
      {
        authorEmailLocal: 'pavel.orlov',
        body: 'Посмотрю после обеда. Ротацию refresh-токена прогнали на стенде?',
      },
      {
        authorEmailLocal: 'dmitry.volkov',
        body: 'Прогнали, повторное использование токена закрывает сессию, как и договаривались.',
      },
      {
        authorEmailLocal: 'elena.fedorova',
        body: 'В колонке «Проверка» уже пять карточек, давайте сначала разберём её.',
      },
      { authorEmailLocal: 'maria.kozlova', body: 'Беру две из неё, остальные на Павле и Игоре.' },
      { authorEmailLocal: 'igor.nikitin', body: 'Взял одну, вторую посмотрю завтра утром.' },
      {
        authorEmailLocal: 'anna.smirnova',
        body: 'Хорошо. В пятницу короткая демонстрация, схему сервисов обновим к ней.',
      },
    ],
    canvas: {
      name: 'Сервисы платформы',
      versionLabel: 'Схема после выделения очереди событий',
      nodes: [
        {
          kind: 'external',
          label: 'Клиенты',
          technology: 'Браузер',
          description: 'Workspace и панель администратора.',
          column: 0,
          row: 1,
        },
        {
          kind: 'service',
          label: 'API',
          technology: 'NestJS',
          description: 'REST для администрирования, Socket.IO для рабочей области.',
          column: 1,
          row: 1,
        },
        {
          kind: 'database',
          label: 'PostgreSQL',
          technology: 'PostgreSQL 17',
          description: 'Организации, доски, карточки, история событий.',
          column: 2,
          row: 0,
        },
        {
          kind: 'queue',
          label: 'Redis',
          technology: 'Redis 7',
          description: 'Кэш досок, лимиты входа, адаптер Socket.IO.',
          column: 2,
          row: 1,
        },
        {
          kind: 'external',
          label: 'GitHub',
          technology: 'REST API',
          description: 'Источник запусков пайплайнов.',
          column: 2,
          row: 2,
        },
      ],
      edges: [
        { fromNodeIndex: 0, toNodeIndex: 1, label: 'HTTPS, WebSocket' },
        { fromNodeIndex: 1, toNodeIndex: 2, label: 'SQL' },
        { fromNodeIndex: 1, toNodeIndex: 3, label: 'кэш, события' },
        { fromNodeIndex: 1, toNodeIndex: 4, label: 'запуски' },
      ],
    },
  },
  {
    key: 'MOB',
    name: 'Мобильный клиент',
    boardName: 'Мобильный клиент',
    historySeed: 20_261_302,
    channelName: 'мобильный-клиент',
    ci: { provider: 'gitlab', repository: 'severny-veter/mobile/client' },
    messagesOldestFirst: [
      {
        authorEmailLocal: 'dmitry.volkov',
        body: 'Сборка под Android прошла, на iOS ждём сертификат.',
      },
      {
        authorEmailLocal: 'elena.fedorova',
        body: 'Сертификат обещали до четверга. Пока проверяю офлайн-режим доски.',
      },
      {
        authorEmailLocal: 'pavel.orlov',
        body: 'Не забудьте про повторную отправку сообщений после обрыва связи.',
      },
      { authorEmailLocal: 'dmitry.volkov', body: 'Это в работе, тест на потерю сети уже есть.' },
      {
        authorEmailLocal: 'igor.nikitin',
        body: 'Макеты экрана карточки обновил, посмотрите, пожалуйста.',
      },
      {
        authorEmailLocal: 'elena.fedorova',
        body: 'Выглядит хорошо, только метки в списке сделаем короче.',
      },
    ],
    canvas: null,
  },
  {
    key: 'INF',
    name: 'Инфраструктура',
    boardName: 'Инфраструктура',
    historySeed: 20_261_303,
    channelName: 'инфраструктура',
    ci: { provider: 'github', repository: 'severny-veter/infrastructure' },
    messagesOldestFirst: [
      {
        authorEmailLocal: 'pavel.orlov',
        body: 'Обновил манифесты Kubernetes, лимиты ресурсов теперь заданы везде.',
      },
      {
        authorEmailLocal: 'maria.kozlova',
        body: 'Образ API собирается без root, проверка на уязвимости чистая.',
      },
      {
        authorEmailLocal: 'anna.smirnova',
        body: 'Отлично. Резервное копирование базы нужно описать до конца месяца.',
      },
      {
        authorEmailLocal: 'pavel.orlov',
        body: 'Описание готово наполовину, закончу на этой неделе.',
      },
      {
        authorEmailLocal: 'dmitry.volkov',
        body: 'Могу прогнать восстановление на копии, когда будет скрипт.',
      },
      { authorEmailLocal: 'pavel.orlov', body: 'Скрипт выложу сегодня вечером.' },
    ],
    canvas: null,
  },
];
