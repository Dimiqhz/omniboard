import type { CanvasNodeKind } from '@omniboard/contracts';

/** UI labels of node kinds, also used as the names of new nodes. */
export const CANVAS_NODE_KIND_LABELS: Readonly<Record<CanvasNodeKind, string>> = {
  service: 'Сервис',
  database: 'База данных',
  queue: 'Очередь',
  external: 'Внешняя система',
  note: 'Заметка',
  group: 'Группа',
};

/** Order of the add buttons on the toolbar. */
export const CANVAS_NODE_KIND_ORDER: readonly CanvasNodeKind[] = [
  'service',
  'database',
  'queue',
  'external',
  'note',
  'group',
];

export const GROUP_DEFAULT_SIZE = { width: 360, height: 240 } as const;
