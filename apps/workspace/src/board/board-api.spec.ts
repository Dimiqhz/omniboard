import { act } from '@testing-library/react';
import type { Card } from '@omniboard/contracts';
import { createAppStore } from '../store/store';
import {
  BOARD_ID,
  COLUMN_BACKLOG,
  COLUMN_TODO,
  createBoardApi,
  makeBoardView,
  makeCard,
  makeColumn,
  movedCard,
  writeCalls,
} from '../test/board-fixtures';
import { jsonResponse } from '../test/auth-fixtures';
import { boardApi, cardsApi, CARD_REQUEST_TIMEOUT_MS } from './board-api';
import { applyRemoteCard } from './board-state';
import { selectIsCardPending } from './board-slice';
import { selectBoardState } from './board-selectors';

const columns = [
  makeColumn(COLUMN_BACKLOG, 'Бэклог', 'a', null),
  makeColumn(COLUMN_TODO, 'К работе', 'b', null),
];
const first = makeCard(1, COLUMN_BACKLOG);
const second = makeCard(2, COLUMN_BACKLOG);
const inTodo = makeCard(3, COLUMN_TODO);
const view = makeBoardView(columns, [first, second, inTodo]);

const ORIGINAL_ORDER = {
  [COLUMN_BACKLOG]: [first.id, second.id],
  [COLUMN_TODO]: [inTodo.id],
};

async function openBoard(options: Parameters<typeof createBoardApi>[0]) {
  const api = createBoardApi(options);
  const store = createAppStore(api.environment);
  await store.dispatch(boardApi.endpoints.getBoard.initiate(BOARD_ID));
  const order = () => selectBoardState(store.getState(), BOARD_ID)?.cardIdsByColumn;
  const move = (index: number) =>
    store.dispatch(
      cardsApi.endpoints.moveCard.initiate({
        boardId: BOARD_ID,
        cardId: first.id,
        index,
        request: { toColumnId: COLUMN_TODO, afterCardId: inTodo.id, expectedVersion: 1 },
      }),
    );
  return { ...api, store, order, move };
}

function apiError(status: number, code: string) {
  return jsonResponse(status, { error: { code, message: 'x' } });
}

describe('moveCard: оптимистичное перемещение', () => {
  it('ставит карточку на временную позицию до ответа и принимает ответ сервера', async () => {
    const pending: { respond?: (response: Response) => void } = {};
    const { order, move, store } = await openBoard({
      view,
      onMove: () =>
        new Promise<Response>((resolve) => {
          pending.respond = resolve;
        }),
    });

    const request = move(1);
    await vi.waitFor(() => {
      expect(order()?.[COLUMN_TODO]).toEqual([inTodo.id, first.id]);
    });
    expect(order()?.[COLUMN_BACKLOG]).toEqual([second.id]);
    expect(selectIsCardPending(store.getState(), first.id)).toBe(true);

    await vi.waitFor(() => {
      expect(pending.respond).toBeDefined();
    });
    pending.respond?.(jsonResponse(200, movedCard(first, COLUMN_TODO, 'r00003m')));
    await request.unwrap();

    const board = selectBoardState(store.getState(), BOARD_ID);
    expect(board?.cards.entities[first.id]).toMatchObject({
      columnId: COLUMN_TODO,
      version: 2,
      rank: 'r00003m',
    });
    expect(order()?.[COLUMN_TODO]).toEqual([inTodo.id, first.id]);
    expect(selectIsCardPending(store.getState(), first.id)).toBe(false);
  });

  it('отправляет соседей и версию в теле запроса', async () => {
    const { calls, move } = await openBoard({
      view,
      onMove: () => jsonResponse(200, movedCard(first, COLUMN_TODO, 'r00003m')),
    });

    await move(1).unwrap();

    expect(writeCalls(calls)).toMatchObject([
      {
        method: 'POST',
        path: `/boards/${BOARD_ID}/cards/${first.id}/move`,
        body: { toColumnId: COLUMN_TODO, afterCardId: inTodo.id, expectedVersion: 1 },
      },
    ]);
  });

  it.each([
    ['403 нет прав', () => jsonResponse(403, {})],
    ['409 конфликт версии', () => apiError(409, 'VERSION_CONFLICT')],
    ['422 лимит колонки', () => apiError(422, 'WIP_LIMIT_EXCEEDED')],
    ['500 ошибка сервера', () => apiError(500, 'INTERNAL')],
  ])('откатывает перемещение при ответе %s', async (_name, respond) => {
    const { order, move, store } = await openBoard({ view, onMove: respond });

    await expect(move(1).unwrap()).rejects.toBeDefined();

    expect(order()).toEqual(ORIGINAL_ORDER);
    const card = selectBoardState(store.getState(), BOARD_ID)?.cards.entities[first.id];
    expect(card).toMatchObject({ columnId: COLUMN_BACKLOG, version: 1 });
    expect(selectIsCardPending(store.getState(), first.id)).toBe(false);
  });

  it('откатывает перемещение при обрыве сети', async () => {
    const { order, move } = await openBoard({
      view,
      onMove: () => Promise.reject(new TypeError('network down')),
    });

    await expect(move(1).unwrap()).rejects.toBeDefined();

    expect(order()).toEqual(ORIGINAL_ORDER);
  });

  it('откатывает перемещение, если сервер не ответил за таймаут', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      const { order, move, store } = await openBoard({
        view,
        onMove: ({ signal }) =>
          new Promise<Response>((_resolve, reject) => {
            signal.addEventListener('abort', () => {
              // eslint-disable-next-line @typescript-eslint/prefer-promise-reject-errors
              reject(signal.reason);
            });
          }),
      });

      const request = move(1);
      await vi.waitFor(() => {
        expect(order()?.[COLUMN_TODO]).toEqual([inTodo.id, first.id]);
      });
      await act(async () => {
        await vi.advanceTimersByTimeAsync(CARD_REQUEST_TIMEOUT_MS);
      });
      await expect(request.unwrap()).rejects.toMatchObject({ status: 'TIMEOUT_ERROR' });

      expect(order()).toEqual(ORIGINAL_ORDER);
      expect(selectIsCardPending(store.getState(), first.id)).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it('при конфликте версии перечитывает доску', async () => {
    const { calls, move } = await openBoard({
      view,
      onMove: () => apiError(409, 'VERSION_CONFLICT'),
    });

    await expect(move(1).unwrap()).rejects.toBeDefined();

    await vi.waitFor(() => {
      expect(calls.filter((call) => call.path === `/boards/${BOARD_ID}`)).toHaveLength(2);
    });
  });

  it.each([
    ['422 лимит колонки', () => apiError(422, 'WIP_LIMIT_EXCEEDED')],
    ['403 нет прав', () => jsonResponse(403, {})],
    ['обрыв сети', () => Promise.reject(new TypeError('network down'))],
  ])(
    'при отказе (%s) тоже перечитывает доску: откат по индексам мог разойтись с кэшем',
    async (_name, respond) => {
      const { calls, move } = await openBoard({ view, onMove: respond });

      await expect(move(1).unwrap()).rejects.toBeDefined();

      await vi.waitFor(() => {
        expect(calls.filter((call) => call.path === `/boards/${BOARD_ID}`)).toHaveLength(2);
      });
    },
  );
});

describe('moveCard: пересекающиеся изменения кэша до отказа', () => {
  const fourth = makeCard(4, COLUMN_BACKLOG);
  const secondInTodo = movedCard(second, COLUMN_TODO, 'r00003m');

  function hasNoDuplicates(ids: readonly string[] | undefined): boolean {
    return ids !== undefined && new Set(ids).size === ids.length;
  }

  function serverBoard(todoCards: readonly Card[], backlogCards: readonly Card[]) {
    return makeBoardView(columns, [...backlogCards, ...todoCards]);
  }

  it('две оптимистичные записи подряд, первая отклонена: порядок как на сервере, без дублей', async () => {
    let current = makeBoardView(columns, [first, second, inTodo]);
    const firstRequest: { fail?: () => void } = {};
    let moveCalls = 0;
    const { order, store, calls } = await openBoard({
      get view() {
        return current;
      },
      onMove: () => {
        moveCalls += 1;
        if (moveCalls === 1) {
          return new Promise<Response>((resolve) => {
            firstRequest.fail = () => {
              resolve(apiError(500, 'INTERNAL'));
            };
          });
        }
        current = serverBoard([inTodo, secondInTodo], [first]);
        return jsonResponse(200, secondInTodo);
      },
    });
    const moveToTodo = (cardId: string, index: number, afterCardId: string) =>
      store.dispatch(
        cardsApi.endpoints.moveCard.initiate({
          boardId: BOARD_ID,
          cardId,
          index,
          request: { toColumnId: COLUMN_TODO, afterCardId, expectedVersion: 1 },
        }),
      );

    const firstMove = moveToTodo(first.id, 1, inTodo.id);
    await vi.waitFor(() => {
      expect(firstRequest.fail).toBeDefined();
    });
    await moveToTodo(second.id, 2, inTodo.id).unwrap();
    firstRequest.fail?.();
    await expect(firstMove.unwrap()).rejects.toBeDefined();

    await vi.waitFor(() => {
      expect(calls.filter((call) => call.path === `/boards/${BOARD_ID}`)).toHaveLength(2);
    });
    await vi.waitFor(() => {
      expect(order()).toEqual({
        [COLUMN_BACKLOG]: [first.id],
        [COLUMN_TODO]: [inTodo.id, second.id],
      });
    });
    const ids = Object.values(order() ?? {}).flat();
    expect(hasNoDuplicates(ids)).toBe(true);
  });

  it('между оптимистичным переносом и отказом пришло чужое card.moved той же колонки', async () => {
    let current = makeBoardView(columns, [first, second, fourth, inTodo]);
    const pending: { fail?: () => void } = {};
    const { order, store, calls } = await openBoard({
      get view() {
        return current;
      },
      onMove: () =>
        new Promise<Response>((resolve) => {
          pending.fail = () => {
            resolve(apiError(500, 'INTERNAL'));
          };
        }),
    });

    const request = store.dispatch(
      cardsApi.endpoints.moveCard.initiate({
        boardId: BOARD_ID,
        cardId: first.id,
        index: 1,
        request: { toColumnId: COLUMN_TODO, afterCardId: inTodo.id, expectedVersion: 1 },
      }),
    );
    await vi.waitFor(() => {
      expect(pending.fail).toBeDefined();
    });
    current = serverBoard([inTodo, secondInTodo], [first, fourth]);
    act(() => {
      store.dispatch(
        boardApi.util.updateQueryData('getBoard', BOARD_ID, (draft) => {
          applyRemoteCard(draft, secondInTodo);
        }),
      );
    });
    pending.fail?.();
    await expect(request.unwrap()).rejects.toBeDefined();

    await vi.waitFor(() => {
      expect(calls.filter((call) => call.path === `/boards/${BOARD_ID}`)).toHaveLength(2);
    });
    await vi.waitFor(() => {
      expect(order()).toEqual({
        [COLUMN_BACKLOG]: [first.id, fourth.id],
        [COLUMN_TODO]: [inTodo.id, second.id],
      });
    });
    expect(hasNoDuplicates(Object.values(order() ?? {}).flat())).toBe(true);
  });
});

describe('updateCard', () => {
  const update = (store: Awaited<ReturnType<typeof openBoard>>['store']) =>
    store.dispatch(
      cardsApi.endpoints.updateCard.initiate({
        boardId: BOARD_ID,
        cardId: first.id,
        request: { title: 'Новое название', labels: ['api'], expectedVersion: 1 },
      }),
    );

  it('показывает правку сразу, а версию берёт из ответа сервера', async () => {
    const saved = { ...first, title: 'Новое название', labels: ['api'], version: 2 };
    const { store, calls } = await openBoard({ view, onUpdate: () => jsonResponse(200, saved) });

    await update(store).unwrap();

    expect(selectBoardState(store.getState(), BOARD_ID)?.cards.entities[first.id]).toMatchObject({
      title: 'Новое название',
      labels: ['api'],
      version: 2,
    });
    expect(writeCalls(calls)[0]).toMatchObject({
      method: 'PATCH',
      body: { title: 'Новое название', labels: ['api'], expectedVersion: 1 },
    });
  });

  it('возвращает прежние значения при отказе', async () => {
    const { store } = await openBoard({ view, onUpdate: () => apiError(409, 'VERSION_CONFLICT') });

    await expect(update(store).unwrap()).rejects.toBeDefined();

    expect(selectBoardState(store.getState(), BOARD_ID)?.cards.entities[first.id]).toMatchObject({
      title: first.title,
      labels: [],
      version: 1,
    });
  });
});

describe('createCard', () => {
  const create = (store: Awaited<ReturnType<typeof openBoard>>['store']) =>
    store.dispatch(
      cardsApi.endpoints.createCard.initiate({
        boardId: BOARD_ID,
        request: { columnId: COLUMN_TODO, title: 'Новая', description: '', afterCardId: inTodo.id },
      }),
    );

  it('добавляет карточку по ответу сервера, ранг и номер выдаёт сервер', async () => {
    const created = makeCard(9, COLUMN_TODO, { title: 'Новая', rank: 'r99999' });
    const { store, order } = await openBoard({ view, onCreate: () => jsonResponse(200, created) });

    await create(store).unwrap();

    expect(order()?.[COLUMN_TODO]).toEqual([inTodo.id, created.id]);
    expect(selectBoardState(store.getState(), BOARD_ID)?.cards.entities[created.id]?.key).toBe(
      'OMNI-9',
    );
  });

  it('при отказе доска остаётся прежней', async () => {
    const { store, order } = await openBoard({
      view,
      onCreate: () => apiError(422, 'WIP_LIMIT_EXCEEDED'),
    });

    await expect(create(store).unwrap()).rejects.toBeDefined();

    expect(order()).toEqual(ORIGINAL_ORDER);
  });
});
