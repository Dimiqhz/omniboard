import { describe, expect, it } from 'vitest';
import { AppConfigError, parseAppConfig } from './app-config.js';

const validEnv = {
  NODE_ENV: 'test',
  API_PORT: '3000',
  DATABASE_URL: 'postgres://user:s3cr3t-value@127.0.0.1:5432/app',
  REDIS_URL: 'redis://:s3cr3t-value@127.0.0.1:6379',
  JWT_ACCESS_SECRET: 's3cr3t-access-key-with-at-least-32-chars',
  API_PUBLIC_ORIGIN: 'https://api.example.com',
  AUTH_ALLOWED_ORIGINS: 'https://app.example.com, https://admin.example.com:8443',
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
      jwtAccessSecret: validEnv.JWT_ACCESS_SECRET,
      apiPublicOrigin: 'https://api.example.com',
      authAllowedOrigins: ['https://app.example.com', 'https://admin.example.com:8443'],
      trustProxy: 0,
      loginLimitPerIp: 30,
      loginLimitPerEmail: 10,
      loginLimitWindowSeconds: 900,
      healthLimitPerMinute: 60,
      webhookLimitPerMinute: 120,
      gitlabBaseUrl: 'https://gitlab.com',
      ciAllowedOwners: [],
    });
  });

  it('leaves the CI provider keys unset by default', () => {
    expect(parseAppConfig(validEnv)).toMatchObject({
      githubToken: undefined,
      gitlabToken: undefined,
      githubWebhookSecret: undefined,
      gitlabWebhookToken: undefined,
    });
  });

  it('reads the CI owner allow-list in lower case, without blanks and repeats', () => {
    const config = parseAppConfig({
      ...validEnv,
      CI_ALLOWED_OWNERS: ' Acme, acme ,,Platform.Team ',
    });

    expect(config.ciAllowedOwners).toEqual(['acme', 'platform.team']);
  });

  it('starts with an empty CI owner allow-list', () => {
    expect(parseAppConfig(validEnv).ciAllowedOwners).toEqual([]);
  });

  it('reads the CI provider keys and treats an empty value as not set', () => {
    const config = parseAppConfig({
      ...validEnv,
      GITHUB_TOKEN: 'ghp_placeholder',
      GITLAB_TOKEN: '',
      GITLAB_BASE_URL: 'https://git.example.com/gitlab/',
      GITHUB_WEBHOOK_SECRET: 'a-github-secret-of-16+',
      GITLAB_WEBHOOK_TOKEN: '',
      WEBHOOK_LIMIT_PER_MINUTE: '9',
    });

    expect(config).toMatchObject({
      githubToken: 'ghp_placeholder',
      gitlabToken: undefined,
      gitlabBaseUrl: 'https://git.example.com/gitlab',
      githubWebhookSecret: 'a-github-secret-of-16+',
      gitlabWebhookToken: undefined,
      webhookLimitPerMinute: 9,
    });
  });

  it.each([
    ['a plain http GitLab address', 'GITLAB_BASE_URL', 'http://gitlab.example.com'],
    ['a GitLab address with credentials', 'GITLAB_BASE_URL', 'https://user:pw@gitlab.example.com'],
    ['a GitLab address with a query', 'GITLAB_BASE_URL', 'https://gitlab.example.com/?x=1'],
    ['a GitLab address with a fragment', 'GITLAB_BASE_URL', 'https://gitlab.example.com/#x'],
    ['a GitLab address that is not a URL', 'GITLAB_BASE_URL', 'gitlab.example.com'],
    ['a GitHub webhook secret under 16 characters', 'GITHUB_WEBHOOK_SECRET', 'short'],
    ['a GitLab webhook token under 16 characters', 'GITLAB_WEBHOOK_TOKEN', 'short'],
    ['a zero webhook limit', 'WEBHOOK_LIMIT_PER_MINUTE', '0'],
    ['a CI owner with a slash', 'CI_ALLOWED_OWNERS', 'acme/app'],
  ])('rejects %s, naming the key and never the value', (_label, key, value) => {
    const error = configError({ ...validEnv, [key]: value });

    expect(error.invalidKeys).toEqual([key]);
    expect(error.message).not.toContain(value);
  });

  it('reads the explicit limits and the proxy hop count', () => {
    const config = parseAppConfig({
      ...validEnv,
      TRUST_PROXY: '2',
      LOGIN_LIMIT_PER_IP: '5',
      LOGIN_LIMIT_PER_EMAIL: '3',
      LOGIN_LIMIT_WINDOW_SECONDS: '60',
      HEALTH_LIMIT_PER_MINUTE: '7',
    });

    expect(config).toMatchObject({
      trustProxy: 2,
      loginLimitPerIp: 5,
      loginLimitPerEmail: 3,
      loginLimitWindowSeconds: 60,
      healthLimitPerMinute: 7,
    });
  });

  it('drops a repeated origin from the allow-list', () => {
    const config = parseAppConfig({
      ...validEnv,
      AUTH_ALLOWED_ORIGINS: 'https://a.example.com,https://a.example.com',
    });

    expect(config.authAllowedOrigins).toEqual(['https://a.example.com']);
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

  describe('authentication keys', () => {
    const production = { ...validEnv, NODE_ENV: 'production' };

    it.each(['JWT_ACCESS_SECRET', 'API_PUBLIC_ORIGIN', 'AUTH_ALLOWED_ORIGINS'])(
      'requires %s outside the test environment',
      (key) => {
        expect(configError({ ...production, [key]: undefined }).invalidKeys).toEqual([key]);
      },
    );

    it.each(['JWT_ACCESS_SECRET', 'API_PUBLIC_ORIGIN', 'AUTH_ALLOWED_ORIGINS'])(
      'requires %s in NODE_ENV=test too: no key has a built-in value',
      (key) => {
        expect(configError({ ...validEnv, [key]: undefined }).invalidKeys).toEqual([key]);
      },
    );

    it.each(['development', 'production'])(
      'rejects the placeholder secret of .env.example when NODE_ENV=%s, naming only the key',
      (nodeEnv) => {
        const placeholder = 'change-me-to-a-random-string-of-at-least-32-characters';
        const error = configError({
          ...validEnv,
          NODE_ENV: nodeEnv,
          JWT_ACCESS_SECRET: placeholder,
        });

        expect(error.invalidKeys).toEqual(['JWT_ACCESS_SECRET']);
        expect(error.message).not.toContain(placeholder);
      },
    );

    it.each(['Change-Me-' + 'x'.repeat(30), 'change-me'.padEnd(64, '0')])(
      'rejects any secret that starts with change-me outside the test environment (%s)',
      (secret) => {
        expect(
          configError({ ...validEnv, NODE_ENV: 'production', JWT_ACCESS_SECRET: secret })
            .invalidKeys,
        ).toEqual(['JWT_ACCESS_SECRET']);
      },
    );

    it.each(['development', 'production'])(
      'rejects a secret shorter than 32 bytes when NODE_ENV=%s',
      (nodeEnv) => {
        const secret = 'я'.repeat(15);
        expect(Buffer.byteLength(secret)).toBe(30);

        expect(
          configError({ ...validEnv, NODE_ENV: nodeEnv, JWT_ACCESS_SECRET: secret }).invalidKeys,
        ).toEqual(['JWT_ACCESS_SECRET']);
      },
    );

    it('accepts a random secret of 32 bytes or more outside the test environment', () => {
      const secret = 'q7Zk2vN9xB4mT8wLr3Yc6HfJd1SgPa5E';
      expect(Buffer.byteLength(secret)).toBe(32);

      const config = parseAppConfig({
        ...validEnv,
        NODE_ENV: 'production',
        JWT_ACCESS_SECRET: secret,
      });

      expect(config.jwtAccessSecret).toBe(secret);
    });

    it('keeps the explicit value as is', () => {
      const config = parseAppConfig({ ...validEnv, JWT_ACCESS_SECRET: 'x'.repeat(40) });

      expect(config.jwtAccessSecret).toBe('x'.repeat(40));
    });

    it.each([
      ['a secret of 31 characters', 'JWT_ACCESS_SECRET', 'a'.repeat(31)],
      ['an empty secret', 'JWT_ACCESS_SECRET', ''],
      ['an API origin with a path', 'API_PUBLIC_ORIGIN', 'https://api.example.com/v1'],
      ['an API origin with a trailing slash', 'API_PUBLIC_ORIGIN', 'https://api.example.com/'],
      ['an API origin with userinfo', 'API_PUBLIC_ORIGIN', 'https://user@api.example.com'],
      ['an API origin with a query', 'API_PUBLIC_ORIGIN', 'https://api.example.com?x=1'],
      ['an API origin that is not http(s)', 'API_PUBLIC_ORIGIN', 'ftp://api.example.com'],
      ['an API origin that is not a url', 'API_PUBLIC_ORIGIN', 'api.example.com'],
      ['an origin list with a path', 'AUTH_ALLOWED_ORIGINS', 'https://a.example.com,https://b/x'],
      ['an empty origin list', 'AUTH_ALLOWED_ORIGINS', ''],
      ['an empty item in the origin list', 'AUTH_ALLOWED_ORIGINS', 'https://a.example.com,'],
      ['a negative proxy count', 'TRUST_PROXY', '-1'],
      ['a fractional proxy count', 'TRUST_PROXY', '1.5'],
      ['an empty proxy count', 'TRUST_PROXY', ''],
      ['a proxy count above the cap', 'TRUST_PROXY', '11'],
      ['a zero login limit per ip', 'LOGIN_LIMIT_PER_IP', '0'],
      ['a non-numeric email limit', 'LOGIN_LIMIT_PER_EMAIL', 'many'],
      ['a zero window', 'LOGIN_LIMIT_WINDOW_SECONDS', '0'],
      ['a zero health limit', 'HEALTH_LIMIT_PER_MINUTE', '0'],
    ])('rejects %s', (_title, key, value) => {
      expect(configError({ ...production, [key]: value }).invalidKeys).toEqual([key]);
    });

    it('names the key and never leaks the secret or the origins', () => {
      const error = configError({
        ...production,
        JWT_ACCESS_SECRET: 'short-s3cr3t',
        AUTH_ALLOWED_ORIGINS: 'https://leak.example.com/path',
      });

      expect(error.invalidKeys).toEqual(['JWT_ACCESS_SECRET', 'AUTH_ALLOWED_ORIGINS']);
      expect(error.message).not.toContain('s3cr3t');
      expect(error.message).not.toContain('leak.example.com');
    });
  });
});
