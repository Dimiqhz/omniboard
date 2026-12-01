import { useMemo, useState } from 'react';
import {
  closestCorners,
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from '@dnd-kit/core';
import { sortableKeyboardCoordinates } from '@dnd-kit/sortable';
import type { ProjectMember } from '@omniboard/contracts';
import { useAppSelector, useAppStore } from '../store/hooks';
import { createAnnouncements, SCREEN_READER_INSTRUCTIONS } from './board-announcements';
import type { BoardFilters } from './board-filters';
import { selectBoardState, selectColumns } from './board-selectors';
import { BoardColumn } from './board-column';
import { resolveDrop } from './card-position';
import { createDragLookups } from './drag-lookups';
import { DraggedCard } from './dragged-card';
import type { CardActions } from './use-card-actions';
import { useStableCallback } from './use-stable-callback';
import './board-columns.css';

const POINTER_ACTIVATION_DISTANCE = 6;

export interface BoardColumnsProps {
  readonly boardId: string;
  readonly columnIds: readonly string[];
  readonly membersById: ReadonlyMap<string, ProjectMember>;
  readonly filters: BoardFilters;
  readonly openCardId: string | null;
  readonly addingColumnId: string | null;
  readonly actions: CardActions;
  readonly onStartAdd: (columnId: string) => void;
  readonly onStopAdd: () => void;
  readonly onOpenCard: (cardId: string) => void;
}

/**
 * Board columns in a drag-and-drop context with mouse, keyboard and Russian screen reader
 * announcements.
 */
export function BoardColumns({
  boardId,
  columnIds,
  membersById,
  filters,
  openCardId,
  addingColumnId,
  actions,
  onStartAdd,
  onStopAdd,
  onOpenCard,
}: BoardColumnsProps) {
  const store = useAppStore();
  const columns = useAppSelector((state) => selectColumns(state, boardId));
  const [activeCardId, setActiveCardId] = useState<string | null>(null);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: POINTER_ACTIVATION_DISTANCE } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const accessibility = useMemo(() => {
    const { lookupCard, lookupPlace } = createDragLookups(() =>
      selectBoardState(store.getState(), boardId),
    );
    return {
      announcements: createAnnouncements(lookupCard, lookupPlace),
      screenReaderInstructions: SCREEN_READER_INSTRUCTIONS,
    };
  }, [store, boardId]);

  const onDragStart = ({ active }: DragStartEvent) => {
    setActiveCardId(String(active.id));
  };
  const onDragEnd = ({ active, over }: DragEndEvent) => {
    setActiveCardId(null);
    const state = selectBoardState(store.getState(), boardId);
    if (over === null || state === undefined) return;
    const drop = resolveDrop(state.cardIdsByColumn, String(active.id), String(over.id));
    if (drop !== null) void actions.moveCard(String(active.id), drop.columnId, drop.index);
  };

  const onMoveTo = useStableCallback((cardId: string, columnId: string) => {
    void actions.moveCard(cardId, columnId, null);
  });

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCorners}
      accessibility={accessibility}
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      onDragCancel={() => {
        setActiveCardId(null);
      }}
    >
      <div className="ob-board-columns">
        {columnIds.map((columnId) => (
          <BoardColumn
            key={columnId}
            boardId={boardId}
            columnId={columnId}
            columns={columns}
            membersById={membersById}
            filters={filters}
            openCardId={openCardId}
            isAdding={columnId === addingColumnId}
            onStartAdd={onStartAdd}
            onStopAdd={onStopAdd}
            onCreateCard={actions.createCard}
            onOpenCard={onOpenCard}
            onMoveTo={onMoveTo}
          />
        ))}
      </div>
      <DragOverlay>
        {activeCardId === null ? null : (
          <DraggedCard boardId={boardId} cardId={activeCardId} membersById={membersById} />
        )}
      </DragOverlay>
    </DndContext>
  );
}
