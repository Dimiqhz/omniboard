import type { KeyboardEvent } from 'react';
import type { ProjectMember } from '@omniboard/contracts';
import { IconButton } from '../shared/ui/icon-button';
import { useAppSelector } from '../store/hooks';
import { selectCard } from './board-selectors';
import { CardForm } from './card-form';
import './card-panel.css';

export interface CardPanelProps {
  readonly boardId: string;
  readonly cardId: string;
  readonly members: readonly ProjectMember[];
  readonly onClose: () => void;
}

/** Card side panel at `/boards/:id/cards/:cardId`; Esc closes it. */
export function CardPanel({ boardId, cardId, members, onClose }: CardPanelProps) {
  const card = useAppSelector((state) => selectCard(state, boardId, cardId));

  return (
    <aside
      className="ob-card-panel"
      aria-label="Карточка"
      onKeyDown={(event: KeyboardEvent) => {
        if (event.key === 'Escape') onClose();
      }}
    >
      <div className="ob-card-panel__header">
        <h2 className="ob-card-panel__key">{card?.key ?? 'Карточка не найдена'}</h2>
        <IconButton label="Закрыть карточку" onClick={onClose}>
          <svg viewBox="0 0 16 16">
            <path d="M4 4 12 12M12 4 4 12" />
          </svg>
        </IconButton>
      </div>
      {card === undefined ? (
        <p className="ob-card-panel__note">Её удалили или у вас нет доступа к этой доске.</p>
      ) : (
        <CardForm key={card.id} boardId={boardId} card={card} members={members} onClose={onClose} />
      )}
    </aside>
  );
}
