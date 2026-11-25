import { describe, expect, it } from 'vitest';
import { AppConfigError, parseAppConfig } from './app-config.js';

const validEnv = {
  NODE_ENV: 'test',
  API_PORT: '3000',
  DATABASE_URL: 'postgres://user:s3cr3t-value@127.0.0.1:5432/app',
  REDIS_URL: 'redis://:s3cr3t-value@127.0.0.1:6379',
};

function configError(env: Record<string, string | undefined>): AppConfigError {
  try {
    parseAppConfig(env);
  } catch (error) {
    if (error instanceof AppConfigError) return error;
    throw error;
  }
  throw new Error('parseAppConfig did not throw');
}

describe('parseAppConfig', () => {
  it('returns a typed config and defaults API_HOST to loopback', () => {
    expect(parseAppConfig(validEnv)).toEqual({
      nodeEnv: 'test',
      apiHost: '127.0.0.1',
      apiPort: 3000,
      databaseUrl: validEnv.DATABASE_URL,
      redisUrl: validEnv.REDIS_URL,
    });
  });

  it('accepts postgresql:// and rediss:// schemes and an explicit host', () => {
    const config = parseAppConfig({
      ...validEnv,
      API_HOST: '0.0.0.0',
      DATABASE_URL: 'postgresql://u:p@db/app',
      REDIS_URL: 'rediss://:p@cache:6380',
    });

    expect(config.apiHost).toBe('0.0.0.0');
    expect(config.databaseUrl).toBe('postgresql://u:p@db/app');
    expect(config.redisUrl).toBe('rediss://:p@cache:6380');
  });

  it('names the missing key', () => {
    const error = configError({ ...validEnv, DATABASE_URL: undefined });

    expect(error.invalidKeys).toEqual(['DATABASE_URL']);
    expect(error.message).toContain('DATABASE_URL');
  });

  it('names every invalid key and never includes any value', () => {
    const error = configError({
      ...validEnv,
      REDIS_URL: 'not-a-url-s3cr3t',
      API_PORT: '70000',
      NODE_ENV: 'staging-s3cr3t',
    });

    expect(error.invalidKeys).toEqual(['NODE_ENV', 'API_PORT', 'REDIS_URL']);
    expect(error.message).not.toContain('s3cr3t');
    expect(error.message).not.toContain('70000');
  });

  it.each([
    ['postgres url with a redis scheme', 'DATABASE_URL', 'redis://:p@127.0.0.1:6379'],
    ['redis url with an http scheme', 'REDIS_URL', 'http://127.0.0.1:6379'],
    ['zero port', 'API_PORT', '0'],
    ['fractional port', 'API_PORT', '3000.5'],
    ['non-numeric port', 'API_PORT', 'abc'],
    ['empty port', 'API_PORT', ''],
    ['empty host', 'API_HOST', ''],
  ])('rejects %s', (_title, key, value) => {
    const error = configError({ ...validEnv, [key]: value });

    expect(error.invalidKeys).toEqual([key]);
  });
});
