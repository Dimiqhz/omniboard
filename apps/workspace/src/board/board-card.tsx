import { memo, useMemo } from 'react';
import type { Column, ProjectMember } from '@omniboard/contracts';
import { Menu, type MenuItem } from '../shared/ui/menu';
import { useAppSelector } from '../store/hooks';
import { selectIsCardPending } from './board-slice';
import { selectCard } from './board-selectors';
import { CardFace } from './card-face';
import { RenderProbe } from './render-probe';
import { SortableCard } from './sortable-card';
import './board-card.css';

export interface BoardCardProps {
  readonly boardId: string;
  readonly cardId: string;
  readonly columns: readonly Column[];
  readonly membersById: ReadonlyMap<string, ProjectMember>;
  readonly isOpen: boolean;
  readonly onOpen: (cardId: string) => void;
  readonly onMoveTo: (cardId: string, columnId: string) => void;
}

const MOVE_MENU_LABEL = 'Переместить в…';

/**
 * A card in a column, memoized and reading only its own data from the store. Its content is passed
 * ready-made to the dnd-kit wrapper, so drag events do not re-render it.
 */
export const BoardCard = memo(function BoardCard({
  boardId,
  cardId,
  columns,
  membersById,
  isOpen,
  onOpen,
  onMoveTo,
}: BoardCardProps) {
  const card = useAppSelector((state) => selectCard(state, boardId, cardId));
  const isPending = useAppSelector((state) => selectIsCardPending(state, cardId));

  const columnId = card?.columnId;
  const moveItems = useMemo<readonly MenuItem[]>(
    () =>
      columns
        .filter((column) => column.id !== columnId)
        .map((column) => ({
          id: column.id,
          label: column.name,
          onSelect: () => {
            onMoveTo(cardId, column.id);
          },
        })),
    [columns, columnId, cardId, onMoveTo],
  );

  const assigneeId = card?.assigneeId ?? null;
  const assigneeName =
    assigneeId === null ? null : (membersById.get(assigneeId)?.displayName ?? null);
  const face = useMemo(
    () =>
      card === undefined ? null : (
        <RenderProbe id={`card:${cardId}`}>
          <CardFace card={card} assigneeName={assigneeName} />
        </RenderProbe>
      ),
    [card, cardId, assigneeName],
  );
  const actions = useMemo(
    () =>
      moveItems.length === 0 ? null : (
        <div className="ob-card__move">
          <Menu label={MOVE_MENU_LABEL} items={moveItems} variant="ghost" align="end" />
        </div>
      ),
    [moveItems],
  );

  if (card === undefined) return null;
  return (
    <SortableCard
      cardId={cardId}
      accessibleName={`Карточка ${card.key}: ${card.title}`}
      isOpen={isOpen}
      isPending={isPending}
      onOpen={() => {
        onOpen(cardId);
      }}
      face={face}
      actions={actions}
    />
  );
});
