import { describe, expect, it } from 'vitest';
import { joinedRooms, parseRoomName, roomName } from './socket-data.js';

const id = '9b2e4c70-1a35-4d86-b7f3-0c8e6a21d594';

describe('room names', () => {
  it('builds kind:id', () => {
    expect(roomName({ kind: 'board', id })).toBe(`board:${id}`);
  });

  it('parses its own names back', () => {
    expect(parseRoomName(`canvas:${id}`)).toEqual({ kind: 'canvas', id });
  });

  it.each(['abc123socketid', `lobby:${id}`, 'board:not-a-uuid', 'board:', ':'])(
    'does not take %s for a room',
    (name) => {
      expect(parseRoomName(name)).toBeUndefined();
    },
  );

  it('lists the rooms a connection joined without its private room', () => {
    const socket = { rooms: new Set(['socket-own-id', `board:${id}`]) };
    expect(joinedRooms(socket)).toEqual([{ kind: 'board', id }]);
  });
});
