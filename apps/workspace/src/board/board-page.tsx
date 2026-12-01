import { useMemo, useState } from 'react';
import { skipToken } from '@reduxjs/toolkit/query';
import type { PointerEvent, ProfilerOnRenderCallback, ReactNode } from 'react';
import { navigate } from '../app/router';
import { Button } from '../shared/ui/button';
import { useAppSelector } from '../store/hooks';
import { useGetBoardQuery, useListProjectMembersQuery } from './board-api';
import { BoardColumns } from './board-columns';
import { BoardCursors } from './board-cursors';
import { BoardFiltersBar } from './board-filters-bar';
import { BoardPresence } from './board-presence';
import { parseFilters } from './board-filters';
import { boardPath, type BoardRoute } from './board-location';
import { selectBoardLabels } from './board-selectors';
import { BoardSwitcher } from './board-switcher';
import { useBoardSearch } from './board-url';
import { CardPanel } from './card-panel';
import { RenderProbeContext } from './render-probe';
import { useBoardRealtime } from './use-board-realtime';
import { useCardActions } from './use-card-actions';
import { useStableCallback } from './use-stable-callback';
import './board-page.css';

const HTTP_NOT_FOUND = 404;
const HTTP_FORBIDDEN = 403;

export interface BoardPageProps {
  readonly route: BoardRoute;
  /** Measures column and card re-renders for performance tests. */
  readonly onRender?: ProfilerOnRenderCallback;
}

function BoardMessage({
  title,
  children,
}: {
  readonly title: string;
  readonly children: ReactNode;
}) {
  return (
    <section className="ob-board-message" aria-labelledby="ob-board-title">
      <h1 id="ob-board-title" className="ob-board-message__title">
        {title}
      </h1>
      {children}
    </section>
  );
}

/**
 * The board at `/boards/:id` and `/boards/:id/cards/:cardId`: header, filters, columns and card
 * side panel.
 */
export function BoardPage({ route, onRender }: BoardPageProps) {
  const { boardId, cardId } = route;
  const board = useGetBoardQuery(boardId, {
    selectFromResult: ({ data, isLoading, error, isError }) => ({
      name: data?.board.name,
      projectId: data?.board.projectId,
      columnIds: data?.columns.ids,
      isLoading,
      isError,
      status: error !== undefined && 'status' in error ? error.status : undefined,
    }),
  });
  const members = useListProjectMembersQuery(board.projectId ?? skipToken);
  const labels = useAppSelector((state) => selectBoardLabels(state, boardId));
  const actions = useCardActions(boardId);
  const realtime = useBoardRealtime(boardId);
  const search = useBoardSearch();
  const filters = useMemo(() => parseFilters(search), [search]);
  const [addingColumnId, setAddingColumnId] = useState<string | null>(null);

  const memberList = members.data;
  const membersById = useMemo(
    () => new Map((memberList ?? []).map((member) => [member.id, member])),
    [memberList],
  );

  const openCard = useStableCallback((id: string) => {
    navigate(`${boardPath(boardId, id)}${search}`);
  });
  const closeCard = useStableCallback(() => {
    navigate(`${boardPath(boardId)}${search}`);
  });
  const stopAdd = useStableCallback(() => {
    setAddingColumnId(null);
  });
  const startAdd = useStableCallback((columnId: string) => {
    setAddingColumnId(columnId);
  });
  const trackCursor = useStableCallback((event: PointerEvent<HTMLDivElement>) => {
    const area = event.currentTarget.getBoundingClientRect();
    realtime?.moveCursor(event.clientX - area.left, event.clientY - area.top);
  });

  if (board.columnIds === undefined || board.name === undefined) {
    if (board.isLoading) {
      return (
        <BoardMessage title="Доска">
          <p role="status">Загружаем доску…</p>
        </BoardMessage>
      );
    }
    const isMissing = board.status === HTTP_NOT_FOUND || board.status === HTTP_FORBIDDEN;
    return (
      <BoardMessage title="Доска">
        <div role="alert" className="ob-board-message__error">
          <p>
            {isMissing
              ? 'Доска не найдена или у вас нет к ней доступа.'
              : 'Не удалось загрузить доску. Проверьте соединение и повторите попытку.'}
          </p>
          {!isMissing && (
            <Button
              variant="primary"
              onClick={() => {
                void board.refetch();
              }}
            >
              Повторить
            </Button>
          )}
        </div>
      </BoardMessage>
    );
  }

  const firstColumnId = board.columnIds[0];
  return (
    <section className="ob-board-page" aria-labelledby="ob-board-title">
      <header className="ob-board-page__header">
        <h1 id="ob-board-title" className="ob-board-page__title">
          <span className="ob-sr-only">Доска: </span>
          {board.name}
        </h1>
        {realtime !== null && <BoardPresence realtime={realtime} />}
        <BoardSwitcher currentBoardId={boardId} />
        {firstColumnId !== undefined && (
          <Button
            variant="primary"
            onClick={() => {
              startAdd(firstColumnId);
            }}
          >
            Новая карточка
          </Button>
        )}
      </header>
      <BoardFiltersBar filters={filters} members={memberList ?? []} labels={labels} />
      <div className="ob-board-page__work" onPointerMove={trackCursor}>
        {board.columnIds.length === 0 ? (
          <p className="ob-board-page__empty">На доске пока нет колонок.</p>
        ) : (
          <RenderProbeContext.Provider value={onRender}>
            <BoardColumns
              boardId={boardId}
              columnIds={board.columnIds}
              membersById={membersById}
              filters={filters}
              openCardId={cardId}
              addingColumnId={addingColumnId}
              actions={actions}
              onStartAdd={startAdd}
              onStopAdd={stopAdd}
              onOpenCard={openCard}
            />
          </RenderProbeContext.Provider>
        )}
        {cardId !== null && (
          <CardPanel
            boardId={boardId}
            cardId={cardId}
            members={memberList ?? []}
            onClose={closeCard}
          />
        )}
        {realtime !== null && <BoardCursors realtime={realtime} />}
      </div>
    </section>
  );
}
