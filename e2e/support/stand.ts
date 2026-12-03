import { randomBytes } from 'node:crypto';
import { createServer, type Server } from 'node:net';
import { resolve } from 'node:path';

export const REPOSITORY_ROOT = resolve(import.meta.dirname, '../..');

const LOOPBACK_HOST = '127.0.0.1';
const ADMIN_BUILT_IN_API_HOST_PORT = `${LOOPBACK_HOST}:3000`;
const ADMIN_BUILT_IN_WORKSPACE_HOST_PORT = `${LOOPBACK_HOST}:5173`;
const JWT_SECRET_BYTES = 32;
const MAX_TCP_PORT = 65_535;
const HEALTH_LIMIT_PER_MINUTE_FOR_POLLING = '600';

const PORT_KEYS = {
  api: 'E2E_API_PORT',
  workspace: 'E2E_WORKSPACE_PORT',
  admin: 'E2E_ADMIN_PORT',
} as const;
const JWT_SECRET_KEY = 'E2E_JWT_ACCESS_SECRET';
const REQUIRED_DEMO_KEYS = ['DATABASE_URL', 'REDIS_URL', 'DEMO_USER_PASSWORD'] as const;

type Service = keyof typeof PORT_KEYS;

/** Origins and ports of one run's stand: three free loopback ports chosen at startup. */
export interface Stand {
  readonly ports: Readonly<Record<Service, number>>;
  readonly apiOrigin: string;
  readonly workspaceOrigin: string;
  readonly adminOrigin: string;
  readonly jwtAccessSecret: string;
}

function isMissingFile(error: unknown): boolean {
  return error instanceof Error && 'code' in error && error.code === 'ENOENT';
}

/** Same as `node --env-file-if-exists=.env`: a missing file is fine and existing variables win. */
export function loadRepositoryEnvironment(): void {
  try {
    process.loadEnvFile(resolve(REPOSITORY_ROOT, '.env'));
  } catch (error) {
    if (!isMissingFile(error)) throw error;
  }
}

/** Fails before any server starts, naming missing keys but never their values. */
export function assertDemoEnvironment(env: NodeJS.ProcessEnv): void {
  const missing = REQUIRED_DEMO_KEYS.filter((key) => (env[key] ?? '') === '');
  if (missing.length > 0) {
    throw new Error(`The demo scenario needs these environment keys: ${missing.join(', ')}.`);
  }
}

function listenOnFreePort(): Promise<Server> {
  return new Promise((resolveServer, reject) => {
    const server = createServer();
    server.once('error', reject);
    server.listen(0, LOOPBACK_HOST, () => {
      resolveServer(server);
    });
  });
}

function portOf(server: Server): number {
  const address = server.address();
  if (address === null || typeof address === 'string') {
    throw new Error('A listening TCP server has no port.');
  }
  return address.port;
}

function close(server: Server): Promise<void> {
  return new Promise((resolveClose, reject) => {
    server.close((error) => {
      if (error === undefined) resolveClose();
      else reject(error);
    });
  });
}

async function reserveFreePorts(count: number): Promise<number[]> {
  const servers = await Promise.all(Array.from({ length: count }, listenOnFreePort));
  const ports = servers.map(portOf);
  await Promise.all(servers.map(close));
  return ports;
}

function parsePort(raw: string, key: string): number {
  const port = Number(raw);
  if (!Number.isInteger(port) || port < 1 || port > MAX_TCP_PORT) {
    throw new Error(`${key} is not a TCP port.`);
  }
  return port;
}

/** Stand described by the environment that `resolveStand` filled in. */
export function standFromEnvironment(env: NodeJS.ProcessEnv): Stand {
  const ports = {
    api: parsePort(env[PORT_KEYS.api] ?? '', PORT_KEYS.api),
    workspace: parsePort(env[PORT_KEYS.workspace] ?? '', PORT_KEYS.workspace),
    admin: parsePort(env[PORT_KEYS.admin] ?? '', PORT_KEYS.admin),
  };
  const jwtAccessSecret = env[JWT_SECRET_KEY] ?? '';
  if (jwtAccessSecret === '') throw new Error(`${JWT_SECRET_KEY} is not set.`);
  return {
    ports,
    apiOrigin: `http://${LOOPBACK_HOST}:${String(ports.api)}`,
    workspaceOrigin: `http://${LOOPBACK_HOST}:${String(ports.workspace)}`,
    adminOrigin: `http://${LOOPBACK_HOST}:${String(ports.admin)}`,
    jwtAccessSecret,
  };
}

/**
 * Picks ports and the signing key once and stores them in `env` so worker processes see the same
 * stand.
 */
export async function resolveStand(env: NodeJS.ProcessEnv): Promise<Stand> {
  if ((env[PORT_KEYS.api] ?? '') === '') {
    const [api, workspace, admin] = await reserveFreePorts(Object.keys(PORT_KEYS).length);
    env[PORT_KEYS.api] = String(api);
    env[PORT_KEYS.workspace] = String(workspace);
    env[PORT_KEYS.admin] = String(admin);
    env[JWT_SECRET_KEY] = randomBytes(JWT_SECRET_BYTES).toString('hex');
  }
  return standFromEnvironment(env);
}

export function apiEnvironment(stand: Stand): Record<string, string> {
  return {
    NODE_ENV: 'development',
    API_HOST: LOOPBACK_HOST,
    API_PORT: String(stand.ports.api),
    JWT_ACCESS_SECRET: stand.jwtAccessSecret,
    API_PUBLIC_ORIGIN: stand.apiOrigin,
    AUTH_ALLOWED_ORIGINS: [stand.workspaceOrigin, stand.adminOrigin].join(','),
    HEALTH_LIMIT_PER_MINUTE: HEALTH_LIMIT_PER_MINUTE_FOR_POLLING,
  };
}

export function workspaceEnvironment(stand: Stand): Record<string, string> {
  return { VITE_API_ORIGIN: stand.apiOrigin, VITE_ADMIN_ORIGIN: stand.adminOrigin };
}

/**
 * Maps the API and workspace addresses fixed in the admin build to this run's ports (Chromium
 * only).
 */
export function hostResolverArgs(stand: Stand): string[] {
  const rules = [
    `MAP ${ADMIN_BUILT_IN_API_HOST_PORT} ${LOOPBACK_HOST}:${String(stand.ports.api)}`,
    `MAP ${ADMIN_BUILT_IN_WORKSPACE_HOST_PORT} ${LOOPBACK_HOST}:${String(stand.ports.workspace)}`,
  ];
  return [`--host-resolver-rules=${rules.join(', ')}`];
}
