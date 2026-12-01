import type { Active, Over } from '@dnd-kit/core';
import { createAnnouncements, SCREEN_READER_INSTRUCTIONS } from './board-announcements';
import type { DragLookup } from './board-announcements';

const lookupCard: DragLookup = (id) =>
  id === 'c1'
    ? { key: 'OMNI-1', title: 'Экспорт', columnName: 'Бэклог', position: 1, total: 3 }
    : null;
const lookupPlace: DragLookup = (id) =>
  id === 'c2'
    ? { key: 'OMNI-2', title: 'Журнал', columnName: 'К работе', position: 2, total: 4 }
    : null;

const active = { id: 'c1' } as Active;
const over = { id: 'c2' } as Over;
const announcements = createAnnouncements(lookupCard, lookupPlace);
const base = {
  active,
  over,
  activatorEvent: new Event('keydown'),
  collisions: null,
  delta: { x: 0, y: 0 },
};

describe('объявления для экранного диктора', () => {
  it('инструкция говорит, как взять, положить и отменить', () => {
    expect(SCREEN_READER_INSTRUCTIONS.draggable).toContain('пробел');
    expect(SCREEN_READER_INSTRUCTIONS.draggable).toContain('Escape');
  });

  it('при взятии называет карточку и её место', () => {
    expect(announcements.onDragStart({ active })).toBe(
      'Карточка OMNI-1 «Экспорт» взята: колонка «Бэклог», место 1 из 3.',
    );
  });

  it('над местом называет колонку и позицию', () => {
    expect(announcements.onDragOver(base)).toBe(
      'Карточка OMNI-1 над местом: колонка «К работе», место 2 из 4.',
    );
  });

  it('при отпускании называет итоговое место, вне целей — что карточка осталась', () => {
    expect(announcements.onDragEnd(base)).toBe(
      'Карточка OMNI-1 отпущена: колонка «К работе», место 2 из 4.',
    );
    expect(announcements.onDragEnd({ ...base, over: null })).toBe(
      'Карточка OMNI-1 осталась на месте.',
    );
  });

  it('при отмене сообщает, что карточка осталась', () => {
    expect(announcements.onDragCancel({ ...base })).toBe(
      'Перемещение отменено, карточка OMNI-1 осталась на месте.',
    );
  });

  it('о неизвестной карточке молчит', () => {
    const unknown = { id: 'нет' } as Active;
    expect(announcements.onDragStart({ active: unknown })).toBeUndefined();
    expect(announcements.onDragEnd({ ...base, active: unknown })).toBeUndefined();
  });
});
