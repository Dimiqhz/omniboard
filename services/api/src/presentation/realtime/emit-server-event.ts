import type { ServerEventName, ServerEvents } from '@omniboard/contracts';

/** The interface shared by `socket.to(room)`, `server.to(room)` and a socket. */
export interface EventTarget {
  emit(event: string, ...args: unknown[]): boolean;
}

/**
 * The single place that sends a server event; the payload must match the contract of the event
 * name.
 */
export function emitServerEvent<Name extends ServerEventName>(
  target: EventTarget,
  name: Name,
  payload: ServerEvents[Name],
): void {
  target.emit(name, payload);
}
