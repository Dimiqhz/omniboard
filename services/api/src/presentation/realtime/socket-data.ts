import { type Room, roomSchema } from '@omniboard/contracts';
import type { DefaultEventsMap, Server, Socket } from 'socket.io';

/**
 * Data the handshake stores on a connection. Plain values only, because `fetchSockets()` returns it
 * across instances.
 */
export interface SocketData {
  readonly userId: string;
  readonly displayName: string;
  /** Access token expiry in epoch milliseconds; every intent rechecks it. */
  readonly tokenExpiresAtMs: number;
}

export type RealtimeServer = Server<
  DefaultEventsMap,
  DefaultEventsMap,
  DefaultEventsMap,
  SocketData
>;
export type RealtimeSocket = Socket<
  DefaultEventsMap,
  DefaultEventsMap,
  DefaultEventsMap,
  SocketData
>;

/** The Socket.IO room name of a contract room: `board:<uuid>`. */
export function roomName(room: Room): string {
  return `${room.kind}:${room.id}`;
}

/** The inverse of `roomName`; returns `undefined` for a socket's private room (its own id). */
export function parseRoomName(name: string): Room | undefined {
  const separator = name.indexOf(':');
  if (separator < 0) return undefined;
  const parsed = roomSchema.safeParse({
    kind: name.slice(0, separator),
    id: name.slice(separator + 1),
  });
  return parsed.success ? parsed.data : undefined;
}

/** The rooms the connection joined itself, excluding the private room named after its id. */
export function joinedRooms(socket: { readonly rooms: ReadonlySet<string> }): Room[] {
  return [...socket.rooms].flatMap((name) => parseRoomName(name) ?? []);
}

/**
 * Personal room every connection joins on connect, used for per-user events such as unread
 * activity. Not a contract room: it does not count toward `MAX_ROOMS_PER_SOCKET` and is not listed
 * in `joinedRooms`.
 */
export function userRoomName(userId: string): string {
  return `user:${userId}`;
}
