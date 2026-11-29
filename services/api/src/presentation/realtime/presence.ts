import { type PresenceParticipant, type Room } from '@omniboard/contracts';
import { type RealtimeServer, roomName, type SocketData } from './socket-data.js';

/** One connection as others see it; the connection id tells apart two tabs of one user. */
export function participantOf(connectionId: string, data: SocketData): PresenceParticipant {
  return { connectionId, userId: data.userId, displayName: data.displayName };
}

/** Lists everyone in the room across all API instances. */
export async function listParticipants(
  server: RealtimeServer,
  room: Room,
): Promise<PresenceParticipant[]> {
  const sockets = await server.in(roomName(room)).fetchSockets();
  return sockets.map((socket) => participantOf(socket.id, socket.data));
}
