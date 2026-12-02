import { io } from 'socket.io-client';
import {
  REALTIME_SCHEMA_VERSION,
  type CanvasOperation,
  SERVER_EVENT_NAMES,
  intentAckSchema,
  serverEventSchemas,
  type IntentAck,
  type Room,
  type SendChatMessageRequest,
  type ServerEventName,
  type ServerEvents,
} from '@omniboard/contracts';

const UNAUTHORIZED_MESSAGE = 'unauthorized';
const SERVER_DISCONNECT_REASON = 'io server disconnect';
const MAX_REFUSED_HANDSHAKES = 1;

/** A server event validated against a schema from `packages/contracts`. */
export type ServerMessage = {
  [Name in ServerEventName]: {
    readonly kind: 'event';
    readonly name: Name;
    readonly payload: ServerEvents[Name];
  };
}[ServerEventName];

export type RealtimeMessage =
  ServerMessage | { readonly kind: 'connected' } | { readonly kind: 'disconnected' };

export interface RealtimeClient {
  /** Opens the connection; repeated calls do nothing. */
  start: () => void;
  stop: () => void;
  isConnected: () => boolean;
  subscribe: (listener: (message: RealtimeMessage) => void) => () => void;
  joinRoom: (room: Room) => void;
  joinRoomAcknowledged: (room: Room) => Promise<IntentAck>;
  leaveRoom: (room: Room) => void;
  sendCursor: (room: Room, x: number, y: number) => void;
  /**
   * Sends a message and awaits the server response. The caller owns the timeout: if no response
   * arrives (e.g. disconnect), the promise never settles.
   */
  sendChatMessage: (channelId: string, request: SendChatMessageRequest) => Promise<IntentAck>;
  /** Sends a typing signal to a channel; no response is expected and the server rate-limits it. */
  sendTyping: (channelId: string) => void;
  sendCanvasOperation: (canvasId: string, operation: CanvasOperation) => Promise<IntentAck>;
  sendSelection: (room: Room, nodeIds: readonly string[]) => void;
}

/** The subset of the socket used by the client. */
export interface RealtimeSocket {
  readonly connected: boolean;
  on: (event: string, listener: (...args: unknown[]) => void) => void;
  emit: (event: string, payload: unknown) => void;
  /** Sends an intent and awaits the server ack. */
  emitWithAck: (event: string, payload: unknown) => Promise<unknown>;
  connect: () => void;
  disconnect: () => void;
}

export type SocketConnector = (url: string, getAccessToken: () => string | null) => RealtimeSocket;

export interface RealtimeClientOptions {
  /** API origin. */
  readonly url: string;
  /** In-memory access token, read on every handshake including reconnects. */
  readonly getAccessToken: () => string | null;
  /**
   * Refreshes the session using the refresh cookie; false means the session is gone and the user
   * has already been sent to sign-in.
   */
  readonly refreshAccess: () => Promise<boolean>;
  readonly connect?: SocketConnector;
}

/**
 * The only place that depends on `socket.io-client`. Transport is websocket only, because
 * long-polling breaks behind a load balancer without sticky sessions across multiple API instances.
 */
export const connectSocketIo: SocketConnector = (url, getAccessToken) => {
  const socket = io(url, {
    autoConnect: false,
    transports: ['websocket'],
    auth: (provide) => {
      provide({ token: getAccessToken() ?? '' });
    },
  });
  return {
    get connected() {
      return socket.connected;
    },
    on: (event, listener) => {
      socket.on(event, listener);
    },
    emit: (event, payload) => {
      socket.emit(event, payload);
    },
    emitWithAck: async (event, payload) => {
      const ack: unknown = await socket.emitWithAck(event, payload);
      return ack;
    },
    connect: () => {
      socket.connect();
    },
    disconnect: () => {
      socket.disconnect();
    },
  };
};

function parseServerMessage(name: ServerEventName, raw: unknown): ServerMessage | null {
  const parsed = serverEventSchemas[name].safeParse(raw);
  return parsed.success ? ({ kind: 'event', name, payload: parsed.data } as ServerMessage) : null;
}

const INVALID_ACK: IntentAck = {
  ok: false,
  error: { code: 'invalid_payload', message: 'Сервер ответил в неизвестном формате.' },
};

function parseAck(raw: unknown): IntentAck {
  const parsed = intentAckSchema.safeParse(raw);
  return parsed.success ? parsed.data : INVALID_ACK;
}

function isUnauthorizedError(error: unknown): boolean {
  return error instanceof Error && error.message === UNAUTHORIZED_MESSAGE;
}

export function createRealtimeClient(options: RealtimeClientOptions): RealtimeClient {
  const socket = (options.connect ?? connectSocketIo)(options.url, options.getAccessToken);
  const listeners = new Set<(message: RealtimeMessage) => void>();
  let isStarted = false;
  const isRunning = () => isStarted;
  let isRecovering = false;
  let refusedHandshakes = 0;
  let refreshBeforeReconnect = false;

  const publish = (message: RealtimeMessage) => {
    for (const listener of listeners) listener(message);
  };

  /** Reconnects with a current token; at most one recovery runs at a time. */
  const recover = async (withRefresh: boolean) => {
    if (isRecovering || !isRunning()) return;
    isRecovering = true;
    try {
      if (withRefresh && !(await options.refreshAccess())) return;
      if (isRunning()) socket.connect();
    } finally {
      isRecovering = false;
    }
  };

  socket.on('connect', () => {
    refusedHandshakes = 0;
    publish({ kind: 'connected' });
  });
  socket.on('disconnect', (reason) => {
    publish({ kind: 'disconnected' });
    if (reason === SERVER_DISCONNECT_REASON) {
      const withRefresh = refreshBeforeReconnect;
      refreshBeforeReconnect = false;
      void recover(withRefresh);
    }
  });
  socket.on('connect_error', (error) => {
    if (!isUnauthorizedError(error) || refusedHandshakes >= MAX_REFUSED_HANDSHAKES) return;
    refusedHandshakes += 1;
    void recover(true);
  });

  for (const name of SERVER_EVENT_NAMES) {
    socket.on(name, (raw) => {
      if (name === 'session.closed') {
        const closed = serverEventSchemas['session.closed'].safeParse(raw);
        if (closed.success) refreshBeforeReconnect = closed.data.code === 'unauthorized';
        return;
      }
      const message = parseServerMessage(name, raw);
      if (message !== null) publish(message);
    });
  }

  return {
    start() {
      if (isStarted) return;
      isStarted = true;
      socket.connect();
    },
    stop() {
      isStarted = false;
      socket.disconnect();
    },
    isConnected: () => socket.connected,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    joinRoom(room) {
      socket.emit('room.join', { v: REALTIME_SCHEMA_VERSION, room });
    },
    async joinRoomAcknowledged(room) {
      const raw = await socket.emitWithAck('room.join', { v: REALTIME_SCHEMA_VERSION, room });
      return parseAck(raw);
    },
    leaveRoom(room) {
      socket.emit('room.leave', { v: REALTIME_SCHEMA_VERSION, room });
    },
    sendCursor(room, x, y) {
      socket.emit('cursor.move', { v: REALTIME_SCHEMA_VERSION, room, x, y });
    },
    async sendChatMessage(channelId, request) {
      const raw = await socket.emitWithAck('chat.send', {
        v: REALTIME_SCHEMA_VERSION,
        channelId,
        ...request,
      });
      return parseAck(raw);
    },
    sendTyping(channelId) {
      socket.emit('chat.typing', { v: REALTIME_SCHEMA_VERSION, channelId });
    },
    async sendCanvasOperation(canvasId, operation) {
      const raw = await socket.emitWithAck('canvas.operation', {
        v: REALTIME_SCHEMA_VERSION,
        canvasId,
        operation,
      });
      return parseAck(raw);
    },
    sendSelection(room, nodeIds) {
      socket.emit('selection.change', { v: REALTIME_SCHEMA_VERSION, room, nodeIds: [...nodeIds] });
    },
  };
}
