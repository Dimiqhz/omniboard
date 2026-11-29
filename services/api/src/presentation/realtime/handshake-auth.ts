import { Logger } from '@nestjs/common';
import type { QueryBus } from '@nestjs/cqrs';
import type { CurrentUser } from '@omniboard/contracts';
import type { AccessTokenVerifier } from '../../application/auth/access-token-verifier.port.js';
import { GetCurrentUserQuery } from '../../application/auth/get-current-user.query.js';
import { MAX_HANDSHAKE_TOKEN_LENGTH } from './realtime-limits.js';
import type { SocketData } from './socket-data.js';

/** The `connect_error.message` a client sees; it never says why. */
export const UNAUTHORIZED_HANDSHAKE_MESSAGE = 'unauthorized';

const logger = new Logger('RealtimeHandshake');

/** The part of a connection the handshake reads and fills. */
export interface HandshakeSocket {
  readonly handshake: { readonly auth: Readonly<Record<string, unknown>> };
  data: SocketData;
}

/** Reads the token only from `auth.token`, because a query string would end up in access logs. */
function tokenOf(socket: HandshakeSocket): string | undefined {
  const token: unknown = socket.handshake.auth.token;
  return typeof token === 'string' && token.length > 0 && token.length <= MAX_HANDSHAKE_TOKEN_LENGTH
    ? token
    : undefined;
}

async function findUser(
  queries: Pick<QueryBus, 'execute'>,
  userId: string,
): Promise<CurrentUser | null> {
  try {
    return await queries.execute<GetCurrentUserQuery, CurrentUser>(new GetCurrentUserQuery(userId));
  } catch {
    return null;
  }
}

/** Returns the token's owner, or `null` on any refusal; never throws. */
async function authenticate(
  socket: HandshakeSocket,
  accessTokens: AccessTokenVerifier,
  queries: Pick<QueryBus, 'execute'>,
): Promise<SocketData | null> {
  const token = tokenOf(socket);
  if (token === undefined) return null;
  try {
    const claims = await accessTokens.verify(token);
    const user = claims === null ? null : await findUser(queries, claims.userId);
    if (claims === null || user === null) return null;
    return {
      userId: user.id,
      displayName: user.displayName,
      tokenExpiresAtMs: claims.expiresAt.getTime(),
    };
  } catch (error) {
    logger.error({
      event: 'realtime_handshake_failed',
      errorClass: error instanceof Error ? error.constructor.name : typeof error,
    });
    return null;
  }
}

/**
 * Socket.IO middleware that admits only a genuine, unexpired access token and stores the identity
 * on `socket.data`. Every refusal is the same `unauthorized`.
 */
export function createHandshakeMiddleware(
  accessTokens: AccessTokenVerifier,
  queries: Pick<QueryBus, 'execute'>,
): (socket: HandshakeSocket, next: (error?: Error) => void) => Promise<void> {
  return async (socket, next) => {
    const data = await authenticate(socket, accessTokens, queries);
    if (data === null) {
      logger.log({ event: 'realtime_handshake_refused' });
      next(new Error(UNAUTHORIZED_HANDSHAKE_MESSAGE));
      return;
    }
    socket.data = data;
    next();
  };
}
