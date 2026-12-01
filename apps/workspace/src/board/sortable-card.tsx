import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import type { ReactNode } from 'react';
import { classNames } from '../shared/ui/class-names';

export interface SortableCardProps {
  readonly cardId: string;
  readonly accessibleName: string;
  readonly isOpen: boolean;
  readonly isPending: boolean;
  readonly onOpen: () => void;
  /** Content of the card button. */
  readonly face: ReactNode;
  /** Elements next to the button, such as the move menu. */
  readonly actions: ReactNode;
}

const DRAGGABLE_ROLE_DESCRIPTION = 'перемещаемая карточка';

/**
 * Draggable card wrapper; `face` and `actions` are ready-made elements so drag events do not
 * re-render them. The main button opens the card (Enter, click) and picks it up (Space, drag).
 */
export function SortableCard({
  cardId,
  accessibleName,
  isOpen,
  isPending,
  onOpen,
  face,
  actions,
}: SortableCardProps) {
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({
    id: cardId,
    disabled: isPending,
    attributes: { roleDescription: DRAGGABLE_ROLE_DESCRIPTION },
  });

  return (
    <article
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={classNames(
        'ob-card',
        isOpen && 'ob-card--open',
        isDragging && 'ob-card--dragging',
        isPending && 'ob-card--pending',
      )}
      data-card-id={cardId}
    >
      <button
        ref={setActivatorNodeRef}
        type="button"
        className="ob-card__open"
        aria-label={accessibleName}
        aria-current={isOpen ? 'true' : undefined}
        {...attributes}
        {...listeners}
        onClick={onOpen}
      >
        {face}
      </button>
      {actions}
    </article>
  );
}
