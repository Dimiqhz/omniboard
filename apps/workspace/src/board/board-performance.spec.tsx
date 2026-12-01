import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ProfilerOnRenderCallback } from 'react';
import { Provider } from 'react-redux';
import { ToastProvider } from '../shared/ui/toast-provider';
import { createAppStore } from '../store/store';
import { jsonResponse } from '../test/auth-fixtures';
import { LIST_HEIGHT, ROW_HEIGHT, stubBoardLayout } from '../test/board-layout';
import {
  BOARD_ID,
  createBoardApi,
  makeBoardView,
  makeCard,
  makeColumn,
  movedCard,
  uuid,
  writeCalls,
} from '../test/board-fixtures';
import { BoardPage } from './board-page';
import { CARD_LIST_OVERSCAN } from './card-list';

const COLUMN_COUNT = 5;
const CARDS_PER_COLUMN = 100;
const columnIds = Array.from({ length: COLUMN_COUNT }, (_, index) => uuid(500 + index));
const columns = columnIds.map((id, index) =>
  makeColumn(id, `Колонка ${String(index + 1)}`, `c${String(index)}`, null),
);
const cards = columnIds.flatMap((columnId, columnIndex) =>
  Array.from({ length: CARDS_PER_COLUMN }, (_, cardIndex) =>
    makeCard(columnIndex * CARDS_PER_COLUMN + cardIndex + 1, columnId),
  ),
);
const view = makeBoardView(columns, cards);
const [firstColumnId, secondColumnId] = columnIds;
const movedFromTop = cards[0];

let restoreLayout: () => void;
beforeEach(() => {
  restoreLayout = stubBoardLayout();
});
afterEach(() => {
  restoreLayout();
});

const TEST_TIMEOUT_MS = 30_000;

describe('доска на 500 карточках', () => {
  it(
    'держит в DOM только окно карточек каждой колонки',
    async () => {
      const api = createBoardApi({ view });
      render(
        <Provider store={createAppStore(api.environment)}>
          <ToastProvider>
            <BoardPage route={{ boardId: BOARD_ID, cardId: null }} />
          </ToastProvider>
        </Provider>,
      );

      await screen.findByRole('region', { name: 'Колонка 5' });

      const inDom = document.querySelectorAll('[data-card-id]').length;
      const visiblePerColumn = Math.ceil(LIST_HEIGHT / ROW_HEIGHT);
      const windowPerColumn = visiblePerColumn + CARD_LIST_OVERSCAN;
      expect(cards).toHaveLength(500);
      expect(inDom).toBeGreaterThan(0);
      expect(inDom).toBeLessThanOrEqual(COLUMN_COUNT * windowPerColumn);
      expect(
        within(screen.getByRole('region', { name: 'Колонка 1' })).getByText('100'),
      ).toBeInTheDocument();
    },
    TEST_TIMEOUT_MS,
  );

  it(
    'после перемещения одной карточки перерисованы только две затронутые колонки и сама карточка',
    async () => {
      if (
        firstColumnId === undefined ||
        secondColumnId === undefined ||
        movedFromTop === undefined
      ) {
        throw new Error('Фикстура доски собрана неверно');
      }
      const api = createBoardApi({
        view,
        onMove: () => jsonResponse(200, movedCard(movedFromTop, secondColumnId, 'zzzzz')),
      });
      const rendered: string[] = [];
      const onRender: ProfilerOnRenderCallback = (id) => {
        rendered.push(id);
      };
      render(
        <Provider store={createAppStore(api.environment)}>
          <ToastProvider>
            <BoardPage route={{ boardId: BOARD_ID, cardId: null }} onRender={onRender} />
          </ToastProvider>
        </Provider>,
      );
      await screen.findByRole('region', { name: 'Колонка 5' });
      await screen.findByRole('option', { name: 'Анна Соколова' });
      expect(new Set(rendered.filter((id) => id.startsWith('column:'))).size).toBe(COLUMN_COUNT);
      rendered.length = 0;

      const card = document.querySelector<HTMLElement>(`[data-card-id="${movedFromTop.id}"]`);
      if (card === null) throw new Error('Первая карточка не отрисована');
      fireEvent.click(within(card).getByRole('button', { name: 'Переместить в…' }));
      fireEvent.click(await screen.findByRole('menuitem', { name: 'Колонка 2' }));
      await waitFor(() => {
        expect(writeCalls(api.calls)).toHaveLength(1);
      });
      await waitFor(() => {
        expect(
          within(screen.getByRole('region', { name: 'Колонка 2' })).getByText('101'),
        ).toBeInTheDocument();
      });

      const columnsRendered = new Set(rendered.filter((id) => id.startsWith('column:')));
      expect(columnsRendered).toEqual(
        new Set([`column:${firstColumnId}`, `column:${secondColumnId}`]),
      );
      expect(document.querySelector(`[data-card-id="${movedFromTop.id}"]`)).toBeNull();
      const cardsRendered = rendered.filter((id) => id.startsWith('card:'));
      expect(cardsRendered.length).toBeLessThanOrEqual(2);
      expect(
        within(screen.getByRole('region', { name: 'Колонка 1' })).getByText('99'),
      ).toBeInTheDocument();
    },
    TEST_TIMEOUT_MS,
  );
});
