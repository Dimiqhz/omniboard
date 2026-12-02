import { configureStore } from '@reduxjs/toolkit';
import type { CanvasOperation } from '@omniboard/contracts';
import {
  BILLING,
  CANVAS_ID,
  GATEWAY,
  GATEWAY_TO_BILLING,
  ORDERS_DB,
  makeChangeset,
  makeDocument,
  makeEdge,
  makeNode,
  opId,
} from '../test/canvas-fixtures';
import {
  CANVAS_BUFFER_LIMIT,
  canvasClosed,
  canvasOpened,
  canvasSyncSlice,
  changesetReceived,
  connectionLost,
  documentReset,
  hasRevisionGap,
  operationAcknowledged,
  operationRejected,
  operationSubmitted,
  resyncStarted,
  selectCanvasDocument,
  selectCanvasEntry,
  snapshotLoaded,
} from './canvas-sync.slice';

const gateway = makeNode(GATEWAY, { label: 'Шлюз' });
const billing = makeNode(BILLING, { label: 'Биллинг' });
const orders = makeNode(ORDERS_DB, { kind: 'database', label: 'Заказы' });
const base = makeDocument([gateway, billing]);

function setup(revision = 5, document = base) {
  const store = configureStore({ reducer: { canvasSync: canvasSyncSlice.reducer } });
  store.dispatch(canvasOpened(CANVAS_ID));
  store.dispatch(snapshotLoaded({ canvasId: CANVAS_ID, revision, document }));
  const entry = () => {
    const current = selectCanvasEntry(store.getState(), CANVAS_ID);
    if (current === null) throw new Error('canvas is not open');
    return current;
  };
  const shown = () => selectCanvasDocument(store.getState(), CANVAS_ID);
  const labels = () => shown().nodes.map(({ label }) => label);
  return { store, entry, shown, labels };
}

const rename = (nodeId: string, label: string, n: number): CanvasOperation => ({
  type: 'node.update',
  opId: opId(n),
  nodeId,
  patch: { label },
});

describe('canvas sync: applying changesets in revision order', () => {
  it('applies the next changeset and advances the revision', () => {
    const { store, entry, shown } = setup();
    store.dispatch(changesetReceived(makeChangeset(6, { upsertedNodes: [orders] })));
    expect(entry().revision).toBe(6);
    expect(shown().nodes.map(({ id }) => id)).toEqual([GATEWAY, BILLING, ORDERS_DB]);
  });

  it('buffers a changeset that arrives ahead of its turn and applies both once the gap closes', () => {
    const { store, entry, shown } = setup();
    store.dispatch(
      changesetReceived(makeChangeset(7, { upsertedNodes: [{ ...billing, label: 'Биллинг 2' }] })),
    );
    expect(entry().revision).toBe(5);
    expect(entry().buffer.map(({ revision }) => revision)).toEqual([7]);
    expect(hasRevisionGap(entry())).toBe(true);

    store.dispatch(changesetReceived(makeChangeset(6, { upsertedNodes: [orders] })));
    expect(entry().revision).toBe(7);
    expect(entry().buffer).toEqual([]);
    expect(hasRevisionGap(entry())).toBe(false);
    expect(shown().nodes.map(({ label }) => label)).toEqual(['Шлюз', 'Биллинг 2', 'Заказы']);
  });

  it('keeps several buffered changesets in revision order whatever order they arrive in', () => {
    const { store, entry } = setup();
    for (const revision of [9, 7, 8]) {
      store.dispatch(changesetReceived(makeChangeset(revision)));
    }
    expect(entry().buffer.map(({ revision }) => revision)).toEqual([7, 8, 9]);
    store.dispatch(changesetReceived(makeChangeset(6)));
    expect(entry().revision).toBe(9);
  });

  it('ignores a changeset it has already applied', () => {
    const { store, entry } = setup();
    store.dispatch(changesetReceived(makeChangeset(6, { upsertedNodes: [orders] })));
    const before = entry();
    store.dispatch(changesetReceived(makeChangeset(6, { removedNodeIds: [GATEWAY] })));
    store.dispatch(changesetReceived(makeChangeset(3, { removedNodeIds: [GATEWAY] })));
    expect(entry()).toBe(before);
  });

  it('keeps one copy when the same ahead-of-turn changeset is delivered twice', () => {
    const { store, entry } = setup();
    store.dispatch(changesetReceived(makeChangeset(8)));
    store.dispatch(changesetReceived(makeChangeset(8)));
    expect(entry().buffer).toHaveLength(1);
  });

  it('stops buffering at the limit and keeps reporting the gap', () => {
    const { store, entry } = setup(0);
    for (let revision = 2; revision < CANVAS_BUFFER_LIMIT + 10; revision += 1) {
      store.dispatch(changesetReceived(makeChangeset(revision)));
    }
    expect(entry().buffer).toHaveLength(CANVAS_BUFFER_LIMIT);
    expect(hasRevisionGap(entry())).toBe(true);
  });

  it('reports a gap when an acknowledgement names a revision that has not arrived', () => {
    const { store, entry } = setup();
    expect(hasRevisionGap(entry())).toBe(false);
    store.dispatch(operationAcknowledged({ canvasId: CANVAS_ID, revision: 6 }));
    expect(hasRevisionGap(entry())).toBe(true);
    store.dispatch(changesetReceived(makeChangeset(6)));
    expect(hasRevisionGap(entry())).toBe(false);
  });
});

describe('canvas sync: own operations', () => {
  it('shows a pending operation at once on top of the confirmed document', () => {
    const { store, labels, entry } = setup();
    store.dispatch(
      operationSubmitted({ canvasId: CANVAS_ID, operation: rename(GATEWAY, 'API-шлюз', 1) }),
    );
    expect(labels()).toEqual(['API-шлюз', 'Биллинг']);
    expect(entry().document).toEqual(base);
  });

  it('confirms an own operation by opId when its changeset arrives', () => {
    const { store, labels, entry } = setup();
    store.dispatch(
      operationSubmitted({ canvasId: CANVAS_ID, operation: rename(GATEWAY, 'API-шлюз', 1) }),
    );
    store.dispatch(
      changesetReceived(
        makeChangeset(6, { opId: opId(1), upsertedNodes: [{ ...gateway, label: 'API-шлюз' }] }),
      ),
    );
    expect(entry().pending).toEqual([]);
    expect(entry().document.nodes[0]?.label).toBe('API-шлюз');
    expect(labels()).toEqual(['API-шлюз', 'Биллинг']);
  });

  it('keeps pending operations on top of a changeset from another user', () => {
    const { store, labels, entry } = setup();
    store.dispatch(
      operationSubmitted({ canvasId: CANVAS_ID, operation: rename(GATEWAY, 'Мой шлюз', 1) }),
    );
    store.dispatch(
      changesetReceived(
        makeChangeset(6, {
          opId: opId(77),
          upsertedNodes: [{ ...billing, label: 'Чужой биллинг' }],
        }),
      ),
    );
    expect(entry().pending).toHaveLength(1);
    expect(labels()).toEqual(['Мой шлюз', 'Чужой биллинг']);
  });

  it('keeps both edits when another user changed a different field of the same node', () => {
    const { store, shown } = setup();
    store.dispatch(
      operationSubmitted({ canvasId: CANVAS_ID, operation: rename(GATEWAY, 'Мой шлюз', 1) }),
    );
    store.dispatch(
      changesetReceived(
        makeChangeset(6, { opId: opId(77), upsertedNodes: [{ ...gateway, technology: 'Envoy' }] }),
      ),
    );
    expect(shown().nodes[0]).toMatchObject({ label: 'Мой шлюз', technology: 'Envoy' });
  });

  it('rolls the display back when the server rejects the operation', () => {
    const { store, labels, entry } = setup();
    store.dispatch(
      operationSubmitted({ canvasId: CANVAS_ID, operation: rename(GATEWAY, 'API-шлюз', 1) }),
    );
    store.dispatch(operationRejected({ canvasId: CANVAS_ID, opId: opId(1), code: 'not_found' }));
    expect(entry().pending).toEqual([]);
    expect(entry().revision).toBe(5);
    expect(labels()).toEqual(['Шлюз', 'Биллинг']);
    expect(entry().lastRejection).toEqual({ opId: opId(1), code: 'not_found' });
  });

  it('rolls back only the rejected operation and keeps the others', () => {
    const { store, labels } = setup();
    store.dispatch(
      operationSubmitted({ canvasId: CANVAS_ID, operation: rename(GATEWAY, 'Первый', 1) }),
    );
    store.dispatch(
      operationSubmitted({ canvasId: CANVAS_ID, operation: rename(BILLING, 'Второй', 2) }),
    );
    store.dispatch(operationRejected({ canvasId: CANVAS_ID, opId: opId(1), code: 'rate_limited' }));
    expect(labels()).toEqual(['Шлюз', 'Второй']);
  });

  it('does not take an operation twice and refuses one while the schema is being reread', () => {
    const { store, entry } = setup();
    const operation = rename(GATEWAY, 'API-шлюз', 1);
    store.dispatch(operationSubmitted({ canvasId: CANVAS_ID, operation }));
    store.dispatch(operationSubmitted({ canvasId: CANVAS_ID, operation }));
    expect(entry().pending).toHaveLength(1);
    store.dispatch(resyncStarted(CANVAS_ID));
    store.dispatch(
      operationSubmitted({ canvasId: CANVAS_ID, operation: rename(BILLING, 'Другой', 2) }),
    );
    expect(entry().pending).toEqual([]);
  });

  it('shows deletion of a node together with its edges and frees nothing else', () => {
    const linked = makeDocument(
      [gateway, billing],
      [makeEdge(GATEWAY_TO_BILLING, GATEWAY, BILLING)],
    );
    const { store, shown } = setup(5, linked);
    store.dispatch(
      operationSubmitted({
        canvasId: CANVAS_ID,
        operation: { type: 'node.delete', opId: opId(1), nodeId: BILLING },
      }),
    );
    expect(shown()).toEqual(makeDocument([gateway]));
  });
});

describe('canvas sync: rereading the schema', () => {
  it('replaces the document with the snapshot, drops changesets at or below its revision and applies the rest', () => {
    const { store, entry, shown } = setup();
    store.dispatch(resyncStarted(CANVAS_ID));
    store.dispatch(changesetReceived(makeChangeset(7, { upsertedNodes: [orders] })));
    store.dispatch(changesetReceived(makeChangeset(10, { removedNodeIds: [GATEWAY] })));
    store.dispatch(changesetReceived(makeChangeset(11, { removedNodeIds: [BILLING] })));
    expect(entry().phase).toBe('syncing');
    expect(entry().revision).toBe(5);

    const fresh = makeDocument([gateway, billing, orders]);
    store.dispatch(snapshotLoaded({ canvasId: CANVAS_ID, revision: 10, document: fresh }));
    expect(entry().phase).toBe('ready');
    expect(entry().revision).toBe(11);
    expect(entry().buffer).toEqual([]);
    expect(shown().nodes.map(({ id }) => id)).toEqual([GATEWAY, ORDERS_DB]);
  });

  it('applies changesets that arrived before the first snapshot, skipping the ones it already contains', () => {
    const store = configureStore({ reducer: { canvasSync: canvasSyncSlice.reducer } });
    store.dispatch(canvasOpened(CANVAS_ID));
    store.dispatch(changesetReceived(makeChangeset(3, { removedNodeIds: [GATEWAY] })));
    store.dispatch(changesetReceived(makeChangeset(4, { upsertedNodes: [orders] })));
    expect(selectCanvasEntry(store.getState(), CANVAS_ID)?.phase).toBe('loading');
    store.dispatch(
      snapshotLoaded({ canvasId: CANVAS_ID, revision: 3, document: makeDocument([billing]) }),
    );
    const entry = selectCanvasEntry(store.getState(), CANVAS_ID);
    expect(entry?.revision).toBe(4);
    expect(entry?.document.nodes.map(({ id }) => id)).toEqual([BILLING, ORDERS_DB]);
  });

  it('drops pending operations when the schema is reread', () => {
    const { store, entry, labels } = setup();
    store.dispatch(
      operationSubmitted({ canvasId: CANVAS_ID, operation: rename(GATEWAY, 'API-шлюз', 1) }),
    );
    store.dispatch(snapshotLoaded({ canvasId: CANVAS_ID, revision: 6, document: base }));
    expect(entry().pending).toEqual([]);
    expect(labels()).toEqual(['Шлюз', 'Биллинг']);
  });

  it('on a lost connection drops pending operations and the buffer and waits for a reread', () => {
    const { store, entry } = setup();
    store.dispatch(
      operationSubmitted({ canvasId: CANVAS_ID, operation: rename(GATEWAY, 'API-шлюз', 1) }),
    );
    store.dispatch(changesetReceived(makeChangeset(9)));
    store.dispatch(connectionLost(CANVAS_ID));
    expect(entry()).toMatchObject({ phase: 'syncing', pending: [], buffer: [], revision: 5 });
    expect(hasRevisionGap(entry())).toBe(false);
  });

  it('ignores an older snapshot that arrives after a newer state was taken', () => {
    const { store, entry } = setup(8);
    store.dispatch(snapshotLoaded({ canvasId: CANVAS_ID, revision: 6, document: makeDocument() }));
    expect(entry().revision).toBe(8);
    expect(entry().document).toEqual(base);
  });

  it('records no entry for a canvas that was never opened and forgets a closed one', () => {
    const { store } = setup();
    store.dispatch(
      changesetReceived(makeChangeset(6, { canvasId: '00000000-0000-4000-8000-0000000000aa' })),
    );
    expect(Object.keys(store.getState().canvasSync.entries)).toEqual([CANVAS_ID]);
    store.dispatch(canvasClosed(CANVAS_ID));
    expect(selectCanvasEntry(store.getState(), CANVAS_ID)).toBeNull();
  });
});

describe('canvas sync: reset of the whole document', () => {
  it('replaces the confirmed document, clears pending operations and takes the new revision', () => {
    const { store, entry, shown } = setup();
    store.dispatch(
      operationSubmitted({ canvasId: CANVAS_ID, operation: rename(GATEWAY, 'API-шлюз', 1) }),
    );
    const restored = makeDocument([orders]);
    store.dispatch(documentReset({ canvasId: CANVAS_ID, revision: 6, document: restored }));
    expect(entry()).toMatchObject({ revision: 6, pending: [], phase: 'ready' });
    expect(shown()).toEqual(restored);
  });

  it('applies buffered changesets that follow the reset and ignores a reset that is not newer', () => {
    const { store, entry } = setup();
    store.dispatch(changesetReceived(makeChangeset(8, { upsertedNodes: [gateway] })));
    store.dispatch(documentReset({ canvasId: CANVAS_ID, revision: 7, document: makeDocument() }));
    expect(entry().revision).toBe(8);
    store.dispatch(
      documentReset({ canvasId: CANVAS_ID, revision: 8, document: makeDocument([billing]) }),
    );
    expect(entry().document.nodes.map(({ id }) => id)).toEqual([GATEWAY]);
  });
});

describe('canvas sync: canvas name', () => {
  it('keeps the name from a snapshot across a reset and a snapshot that carries none', () => {
    const { store, entry } = setup();
    expect(entry().name).toBeNull();

    store.dispatch(
      snapshotLoaded({
        canvasId: CANVAS_ID,
        revision: 6,
        document: base,
        name: 'Платёжный контур',
      }),
    );
    store.dispatch(documentReset({ canvasId: CANVAS_ID, revision: 7, document: base }));
    store.dispatch(snapshotLoaded({ canvasId: CANVAS_ID, revision: 8, document: base }));

    expect(entry().name).toBe('Платёжный контур');
  });
});
