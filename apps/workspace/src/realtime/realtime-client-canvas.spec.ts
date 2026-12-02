import { REALTIME_SCHEMA_VERSION, type CanvasOperation, type Room } from '@omniboard/contracts';
import { uuid } from '../test/board-fixtures';
import { CANVAS_ID, GATEWAY, opId } from '../test/canvas-fixtures';
import { createFakeConnection } from '../test/fake-socket';
import { createRealtimeClient } from './realtime-client';

const ROOM: Room = { kind: 'canvas', id: CANVAS_ID };
const OPERATION: CanvasOperation = {
  type: 'node.update',
  opId: opId(1),
  nodeId: GATEWAY,
  patch: { label: 'API-шлюз' },
};

function setup() {
  const connection = createFakeConnection();
  const client = createRealtimeClient({
    url: 'https://api.example.test',
    getAccessToken: () => 'token',
    refreshAccess: () => Promise.resolve(true),
    connect: connection.connector,
  });
  return { ...connection, client };
}

describe('realtime client: canvas intents', () => {
  it('sends the operation as canvas.operation and returns the server answer', async () => {
    const { client, socket } = setup();
    const answer = client.sendCanvasOperation(CANVAS_ID, OPERATION);
    expect(socket.ackedOf('canvas.operation').map(({ payload }) => payload)).toEqual([
      { v: REALTIME_SCHEMA_VERSION, canvasId: CANVAS_ID, operation: OPERATION },
    ]);
    socket.ackedOf('canvas.operation')[0]?.respond({ ok: true, data: { revision: 6 } });
    await expect(answer).resolves.toEqual({ ok: true, data: { revision: 6 } });
  });

  it('turns an answer that does not match the contract into an invalid_payload rejection', async () => {
    const { client, socket } = setup();
    const answer = client.sendCanvasOperation(CANVAS_ID, OPERATION);
    socket.ackedOf('canvas.operation')[0]?.respond({ ok: 'yes' });
    await expect(answer).resolves.toMatchObject({ ok: false, error: { code: 'invalid_payload' } });
  });

  it('keeps the promise unresolved while the server is silent', () => {
    const { client, socket } = setup();
    const settled = vi.fn();
    void client.sendCanvasOperation(CANVAS_ID, OPERATION).then(settled);
    expect(socket.ackedOf('canvas.operation')).toHaveLength(1);
    expect(settled).not.toHaveBeenCalled();
  });

  it('sends room.join with an acknowledgement and returns the participants the server answered with', async () => {
    const { client, socket } = setup();
    const answer = client.joinRoomAcknowledged(ROOM);
    expect(socket.ackedOf('room.join').map(({ payload }) => payload)).toEqual([
      { v: REALTIME_SCHEMA_VERSION, room: ROOM },
    ]);
    const data = { v: REALTIME_SCHEMA_VERSION, room: ROOM, participants: [] };
    socket.ackedOf('room.join')[0]?.respond({ ok: true, data });
    await expect(answer).resolves.toEqual({ ok: true, data });
  });

  it('sends the whole selection as one selection.change intent', () => {
    const { client, socket } = setup();
    const nodeIds = [GATEWAY, uuid(112)];
    client.sendSelection(ROOM, nodeIds);
    expect(socket.emittedOf('selection.change')).toEqual([
      { v: REALTIME_SCHEMA_VERSION, room: ROOM, nodeIds },
    ]);
  });
});
