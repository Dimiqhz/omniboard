import { randomUUID } from 'node:crypto';
import type { Server } from 'node:http';
import request from 'supertest';

/** An origin the test app allows for clients (`TEST_ENV_DEFAULTS` of the config). */
export const CLIENT_ORIGIN = 'http://127.0.0.1:5173';
export const OTHER_CLIENT_ORIGIN = 'http://127.0.0.1:4200';
/** The `API_PUBLIC_ORIGIN` of the test app, the only origin a form may be posted from. */
export const API_ORIGIN = 'http://127.0.0.1:3000';
export const EVIL_ORIGIN = 'https://evil.example';

export const REFRESH_COOKIE_NAME = 'ob_refresh';
export const TEST_PASSWORD = 'correct horse battery staple';

export function uniqueEmail(): string {
  return `user-${randomUUID()}@example.com`;
}

export interface RegisterFields {
  readonly email: string;
  readonly password: string;
  readonly displayName: string;
  readonly organizationName: string;
  /** The form checkbox: `on` when ticked, absent otherwise. */
  readonly consent: string | undefined;
}

export function registerFields(overrides: Partial<RegisterFields> = {}): RegisterFields {
  return {
    email: uniqueEmail(),
    password: TEST_PASSWORD,
    displayName: 'Анна Соколова',
    organizationName: 'Северный контур',
    consent: 'on',
    ...overrides,
  };
}

export interface FormOptions {
  readonly origin?: string | null;
  readonly redirect?: string;
  readonly forwardedFor?: string;
  readonly userAgent?: string;
}

function formRequest(
  server: Server,
  path: string,
  fields: Record<string, string | undefined>,
  options: FormOptions,
) {
  const call = request(server).post(path).type('form');
  const origin = options.origin === undefined ? API_ORIGIN : options.origin;
  if (origin !== null) call.set('Origin', origin);
  if (options.forwardedFor !== undefined) call.set('X-Forwarded-For', options.forwardedFor);
  if (options.userAgent !== undefined) call.set('User-Agent', options.userAgent);
  return call.send({ redirect: options.redirect ?? `${CLIENT_ORIGIN}/`, ...fields });
}

/** Posts the registration form as the page does: urlencoded, from the API origin. */
export function postRegisterForm(
  server: Server,
  fields: RegisterFields,
  options: FormOptions = {},
) {
  return formRequest(server, '/auth/register', { ...fields }, options);
}

/** Posts the sign-in form as the page does: urlencoded, from the API origin. */
export function postLoginForm(
  server: Server,
  fields: { readonly email: string; readonly password: string },
  options: FormOptions = {},
) {
  return formRequest(server, '/auth/login', { ...fields }, options);
}

/** `Set-Cookie` header lines of a response. */
export function setCookieLines(response: { headers: Record<string, unknown> }): string[] {
  const header = response.headers['set-cookie'];
  return Array.isArray(header)
    ? header.filter((line): line is string => typeof line === 'string')
    : [];
}

/** The refresh cookie line of a response, or `undefined` if it set none. */
export function refreshCookieLine(response: {
  headers: Record<string, unknown>;
}): string | undefined {
  return setCookieLines(response).find((line) => line.startsWith(`${REFRESH_COOKIE_NAME}=`));
}

/** Formats `ob_refresh=<token>` for a `Cookie` header. */
export function refreshCookieHeader(response: { headers: Record<string, unknown> }): string {
  const line = refreshCookieLine(response);
  if (line === undefined) throw new Error('The response set no refresh cookie.');
  return line.split(';')[0] ?? '';
}

export function postRefresh(
  server: Server,
  cookie: string | undefined,
  origin: string | null = CLIENT_ORIGIN,
) {
  const call = request(server).post('/auth/refresh');
  if (cookie !== undefined) call.set('Cookie', cookie);
  if (origin !== null) call.set('Origin', origin);
  return call;
}

/** Registers an account through the form and returns its credentials and refresh cookie. */
export async function registerAccount(server: Server): Promise<{
  readonly fields: RegisterFields;
  readonly cookie: string;
}> {
  const fields = registerFields();
  const response = await postRegisterForm(server, fields);
  return { fields, cookie: refreshCookieHeader(response) };
}

/** The text of the page's alert region, or `undefined` if the page shows none. */
export function pageMessage(html: string): string | undefined {
  return /<p class="error" role="alert">([^<]*)<\/p>/.exec(html)?.[1];
}
