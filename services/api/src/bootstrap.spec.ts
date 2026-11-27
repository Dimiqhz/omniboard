import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { startApi } from './bootstrap.js';

const { create, createDocument, setupDocs } = vi.hoisted(() => ({
  create: vi.fn(),
  createDocument: vi.fn(),
  setupDocs: vi.fn(),
}));

vi.mock('@nestjs/core', () => ({ NestFactory: { create } }));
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
};

interface FakeApp {
  readonly app: {
    enableShutdownHooks(): void;
    useBodyParser(type: string, options: unknown): void;
    useGlobalFilters(...filters: unknown[]): void;
    use(...args: unknown[]): void;
    listen(...args: unknown[]): Promise<void>;
  };
  /** Call order: HTTP setup must happen before `listen`. */
  readonly calls: { order: string[]; shutdownHooks: number; listen: unknown[][] };
}

function fakeApp(): FakeApp {
  const calls: FakeApp['calls'] = { order: [], shutdownHooks: 0, listen: [] };
  const app: FakeApp['app'] = {
    enableShutdownHooks: () => {
      calls.shutdownHooks += 1;
    },
    useBodyParser: () => {
      calls.order.push('useBodyParser');
    },
    useGlobalFilters: () => {
      calls.order.push('useGlobalFilters');
    },
    use: () => {
      calls.order.push('securityHeadersForDocs');
    },
    listen: (...args: unknown[]) => {
      calls.order.push('listen');
      calls.listen.push(args);
      return Promise.resolve();
    },
  };
  return { app, calls };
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

  it('configures the body limit and the global error filter before listening', async () => {
    const { app, calls } = fakeApp();
    create.mockResolvedValue(app);

    await startApi({ ...validEnv, NODE_ENV: 'production' }, errorOutput);

    expect(calls.order).toEqual(['useBodyParser', 'useGlobalFilters', 'listen']);
  });

  it('serves the API docs outside production', async () => {
    const { app, calls } = fakeApp();
    create.mockResolvedValue(app);
    setupDocs.mockImplementation(() => calls.order.push('docs'));

    await startApi(validEnv, errorOutput);

    expect(calls.order).toEqual([
      'useBodyParser',
      'useGlobalFilters',
      'securityHeadersForDocs',
      'docs',
      'listen',
    ]);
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
});
