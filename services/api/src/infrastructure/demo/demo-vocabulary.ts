/**
 * Demo team members: display name and the local part of an address on a reserved `.test` domain.
 */
export const DEMO_PEOPLE: readonly { readonly displayName: string; readonly emailLocal: string }[] =
  [
    { displayName: 'Анна Смирнова', emailLocal: 'anna.smirnova' },
    { displayName: 'Павел Орлов', emailLocal: 'pavel.orlov' },
    { displayName: 'Мария Козлова', emailLocal: 'maria.kozlova' },
    { displayName: 'Дмитрий Волков', emailLocal: 'dmitry.volkov' },
    { displayName: 'Елена Фёдорова', emailLocal: 'elena.fedorova' },
    { displayName: 'Игорь Никитин', emailLocal: 'igor.nikitin' },
    { displayName: 'Ольга Соколова', emailLocal: 'olga.sokolova' },
    { displayName: 'Андрей Морозов', emailLocal: 'andrey.morozov' },
  ];

export const DEMO_EMAIL_DOMAIN = 'demo.omniboard.test';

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
