import type { INestApplicationContext } from '@nestjs/common';
import { Logger } from '@nestjs/common';
import { IoAdapter } from '@nestjs/platform-socket.io';
import { createAdapter } from '@socket.io/redis-adapter';
import type { Redis } from 'ioredis';
import type { Server, ServerOptions } from 'socket.io';

const BYTES_PER_KIBIBYTE = 1024;
const MAX_HTTP_BUFFER_KIBIBYTES = 16;

/** Largest single message in bytes a client may send; a bigger one closes the connection. */
export const MAX_HTTP_BUFFER_SIZE_BYTES = MAX_HTTP_BUFFER_KIBIBYTES * BYTES_PER_KIBIBYTE;

/**
 * How often the server pings a client, in milliseconds; a dead peer is noticed within interval +
 * timeout.
 */
export const PING_INTERVAL_MS = 10_000;
export const PING_TIMEOUT_MS = 5_000;

export interface RedisIoAdapterOptions {
  /**
   * The application's Redis client; its options are the template for the pub and sub connections.
   */
  readonly redis: Redis;
  /** Client origins (`AUTH_ALLOWED_ORIGINS`), the only ones CORS lets through. */
  readonly allowedOrigins: readonly string[];
}

/**
 * Applies the Socket.IO server options and the Redis adapter over separate pub and sub connections.
 * These keep the offline queue, have no command timeout and use `maxRetriesPerRequest: null`, so
 * commands wait for a reconnect instead of being dropped or causing unhandled rejections.
 */
export class RedisIoAdapter extends IoAdapter {
  private readonly redisLogger = new Logger(RedisIoAdapter.name);
  private readonly pubClient: Redis;
  private readonly subClient: Redis;

  constructor(
    app: INestApplicationContext,
    private readonly options: RedisIoAdapterOptions,
  ) {
    super(app);
    const override = {
      enableOfflineQueue: true,
      commandTimeout: undefined,
      maxRetriesPerRequest: null,
    };
    this.pubClient = options.redis.duplicate(override);
    this.subClient = options.redis.duplicate(override);
    for (const client of [this.pubClient, this.subClient]) {
      client.on('error', (error) => {
        this.redisLogger.warn({ event: 'socket_redis_error', errorClass: error.constructor.name });
      });
    }
  }

  override createIOServer(port: number | undefined, options?: Partial<ServerOptions>): Server {
    return super.createIOServer(port, {
      ...options,
      cors: { origin: [...this.options.allowedOrigins], credentials: true },
      maxHttpBufferSize: MAX_HTTP_BUFFER_SIZE_BYTES,
      pingInterval: PING_INTERVAL_MS,
      pingTimeout: PING_TIMEOUT_MS,
      adapter: createAdapter(this.pubClient, this.subClient),
    }) as Server;
  }

  /**
   * Must run after every server is closed, so that the adapters no longer publish when the clients
   * quit.
   */
  override async dispose(): Promise<void> {
    await Promise.all([this.pubClient, this.subClient].map(closeClient));
  }
}

async function closeClient(client: Redis): Promise<void> {
  if (client.status === 'ready') {
    await client.quit();
  } else {
    client.disconnect();
  }
}
