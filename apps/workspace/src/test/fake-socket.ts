import type { RealtimeSocket, SocketConnector } from '../realtime/realtime-client';

type Handler = (...args: unknown[]) => void;

export interface EmittedIntent {
  readonly event: string;
  readonly payload: unknown;
}

export interface AckedIntent extends EmittedIntent {
  /** Responds to the intent as the server would. */
  readonly respond: (ack: unknown) => void;
}

/**
 * Network-free socket: the test acts as the server (`serverConnects`, `serverEmits`, `serverDrops`)
 * and reads what the client sent (`emitted`). `connect()` does not open a connection.
 */
export class FakeSocket implements RealtimeSocket {
  connected = false;
  connectCalls = 0;
  disconnectCalls = 0;
  readonly emitted: EmittedIntent[] = [];
  /** Intents sent expecting a response; the test answers them or leaves them unanswered. */
  readonly acked: AckedIntent[] = [];
  autoRespond: ((intent: AckedIntent) => void) | null = null;
  private readonly handlers = new Map<string, Handler[]>();

  on(event: string, listener: Handler): void {
    this.handlers.set(event, [...(this.handlers.get(event) ?? []), listener]);
  }

  emit(event: string, payload: unknown): void {
    this.emitted.push({ event, payload });
  }

  emitWithAck(event: string, payload: unknown): Promise<unknown> {
    return new Promise((resolve) => {
      const intent: AckedIntent = { event, payload, respond: resolve };
      this.acked.push(intent);
      this.autoRespond?.(intent);
    });
  }

  ackedOf(event: string): AckedIntent[] {
    return this.acked.filter((intent) => intent.event === event);
  }

  connect(): void {
    this.connectCalls += 1;
  }

  disconnect(): void {
    this.disconnectCalls += 1;
    this.connected = false;
  }

  emittedOf(event: string): unknown[] {
    return this.emitted.filter((intent) => intent.event === event).map((intent) => intent.payload);
  }

  serverConnects(): void {
    this.connected = true;
    this.fire('connect');
  }

  serverEmits(event: string, payload: unknown): void {
    this.fire(event, payload);
  }

  serverDrops(reason: string): void {
    this.connected = false;
    this.fire('disconnect', reason);
  }

  handshakeRefused(message: string): void {
    this.fire('connect_error', new Error(message));
  }

  private fire(event: string, ...args: unknown[]): void {
    for (const handler of this.handlers.get(event) ?? []) handler(...args);
  }
}

export interface FakeConnection {
  readonly socket: FakeSocket;
  readonly connector: SocketConnector;
  /** Token the client would currently send in the handshake. */
  readonly handshakeToken: () => string | null;
  readonly handshakeUrl: () => string | null;
}

export function createFakeConnection(): FakeConnection {
  const socket = new FakeSocket();
  let readToken: () => string | null = () => null;
  let url: string | null = null;
  return {
    socket,
    connector: (targetUrl, getAccessToken) => {
      url = targetUrl;
      readToken = getAccessToken;
      return socket;
    },
    handshakeToken: () => readToken(),
    handshakeUrl: () => url,
  };
}
