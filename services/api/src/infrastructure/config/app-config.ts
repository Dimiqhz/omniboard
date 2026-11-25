import { z } from 'zod';

const MAX_PORT = 65_535;
const DEFAULT_API_HOST = '127.0.0.1';

const appConfigSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']),
  API_HOST: z.string().min(1).default(DEFAULT_API_HOST),
  API_PORT: z.coerce.number().int().min(1).max(MAX_PORT),
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
  REDIS_URL: z.url({ protocol: /^rediss?$/ }),
});

export interface AppConfig {
  readonly nodeEnv: 'development' | 'test' | 'production';
  readonly apiHost: string;
  readonly apiPort: number;
  readonly databaseUrl: string;
  readonly redisUrl: string;
}

export const APP_CONFIG = Symbol('APP_CONFIG');

/** Environment validation error: names the offending keys but never contains their values. */
export class AppConfigError extends Error {
  constructor(readonly invalidKeys: readonly string[]) {
    super(`Invalid environment configuration, check keys: ${invalidKeys.join(', ')}`);
    this.name = 'AppConfigError';
  }
}

export function parseAppConfig(env: Readonly<Record<string, string | undefined>>): AppConfig {
  const result = appConfigSchema.safeParse(env);
  if (!result.success) {
    const keys = result.error.issues.map((issue) => String(issue.path[0] ?? 'unknown'));
    throw new AppConfigError([...new Set(keys)]);
  }
  const values = result.data;
  return {
    nodeEnv: values.NODE_ENV,
    apiHost: values.API_HOST,
    apiPort: values.API_PORT,
    databaseUrl: values.DATABASE_URL,
    redisUrl: values.REDIS_URL,
  };
}
