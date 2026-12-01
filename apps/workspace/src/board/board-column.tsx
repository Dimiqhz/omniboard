import { memo } from 'react';
import { shallowEqual } from 'react-redux';
import type { Column, ProjectMember } from '@omniboard/contracts';
import { Button } from '../shared/ui/button';
import { classNames } from '../shared/ui/class-names';
import { useAppSelector } from '../store/hooks';
import { formatColumnCount, isOverWipLimit } from './board-format';
import { hasActiveFilters, type BoardFilters } from './board-filters';
import { selectColumn, selectColumnCardIds, selectVisibleCardIds } from './board-selectors';
import { CardList } from './card-list';
import { QuickAddCard } from './quick-add-card';
import { RenderProbe } from './render-probe';
import './board-column.css';

export interface BoardColumnProps {
  readonly boardId: string;
  readonly columnId: string;
  readonly columns: readonly Column[];
  readonly membersById: ReadonlyMap<string, ProjectMember>;
  readonly filters: BoardFilters;
  readonly openCardId: string | null;
  readonly isAdding: boolean;
  readonly onStartAdd: (columnId: string) => void;
  readonly onStopAdd: () => void;
  readonly onCreateCard: (columnId: string, title: string) => Promise<boolean>;
  readonly onOpenCard: (cardId: string) => void;
  readonly onMoveTo: (cardId: string, columnId: string) => void;
}

function ColumnContent({
  boardId,
  columnId,
  columns,
  membersById,
  filters,
  openCardId,
  isAdding,
  onStartAdd,
  onStopAdd,
  onCreateCard,
  onOpenCard,
  onMoveTo,
}: BoardColumnProps) {
  const column = useAppSelector((state) => selectColumn(state, boardId, columnId));
  const total = useAppSelector((state) => selectColumnCardIds(state, boardId, columnId).length);
  const visibleIds = useAppSelector(
    (state) => selectVisibleCardIds(state, boardId, columnId, filters),
    shallowEqual,
  );
  if (column === undefined) return null;

  const isOverLimit = isOverWipLimit(total, column.wipLimit);
  const emptyText =
    hasActiveFilters(filters) && total > 0 ? 'Нет подходящих карточек' : 'Нет карточек';

  return (
    <section
      className={classNames('ob-column', isOverLimit && 'ob-column--over-limit')}
      aria-label={column.name}
    >
      <RenderProbe id={`column:${columnId}`}>
        <header className="ob-column__header">
          <h2 className="ob-column__name">{column.name}</h2>
          <span
            className="ob-column__count"
            title={
              column.wipLimit === null ? 'Карточек в колонке' : 'Карточек в колонке и лимит WIP'
            }
          >
            {formatColumnCount(total, column.wipLimit)}
          </span>
        </header>
      </RenderProbe>
      <CardList
        boardId={boardId}
        columnId={columnId}
        cardIds={visibleIds}
        columns={columns}
        membersById={membersById}
        openCardId={openCardId}
        onOpenCard={onOpenCard}
        onMoveTo={onMoveTo}
        emptyText={emptyText}
      />
      <footer className="ob-column__footer">
        {isAdding ? (
          <QuickAddCard
            columnName={column.name}
            onSubmit={(title) => onCreateCard(columnId, title)}
            onClose={onStopAdd}
          />
        ) : (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              onStartAdd(columnId);
            }}
          >
            Добавить карточку
          </Button>
        )}
      </footer>
    </section>
  );
}

/**
 * A board column, memoized to re-render only when its own data (column, card list) or props change.
 */
export const BoardColumn = memo(ColumnContent);
