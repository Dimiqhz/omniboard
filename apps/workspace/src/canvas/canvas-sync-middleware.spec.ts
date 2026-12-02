import { REALTIME_SCHEMA_VERSION, type CanvasOperation } from '@omniboard/contracts';
import {
  BILLING,
  CANVAS_ID,
  CANVAS_ROOM,
  GATEWAY,
  ORDERS_DB,
  OTHER_CANVAS_ID,
  canvasChangedEvent,
  canvasJoinAck,
  canvasResetEvent,
  createCanvasHarness,
  makeChangeset,
  makeDocument,
  makeNode,
  makeView,
  opId,
  type CanvasHarness,
} from '../test/canvas-fixtures';
import { createAppStore } from '../store/store';
import {
  CANVAS_GAP_TIMEOUT_MS,
  CANVAS_JOIN_TIMEOUT_MS,
  CANVAS_SEND_WINDOW_MS,
  CANVAS_SENDS_PER_WINDOW,
} from './canvas-sync-middleware';
import {
  canvasClosed,
  canvasOpened,
  operationSubmitted,
  selectCanvasDocument,
  selectCanvasEntry,
} from './canvas-sync.slice';

const gateway = makeNode(GATEWAY, { label: 'Шлюз' });
const billing = makeNode(BILLING, { label: 'Биллинг' });
const orders = makeNode(ORDERS_DB, { kind: 'database', label: 'Заказы' });
const base = makeDocument([gateway, billing]);

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

const settle = async (ms = 0) => {
  await vi.advanceTimersByTimeAsync(ms);
};

async function openCanvas(harness: CanvasHarness, options: { connect?: boolean } = {}) {
  harness.store.dispatch(canvasOpened(CANVAS_ID));
  if (options.connect !== false) harness.socket.serverConnects();
  await settle();
}

const entryOf = (harness: CanvasHarness) => {
  const entry = selectCanvasEntry(harness.store.getState(), CANVAS_ID);
  if (entry === null) throw new Error('canvas is not open');
  return entry;
};
const shownLabels = (harness: CanvasHarness) =>
  selectCanvasDocument(harness.store.getState(), CANVAS_ID).nodes.map(({ label }) => label);
const canvasReads = (harness: CanvasHarness) =>
  harness.reads.filter(({ path }) => path === `/canvases/${CANVAS_ID}`);

const rename = (nodeId: string, label: string, n: number): CanvasOperation => ({
  type: 'node.update',
  opId: opId(n),
  nodeId,
  patch: { label },
});

describe('canvas sync middleware: opening a canvas', () => {
  it('enters the room first and then reads the schema', async () => {
    const harness = createCanvasHarness(makeView(5, base));
    await openCanvas(harness);
    expect(harness.socket.ackedOf('room.join').map(({ payload }) => payload)).toEqual([
      { v: REALTIME_SCHEMA_VERSION, room: CANVAS_ROOM },
    ]);
    expect(canvasReads(harness)).toHaveLength(1);
    expect(canvasReads(harness)[0]?.joinsBefore).toBe(1);
    expect(entryOf(harness)).toMatchObject({ phase: 'ready', revision: 5 });
    expect(shownLabels(harness)).toEqual(['Шлюз', 'Биллинг']);
  });

  it('does not read the schema until the server has answered the room join', async () => {
    const harness = createCanvasHarness(makeView(5, base));
    harness.holdJoinAcks(true);
    await openCanvas(harness);
    expect(harness.socket.ackedOf('room.join')).toHaveLength(1);
    expect(harness.reads).toEqual([]);
    expect(entryOf(harness).phase).toBe('loading');
    harness.socket.ackedOf('room.join')[0]?.respond(canvasJoinAck([]));
    await settle();
    expect(canvasReads(harness)).toHaveLength(1);
    expect(entryOf(harness)).toMatchObject({ phase: 'ready', revision: 5 });
  });

  it('does not read the schema and reports no access when the server refuses the room join', async () => {
    const harness = createCanvasHarness(makeView(5, base));
    harness.holdJoinAcks(true);
    await openCanvas(harness);
    harness.socket
      .ackedOf('room.join')[0]
      ?.respond({ ok: false, error: { code: 'forbidden', message: 'Нет доступа.' } });
    await settle(CANVAS_GAP_TIMEOUT_MS * 2);
    expect(harness.reads).toEqual([]);
    expect(entryOf(harness)).toMatchObject({ phase: 'loading', snapshotFailure: 'forbidden' });
    expect(harness.socket.ackedOf('room.join')).toHaveLength(1);
  });

  it('retries the whole entry when the room join is never answered', async () => {
    const harness = createCanvasHarness(makeView(5, base));
    harness.holdJoinAcks(true);
    await openCanvas(harness);
    await settle(CANVAS_JOIN_TIMEOUT_MS);
    expect(harness.reads).toEqual([]);
    expect(entryOf(harness)).toMatchObject({ phase: 'loading', snapshotFailure: 'unavailable' });
    harness.holdJoinAcks(false);
    await settle(CANVAS_GAP_TIMEOUT_MS);
    expect(harness.socket.ackedOf('room.join')).toHaveLength(2);
    expect(canvasReads(harness)).toHaveLength(1);
    expect(entryOf(harness)).toMatchObject({ phase: 'ready', revision: 5 });
  });

  it('keeps the canvas name from the REST snapshot', async () => {
    const harness = createCanvasHarness(makeView(5, base));
    await openCanvas(harness);
    expect(entryOf(harness).name).toBe('Платёжный контур');
  });

  it('opens the connection and reads nothing until the socket is connected', async () => {
    const harness = createCanvasHarness(makeView(5, base));
    await openCanvas(harness, { connect: false });
    expect(harness.socket.connectCalls).toBe(1);
    expect(harness.reads).toEqual([]);
    expect(entryOf(harness).phase).toBe('loading');
    harness.socket.serverConnects();
    await settle();
    expect(entryOf(harness).phase).toBe('ready');
  });

  it('joins and reads at once when the shared connection is already open', async () => {
    const harness = createCanvasHarness(makeView(2, base));
    harness.socket.serverConnects();
    await openCanvas(harness, { connect: false });
    expect(harness.socket.ackedOf('room.join')).toHaveLength(1);
    expect(entryOf(harness).revision).toBe(2);
  });

  it('leaves the room and stops applying events when the canvas is closed', async () => {
    const harness = createCanvasHarness(makeView(5, base));
    await openCanvas(harness);
    harness.store.dispatch(canvasClosed(CANVAS_ID));
    expect(harness.socket.emittedOf('room.leave')).toEqual([
      { v: REALTIME_SCHEMA_VERSION, room: CANVAS_ROOM },
    ]);
    harness.socket.serverEmits('canvas.changed', canvasChangedEvent(makeChangeset(6)));
    expect(selectCanvasEntry(harness.store.getState(), CANVAS_ID)).toBeNull();
  });

  it('ignores events of another canvas', async () => {
    const harness = createCanvasHarness(makeView(5, base));
    await openCanvas(harness);
    harness.socket.serverEmits(
      'canvas.changed',
      canvasChangedEvent(makeChangeset(6, { canvasId: OTHER_CANVAS_ID, upsertedNodes: [orders] })),
    );
    harness.socket.serverEmits(
      'canvas.reset',
      canvasResetEvent(9, makeDocument(), OTHER_CANVAS_ID),
    );
    expect(entryOf(harness)).toMatchObject({ revision: 5, buffer: [] });
    expect(shownLabels(harness)).toEqual(['Шлюз', 'Биллинг']);
  });

  it('reads the schema over REST without a realtime client and refuses to send operations', async () => {
    const harness = createCanvasHarness(makeView(4, base));
    const store = createAppStore(harness.environment);
    store.dispatch(canvasOpened(CANVAS_ID));
    await settle();
    expect(selectCanvasEntry(store.getState(), CANVAS_ID)?.revision).toBe(4);
    store.dispatch(
      operationSubmitted({ canvasId: CANVAS_ID, operation: rename(GATEWAY, 'API-шлюз', 1) }),
    );
    const entry = selectCanvasEntry(store.getState(), CANVAS_ID);
    expect(entry?.pending).toEqual([]);
    expect(entry?.lastRejection).toEqual({ opId: opId(1), code: 'connection_lost' });
  });
});

describe('canvas sync middleware: changesets from the room', () => {
  it('applies a changeset that carries the next revision', async () => {
    const harness = createCanvasHarness(makeView(5, base));
    await openCanvas(harness);
    harness.socket.serverEmits(
      'canvas.changed',
      canvasChangedEvent(makeChangeset(6, { upsertedNodes: [orders] })),
    );
    expect(entryOf(harness).revision).toBe(6);
    expect(shownLabels(harness)).toEqual(['Шлюз', 'Биллинг', 'Заказы']);
  });

  it('applies by revision, not by arrival, and does not reread when the gap closes in time', async () => {
    const harness = createCanvasHarness(makeView(5, base));
    await openCanvas(harness);
    harness.socket.serverEmits(
      'canvas.changed',
      canvasChangedEvent(makeChangeset(7, { removedNodeIds: [BILLING] })),
    );
    expect(entryOf(harness).revision).toBe(5);
    await settle(CANVAS_GAP_TIMEOUT_MS - 1);
    harness.socket.serverEmits(
      'canvas.changed',
      canvasChangedEvent(makeChangeset(6, { upsertedNodes: [orders] })),
    );
    expect(entryOf(harness).revision).toBe(7);
    await settle(CANVAS_GAP_TIMEOUT_MS * 2);
    expect(canvasReads(harness)).toHaveLength(1);
    expect(shownLabels(harness)).toEqual(['Шлюз', 'Заказы']);
  });

  it('rereads the schema when the gap is not closed in time: joins first, then reads, then drops what the snapshot contains', async () => {
    const harness = createCanvasHarness(makeView(5, base));
    await openCanvas(harness);
    harness.serve(makeView(8, makeDocument([gateway, orders])));
    harness.socket.serverEmits(
      'canvas.changed',
      canvasChangedEvent(makeChangeset(7, { removedNodeIds: [BILLING] })),
    );
    harness.socket.serverEmits(
      'canvas.changed',
      canvasChangedEvent(makeChangeset(9, { upsertedNodes: [{ ...gateway, label: 'API-шлюз' }] })),
    );
    await settle(CANVAS_GAP_TIMEOUT_MS - 1);
    expect(canvasReads(harness)).toHaveLength(1);
    await settle(1);
    expect(canvasReads(harness)).toHaveLength(2);
    expect(harness.socket.ackedOf('room.join')).toHaveLength(2);
    expect(canvasReads(harness)[1]?.joinsBefore).toBe(2);
    expect(entryOf(harness)).toMatchObject({ phase: 'ready', revision: 9, buffer: [] });
    expect(shownLabels(harness)).toEqual(['API-шлюз', 'Заказы']);
  });

  it('rereads when an acknowledgement names a revision whose changeset never comes', async () => {
    const harness = createCanvasHarness(makeView(5, base));
    await openCanvas(harness);
    harness.store.dispatch(
      operationSubmitted({ canvasId: CANVAS_ID, operation: rename(GATEWAY, 'API-шлюз', 1) }),
    );
    harness.serve(makeView(6, makeDocument([{ ...gateway, label: 'API-шлюз' }, billing])));
    harness.socket.ackedOf('canvas.operation')[0]?.respond({ ok: true, data: { revision: 6 } });
    await settle(CANVAS_GAP_TIMEOUT_MS);
    expect(canvasReads(harness)).toHaveLength(2);
    expect(entryOf(harness)).toMatchObject({ revision: 6, pending: [] });
    expect(shownLabels(harness)).toEqual(['API-шлюз', 'Биллинг']);
  });

  it('replaces the document and clears pending operations on canvas.reset', async () => {
    const harness = createCanvasHarness(makeView(5, base));
    await openCanvas(harness);
    harness.store.dispatch(
      operationSubmitted({ canvasId: CANVAS_ID, operation: rename(GATEWAY, 'API-шлюз', 1) }),
    );
    harness.socket.serverEmits('canvas.reset', canvasResetEvent(6, makeDocument([orders])));
    expect(entryOf(harness)).toMatchObject({ revision: 6, pending: [] });
    expect(shownLabels(harness)).toEqual(['Заказы']);
  });
});

describe('canvas sync middleware: reconnect', () => {
  it('drops pending operations at once, then joins and rereads after the reconnect', async () => {
    const harness = createCanvasHarness(makeView(5, base));
    await openCanvas(harness);
    harness.store.dispatch(
      operationSubmitted({ canvasId: CANVAS_ID, operation: rename(GATEWAY, 'API-шлюз', 1) }),
    );
    harness.socket.serverDrops('transport close');
    expect(entryOf(harness)).toMatchObject({ phase: 'syncing', pending: [] });
    expect(shownLabels(harness)).toEqual(['Шлюз', 'Биллинг']);

    harness.serve(makeView(7, makeDocument([gateway, billing, orders])));
    harness.socket.serverConnects();
    await settle();
    expect(harness.socket.ackedOf('room.join')).toHaveLength(2);
    expect(canvasReads(harness)[1]?.joinsBefore).toBe(2);
    expect(entryOf(harness)).toMatchObject({ phase: 'ready', revision: 7 });
    expect(shownLabels(harness)).toEqual(['Шлюз', 'Биллинг', 'Заказы']);
  });

  it('applies a changeset that arrives while the schema is being reread, once the snapshot is in', async () => {
    const harness = createCanvasHarness(makeView(5, base));
    await openCanvas(harness);
    harness.socket.serverDrops('transport close');
    harness.serve(makeView(6, base));
    harness.socket.serverConnects();
    harness.socket.serverEmits(
      'canvas.changed',
      canvasChangedEvent(makeChangeset(7, { upsertedNodes: [orders] })),
    );
    await settle();
    expect(entryOf(harness)).toMatchObject({ phase: 'ready', revision: 7 });
    expect(shownLabels(harness)).toEqual(['Шлюз', 'Биллинг', 'Заказы']);
  });
});

describe('canvas sync middleware: sending operations', () => {
  it('sends the operation with the canvas id and shows it before the answer', async () => {
    const harness = createCanvasHarness(makeView(5, base));
    await openCanvas(harness);
    const operation = rename(GATEWAY, 'API-шлюз', 1);
    harness.store.dispatch(operationSubmitted({ canvasId: CANVAS_ID, operation }));
    expect(harness.socket.ackedOf('canvas.operation').map(({ payload }) => payload)).toEqual([
      { v: REALTIME_SCHEMA_VERSION, canvasId: CANVAS_ID, operation },
    ]);
    expect(shownLabels(harness)).toEqual(['API-шлюз', 'Биллинг']);
  });

  it('keeps the operation pending after a good answer and confirms it by opId when its changeset arrives', async () => {
    const harness = createCanvasHarness(makeView(5, base));
    await openCanvas(harness);
    harness.store.dispatch(
      operationSubmitted({ canvasId: CANVAS_ID, operation: rename(GATEWAY, 'API-шлюз', 1) }),
    );
    harness.socket.ackedOf('canvas.operation')[0]?.respond({ ok: true, data: { revision: 6 } });
    await settle();
    expect(entryOf(harness).pending).toHaveLength(1);
    harness.socket.serverEmits(
      'canvas.changed',
      canvasChangedEvent(
        makeChangeset(6, { opId: opId(1), upsertedNodes: [{ ...gateway, label: 'API-шлюз' }] }),
      ),
    );
    expect(entryOf(harness)).toMatchObject({ revision: 6, pending: [] });
    expect(shownLabels(harness)).toEqual(['API-шлюз', 'Биллинг']);
    await settle(CANVAS_GAP_TIMEOUT_MS * 2);
    expect(canvasReads(harness)).toHaveLength(1);
  });

  it.each(['not_found', 'forbidden', 'rate_limited', 'conflict'] as const)(
    'rolls the display back when the server answers %s',
    async (code) => {
      const harness = createCanvasHarness(makeView(5, base));
      await openCanvas(harness);
      harness.store.dispatch(
        operationSubmitted({ canvasId: CANVAS_ID, operation: rename(GATEWAY, 'API-шлюз', 1) }),
      );
      expect(shownLabels(harness)).toEqual(['API-шлюз', 'Биллинг']);
      harness.socket
        .ackedOf('canvas.operation')[0]
        ?.respond({ ok: false, error: { code, message: 'отказ' } });
      await settle();
      expect(entryOf(harness)).toMatchObject({
        revision: 5,
        pending: [],
        lastRejection: { opId: opId(1), code },
      });
      expect(shownLabels(harness)).toEqual(['Шлюз', 'Биллинг']);
    },
  );

  it('treats an answer in an unknown format as a rejection', async () => {
    const harness = createCanvasHarness(makeView(5, base));
    await openCanvas(harness);
    harness.store.dispatch(
      operationSubmitted({ canvasId: CANVAS_ID, operation: rename(GATEWAY, 'API-шлюз', 1) }),
    );
    harness.socket.ackedOf('canvas.operation')[0]?.respond('garbage');
    await settle();
    expect(entryOf(harness).pending).toEqual([]);
    expect(entryOf(harness).lastRejection?.code).toBe('invalid_payload');
  });

  it('does not send an operation while the schema is being reread', async () => {
    const harness = createCanvasHarness(makeView(5, base));
    await openCanvas(harness);
    harness.socket.serverDrops('transport close');
    harness.store.dispatch(
      operationSubmitted({ canvasId: CANVAS_ID, operation: rename(GATEWAY, 'API-шлюз', 1) }),
    );
    expect(harness.socket.ackedOf('canvas.operation')).toEqual([]);
  });
});

describe('canvas sync middleware: pacing a burst of operations', () => {
  const BURST = CANVAS_SENDS_PER_WINDOW * 2 + 5;
  const sentOpIds = (harness: CanvasHarness) =>
    harness.socket.ackedOf('canvas.operation').map(({ payload }) => {
      const { operation } = payload as { operation: CanvasOperation };
      return operation.opId;
    });
  const submitBurst = (harness: CanvasHarness) => {
    for (let n = 1; n <= BURST; n += 1) {
      harness.store.dispatch(
        operationSubmitted({
          canvasId: CANVAS_ID,
          operation: rename(GATEWAY, `Шлюз ${String(n)}`, n),
        }),
      );
    }
  };

  it('sends at most the per-window budget at once and the rest as the window moves, in submission order', async () => {
    const harness = createCanvasHarness(makeView(5, base));
    await openCanvas(harness);
    submitBurst(harness);
    expect(sentOpIds(harness)).toHaveLength(CANVAS_SENDS_PER_WINDOW);
    await settle(CANVAS_SEND_WINDOW_MS);
    expect(sentOpIds(harness)).toHaveLength(CANVAS_SENDS_PER_WINDOW * 2);
    await settle(CANVAS_SEND_WINDOW_MS);
    expect(sentOpIds(harness)).toEqual(
      Array.from({ length: BURST }, (_, index) => opId(index + 1)),
    );
  });

  it('shows every operation of the burst at once and rejects none of them', async () => {
    const harness = createCanvasHarness(makeView(5, base));
    await openCanvas(harness);
    submitBurst(harness);
    expect(entryOf(harness).pending).toHaveLength(BURST);
    await settle(CANVAS_SEND_WINDOW_MS * 3);
    expect(entryOf(harness).pending).toHaveLength(BURST);
    expect(entryOf(harness).lastRejection).toBeNull();
  });

  it('does not send queued operations that a lost connection dropped from the pending ones', async () => {
    const harness = createCanvasHarness(makeView(5, base));
    await openCanvas(harness);
    submitBurst(harness);
    harness.socket.serverDrops('transport close');
    harness.socket.serverConnects();
    await settle(CANVAS_SEND_WINDOW_MS * 3);
    expect(sentOpIds(harness)).toHaveLength(CANVAS_SENDS_PER_WINDOW);
  });
});

describe('canvas sync middleware: failed reads', () => {
  it('retries after a server error until the schema is read', async () => {
    const harness = createCanvasHarness(makeView(5, base));
    harness.failWith(500);
    await openCanvas(harness);
    expect(entryOf(harness)).toMatchObject({ phase: 'loading', snapshotFailure: 'unavailable' });
    harness.failWith(null);
    await settle(CANVAS_GAP_TIMEOUT_MS);
    expect(entryOf(harness)).toMatchObject({ phase: 'ready', revision: 5, snapshotFailure: null });
  });

  it.each([
    [403, 'forbidden'],
    [404, 'not_found'],
  ] as const)('does not retry after %s', async (status, failure) => {
    const harness = createCanvasHarness(makeView(5, base));
    harness.failWith(status);
    await openCanvas(harness);
    expect(entryOf(harness).snapshotFailure).toBe(failure);
    await settle(CANVAS_GAP_TIMEOUT_MS * 3);
    expect(canvasReads(harness)).toHaveLength(1);
  });

  it('stops retrying once the canvas is closed', async () => {
    const harness = createCanvasHarness(makeView(5, base));
    harness.failWith(500);
    await openCanvas(harness);
    harness.store.dispatch(canvasClosed(CANVAS_ID));
    await settle(CANVAS_GAP_TIMEOUT_MS * 3);
    expect(canvasReads(harness)).toHaveLength(1);
  });
});

describe('canvas sync middleware: two clients converge on the server state', () => {
  const ALICE_RENAMES = makeChangeset(6, {
    opId: opId(1),
    upsertedNodes: [{ ...gateway, label: 'API-шлюз' }],
  });
  const BOB_RETECHS = makeChangeset(7, {
    opId: opId(2),
    actorId: BILLING,
    upsertedNodes: [{ ...gateway, label: 'API-шлюз', technology: 'Envoy' }],
  });
  const BOB_RENAMES_LATER = makeChangeset(8, {
    opId: opId(3),
    actorId: BILLING,
    upsertedNodes: [{ ...gateway, label: 'Edge', technology: 'Envoy' }],
  });
  const ALICE_ADDS = makeChangeset(9, { opId: opId(4), upsertedNodes: [orders] });
  const BOB_DELETES = makeChangeset(10, { opId: opId(5), removedNodeIds: [BILLING] });
  const STREAM = [ALICE_RENAMES, BOB_RETECHS, BOB_RENAMES_LATER, ALICE_ADDS, BOB_DELETES];
  const SERVER_DOCUMENT = makeDocument([
    { ...gateway, label: 'Edge', technology: 'Envoy' },
    orders,
  ]);

  async function converge(order: readonly number[]) {
    const harness = createCanvasHarness(makeView(5, base));
    await openCanvas(harness);
    for (const index of order) {
      const changeset = STREAM[index];
      if (changeset !== undefined) {
        harness.socket.serverEmits('canvas.changed', canvasChangedEvent(changeset));
      }
    }
    await settle(CANVAS_GAP_TIMEOUT_MS * 2);
    return harness;
  }

  it('builds the same document from the stream in order, out of order and with repeats as a reload returns', async () => {
    const reload = makeView(10, SERVER_DOCUMENT);
    const inOrder = await converge([0, 1, 2, 3, 4]);
    const shuffled = await converge([4, 2, 0, 3, 1, 1, 4]);
    expect(selectCanvasDocument(inOrder.store.getState(), CANVAS_ID)).toEqual(reload.document);
    expect(selectCanvasDocument(shuffled.store.getState(), CANVAS_ID)).toEqual(reload.document);
    expect(entryOf(inOrder).revision).toBe(10);
    expect(entryOf(shuffled).revision).toBe(10);
  });

  it('falls back to a reread when part of the stream is lost and still matches the reload', async () => {
    const lossy = createCanvasHarness(makeView(5, base));
    await openCanvas(lossy);
    lossy.serve(makeView(10, SERVER_DOCUMENT));
    for (const changeset of [ALICE_RENAMES, BOB_RENAMES_LATER, BOB_DELETES]) {
      lossy.socket.serverEmits('canvas.changed', canvasChangedEvent(changeset));
    }
    await settle(CANVAS_GAP_TIMEOUT_MS);
    expect(entryOf(lossy)).toMatchObject({ phase: 'ready', revision: 10 });
    expect(selectCanvasDocument(lossy.store.getState(), CANVAS_ID)).toEqual(SERVER_DOCUMENT);
  });
});
