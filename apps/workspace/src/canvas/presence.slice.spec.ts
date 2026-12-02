import type { PresenceParticipant } from '@omniboard/contracts';
import { uuid } from '../test/board-fixtures';
import {
  BILLING,
  CANVAS_ID,
  GATEWAY,
  OTHER_CANVAS_ID,
  canvasCursorEvent,
  canvasPresenceJoinedEvent,
  canvasPresenceLeftEvent,
  canvasSelectionEvent,
  createCanvasHarness,
  makeDocument,
  makeView,
  type CanvasHarness,
} from '../test/canvas-fixtures';
import { canvasClosed, canvasOpened } from './canvas-sync.slice';
import { selectCanvasPeers } from './presence.slice';

const ME: PresenceParticipant = {
  connectionId: 'conn-me',
  userId: uuid(23),
  displayName: 'Игорь Волков',
};
const ANNA: PresenceParticipant = {
  connectionId: 'conn-anna',
  userId: uuid(21),
  displayName: 'Анна Соколова',
};
const MAXIM: PresenceParticipant = {
  connectionId: 'conn-maxim',
  userId: uuid(22),
  displayName: 'Максим Одинцов',
};

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

async function joined(): Promise<CanvasHarness> {
  const harness = createCanvasHarness(makeView(1, makeDocument()));
  harness.joinsAnswerWith([ME, ANNA]);
  harness.store.dispatch(canvasOpened(CANVAS_ID));
  harness.socket.serverConnects();
  await vi.advanceTimersByTimeAsync(0);
  return harness;
}

const peers = (harness: CanvasHarness) => selectCanvasPeers(harness.store.getState(), CANVAS_ID);
const peerNames = (harness: CanvasHarness) => peers(harness).map(({ displayName }) => displayName);

describe('canvas presence: participants', () => {
  it('takes the room snapshot from the join answer and adds and removes participants', async () => {
    const harness = await joined();
    expect(peerNames(harness)).toEqual(['Игорь Волков', 'Анна Соколова']);
    harness.socket.serverEmits('presence.joined', canvasPresenceJoinedEvent(MAXIM));
    expect(peerNames(harness)).toEqual(['Игорь Волков', 'Анна Соколова', 'Максим Одинцов']);
    harness.socket.serverEmits('presence.left', canvasPresenceLeftEvent(ANNA.connectionId));
    expect(peerNames(harness)).toEqual(['Игорь Волков', 'Максим Одинцов']);
  });

  it('a new snapshot drops participants that are no longer in the room together with their cursors', async () => {
    const harness = await joined();
    harness.socket.serverEmits('cursor.moved', canvasCursorEvent(ANNA.connectionId, 10, 20));
    harness.joinsAnswerWith([ME, MAXIM]);
    harness.socket.serverConnects();
    await vi.advanceTimersByTimeAsync(0);
    expect(peerNames(harness)).toEqual(['Игорь Волков', 'Максим Одинцов']);
    harness.socket.serverEmits('presence.joined', canvasPresenceJoinedEvent(ANNA));
    expect(
      peers(harness).find(({ connectionId }) => connectionId === ANNA.connectionId)?.cursor,
    ).toBeNull();
  });

  it('ignores presence of another room and of a canvas that is not open', async () => {
    const harness = await joined();
    harness.socket.serverEmits(
      'presence.joined',
      canvasPresenceJoinedEvent(MAXIM, { kind: 'canvas', id: OTHER_CANVAS_ID }),
    );
    harness.socket.serverEmits(
      'presence.joined',
      canvasPresenceJoinedEvent(MAXIM, { kind: 'board', id: CANVAS_ID }),
    );
    expect(peerNames(harness)).toEqual(['Игорь Волков', 'Анна Соколова']);
  });

  it('clears participants when the connection drops and when the canvas is closed', async () => {
    const harness = await joined();
    harness.socket.serverDrops('transport close');
    expect(peers(harness)).toEqual([]);
    harness.socket.serverConnects();
    await vi.advanceTimersByTimeAsync(0);
    expect(peers(harness)).toHaveLength(2);
    harness.store.dispatch(canvasClosed(CANVAS_ID));
    expect(peers(harness)).toEqual([]);
  });
});

describe('canvas presence: cursors', () => {
  it('shows the cursor of a participant under that participant name', async () => {
    const harness = await joined();
    harness.socket.serverEmits('cursor.moved', canvasCursorEvent(ANNA.connectionId, 120, -40));
    expect(peers(harness).find(({ userId }) => userId === ANNA.userId)).toMatchObject({
      displayName: 'Анна Соколова',
      cursor: { x: 120, y: -40 },
    });
  });

  it('ignores a cursor of a connection that is not in the room', async () => {
    const harness = await joined();
    harness.socket.serverEmits('cursor.moved', canvasCursorEvent('conn-stranger', 1, 1));
    expect(peers(harness).every(({ cursor }) => cursor === null)).toBe(true);
  });

  it('hides a cursor that has not moved for its ttl and keeps one that moved again', async () => {
    const harness = await joined();
    harness.socket.serverEmits('cursor.moved', canvasCursorEvent(ANNA.connectionId, 1, 1, 5000));
    await vi.advanceTimersByTimeAsync(4000);
    harness.socket.serverEmits('cursor.moved', canvasCursorEvent(ANNA.connectionId, 2, 2, 5000));
    await vi.advanceTimersByTimeAsync(4000);
    expect(peers(harness).find(({ userId }) => userId === ANNA.userId)?.cursor).toEqual({
      x: 2,
      y: 2,
    });
    await vi.advanceTimersByTimeAsync(1000);
    expect(peers(harness).find(({ userId }) => userId === ANNA.userId)?.cursor).toBeNull();
  });

  it('removes the cursor of a participant who left', async () => {
    const harness = await joined();
    harness.socket.serverEmits('cursor.moved', canvasCursorEvent(ANNA.connectionId, 1, 1));
    harness.socket.serverEmits('presence.left', canvasPresenceLeftEvent(ANNA.connectionId));
    harness.socket.serverEmits('presence.joined', canvasPresenceJoinedEvent(ANNA));
    expect(peers(harness).find(({ userId }) => userId === ANNA.userId)?.cursor).toBeNull();
  });
});

describe('canvas presence: selections', () => {
  it('shows the nodes a participant has selected and clears them on an empty selection', async () => {
    const harness = await joined();
    harness.socket.serverEmits(
      'selection.changed',
      canvasSelectionEvent(ANNA.connectionId, [GATEWAY, BILLING]),
    );
    const anna = () => peers(harness).find(({ userId }) => userId === ANNA.userId);
    expect(anna()).toMatchObject({
      displayName: 'Анна Соколова',
      selectedNodeIds: [GATEWAY, BILLING],
    });
    harness.socket.serverEmits('selection.changed', canvasSelectionEvent(ANNA.connectionId, []));
    expect(anna()?.selectedNodeIds).toEqual([]);
  });

  it('ignores a selection of a connection that is not in the room', async () => {
    const harness = await joined();
    harness.socket.serverEmits(
      'selection.changed',
      canvasSelectionEvent('conn-stranger', [GATEWAY]),
    );
    expect(peers(harness).every(({ selectedNodeIds }) => selectedNodeIds.length === 0)).toBe(true);
  });
});
