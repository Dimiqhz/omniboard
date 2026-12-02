import {
  type IntentAck,
  intentAckSchema,
  type ServerEventName,
  type ServerEvents,
  serverEventSchemas,
} from '@omniboard/contracts';
import { io, type Socket } from 'socket.io-client';
import type { ApiTestApp } from './create-api-test-app.js';

/** How long a test waits for an expected event; shorter than the test's own timeout. */
export const EVENT_TIMEOUT_MS = 15_000;

export function baseUrlOf(api: Pick<ApiTestApp, 'baseUrl'>): string {
  if (api.baseUrl === undefined)
    throw new Error('The test app is not listening: pass listen: true');
  return api.baseUrl;
}

/** The outcome of a connection attempt: `connect_error` or success. */
export type ConnectOutcome = { readonly connected: true } | { readonly error: string };

/** Fails the test if an event does not match its contract, so the wire format is tested too. */
function parseEvent<Name extends ServerEventName>(
  name: Name,
  payload: unknown,
): ServerEvents[Name] {
  return serverEventSchemas[name].parse(payload) as ServerEvents[Name];
}

/**
 * A Socket.IO client that records every server event from creation, so events arriving before a
 * test waits for them are not lost.
 */
export class TestClient {
  private readonly received: { name: string; payload: unknown }[] = [];
  private readonly waiting: { name: string; resolve: (payload: unknown) => void }[] = [];

  private constructor(readonly socket: Socket) {}

  static async connect(
    url: string,
    auth: Record<string, unknown>,
    extra: { query?: Record<string, string> } = {},
  ): Promise<{ client: TestClient; outcome: ConnectOutcome }> {
    const socket = io(url, {
      auth,
      query: extra.query,
      transports: ['websocket'],
      reconnection: false,
      forceNew: true,
    });
    const client = new TestClient(socket);
    socket.onAny((name: string, payload: unknown) => {
      client.record(name, payload);
    });
    const outcome = await new Promise<ConnectOutcome>((resolve) => {
      socket.once('connect', () => {
        resolve({ connected: true });
      });
      socket.once('connect_error', (error: Error) => {
        resolve({ error: error.message });
      });
    });
    return { client, outcome };
  }

  /** Connects and fails the test if the handshake is refused. */
  static async connected(url: string, token: string): Promise<TestClient> {
    const { client, outcome } = await TestClient.connect(url, { token });
    if (!('connected' in outcome)) throw new Error(`handshake refused: ${outcome.error}`);
    return client;
  }

  get connectionId(): string {
    if (this.socket.id === undefined) throw new Error('not connected');
    return this.socket.id;
  }

  /** Sends an intent and resolves with its ack; rejects if no ack arrives in time. */
  async intent(name: string, payload: unknown): Promise<IntentAck> {
    const raw: unknown = await this.socket.timeout(EVENT_TIMEOUT_MS).emitWithAck(name, payload);
    return intentAckSchema.parse(raw);
  }

  /** The next untaken event of this name, typed by the contract. */
  async next<Name extends ServerEventName>(name: Name): Promise<ServerEvents[Name]> {
    const index = this.received.findIndex((event) => event.name === name);
    if (index >= 0) {
      const [event] = this.received.splice(index, 1);
      return parseEvent(name, event?.payload);
    }
    return new Promise<ServerEvents[Name]>((resolve, reject) => {
      const timer = setTimeout(() => {
        reject(new Error(`no "${name}" event in ${String(EVENT_TIMEOUT_MS)} ms`));
      }, EVENT_TIMEOUT_MS);
      this.waiting.push({
        name,
        resolve: (payload) => {
          clearTimeout(timer);
          resolve(parseEvent(name, payload));
        },
      });
    });
  }

  /** Events of this name received and not yet taken by `next`. */
  pending(name: string): number {
    return this.received.filter((event) => event.name === name).length;
  }

  /** Resolves when the server has closed this connection. */
  disconnected(): Promise<string> {
    if (this.socket.disconnected) return Promise.resolve('already disconnected');
    return new Promise((resolve) => this.socket.once('disconnect', resolve));
  }

  close(): void {
    this.socket.close();
  }

  private record(name: string, payload: unknown): void {
    const index = this.waiting.findIndex((waiter) => waiter.name === name);
    if (index >= 0) {
      const [waiter] = this.waiting.splice(index, 1);
      waiter?.resolve(payload);
      return;
    }
    this.received.push({ name, payload });
  }
}
