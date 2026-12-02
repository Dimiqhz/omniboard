import { z } from 'zod';

const MAX_PORT = 65_535;
const DEFAULT_API_HOST = '127.0.0.1';

const JWT_SECRET_MIN_LENGTH = 32;
const JWT_SECRET_MAX_LENGTH = 512;
/** Prefix of every placeholder secret in `.env.example`. */
const PLACEHOLDER_SECRET_PREFIX = 'change-me';
const MAX_ALLOWED_ORIGINS = 20;
const MAX_TRUST_PROXY_HOPS = 10;
const MAX_LIMIT_PER_WINDOW = 100_000;
const MAX_LIMIT_WINDOW_SECONDS = 86_400;
const DEFAULT_LOGIN_LIMIT_PER_IP = 30;
const DEFAULT_LOGIN_LIMIT_PER_EMAIL = 10;
const DEFAULT_LOGIN_LIMIT_WINDOW_SECONDS = 900;
const DEFAULT_HEALTH_LIMIT_PER_MINUTE = 60;
const DEFAULT_WEBHOOK_LIMIT_PER_MINUTE = 120;
const PROVIDER_TOKEN_MAX_LENGTH = 512;
const WEBHOOK_SECRET_MIN_LENGTH = 16;
const GITLAB_BASE_URL_MAX_LENGTH = 200;
const DEFAULT_GITLAB_BASE_URL = 'https://gitlab.com';
const TRAILING_SLASHES = /\/+$/;
const MAX_CI_ALLOWED_OWNERS = 100;
const CI_OWNER_PATTERN = /^[A-Za-z0-9_.-]{1,100}$/;

/** A non-negative decimal integer in [min, max]; `fallback` applies when the key is absent. */
function integerKey(min: number, max: number, fallback?: number) {
  const schema = z
    .string()
    .regex(/^\d{1,9}$/)
    .transform(Number)
    .pipe(z.number().int().min(min).max(max));
  return fallback === undefined ? schema : schema.default(fallback);
}

/**
 * `http(s)://host[:port]` exactly as a browser sends it in `Origin`: no path, query or userinfo.
 */
const originSchema = z.string().refine((value) => {
  if (!URL.canParse(value)) return false;
  const url = new URL(value);
  return (url.protocol === 'http:' || url.protocol === 'https:') && url.origin === value;
});

const originListSchema = z
  .string()
  .transform((value) => value.split(',').map((item) => item.trim()))
  .pipe(z.array(originSchema).min(1).max(MAX_ALLOWED_ORIGINS));

/** Comma-separated repository owners, lower-cased; an empty or absent value is an empty list. */
const ciOwnerListSchema = z
  .string()
  .default('')
  .transform((value) =>
    value
      .split(',')
      .map((item) => item.trim().toLowerCase())
      .filter((item) => item !== ''),
  )
  .pipe(z.array(z.string().regex(CI_OWNER_PATTERN)).max(MAX_CI_ALLOWED_OWNERS));

/** A key that may be left empty in `.env`: an empty value counts as not set. */
function optionalKey(schema: z.ZodString) {
  return z.preprocess((value) => (value === '' ? undefined : value), schema.optional());
}

/**
 * GitLab address as `https://host[:port][/prefix]` without credentials, query or fragment, returned
 * without a trailing slash. It is the only source of the GitLab adapter's host, so plain `http` is
 * refused.
 */
const gitlabBaseUrlSchema = z
  .string()
  .max(GITLAB_BASE_URL_MAX_LENGTH)
  .refine((value) => {
    if (!URL.canParse(value)) return false;
    const url = new URL(value);
    return (
      url.protocol === 'https:' &&
      url.username === '' &&
      url.password === '' &&
      url.search === '' &&
      url.hash === ''
    );
  })
  .transform((value) => {
    const url = new URL(value);
    return `${url.origin}${url.pathname.replace(TRAILING_SLASHES, '')}`;
  });

/** Detects placeholder secrets: the signing key must not be a value readable in the repository. */
function isPlaceholderSecret(secret: string): boolean {
  return secret.toLowerCase().startsWith(PLACEHOLDER_SECRET_PREFIX);
}

const appConfigSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']),
    API_HOST: z.string().min(1).default(DEFAULT_API_HOST),
    API_PORT: z.coerce.number().int().min(1).max(MAX_PORT),
    DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
    REDIS_URL: z.url({ protocol: /^rediss?$/ }),
    JWT_ACCESS_SECRET: z.string().min(JWT_SECRET_MIN_LENGTH).max(JWT_SECRET_MAX_LENGTH),
    API_PUBLIC_ORIGIN: originSchema,
    AUTH_ALLOWED_ORIGINS: originListSchema,
    TRUST_PROXY: integerKey(0, MAX_TRUST_PROXY_HOPS, 0),
    LOGIN_LIMIT_PER_IP: integerKey(1, MAX_LIMIT_PER_WINDOW, DEFAULT_LOGIN_LIMIT_PER_IP),
    LOGIN_LIMIT_PER_EMAIL: integerKey(1, MAX_LIMIT_PER_WINDOW, DEFAULT_LOGIN_LIMIT_PER_EMAIL),
    LOGIN_LIMIT_WINDOW_SECONDS: integerKey(
      1,
      MAX_LIMIT_WINDOW_SECONDS,
      DEFAULT_LOGIN_LIMIT_WINDOW_SECONDS,
    ),
    HEALTH_LIMIT_PER_MINUTE: integerKey(1, MAX_LIMIT_PER_WINDOW, DEFAULT_HEALTH_LIMIT_PER_MINUTE),
    WEBHOOK_LIMIT_PER_MINUTE: integerKey(1, MAX_LIMIT_PER_WINDOW, DEFAULT_WEBHOOK_LIMIT_PER_MINUTE),
    GITHUB_TOKEN: optionalKey(z.string().min(1).max(PROVIDER_TOKEN_MAX_LENGTH)),
    GITLAB_TOKEN: optionalKey(z.string().min(1).max(PROVIDER_TOKEN_MAX_LENGTH)),
    GITLAB_BASE_URL: z.preprocess(
      (value) => (value === '' ? undefined : value),
      gitlabBaseUrlSchema.default(DEFAULT_GITLAB_BASE_URL),
    ),
    CI_ALLOWED_OWNERS: ciOwnerListSchema,
    GITHUB_WEBHOOK_SECRET: optionalKey(
      z.string().min(WEBHOOK_SECRET_MIN_LENGTH).max(PROVIDER_TOKEN_MAX_LENGTH),
    ),
    GITLAB_WEBHOOK_TOKEN: optionalKey(
      z.string().min(WEBHOOK_SECRET_MIN_LENGTH).max(PROVIDER_TOKEN_MAX_LENGTH),
    ),
  })
  .superRefine((values, context) => {
    if (values.NODE_ENV !== 'test' && isPlaceholderSecret(values.JWT_ACCESS_SECRET)) {
      context.addIssue({
        code: 'custom',
        path: ['JWT_ACCESS_SECRET'],
        message: 'JWT_ACCESS_SECRET is a placeholder',
      });
    }
  });

export interface AppConfig {
  readonly nodeEnv: 'development' | 'test' | 'production';
  readonly apiHost: string;
  readonly apiPort: number;
  readonly databaseUrl: string;
  readonly redisUrl: string;
  /** HS256 key of the access JWT (at least 32 characters). */
  readonly jwtAccessSecret: string;
  /** Origin the API is served from; also the `iss` and `aud` of the access JWT. */
  readonly apiPublicOrigin: string;
  /** Client origins; the only ones accepted as `redirect` targets and in `Origin`. */
  readonly authAllowedOrigins: readonly string[];
  /** Number of reverse proxies in front of the API (Express `trust proxy` hop count). */
  readonly trustProxy: number;
  readonly loginLimitPerIp: number;
  readonly loginLimitPerEmail: number;
  readonly loginLimitWindowSeconds: number;
  readonly healthLimitPerMinute: number;
  readonly webhookLimitPerMinute: number;
  /** Without a token, runs of this provider come from the demo source. */
  readonly githubToken: string | undefined;
  readonly gitlabToken: string | undefined;
  /**
   * `https://host[:port][/prefix]` without a trailing slash; the only host the GitLab adapter
   * calls.
   */
  readonly gitlabBaseUrl: string;
  /**
   * Lower-cased owners (GitHub accounts, top-level GitLab groups) whose repositories may be
   * connected while the provider has a token. An empty list refuses every repository of such a
   * provider.
   */
  readonly ciAllowedOwners: readonly string[];
  /** Without a secret, the matching webhook route answers 404. */
  readonly githubWebhookSecret: string | undefined;
  readonly gitlabWebhookToken: string | undefined;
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
    jwtAccessSecret: values.JWT_ACCESS_SECRET,
    apiPublicOrigin: values.API_PUBLIC_ORIGIN,
    authAllowedOrigins: [...new Set(values.AUTH_ALLOWED_ORIGINS)],
    trustProxy: values.TRUST_PROXY,
    loginLimitPerIp: values.LOGIN_LIMIT_PER_IP,
    loginLimitPerEmail: values.LOGIN_LIMIT_PER_EMAIL,
    loginLimitWindowSeconds: values.LOGIN_LIMIT_WINDOW_SECONDS,
    healthLimitPerMinute: values.HEALTH_LIMIT_PER_MINUTE,
    webhookLimitPerMinute: values.WEBHOOK_LIMIT_PER_MINUTE,
    githubToken: values.GITHUB_TOKEN,
    gitlabToken: values.GITLAB_TOKEN,
    gitlabBaseUrl: values.GITLAB_BASE_URL,
    ciAllowedOwners: [...new Set(values.CI_ALLOWED_OWNERS)],
    githubWebhookSecret: values.GITHUB_WEBHOOK_SECRET,
    gitlabWebhookToken: values.GITLAB_WEBHOOK_TOKEN,
  };
}
