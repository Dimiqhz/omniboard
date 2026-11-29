import { sessionResponseSchema, type SessionResponse } from '@omniboard/contracts';

export type SessionOutcome =
  | { readonly kind: 'authenticated'; readonly session: SessionResponse }
  | { readonly kind: 'unauthenticated' };

export class SessionRequestError extends Error {
  constructor(reason: string, options?: ErrorOptions) {
    super(`Не удалось получить сессию: ${reason}.`, options);
    this.name = 'SessionRequestError';
  }
}

/**
 * Requests a session using the refresh cookie; 401 is the normal "not signed in" outcome. Any other
 * failure (network, 403, 429, 5xx, off-contract response) is a `SessionRequestError`.
 */
export async function requestSession(
  fetchFn: typeof fetch,
  apiOrigin: string,
  signal: AbortSignal,
): Promise<SessionOutcome> {
  let response: Response;
  try {
    response = await fetchFn(`${apiOrigin}/auth/refresh`, {
      method: 'POST',
      credentials: 'include',
      headers: { Accept: 'application/json' },
      signal,
    });
  } catch (cause) {
    throw new SessionRequestError('сеть недоступна', { cause });
  }

  if (response.status === 401) return { kind: 'unauthenticated' };
  if (!response.ok) throw new SessionRequestError(`статус ${String(response.status)}`);

  let body: unknown;
  try {
    body = await response.json();
  } catch (cause) {
    throw new SessionRequestError('ответ не JSON', { cause });
  }
  const parsed = sessionResponseSchema.safeParse(body);
  if (!parsed.success) throw new SessionRequestError('ответ не соответствует контракту');
  return { kind: 'authenticated', session: parsed.data };
}
