import { useRef } from 'react';
import { SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { useVirtualizer } from '@tanstack/react-virtual';
import type { Column, ProjectMember } from '@omniboard/contracts';
import { BoardCard } from './board-card';
import { ColumnDropZone } from './column-drop-zone';
import './card-list.css';

/** Estimated card height including spacing, used until the card is measured. */
export const ESTIMATED_CARD_HEIGHT_PX = 96;
/** Number of cards kept in the DOM beyond the visible ones, to avoid gaps during fast scrolling. */
export const CARD_LIST_OVERSCAN = 5;

export interface CardListProps {
  readonly boardId: string;
  readonly columnId: string;
  readonly cardIds: readonly string[];
  readonly columns: readonly Column[];
  readonly membersById: ReadonlyMap<string, ProjectMember>;
  readonly openCardId: string | null;
  readonly onOpenCard: (cardId: string) => void;
  readonly onMoveTo: (cardId: string, columnId: string) => void;
  readonly emptyText: string;
}

/** Virtualized scrollable list of a column's cards; only a window of cards is in the DOM. */
export function CardList({
  boardId,
  columnId,
  cardIds,
  columns,
  membersById,
  openCardId,
  onOpenCard,
  onMoveTo,
  emptyText,
}: CardListProps) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  // eslint-disable-next-line react-hooks/incompatible-library
  const virtualizer = useVirtualizer({
    count: cardIds.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => ESTIMATED_CARD_HEIGHT_PX,
    overscan: CARD_LIST_OVERSCAN,
    getItemKey: (index) => cardIds[index] ?? index,
  });

  return (
    <ColumnDropZone columnId={columnId} scrollRef={scrollRef}>
      {cardIds.length === 0 ? (
        <p className="ob-card-list__empty">{emptyText}</p>
      ) : (
        <SortableContext items={cardIds as string[]} strategy={verticalListSortingStrategy}>
          <div className="ob-card-list__inner" style={{ height: virtualizer.getTotalSize() }}>
            {virtualizer.getVirtualItems().map((item) => {
              const cardId = cardIds[item.index];
              if (cardId === undefined) return null;
              return (
                <div
                  key={item.key}
                  ref={virtualizer.measureElement}
                  data-index={item.index}
                  className="ob-card-list__row"
                  style={{ transform: `translateY(${String(item.start)}px)` }}
                >
                  <BoardCard
                    boardId={boardId}
                    cardId={cardId}
                    columns={columns}
                    membersById={membersById}
                    isOpen={cardId === openCardId}
                    onOpen={onOpenCard}
                    onMoveTo={onMoveTo}
                  />
                </div>
              );
            })}
          </div>
        </SortableContext>
      )}
    </ColumnDropZone>
  );
}
