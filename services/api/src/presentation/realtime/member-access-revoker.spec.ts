import { REALTIME_SCHEMA_VERSION } from '@omniboard/contracts';
import { describe, expect, it, vi } from 'vitest';
import { AuthorizeAction } from '../../application/authorization/authorize-action.js';
import { InMemoryResourceScopeResolver } from '../../application/testing/in-memory-resource-scope-resolver.fake.js';
import { MemberAccessChanged } from '../../domain/access/member-access-changed.event.js';
import {
  MemberAccessRevoker,
  type UserConnection,
  type UserConnectionServer,
} from './member-access-revoker.js';
import { userRoomName } from './socket-data.js';

const ORGANIZATION_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const OTHER_ORGANIZATION_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const USER_ID = '9b2e4c70-1a35-4d86-b7f3-0c8e6a21d594';
const BOARD_ID = '11111111-1111-4111-8111-111111111111';
const OTHER_BOARD_ID = '33333333-3333-4333-8333-333333333333';
const CHANNEL_ID = '55555555-5555-4555-8555-555555555555';

function connection(id: string, rooms: readonly string[]): UserConnection & { closed: boolean } {
  const state = {
    id,
    rooms: new Set([id, userRoomName(USER_ID), ...rooms]),
    data: { userId: USER_ID, displayName: 'Тест', tokenExpiresAtMs: Number.MAX_SAFE_INTEGER },
    closed: false,
    disconnect(): void {
      state.closed = true;
    },
  };
  return state;
}

function setup(
  connections: readonly UserConnection[],
  options: { readonly clusterFetch?: () => Promise<UserConnection[]> } = {},
) {
  const resolver = new InMemoryResourceScopeResolver();
  resolver.addResource({ kind: 'board', id: BOARD_ID }, ORGANIZATION_ID);
  resolver.addResource({ kind: 'channel', id: CHANNEL_ID }, ORGANIZATION_ID);
  resolver.addResource({ kind: 'board', id: OTHER_BOARD_ID }, OTHER_ORGANIZATION_ID);
  const requestedRooms: string[] = [];
  const emitted: { room: string; event: string; payload: unknown }[] = [];
  const clusterFetch = options.clusterFetch ?? (() => Promise.resolve([...connections]));
  const server: UserConnectionServer = {
    local: {
      in: (room) => {
        requestedRooms.push(room);
        return { fetchSockets: () => Promise.resolve([...connections]) };
      },
    },
    in: (room) => {
      requestedRooms.push(room);
      return { fetchSockets: clusterFetch };
    },
    to: (room) => ({
      emit: (event, payload) => {
        emitted.push({ room, event, payload });
        return true;
      },
    }),
  };
  const revoker = new MemberAccessRevoker({ server }, new AuthorizeAction(resolver));
  return { resolver, revoker, requestedRooms, emitted };
}

const event = new MemberAccessChanged(ORGANIZATION_ID, USER_ID);

describe('MemberAccessRevoker', () => {
  it('reaches the connections through the room of the user', async () => {
    const { revoker, requestedRooms } = setup([]);

    await revoker.handle(event);

    expect(requestedRooms).toEqual([userRoomName(USER_ID), userRoomName(USER_ID)]);
  });

  it('closes a connection whose user was removed from the organization', async () => {
    const socket = connection('s1', [`board:${BOARD_ID}`]);
    const { revoker, emitted } = setup([socket]);

    await revoker.handle(event);

    expect(socket.closed).toBe(true);
    expect(emitted).toEqual([
      {
        room: 's1',
        event: 'session.closed',
        payload: { v: REALTIME_SCHEMA_VERSION, code: 'forbidden' },
      },
    ]);
  });

  it('closes a connection whose user lost board:view through a custom role', async () => {
    const socket = connection('s1', [`board:${BOARD_ID}`]);
    const { revoker, resolver } = setup([socket]);
    resolver.addMembership(ORGANIZATION_ID, USER_ID, 'member', ['chat:view']);

    await revoker.handle(event);

    expect(socket.closed).toBe(true);
  });

  it('leaves a connection alone when the user still may read its rooms', async () => {
    const socket = connection('s1', [`board:${BOARD_ID}`]);
    const { revoker, resolver, emitted } = setup([socket]);
    resolver.addMembership(ORGANIZATION_ID, USER_ID, 'member', ['board:view']);

    await revoker.handle(event);

    expect(socket.closed).toBe(false);
    expect(emitted).toEqual([]);
  });

  it('checks a chat room against the chat permission, not against a board', async () => {
    const socket = connection('s1', [`chat:${CHANNEL_ID}`]);
    const { revoker, resolver } = setup([socket]);
    resolver.addMembership(ORGANIZATION_ID, USER_ID, 'member', ['chat:view']);

    await revoker.handle(event);

    expect(socket.closed).toBe(false);
  });

  it('closes a connection whose chat room the user may no longer read', async () => {
    const socket = connection('s1', [`chat:${CHANNEL_ID}`]);
    const { revoker, resolver } = setup([socket]);
    resolver.addMembership(ORGANIZATION_ID, USER_ID, 'member', ['board:view']);

    await revoker.handle(event);

    expect(socket.closed).toBe(true);
  });

  it('closes only the connections that hold a room they lost', async () => {
    const lost = connection('s1', [`board:${BOARD_ID}`]);
    const kept = connection('s2', [`board:${OTHER_BOARD_ID}`]);
    const { revoker, resolver } = setup([lost, kept]);
    resolver.addMembership(OTHER_ORGANIZATION_ID, USER_ID, 'viewer');

    await revoker.handle(event);

    expect(lost.closed).toBe(true);
    expect(kept.closed).toBe(false);
  });

  it('ignores a connection that joined no room', async () => {
    const socket = connection('s1', []);
    const { revoker } = setup([socket]);

    await revoker.handle(event);

    expect(socket.closed).toBe(false);
  });

  it('closes a connection once, although the local and the cluster-wide lookup both return it', async () => {
    const socket = connection('s1', [`board:${BOARD_ID}`]);
    const { revoker, emitted } = setup([socket]);

    await revoker.handle(event);

    expect(emitted).toHaveLength(1);
  });

  it('closes the own connections even when the other instances do not answer', async () => {
    const socket = connection('s1', [`board:${BOARD_ID}`]);
    const { revoker } = setup([socket], {
      clusterFetch: () =>
        Promise.reject(new Error('timeout reached while waiting for fetchSockets')),
    });

    await expect(revoker.handle(event)).resolves.toBeUndefined();

    expect(socket.closed).toBe(true);
  });

  it('closes a connection of another instance, which only the cluster-wide lookup returns', async () => {
    const remote = connection('s9', [`board:${BOARD_ID}`]);
    const { revoker, emitted } = setup([], { clusterFetch: () => Promise.resolve([remote]) });

    await revoker.handle(event);

    expect(remote.closed).toBe(true);
    expect(emitted.map((entry) => entry.room)).toEqual(['s9']);
  });

  it('does not throw when the lookup fails: the periodic recheck is the net', async () => {
    const socket = connection('s1', [`board:${BOARD_ID}`]);
    const { revoker, resolver } = setup([socket]);
    vi.spyOn(resolver, 'findMemberPermissions').mockRejectedValue(new Error('database down'));

    await expect(revoker.handle(event)).resolves.toBeUndefined();

    expect(socket.closed).toBe(false);
  });
});
