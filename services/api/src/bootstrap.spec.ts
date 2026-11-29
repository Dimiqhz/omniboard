import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { startApi } from './bootstrap.js';
import { RedisIoAdapter } from './infrastructure/realtime/redis-io-adapter.js';
import { REDIS_CLIENT } from './infrastructure/redis/redis-client.token.js';

const { create, createDocument, setupDocs } = vi.hoisted(() => ({
  create: vi.fn(),
  createDocument: vi.fn(),
  setupDocs: vi.fn(),
}));

vi.mock('@nestjs/core', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@nestjs/core')>()),
  NestFactory: { create },
}));
vi.mock('@nestjs/swagger', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@nestjs/swagger')>()),
  SwaggerModule: { createDocument, setup: setupDocs },
}));

const DATABASE_PASSWORD = 'hunter2-secret-password';

const validEnv = {
  NODE_ENV: 'test',
  API_PORT: '3000',
  DATABASE_URL: 'postgresql://app:pw@localhost:5432/omniboard',
  REDIS_URL: 'redis://localhost:6379',
  JWT_ACCESS_SECRET: 'bootstrap-spec-secret-0123456789abcdef',
  API_PUBLIC_ORIGIN: 'http://127.0.0.1:3000',
  AUTH_ALLOWED_ORIGINS: 'http://127.0.0.1:5173',
};

interface FakeApp {
  readonly app: {
    enableShutdownHooks(): void;
    useBodyParser(type: string, options: unknown): void;
    useGlobalFilters(...filters: unknown[]): void;
    use(...args: unknown[]): void;
    set(...args: unknown[]): void;
    enableCors(options: unknown): void;
    listen(...args: unknown[]): Promise<void>;
    get(token: unknown): unknown;
    useWebSocketAdapter(adapter: unknown): void;
  };
  /** Call order: HTTP setup must happen before `listen`. */
  readonly calls: {
    order: string[];
    shutdownHooks: number;
    listen: unknown[][];
    settings: unknown[][];
    bodyParsers: unknown[][];
    cors: unknown[];
    /** Tokens of the providers requested from the container. */
    resolved: unknown[];
    webSocketAdapters: unknown[];
    /** Number of adapters installed at the moment `listen` was called. */
    adaptersAtListen: number[];
  };
  /** The Redis client the fake container returns; pub and sub are duplicates of it. */
  readonly redis: { duplicate: ReturnType<typeof vi.fn> };
}

function fakeApp(): FakeApp {
  const calls: FakeApp['calls'] = {
    order: [],
    shutdownHooks: 0,
    listen: [],
    settings: [],
    bodyParsers: [],
    cors: [],
    resolved: [],
    webSocketAdapters: [],
    adaptersAtListen: [],
  };
  const redis = {
    duplicate: vi.fn(() => ({ on: vi.fn(), status: 'wait', disconnect: vi.fn() })),
  };
  const app: FakeApp['app'] = {
    enableShutdownHooks: () => {
      calls.shutdownHooks += 1;
    },
    useBodyParser: (...args: unknown[]) => {
      calls.order.push('useBodyParser');
      calls.bodyParsers.push(args);
    },
    set: (...args: unknown[]) => {
      calls.order.push('set');
      calls.settings.push(args);
    },
    enableCors: (options: unknown) => {
      calls.order.push('enableCors');
      calls.cors.push(options);
    },
    useGlobalFilters: () => {
      calls.order.push('useGlobalFilters');
    },
    use: () => {
      calls.order.push('use');
    },
    listen: (...args: unknown[]) => {
      calls.order.push('listen');
      calls.adaptersAtListen.push(calls.webSocketAdapters.length);
      calls.listen.push(args);
      return Promise.resolve();
    },
    get: (token: unknown) => {
      calls.resolved.push(token);
      return redis;
    },
    useWebSocketAdapter: (adapter: unknown) => {
      calls.webSocketAdapters.push(adapter);
    },
  };
  return { app, calls, redis };
}

describe('startApi', () => {
  let written: string[];
  const errorOutput = { write: (chunk: string): boolean => written.push(chunk) > 0 };
  const initialExitCode = process.exitCode;

  beforeEach(() => {
    written = [];
    create.mockReset();
    createDocument.mockReset().mockReturnValue({ openapi: '3.0.0' });
    setupDocs.mockReset();
  });

  afterEach(() => {
    process.exitCode = initialExitCode;
  });

  it('prints one line with the key name only, sets exit code 1 and never creates the app on an invalid DATABASE_URL', async () => {
    const env = {
      ...validEnv,
      DATABASE_URL: `mysql://app:${DATABASE_PASSWORD}@localhost/omniboard`,
    };

    const app = await startApi(env, errorOutput);

    const output = written.join('');
    expect(app).toBeUndefined();
    expect(output).toContain('DATABASE_URL');
    expect(output).not.toContain(DATABASE_PASSWORD);
    expect(output).not.toContain('    at ');
    expect(output.trimEnd().split('\n')).toHaveLength(1);
    expect(process.exitCode).toBe(1);
    expect(create).not.toHaveBeenCalled();
  });

  it('names every missing key', async () => {
    await startApi({ NODE_ENV: 'test' }, errorOutput);

    const output = written.join('');
    expect(output).toContain('API_PORT');
    expect(output).toContain('DATABASE_URL');
    expect(output).toContain('REDIS_URL');
    expect(process.exitCode).toBe(1);
  });

  it('rethrows errors that are not configuration errors', async () => {
    const failure = new Error('listen failed');
    create.mockRejectedValue(failure);

    await expect(startApi(validEnv, errorOutput)).rejects.toBe(failure);

    expect(written).toEqual([]);
    expect(process.exitCode).toBe(initialExitCode);
  });

  it('listens on the configured host and port for a valid configuration', async () => {
    const { app, calls } = fakeApp();
    create.mockResolvedValue(app);

    const started = await startApi({ ...validEnv, API_HOST: '0.0.0.0' }, errorOutput);

    expect(started).toBe(app);
    expect(calls.shutdownHooks).toBe(1);
    expect(calls.listen).toEqual([[3000, '0.0.0.0']]);
    expect(written).toEqual([]);
  });

  it('configures the HTTP edge (proxy, body limits, CORS, /auth headers) and the error filter before listening', async () => {
    const { app, calls } = fakeApp();
    create.mockResolvedValue(app);

    await startApi({ ...validEnv, NODE_ENV: 'production' }, errorOutput);

    expect(calls.order).toEqual([
      'set',
      'useBodyParser',
      'useBodyParser',
      'enableCors',
      'use',
      'useGlobalFilters',
      'listen',
    ]);
  });

  it('does not trust a proxy unless TRUST_PROXY says how many hops', async () => {
    const { app, calls } = fakeApp();
    create.mockResolvedValue(app);

    await startApi(validEnv, errorOutput);
    expect(calls.settings).toEqual([['trust proxy', 0]]);

    const second = fakeApp();
    create.mockResolvedValue(second.app);
    await startApi({ ...validEnv, TRUST_PROXY: '2' }, errorOutput);
    expect(second.calls.settings).toEqual([['trust proxy', 2]]);
  });

  it('limits urlencoded forms to 16 KiB and lets CORS through for the listed client origins only, with credentials', async () => {
    const { app, calls } = fakeApp();
    create.mockResolvedValue(app);

    await startApi(
      { ...validEnv, AUTH_ALLOWED_ORIGINS: 'http://127.0.0.1:5173,https://admin.example' },
      errorOutput,
    );

    expect(calls.bodyParsers).toContainEqual(['urlencoded', { limit: 16 * 1024, extended: false }]);
    expect(calls.cors).toEqual([
      { origin: ['http://127.0.0.1:5173', 'https://admin.example'], credentials: true },
    ]);
  });

  it.each(['JWT_ACCESS_SECRET', 'API_PUBLIC_ORIGIN', 'AUTH_ALLOWED_ORIGINS'])(
    'refuses to start in production without %s: exit code 1, the key named, no app created',
    async (key) => {
      const rest = Object.fromEntries(Object.entries(validEnv).filter(([name]) => name !== key));

      const app = await startApi({ ...rest, NODE_ENV: 'production' }, errorOutput);

      expect(app).toBeUndefined();
      expect(written.join('')).toContain(key);
      expect(process.exitCode).toBe(1);
      expect(create).not.toHaveBeenCalled();
    },
  );

  it('serves the API docs outside production', async () => {
    const { app, calls } = fakeApp();
    create.mockResolvedValue(app);
    setupDocs.mockImplementation(() => calls.order.push('docs'));

    await startApi(validEnv, errorOutput);

    expect(calls.order.slice(-4)).toEqual(['useGlobalFilters', 'use', 'docs', 'listen']);
    expect(setupDocs).toHaveBeenCalledWith('docs', app, { openapi: '3.0.0' }, expect.anything());
  });

  it('does not serve the API docs in production without API_DOCS', async () => {
    const { app } = fakeApp();
    create.mockResolvedValue(app);

    await startApi({ ...validEnv, NODE_ENV: 'production' }, errorOutput);

    expect(createDocument).not.toHaveBeenCalled();
    expect(setupDocs).not.toHaveBeenCalled();
  });

  it('serves the API docs in production with API_DOCS=true', async () => {
    const { app } = fakeApp();
    create.mockResolvedValue(app);

    await startApi({ ...validEnv, NODE_ENV: 'production', API_DOCS: 'true' }, errorOutput);

    expect(setupDocs).toHaveBeenCalledTimes(1);
  });

  it('names API_DOCS and never creates the app when its value is invalid', async () => {
    const app = await startApi({ ...validEnv, API_DOCS: 'secret-yes' }, errorOutput);

    const output = written.join('');
    expect(app).toBeUndefined();
    expect(output).toContain('API_DOCS');
    expect(output).not.toContain('secret-yes');
    expect(process.exitCode).toBe(1);
    expect(create).not.toHaveBeenCalled();
  });

  it('prefers listenPort over API_PORT', async () => {
    const { app, calls } = fakeApp();
    create.mockResolvedValue(app);

    await startApi(validEnv, errorOutput, { listenPort: 0 });

    expect(calls.listen).toEqual([[0, '127.0.0.1']]);
  });

  it('installs the Redis Socket.IO adapter, built from the application Redis client, before listening', async () => {
    const { app, calls, redis } = fakeApp();
    create.mockResolvedValue(app);

    await startApi(validEnv, errorOutput);

    expect(calls.resolved).toEqual([REDIS_CLIENT]);
    expect(calls.webSocketAdapters).toHaveLength(1);
    expect(calls.webSocketAdapters[0]).toBeInstanceOf(RedisIoAdapter);
    expect(redis.duplicate).toHaveBeenCalledTimes(2);
    expect(calls.adaptersAtListen).toEqual([1]);
  });
});
