import { useId, useMemo, useState } from 'react';
import { Button } from '../shared/ui/button';
import type { CardRef } from './card-ref';
import './card-picker.css';

const MAX_SHOWN = 8;

export interface CardPickerProps {
  readonly cards: readonly CardRef[];
  readonly onPick: (card: CardRef) => void;
  readonly onClose: () => void;
}

export function filterCards(cards: readonly CardRef[], query: string): CardRef[] {
  const needle = query.trim().toLocaleLowerCase('ru');
  const matching =
    needle === ''
      ? cards
      : cards.filter(
          (card) =>
            card.key.toLocaleLowerCase('ru').includes(needle) ||
            card.title.toLocaleLowerCase('ru').includes(needle),
        );
  return matching.slice(0, MAX_SHOWN);
}

/** Picks a card to link, searching by key and title across the project's boards. */
export function CardPicker({ cards, onPick, onClose }: CardPickerProps) {
  const [query, setQuery] = useState('');
  const inputId = useId();
  const shown = useMemo(() => filterCards(cards, query), [cards, query]);
  return (
    <div className="ob-card-picker" role="group" aria-label="Ссылка на карточку">
      <label className="ob-card-picker__label" htmlFor={inputId}>
        Ключ или название карточки
      </label>
      <input
        id={inputId}
        className="ob-card-picker__input"
        value={query}
        placeholder="OMNI-142 или часть названия"
        autoFocus
        onChange={(event) => {
          setQuery(event.target.value);
        }}
        onKeyDown={(event) => {
          if (event.key === 'Escape') onClose();
        }}
      />
      {shown.length === 0 ? (
        <p className="ob-card-picker__empty">
          {cards.length === 0 ? 'Карточек пока нет.' : 'Ничего не найдено.'}
        </p>
      ) : (
        <ul className="ob-card-picker__list">
          {shown.map((card) => (
            <li key={card.id}>
              <button
                type="button"
                className="ob-card-picker__item"
                onClick={() => {
                  onPick(card);
                }}
              >
                <span className="ob-card-picker__key">{card.key}</span>
                <span className="ob-card-picker__title">{card.title}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <Button size="sm" variant="ghost" onClick={onClose}>
        Закрыть
      </Button>
    </div>
  );
}
