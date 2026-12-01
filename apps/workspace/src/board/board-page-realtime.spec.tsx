import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ProfilerOnRenderCallback } from 'react';
import { Provider } from 'react-redux';
import { RealtimeContext } from '../realtime/realtime-context';
import { createRealtimeClient } from '../realtime/realtime-client';
import { ToastProvider } from '../shared/ui/toast-provider';
import { createAppStore } from '../store/store';
import { stubBoardLayout } from '../test/board-layout';
import {
  BOARD_ID,
  COLUMN_BACKLOG,
  COLUMN_DOING,
  COLUMN_TODO,
  createBoardApi,
  DEFAULT_COLUMNS,
  makeBoardView,
  makeCard,
  MEMBER_ANNA,
  movedCard,
  uuid,
} from '../test/board-fixtures';
import { createFakeConnection } from '../test/fake-socket';
import { cardMovedEvent, cursorMovedEvent, presenceSnapshotEvent } from '../test/realtime-events';
import { BoardPage } from './board-page';

const first = makeCard(1, COLUMN_BACKLOG, { title: 'Экспорт отчёта в CSV' });
const second = makeCard(2, COLUMN_TODO, { title: 'Журнал действий' });
const view = makeBoardView(DEFAULT_COLUMNS, [first, second]);

const ME = { connectionId: 'conn-me', userId: uuid(23), displayName: 'Игорь Волков' };
const ANNA = { connectionId: 'conn-anna', userId: MEMBER_ANNA, displayName: 'Анна Соколова' };

let restoreLayout: () => void;
beforeEach(() => {
  restoreLayout = stubBoardLayout();
});
afterEach(() => {
  vi.useRealTimers();
  restoreLayout();
});

async function renderBoard() {
  const api = createBoardApi({ view });
  const connection = createFakeConnection();
  const client = createRealtimeClient({
    url: api.environment.apiOrigin,
    getAccessToken: () => 'token',
    refreshAccess: () => Promise.resolve(true),
    connect: connection.connector,
  });
  const rendered: string[] = [];
  const onRender: ProfilerOnRenderCallback = (id) => {
    rendered.push(id);
  };
  const { container } = render(
    <Provider store={createAppStore(api.environment)}>
      <RealtimeContext.Provider value={client}>
        <ToastProvider>
          <BoardPage route={{ boardId: BOARD_ID, cardId: null }} onRender={onRender} />
        </ToastProvider>
      </RealtimeContext.Provider>
    </Provider>,
  );
  await screen.findByRole('region', { name: 'Бэклог' });
  await screen.findByRole('option', { name: 'Анна Соколова' });
  const work = container.querySelector('.ob-board-page__work');
  if (work === null) throw new Error('Рабочая область доски не отрисована');
  const emit = (event: string, payload: unknown) => {
    act(() => {
      connection.socket.serverEmits(event, payload);
    });
  };
  return { ...connection, work, emit, rendered, container };
}

function joinWith(context: Awaited<ReturnType<typeof renderBoard>>, withAnna = true) {
  act(() => {
    context.socket.serverConnects();
  });
  context.emit('presence.snapshot', presenceSnapshotEvent(withAnna ? [ME, ANNA] : [ME]));
}

describe('доска в реальном времени', () => {
  it('входит в комнату доски при открытии страницы', async () => {
    const context = await renderBoard();
    joinWith(context);
    expect(context.socket.emittedOf('room.join')).toHaveLength(1);
  });

  it('показывает стек аватаров, когда на доске есть кто-то ещё', async () => {
    const context = await renderBoard();
    joinWith(context, false);
    expect(screen.queryByRole('group', { name: /Сейчас на доске/ })).not.toBeInTheDocument();
    context.emit('presence.snapshot', presenceSnapshotEvent([ME, ANNA]));
    expect(screen.getByRole('group', { name: 'Сейчас на доске: 2 человека' })).toBeInTheDocument();
  });

  it('переносит карточку по чужому перемещению без перезагрузки', async () => {
    const context = await renderBoard();
    joinWith(context);
    context.emit('card.moved', cardMovedEvent(movedCard(first, COLUMN_DOING, 'c1')));
    await waitFor(() => {
      expect(
        within(screen.getByRole('region', { name: 'В работе' })).getByRole('button', {
          name: /^Карточка OMNI-1:/,
        }),
      ).toBeInTheDocument();
    });
    expect(
      within(screen.getByRole('region', { name: 'Бэклог' })).queryByRole('button', {
        name: /^Карточка OMNI-1:/,
      }),
    ).not.toBeInTheDocument();
  });

  it('отправляет положение указателя в координатах рабочей области', async () => {
    const context = await renderBoard();
    joinWith(context);
    fireEvent.pointerMove(context.work, { clientX: 30, clientY: 40 });
    expect(context.socket.emittedOf('cursor.move')).toEqual([
      expect.objectContaining({ x: 30, y: 40 }),
    ]);
  });

  it('не отправляет указатель, пока на доске никого нет', async () => {
    const context = await renderBoard();
    joinWith(context, false);
    fireEvent.pointerMove(context.work, { clientX: 30, clientY: 40 });
    expect(context.socket.emittedOf('cursor.move')).toEqual([]);
  });

  it('рисует чужой курсор с именем, скрытый от диктора, и убирает его по истечении ttl', async () => {
    const context = await renderBoard();
    joinWith(context);
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    context.emit('cursor.moved', cursorMovedEvent(ANNA.connectionId, 120, 80, 3000));
    const layer = context.container.querySelector('.ob-board-cursors');
    expect(layer).toHaveAttribute('aria-hidden', 'true');
    expect(within(layer as HTMLElement).getByText('Анна Соколова')).toBeInTheDocument();
    act(() => {
      vi.advanceTimersByTime(3000);
    });
    expect(within(layer as HTMLElement).queryByText('Анна Соколова')).not.toBeInTheDocument();
  });

  it('при движении чужих курсоров колонки и карточки не перерисовываются', async () => {
    const context = await renderBoard();
    joinWith(context);
    context.rendered.length = 0;
    for (let step = 0; step < 10; step += 1) {
      context.emit('cursor.moved', cursorMovedEvent(ANNA.connectionId, step * 10, step * 5));
    }
    expect(context.rendered).toEqual([]);
    expect(context.container.querySelectorAll('.ob-board-cursors__item')).toHaveLength(1);
  });
});
