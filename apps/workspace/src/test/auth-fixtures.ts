import type { AuthEnvironment } from '../auth/auth-environment';

export const API_ORIGIN = 'https://api.omniboard.devstand24.ru';
export const CLIENT_HREF = 'https://omniboard.devstand24.ru/board?view=kanban';

export const SESSION = {
  accessToken: 'access-token-one',
  expiresInSeconds: 900,
  user: {
    id: '0b5d2f7e-3c1a-4f55-9a52-6c2f3b6f9a10',
    email: 'anna.sokolova@example.com',
    displayName: 'Анна Соколова',
  },
};

export function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

export function createTestEnvironment(fetchFn: typeof fetch) {
  const redirect = vi.fn<(url: string) => void>();
  const environment: AuthEnvironment = {
    apiOrigin: API_ORIGIN,
    fetch: fetchFn,
    currentHref: () => CLIENT_HREF,
    redirect,
  };
  return { environment, redirect };
}

export interface RecordedRequest {
  readonly method: string;
  readonly path: string;
  readonly authorization: string | null;
}

/**
 * Fake API that serves queued responses per path and records requests. RTK requests arrive as
 * `Request`, session requests as `(url, init)`.
 */
export function createFakeApi(responses: Readonly<Record<string, (() => Response)[]>>) {
  const queues = new Map(Object.entries(responses).map(([path, list]) => [path, [...list]]));
  const requests: RecordedRequest[] = [];
  const fetchFn = vi.fn<typeof fetch>((input, init) => {
    const request = input instanceof Request ? input : new Request(input, init);
    const path = new URL(request.url).pathname;
    requests.push({
      method: request.method,
      path,
      authorization: request.headers.get('Authorization'),
    });
    const respond = queues.get(path)?.shift();
    return Promise.resolve(respond ? respond() : jsonResponse(404, {}));
  });
  return { fetchFn, requests };
}
