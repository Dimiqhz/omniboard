import { CURSOR_COORDINATE_LIMIT, REALTIME_SCHEMA_VERSION } from '@omniboard/contracts';
import { createRealtimeClient, type RealtimeClient } from '../realtime/realtime-client';
import { createAppStore } from '../store/store';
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
  MEMBER_MAXIM,
  movedCard,
  uuid,
} from '../test/board-fixtures';
import { createFakeConnection } from '../test/fake-socket';
import {
  BOARD_ROOM,
  cardMovedEvent,
  cardSignalEvent,
  cursorMovedEvent,
  presenceJoinedEvent,
  presenceLeftEvent,
  presenceSnapshotEvent,
} from '../test/realtime-events';
import { boardApi } from './board-api';
import {
  createBoardRealtime,
  CURSOR_SEND_INTERVAL_MS,
  SIGNAL_COALESCE_MS,
  type BoardRealtime,
} from './board-realtime';
import { selectBoardState } from './board-selectors';

const first = makeCard(1, COLUMN_BACKLOG, { title: 'Экспорт отчёта в CSV' });
const second = makeCard(2, COLUMN_BACKLOG, { title: 'Журнал действий' });
const view = makeBoardView(DEFAULT_COLUMNS, [first, second]);

const ANNA = { connectionId: 'conn-anna', userId: MEMBER_ANNA, displayName: 'Анна Соколова' };
const ANNA_SECOND_TAB = { ...ANNA, connectionId: 'conn-anna-2' };
const MAXIM = { connectionId: 'conn-maxim', userId: MEMBER_MAXIM, displayName: 'Максим Одинцов' };
const ME = { connectionId: 'conn-me', userId: uuid(23), displayName: 'Игорь Волков' };

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

async function setup() {
  const api = createBoardApi({ view });
  const store = createAppStore(api.environment);
  const subscription = store.dispatch(boardApi.endpoints.getBoard.initiate(BOARD_ID));
  await subscription;
  const connection = createFakeConnection();
  const client: RealtimeClient = createRealtimeClient({
    url: api.environment.apiOrigin,
    getAccessToken: () => 'token',
    refreshAccess: () => Promise.resolve(true),
    connect: connection.connector,
  });
  const realtime = createBoardRealtime({ boardId: BOARD_ID, client, dispatch: store.dispatch });
  realtime.start();
  const boardReads = () =>
    api.calls.filter((call) => call.method === 'GET' && call.path === `/boards/${BOARD_ID}`).length;
  const cardOf = (id: string) => selectBoardState(store.getState(), BOARD_ID)?.cards.entities[id];
  const idsOf = (columnId: string) =>
    selectBoardState(store.getState(), BOARD_ID)?.cardIdsByColumn[columnId];
  const settle = async (ms = SIGNAL_COALESCE_MS) => {
    await vi.advanceTimersByTimeAsync(ms);
  };
  return { ...connection, api, store, client, realtime, boardReads, cardOf, idsOf, settle };
}

type Setup = Awaited<ReturnType<typeof setup>>;

function joinRoom({ socket }: Setup, others = [ANNA]) {
  socket.serverConnects();
  socket.serverEmits('presence.snapshot', presenceSnapshotEvent([ME, ...others]));
}

describe('board realtime: room', () => {
  it('opens the connection and joins the board room once connected', async () => {
    const { socket, boardReads } = await setup();
    expect(socket.connectCalls).toBe(1);
    expect(socket.emittedOf('room.join')).toEqual([]);
    socket.serverConnects();
    expect(socket.emittedOf('room.join')).toEqual([
      { v: REALTIME_SCHEMA_VERSION, room: BOARD_ROOM },
    ]);
    expect(boardReads()).toBe(1);
  });

  it('joins at once when the shared connection is already open', async () => {
    const context = await setup();
    context.socket.serverConnects();
    context.realtime.dispose();
    const again = createBoardRealtime({
      boardId: BOARD_ID,
      client: context.client,
      dispatch: context.store.dispatch,
    });
    expect(context.socket.emittedOf('room.join')).toHaveLength(1);
    again.start();
    expect(context.socket.emittedOf('room.join')).toHaveLength(2);
    again.dispose();
  });

  it('joins the room again and rereads the board after a reconnect', async () => {
    const context = await setup();
    const { socket, boardReads, settle } = context;
    socket.serverConnects();
    await settle();
    expect(boardReads()).toBe(1);
    socket.serverDrops('transport close');
    socket.serverConnects();
    await settle();
    expect(socket.emittedOf('room.join')).toHaveLength(2);
    expect(boardReads()).toBe(2);
  });

  it('can be started again after dispose and then shows nobody until a new snapshot', async () => {
    const context = await setup();
    joinRoom(context);
    context.realtime.dispose();
    expect(context.realtime.presence.getSnapshot()).toEqual([]);
    context.realtime.start();
    expect(context.socket.emittedOf('room.join')).toHaveLength(2);
    context.socket.serverEmits('presence.snapshot', presenceSnapshotEvent([ME, MAXIM]));
    expect(context.realtime.presence.getSnapshot()).toHaveLength(2);
  });

  it('starts only once however many times start is called', async () => {
    const context = await setup();
    context.realtime.start();
    context.socket.serverConnects();
    expect(context.socket.emittedOf('room.join')).toHaveLength(1);
  });

  it('leaves the room on dispose and ignores later events', async () => {
    const context = await setup();
    const { socket, realtime, idsOf, settle } = context;
    joinRoom(context);
    realtime.dispose();
    expect(socket.emittedOf('room.leave')).toEqual([
      { v: REALTIME_SCHEMA_VERSION, room: BOARD_ROOM },
    ]);
    socket.serverEmits('card.moved', cardMovedEvent(movedCard(first, COLUMN_TODO, 'b1')));
    await settle();
    expect(idsOf(COLUMN_TODO)).toEqual([]);
  });
});

describe('board realtime: other people moves', () => {
  it('puts a moved card into its new column by rank', async () => {
    const context = await setup();
    const { socket, cardOf, idsOf } = context;
    joinRoom(context);
    const moved = movedCard(first, COLUMN_DOING, 'c1');
    socket.serverEmits('card.moved', cardMovedEvent(moved));
    expect(cardOf(first.id)).toEqual(moved);
    expect(idsOf(COLUMN_BACKLOG)).toEqual([second.id]);
    expect(idsOf(COLUMN_DOING)).toEqual([first.id]);
  });

  it('does not let a stale event overwrite a newer card', async () => {
    const context = await setup();
    const { socket, cardOf } = context;
    joinRoom(context);
    const newer = { ...movedCard(first, COLUMN_DOING, 'c1'), version: 5 };
    socket.serverEmits('card.moved', cardMovedEvent(newer));
    socket.serverEmits(
      'card.moved',
      cardMovedEvent({ ...movedCard(first, COLUMN_TODO, 'b1'), version: 4 }),
    );
    expect(cardOf(first.id)).toEqual(newer);
  });

  it('ignores the echo of a move that is already in the cache', async () => {
    const context = await setup();
    const { socket, cardOf, idsOf, store } = context;
    joinRoom(context);
    const before = selectBoardState(store.getState(), BOARD_ID);
    socket.serverEmits('card.moved', cardMovedEvent({ ...first }));
    expect(selectBoardState(store.getState(), BOARD_ID)).toBe(before);
    expect(cardOf(first.id)).toEqual(first);
    expect(idsOf(COLUMN_BACKLOG)).toEqual([first.id, second.id]);
  });

  it('rereads the board when the card moved into a column the client does not know', async () => {
    const context = await setup();
    const { socket, boardReads, settle } = context;
    joinRoom(context);
    socket.serverEmits('card.moved', cardMovedEvent(movedCard(first, uuid(99), 'z')));
    await settle();
    expect(boardReads()).toBe(2);
  });

  it('ignores a move of another board', async () => {
    const context = await setup();
    const { socket, cardOf, boardReads, settle } = context;
    joinRoom(context);
    socket.serverEmits(
      'card.moved',
      cardMovedEvent(movedCard(first, COLUMN_DOING, 'c1'), uuid(77)),
    );
    await settle();
    expect(cardOf(first.id)).toEqual(first);
    expect(boardReads()).toBe(1);
  });

  it('drops a card.moved event that breaks the contract', async () => {
    const context = await setup();
    const { socket, cardOf } = context;
    joinRoom(context);
    socket.serverEmits('card.moved', {
      ...cardMovedEvent(movedCard(first, COLUMN_DOING, 'c1')),
      extra: 1,
    });
    socket.serverEmits('card.moved', {
      ...cardMovedEvent(first),
      card: { ...first, version: 'x' },
    });
    expect(cardOf(first.id)).toEqual(first);
  });
});

describe('board realtime: signals', () => {
  it.each([
    ['card.created', cardSignalEvent(uuid(1500))],
    ['card.updated', cardSignalEvent(first.id)],
    ['card.deleted', cardSignalEvent(first.id)],
    ['column.created', { v: REALTIME_SCHEMA_VERSION, boardId: BOARD_ID, columnId: uuid(14) }],
    ['column.updated', { v: REALTIME_SCHEMA_VERSION, boardId: BOARD_ID, columnId: COLUMN_TODO }],
    ['column.deleted', { v: REALTIME_SCHEMA_VERSION, boardId: BOARD_ID, columnId: COLUMN_TODO }],
    ['board.renamed', { v: REALTIME_SCHEMA_VERSION, boardId: BOARD_ID }],
    ['board.deleted', { v: REALTIME_SCHEMA_VERSION, boardId: BOARD_ID }],
  ])('%s makes the board be read again', async (name, payload) => {
    const context = await setup();
    joinRoom(context);
    context.socket.serverEmits(name, payload);
    await context.settle();
    expect(context.boardReads()).toBe(2);
  });

  it('turns a burst of signals into one reread', async () => {
    const context = await setup();
    joinRoom(context);
    for (let index = 0; index < 20; index += 1) {
      context.socket.serverEmits('card.created', cardSignalEvent(uuid(1600 + index)));
    }
    await context.settle(SIGNAL_COALESCE_MS - 1);
    expect(context.boardReads()).toBe(1);
    await context.settle(1);
    expect(context.boardReads()).toBe(2);
  });

  it('ignores a signal of another board', async () => {
    const context = await setup();
    joinRoom(context);
    context.socket.serverEmits('card.updated', cardSignalEvent(first.id, uuid(77)));
    await context.settle();
    expect(context.boardReads()).toBe(1);
  });

  it('does not reread after dispose', async () => {
    const context = await setup();
    joinRoom(context);
    context.socket.serverEmits('card.updated', cardSignalEvent(first.id));
    context.realtime.dispose();
    await context.settle();
    expect(context.boardReads()).toBe(1);
  });
});

describe('board realtime: presence', () => {
  const names = (realtime: BoardRealtime) =>
    realtime.presence.getSnapshot().map((user) => user.name);

  it('starts empty and follows snapshot, joined and left', async () => {
    const context = await setup();
    const { socket, realtime } = context;
    expect(realtime.presence.getSnapshot()).toEqual([]);
    joinRoom(context);
    expect(names(realtime)).toEqual(['Игорь Волков', 'Анна Соколова']);
    socket.serverEmits('presence.joined', presenceJoinedEvent(MAXIM));
    expect(names(realtime)).toEqual(['Игорь Волков', 'Анна Соколова', 'Максим Одинцов']);
    socket.serverEmits('presence.left', presenceLeftEvent(ANNA.connectionId));
    expect(names(realtime)).toEqual(['Игорь Волков', 'Максим Одинцов']);
  });

  it('shows a person with two tabs once and keeps them until the last tab closes', async () => {
    const context = await setup();
    const { socket, realtime } = context;
    joinRoom(context, [ANNA, ANNA_SECOND_TAB]);
    expect(realtime.presence.getSnapshot().filter((user) => user.id === MEMBER_ANNA)).toHaveLength(
      1,
    );
    socket.serverEmits('presence.left', presenceLeftEvent(ANNA.connectionId));
    expect(names(realtime)).toContain('Анна Соколова');
    socket.serverEmits('presence.left', presenceLeftEvent(ANNA_SECOND_TAB.connectionId));
    expect(names(realtime)).not.toContain('Анна Соколова');
  });

  it('replaces the list with a new snapshot', async () => {
    const context = await setup();
    joinRoom(context);
    context.socket.serverEmits('presence.snapshot', presenceSnapshotEvent([ME, MAXIM]));
    expect(names(context.realtime)).toEqual(['Игорь Волков', 'Максим Одинцов']);
  });

  it('ignores presence of another room', async () => {
    const context = await setup();
    joinRoom(context);
    const otherRoom = { kind: 'board', id: uuid(77) } as const;
    context.socket.serverEmits('presence.joined', presenceJoinedEvent(MAXIM, otherRoom));
    context.socket.serverEmits('presence.snapshot', presenceSnapshotEvent([MAXIM], otherRoom));
    expect(names(context.realtime)).toEqual(['Игорь Волков', 'Анна Соколова']);
  });

  it('empties the list when the connection drops', async () => {
    const context = await setup();
    joinRoom(context);
    context.socket.serverDrops('transport close');
    expect(context.realtime.presence.getSnapshot()).toEqual([]);
  });

  it('notifies subscribers of every change and stops after unsubscribe', async () => {
    const context = await setup();
    const listener = vi.fn<() => void>();
    const unsubscribe = context.realtime.presence.subscribe(listener);
    joinRoom(context);
    expect(listener).toHaveBeenCalledTimes(1);
    unsubscribe();
    context.socket.serverEmits('presence.joined', presenceJoinedEvent(MAXIM));
    expect(listener).toHaveBeenCalledTimes(1);
  });
});

describe('board realtime: remote cursors', () => {
  it('shows the cursor of a participant under their name', async () => {
    const context = await setup();
    joinRoom(context);
    context.socket.serverEmits('cursor.moved', cursorMovedEvent(ANNA.connectionId, 120.5, 40));
    expect(context.realtime.cursors.getSnapshot()).toEqual([
      { connectionId: ANNA.connectionId, name: 'Анна Соколова', x: 120.5, y: 40 },
    ]);
  });

  it('moves one cursor instead of adding another', async () => {
    const context = await setup();
    joinRoom(context);
    context.socket.serverEmits('cursor.moved', cursorMovedEvent(ANNA.connectionId, 1, 1));
    context.socket.serverEmits('cursor.moved', cursorMovedEvent(ANNA.connectionId, 2, 3));
    expect(context.realtime.cursors.getSnapshot()).toEqual([
      { connectionId: ANNA.connectionId, name: 'Анна Соколова', x: 2, y: 3 },
    ]);
  });

  it('hides a cursor after its ttl and restarts the ttl on every move', async () => {
    const context = await setup();
    joinRoom(context);
    context.socket.serverEmits('cursor.moved', cursorMovedEvent(ANNA.connectionId, 1, 1, 5000));
    await context.settle(4000);
    context.socket.serverEmits('cursor.moved', cursorMovedEvent(ANNA.connectionId, 2, 2, 5000));
    await context.settle(4000);
    expect(context.realtime.cursors.getSnapshot()).toHaveLength(1);
    await context.settle(1000);
    expect(context.realtime.cursors.getSnapshot()).toEqual([]);
  });

  it('takes the ttl from the event', async () => {
    const context = await setup();
    joinRoom(context);
    context.socket.serverEmits('cursor.moved', cursorMovedEvent(ANNA.connectionId, 1, 1, 800));
    await context.settle(799);
    expect(context.realtime.cursors.getSnapshot()).toHaveLength(1);
    await context.settle(1);
    expect(context.realtime.cursors.getSnapshot()).toEqual([]);
  });

  it('ignores a cursor of a connection that presence did not name', async () => {
    const context = await setup();
    joinRoom(context);
    context.socket.serverEmits('cursor.moved', cursorMovedEvent('conn-unknown', 1, 1));
    expect(context.realtime.cursors.getSnapshot()).toEqual([]);
  });

  it('ignores a cursor of another room', async () => {
    const context = await setup();
    joinRoom(context);
    const otherRoom = { kind: 'board', id: uuid(77) } as const;
    context.socket.serverEmits(
      'cursor.moved',
      cursorMovedEvent(ANNA.connectionId, 1, 1, 5000, otherRoom),
    );
    expect(context.realtime.cursors.getSnapshot()).toEqual([]);
  });

  it('removes the cursor of a participant who left', async () => {
    const context = await setup();
    joinRoom(context);
    context.socket.serverEmits('cursor.moved', cursorMovedEvent(ANNA.connectionId, 1, 1));
    context.socket.serverEmits('presence.left', presenceLeftEvent(ANNA.connectionId));
    expect(context.realtime.cursors.getSnapshot()).toEqual([]);
  });

  it('removes cursors of connections missing from a new snapshot', async () => {
    const context = await setup();
    joinRoom(context, [ANNA, MAXIM]);
    context.socket.serverEmits('cursor.moved', cursorMovedEvent(ANNA.connectionId, 1, 1));
    context.socket.serverEmits('cursor.moved', cursorMovedEvent(MAXIM.connectionId, 2, 2));
    context.socket.serverEmits('presence.snapshot', presenceSnapshotEvent([ME, MAXIM]));
    expect(context.realtime.cursors.getSnapshot().map((cursor) => cursor.name)).toEqual([
      'Максим Одинцов',
    ]);
  });

  it('removes all cursors when the connection drops', async () => {
    const context = await setup();
    joinRoom(context);
    context.socket.serverEmits('cursor.moved', cursorMovedEvent(ANNA.connectionId, 1, 1));
    context.socket.serverDrops('transport close');
    expect(context.realtime.cursors.getSnapshot()).toEqual([]);
  });
});

describe('board realtime: own cursor', () => {
  const sent = ({ socket }: Setup) => socket.emittedOf('cursor.move');

  it('sends the first position at once', async () => {
    const context = await setup();
    joinRoom(context);
    context.realtime.moveCursor(10, 20);
    expect(sent(context)).toEqual([{ v: REALTIME_SCHEMA_VERSION, room: BOARD_ROOM, x: 10, y: 20 }]);
  });

  it('sends at most once per 50 ms and ends on the last position', async () => {
    const context = await setup();
    joinRoom(context);
    for (let step = 0; step < 10; step += 1) {
      context.realtime.moveCursor(step, step);
      await context.settle(10);
    }
    await context.settle(CURSOR_SEND_INTERVAL_MS);
    const positions = sent(context);
    expect(positions.length).toBeLessThanOrEqual(3);
    expect(positions.at(-1)).toMatchObject({ x: 9, y: 9 });
  });

  it('does not send while alone in the room', async () => {
    const context = await setup();
    joinRoom(context, []);
    context.realtime.moveCursor(10, 20);
    await context.settle(CURSOR_SEND_INTERVAL_MS);
    expect(sent(context)).toEqual([]);
  });

  it('does not send before the room is joined or after the connection dropped', async () => {
    const context = await setup();
    context.realtime.moveCursor(1, 1);
    joinRoom(context);
    context.socket.serverDrops('transport close');
    context.realtime.moveCursor(2, 2);
    await context.settle(CURSOR_SEND_INTERVAL_MS);
    expect(sent(context)).toEqual([]);
  });

  it('keeps coordinates inside the limit of the contract and drops non-finite ones', async () => {
    const context = await setup();
    joinRoom(context);
    context.realtime.moveCursor(CURSOR_COORDINATE_LIMIT * 3, -CURSOR_COORDINATE_LIMIT * 3);
    await context.settle(CURSOR_SEND_INTERVAL_MS);
    context.realtime.moveCursor(Number.NaN, 5);
    context.realtime.moveCursor(5, Number.POSITIVE_INFINITY);
    await context.settle(CURSOR_SEND_INTERVAL_MS);
    expect(sent(context)).toEqual([
      {
        v: REALTIME_SCHEMA_VERSION,
        room: BOARD_ROOM,
        x: CURSOR_COORDINATE_LIMIT,
        y: -CURSOR_COORDINATE_LIMIT,
      },
    ]);
  });

  it('does not send a pending position after dispose', async () => {
    const context = await setup();
    joinRoom(context);
    context.realtime.moveCursor(1, 1);
    context.realtime.moveCursor(2, 2);
    context.realtime.dispose();
    await context.settle(CURSOR_SEND_INTERVAL_MS);
    expect(sent(context)).toHaveLength(1);
  });
});
