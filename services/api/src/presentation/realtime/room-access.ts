import type { Permission, Room } from '@omniboard/contracts';
import type { ResourceRef } from '../../application/authorization/resource-ref.js';

export interface RoomAccess {
  readonly resource: ResourceRef;
  readonly permission: Permission;
}

/**
 * The resource a room shows and the permission needed to read it; `undefined` for a room that
 * cannot be joined.
 */
export function readAccessOf(room: Room): RoomAccess | undefined {
  switch (room.kind) {
    case 'board':
      return { resource: { kind: 'board', id: room.id }, permission: 'board:view' };
    case 'chat':
      return { resource: { kind: 'channel', id: room.id }, permission: 'chat:view' };
    case 'canvas':
      return { resource: { kind: 'canvas', id: room.id }, permission: 'canvas:view' };
  }
}
