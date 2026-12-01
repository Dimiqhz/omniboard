import type { Announcements, ScreenReaderInstructions } from '@dnd-kit/core';

export interface DragSubject {
  readonly key: string;
  readonly title: string;
  readonly columnName: string;
  /** One-based position in the column and the column size. */
  readonly position: number;
  readonly total: number;
}

/** Describes the card or column under the pointer or focus; null if there is none. */
export type DragLookup = (id: string) => DragSubject | null;

export const SCREEN_READER_INSTRUCTIONS: ScreenReaderInstructions = {
  draggable:
    'Чтобы взять карточку, нажмите пробел. Стрелками выберите колонку и место, пробелом положите карточку. Escape отменяет перемещение.',
};

function describe(subject: DragSubject): string {
  return `${subject.key} «${subject.title}»`;
}

function describePlace(subject: DragSubject): string {
  return `колонка «${subject.columnName}», место ${String(subject.position)} из ${String(subject.total)}`;
}

/**
 * Builds screen reader announcements. `lookupCard` describes a card by id; `lookupPlace` describes
 * the card or empty column the dragged card is over.
 */
export function createAnnouncements(
  lookupCard: DragLookup,
  lookupPlace: DragLookup,
): Announcements {
  const card = (id: string | number) => lookupCard(String(id));
  const place = (id: string | number | undefined) =>
    id === undefined ? null : lookupPlace(String(id));
  return {
    onDragStart({ active }) {
      const subject = card(active.id);
      return subject === null
        ? undefined
        : `Карточка ${describe(subject)} взята: ${describePlace(subject)}.`;
    },
    onDragOver({ active, over }) {
      const subject = card(active.id);
      const target = place(over?.id);
      if (subject === null || target === null) return undefined;
      return `Карточка ${subject.key} над местом: ${describePlace(target)}.`;
    },
    onDragEnd({ active, over }) {
      const subject = card(active.id);
      if (subject === null) return undefined;
      const target = place(over?.id);
      return target === null
        ? `Карточка ${subject.key} осталась на месте.`
        : `Карточка ${subject.key} отпущена: ${describePlace(target)}.`;
    },
    onDragCancel({ active }) {
      const subject = card(active.id);
      return subject === null
        ? undefined
        : `Перемещение отменено, карточка ${subject.key} осталась на месте.`;
    },
  };
}
