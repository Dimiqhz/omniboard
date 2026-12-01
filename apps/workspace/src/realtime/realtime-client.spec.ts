import { REALTIME_SCHEMA_VERSION, type Room } from '@omniboard/contracts';
import { BOARD_ID, uuid } from '../test/board-fixtures';
import { createFakeConnection } from '../test/fake-socket';
import {
  cardSignalEvent,
  presenceJoinedEvent,
  presenceSnapshotEvent,
} from '../test/realtime-events';
import {
  createRealtimeClient,
  type RealtimeClientOptions,
  type RealtimeMessage,
} from './realtime-client';

const ROOM: Room = { kind: 'board', id: BOARD_ID };
const ANNA = { connectionId: 'conn-anna', userId: uuid(21), displayName: 'Анна Соколова' };

function setup(overrides: Partial<RealtimeClientOptions> = {}) {
  const connection = createFakeConnection();
  const refreshAccess = vi.fn<() => Promise<boolean>>(() => Promise.resolve(true));
  const client = createRealtimeClient({
    url: 'https://api.example.test',
    getAccessToken: () => 'token-one',
    refreshAccess,
    connect: connection.connector,
    ...overrides,
  });
  const messages: RealtimeMessage[] = [];
  client.subscribe((message) => messages.push(message));
  return { ...connection, client, refreshAccess, messages };
}

describe('createRealtimeClient: connection', () => {
  it('opens the connection once however many times it is started', () => {
    const { client, socket } = setup();
    client.start();
    client.start();
    expect(socket.connectCalls).toBe(1);
  });

  it('connects to the API origin and reads the access token from memory at every handshake', () => {
    let token: string | null = 'token-one';
    const { handshakeToken, handshakeUrl } = setup({ getAccessToken: () => token });
    expect(handshakeUrl()).toBe('https://api.example.test');
    expect(handshakeToken()).toBe('token-one');
    token = 'token-two';
    expect(handshakeToken()).toBe('token-two');
  });

  it('reports connect and disconnect to subscribers and tracks the state', () => {
    const { client, socket, messages } = setup();
    client.start();
    socket.serverConnects();
    expect(client.isConnected()).toBe(true);
    socket.serverDrops('transport close');
    expect(client.isConnected()).toBe(false);
    expect(messages).toEqual([{ kind: 'connected' }, { kind: 'disconnected' }]);
  });

  it('stops delivering to an unsubscribed listener', () => {
    const { client, socket } = setup();
    const listener = vi.fn<(message: RealtimeMessage) => void>();
    const unsubscribe = client.subscribe(listener);
    unsubscribe();
    socket.serverConnects();
    expect(listener).not.toHaveBeenCalled();
  });

  it('closes the connection on stop and does not reopen it afterwards', async () => {
    const { client, socket, refreshAccess } = setup();
    client.start();
    client.stop();
    socket.handshakeRefused('unauthorized');
    await Promise.resolve();
    expect(refreshAccess).not.toHaveBeenCalled();
    expect(socket.disconnectCalls).toBe(1);
    expect(socket.connectCalls).toBe(1);
  });
});

describe('createRealtimeClient: server events', () => {
  it('delivers a valid event typed by its name', () => {
    const { client, socket, messages } = setup();
    client.start();
    socket.serverEmits('card.created', cardSignalEvent(uuid(1001)));
    expect(messages).toEqual([
      { kind: 'event', name: 'card.created', payload: cardSignalEvent(uuid(1001)) },
    ]);
  });

  it('drops an event with an extra field, a wrong schema version or a wrong shape', () => {
    const { client, socket, messages } = setup();
    client.start();
    socket.serverEmits('card.created', { ...cardSignalEvent(uuid(1001)), extra: true });
    socket.serverEmits('card.created', {
      ...cardSignalEvent(uuid(1001)),
      v: REALTIME_SCHEMA_VERSION + 1,
    });
    socket.serverEmits('presence.joined', {
      v: REALTIME_SCHEMA_VERSION,
      room: ROOM,
      participant: {},
    });
    socket.serverEmits('presence.snapshot', 'not an object');
    socket.serverEmits('cursor.moved', null);
    expect(messages).toEqual([]);
  });

  it('delivers presence events with their participants', () => {
    const { client, socket, messages } = setup();
    client.start();
    socket.serverEmits('presence.snapshot', presenceSnapshotEvent([ANNA]));
    socket.serverEmits('presence.joined', presenceJoinedEvent(ANNA));
    expect(
      messages.map((message) => (message.kind === 'event' ? message.name : message.kind)),
    ).toEqual(['presence.snapshot', 'presence.joined']);
  });

  it('does not hand session.closed to subscribers', () => {
    const { client, socket, messages } = setup();
    client.start();
    socket.serverEmits('session.closed', { v: REALTIME_SCHEMA_VERSION, code: 'unauthorized' });
    expect(messages).toEqual([]);
  });
});

describe('createRealtimeClient: intents', () => {
  it('sends room.join, room.leave and cursor.move with the schema version', () => {
    const { client, socket } = setup();
    client.start();
    client.joinRoom(ROOM);
    client.leaveRoom(ROOM);
    client.sendCursor(ROOM, 10.5, -20);
    expect(socket.emitted).toEqual([
      { event: 'room.join', payload: { v: REALTIME_SCHEMA_VERSION, room: ROOM } },
      { event: 'room.leave', payload: { v: REALTIME_SCHEMA_VERSION, room: ROOM } },
      {
        event: 'cursor.move',
        payload: { v: REALTIME_SCHEMA_VERSION, room: ROOM, x: 10.5, y: -20 },
      },
    ]);
  });
});

describe('createRealtimeClient: session recovery', () => {
  it('refreshes the token and reconnects after an unauthorized handshake', async () => {
    const { client, socket, refreshAccess } = setup();
    client.start();
    socket.handshakeRefused('unauthorized');
    await vi.waitFor(() => {
      expect(socket.connectCalls).toBe(2);
    });
    expect(refreshAccess).toHaveBeenCalledTimes(1);
  });

  it('does not refresh on a network error: Socket.IO reconnects by itself', () => {
    const { client, socket, refreshAccess } = setup();
    client.start();
    socket.handshakeRefused('websocket error');
    expect(refreshAccess).not.toHaveBeenCalled();
    expect(socket.connectCalls).toBe(1);
  });

  it('gives up when the handshake is refused again right after a refresh', async () => {
    const { client, socket, refreshAccess } = setup();
    client.start();
    socket.handshakeRefused('unauthorized');
    await vi.waitFor(() => {
      expect(socket.connectCalls).toBe(2);
    });
    socket.handshakeRefused('unauthorized');
    socket.handshakeRefused('unauthorized');
    await Promise.resolve();
    expect(refreshAccess).toHaveBeenCalledTimes(1);
    expect(socket.connectCalls).toBe(2);
  });

  it('may refresh again after a successful connection in between', async () => {
    const { client, socket, refreshAccess } = setup();
    client.start();
    socket.handshakeRefused('unauthorized');
    await vi.waitFor(() => {
      expect(socket.connectCalls).toBe(2);
    });
    socket.serverConnects();
    socket.handshakeRefused('unauthorized');
    await vi.waitFor(() => {
      expect(socket.connectCalls).toBe(3);
    });
    expect(refreshAccess).toHaveBeenCalledTimes(2);
  });

  it('does not reconnect when there is no session any more', async () => {
    const refreshAccess = vi.fn<() => Promise<boolean>>(() => Promise.resolve(false));
    const { client, socket } = setup({ refreshAccess });
    client.start();
    socket.handshakeRefused('unauthorized');
    await vi.waitFor(() => {
      expect(refreshAccess).toHaveBeenCalledTimes(1);
    });
    expect(socket.connectCalls).toBe(1);
  });

  it('runs one recovery at a time', async () => {
    let finishRefresh: (refreshed: boolean) => void = () => undefined;
    const refreshAccess = vi.fn<() => Promise<boolean>>(
      () => new Promise((resolve) => (finishRefresh = resolve)),
    );
    const { client, socket } = setup({ refreshAccess });
    client.start();
    socket.serverEmits('session.closed', { v: REALTIME_SCHEMA_VERSION, code: 'unauthorized' });
    socket.serverDrops('io server disconnect');
    socket.serverDrops('io server disconnect');
    expect(refreshAccess).toHaveBeenCalledTimes(1);
    finishRefresh(true);
    await vi.waitFor(() => {
      expect(socket.connectCalls).toBe(2);
    });
  });

  it('refreshes and reconnects after the server closed the session for an expired token', async () => {
    const { client, socket, refreshAccess } = setup();
    client.start();
    socket.serverConnects();
    socket.serverEmits('session.closed', { v: REALTIME_SCHEMA_VERSION, code: 'unauthorized' });
    socket.serverDrops('io server disconnect');
    await vi.waitFor(() => {
      expect(socket.connectCalls).toBe(2);
    });
    expect(refreshAccess).toHaveBeenCalledTimes(1);
  });

  it('reconnects without a refresh after the server closed the session for a lost room', async () => {
    const { client, socket, refreshAccess } = setup();
    client.start();
    socket.serverConnects();
    socket.serverEmits('session.closed', { v: REALTIME_SCHEMA_VERSION, code: 'forbidden' });
    socket.serverDrops('io server disconnect');
    await vi.waitFor(() => {
      expect(socket.connectCalls).toBe(2);
    });
    expect(refreshAccess).not.toHaveBeenCalled();
  });

  it('leaves a transport loss to Socket.IO itself', () => {
    const { client, socket, refreshAccess } = setup();
    client.start();
    socket.serverConnects();
    socket.serverDrops('transport close');
    expect(refreshAccess).not.toHaveBeenCalled();
    expect(socket.connectCalls).toBe(1);
  });
});

describe('createRealtimeClient: chat intents', () => {
  const CHANNEL_ID = uuid(31);
  const request = {
    clientMessageId: uuid(7001),
    body: 'Привет',
    mentions: [uuid(21)],
    cardIds: [],
  };

  it('sends chat.send with the schema version and the channel, and resolves with the ack', async () => {
    const { client, socket } = setup();
    client.start();
    socket.serverConnects();

    const result = client.sendChatMessage(CHANNEL_ID, request);

    expect(socket.ackedOf('chat.send')[0]?.payload).toEqual({
      v: REALTIME_SCHEMA_VERSION,
      channelId: CHANNEL_ID,
      ...request,
    });
    socket.ackedOf('chat.send')[0]?.respond({ ok: true, data: { id: 'x' } });
    await expect(result).resolves.toEqual({ ok: true, data: { id: 'x' } });
  });

  it('passes a refusal through as ack data of the server', async () => {
    const { client, socket } = setup();
    const result = client.sendChatMessage(CHANNEL_ID, request);

    socket.ackedOf('chat.send')[0]?.respond({
      ok: false,
      error: { code: 'rate_limited', message: 'slow down' },
    });

    await expect(result).resolves.toEqual({
      ok: false,
      error: { code: 'rate_limited', message: 'slow down' },
    });
  });

  it('treats an ack of an unknown shape as a refusal instead of trusting it', async () => {
    const { client, socket } = setup();
    const result = client.sendChatMessage(CHANNEL_ID, request);

    socket.ackedOf('chat.send')[0]?.respond({ ok: 'yes' });

    await expect(result).resolves.toMatchObject({ ok: false, error: { code: 'invalid_payload' } });
  });

  it('leaves the promise pending while the server is silent', async () => {
    const { client } = setup();
    const settled = vi.fn();

    void client.sendChatMessage(CHANNEL_ID, request).then(settled);
    await Promise.resolve();

    expect(settled).not.toHaveBeenCalled();
  });

  it('sends chat.typing without waiting for an answer', () => {
    const { client, socket } = setup();

    client.sendTyping(CHANNEL_ID);

    expect(socket.emittedOf('chat.typing')).toEqual([
      { v: REALTIME_SCHEMA_VERSION, channelId: CHANNEL_ID },
    ]);
  });

  it('dispatches chat events from the server and drops malformed ones', () => {
    const { client, socket, messages } = setup();
    client.start();

    socket.serverEmits('chat.activity', {
      v: REALTIME_SCHEMA_VERSION,
      channelId: CHANNEL_ID,
      seq: 4,
      isMention: true,
    });
    socket.serverEmits('chat.activity', { v: REALTIME_SCHEMA_VERSION, channelId: 'not-a-uuid' });

    expect(messages).toEqual([
      {
        kind: 'event',
        name: 'chat.activity',
        payload: { v: REALTIME_SCHEMA_VERSION, channelId: CHANNEL_ID, seq: 4, isMention: true },
      },
    ]);
  });
});
