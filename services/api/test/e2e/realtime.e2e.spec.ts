import { randomUUID } from 'node:crypto';
import {
  type Card,
  CURSOR_TTL_MS,
  cardSchema,
  type Column,
  REALTIME_SCHEMA_VERSION,
  serverEventSchemas,
} from '@omniboard/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  ACCESS_TOKEN_ISSUER,
  type AccessTokenIssuer,
} from '../../src/application/auth/access-token-issuer.port.js';
import { ACCESS_TOKEN_TTL_SECONDS } from '../../src/application/auth/session-lifetimes.js';
import { CLOCK } from '../../src/application/clock.port.js';
import {
  MAX_HTTP_BUFFER_SIZE_BYTES,
  PING_INTERVAL_MS,
  PING_TIMEOUT_MS,
} from '../../src/infrastructure/realtime/redis-io-adapter.js';
import {
  CURSOR_MEMBERSHIP_FRESH_MS,
  MAX_HANDSHAKE_TOKEN_LENGTH,
  MAX_ROOMS_PER_SOCKET,
  SUBSCRIPTION_RECHECK_INTERVAL_MS,
} from '../../src/presentation/realtime/realtime-limits.js';
import { createApiTestApp, type ApiTestApp } from './support/create-api-test-app.js';
import { createBoard, createCard, createColumn } from './support/kanban-requests.js';
import { CLIENT_ORIGIN, EVIL_ORIGIN } from './support/auth-requests.js';
import { baseUrlOf, TestClient } from './support/realtime-clients.js';
import {
  agentWithToken,
  issueAccessToken,
  seedWorkspace,
  type TestMember,
  type TestWorkspace,
} from './support/workspace-fixtures.js';

const v = REALTIME_SCHEMA_VERSION;
const MILLISECONDS_PER_HOUR = 3_600_000;
const BURST_LENGTH = 20;
const SHORT_TOKEN_TTL_SECONDS = 2;
const SHORT_RECHECK_INTERVAL_MS = 200;
const MAX_ROOMS_PLUS_ONE = MAX_ROOMS_PER_SOCKET + 1;

interface BoardFixture {
  readonly boardId: string;
  readonly todo: Column;
  readonly done: Column;
  readonly card: Card;
}

async function seedBoard(workspace: TestWorkspace): Promise<BoardFixture> {
  const { http } = workspace.owner;
  const board = await createBoard(http, workspace.projectId);
  const todo = await createColumn(http, board.id, { name: 'К выполнению' });
  const done = await createColumn(http, board.id, { name: 'Готово', afterColumnId: todo.id });
  const card = await createCard(http, board.id, todo.id, { title: 'Починить деплой' });
  return { boardId: board.id, todo, done, card };
}

function joinIntent(boardId: string) {
  return { v, room: { kind: 'board', id: boardId } };
}

function moveIntent(fixture: BoardFixture, overrides: Record<string, unknown> = {}) {
  return {
    v,
    boardId: fixture.boardId,
    cardId: fixture.card.id,
    toColumnId: fixture.done.id,
    expectedVersion: fixture.card.version,
    ...overrides,
  };
}

function errorCodeOf(ack: { ok: boolean; error?: { code: string } }): string | undefined {
  return ack.ok ? undefined : ack.error?.code;
}

describe('Socket.IO gateway (e2e)', () => {
  let api: ApiTestApp;
  let secondApi: ApiTestApp;
  let workspace: TestWorkspace;
  let foreignWorkspace: TestWorkspace;
  let viewer: TestMember;
  let member: TestMember;
  const clients: TestClient[] = [];

  async function connect(api_: ApiTestApp, token: string): Promise<TestClient> {
    const client = await TestClient.connected(baseUrlOf(api_), token);
    clients.push(client);
    return client;
  }

  async function joined(api_: ApiTestApp, who: TestMember, boardId: string): Promise<TestClient> {
    const client = await connect(api_, who.accessToken);
    expect(await client.intent('room.join', joinIntent(boardId))).toMatchObject({ ok: true });
    return client;
  }

  beforeAll(async () => {
    api = await createApiTestApp({ listen: true });
    secondApi = await createApiTestApp({ listen: true });
    workspace = await seedWorkspace(api);
    foreignWorkspace = await seedWorkspace(api);
    viewer = await workspace.addMember('viewer');
    member = await workspace.addMember('member');
  });

  afterAll(async () => {
    for (const client of clients) client.close();
    await api.app.close();
    await secondApi.app.close();
  });

  describe('handshake', () => {
    async function outcomeOf(auth: Record<string, unknown>, query?: Record<string, string>) {
      const { client, outcome } = await TestClient.connect(baseUrlOf(api), auth, { query });
      clients.push(client);
      return outcome;
    }

    it('lets a client with a genuine access token in', async () => {
      expect(await outcomeOf({ token: workspace.owner.accessToken })).toEqual({ connected: true });
    });

    it('refuses a connection without a token', async () => {
      expect(await outcomeOf({})).toEqual({ error: 'unauthorized' });
    });

    it('refuses a forged token', async () => {
      expect(await outcomeOf({ token: 'not.a.jwt' })).toEqual({ error: 'unauthorized' });
    });

    it('refuses an expired token', async () => {
      const token = await api.app.get<AccessTokenIssuer>(ACCESS_TOKEN_ISSUER).issue({
        userId: workspace.owner.userId,
        issuedAt: new Date(Date.now() - MILLISECONDS_PER_HOUR),
        ttlSeconds: ACCESS_TOKEN_TTL_SECONDS,
      });
      expect(await outcomeOf({ token })).toEqual({ error: 'unauthorized' });
    });

    it('refuses a token that is not a string', async () => {
      expect(await outcomeOf({ token: { $ne: null } })).toEqual({ error: 'unauthorized' });
    });

    it('refuses an oversized token', async () => {
      expect(await outcomeOf({ token: 'a'.repeat(MAX_HANDSHAKE_TOKEN_LENGTH + 1) })).toEqual({
        error: 'unauthorized',
      });
    });

    it('does not take the token from the query string', async () => {
      const outcome = await outcomeOf({}, { token: workspace.owner.accessToken });
      expect(outcome).toEqual({ error: 'unauthorized' });
    });

    it('refuses a genuine token of a user that no longer exists', async () => {
      const ghost = await api.prisma.user.create({
        data: { email: `ghost-${randomUUID()}@example.com`, displayName: 'Ушедший' },
      });
      const token = await issueAccessToken(api, ghost.id);
      await api.prisma.user.delete({ where: { id: ghost.id } });
      expect(await outcomeOf({ token })).toEqual({ error: 'unauthorized' });
    });
  });

  describe('transport options', () => {
    async function preflight(origin: string) {
      const url = `${baseUrlOf(api)}/socket.io/?EIO=4&transport=polling`;
      return fetch(url, { headers: { Origin: origin } });
    }

    it('answers CORS only to the allowed client origins', async () => {
      const allowed = await preflight(CLIENT_ORIGIN);
      const foreign = await preflight(EVIL_ORIGIN);
      expect(allowed.headers.get('access-control-allow-origin')).toBe(CLIENT_ORIGIN);
      expect(foreign.headers.get('access-control-allow-origin')).toBeNull();
    });

    it('announces the heartbeat interval and timeout the server is configured with', async () => {
      const response = await preflight(CLIENT_ORIGIN);
      const openPacket = JSON.parse((await response.text()).slice(1)) as Record<string, unknown>;
      expect(openPacket).toMatchObject({
        pingInterval: PING_INTERVAL_MS,
        pingTimeout: PING_TIMEOUT_MS,
        maxPayload: MAX_HTTP_BUFFER_SIZE_BYTES,
      });
    });

    it('closes a connection that sends a message above the size limit', async () => {
      const client = await connect(api, workspace.owner.accessToken);
      const closed = client.disconnected();
      client.socket.emit('cursor.move', { padding: 'x'.repeat(MAX_HTTP_BUFFER_SIZE_BYTES + 1) });
      await expect(closed).resolves.toBeTypeOf('string');
    });
  });

  describe('rooms', () => {
    let fixture: BoardFixture;

    beforeAll(async () => {
      fixture = await seedBoard(workspace);
    });

    it('lets a member of the organization join a board room and answers with the snapshot', async () => {
      const client = await connect(api, workspace.owner.accessToken);
      const ack = await client.intent('room.join', joinIntent(fixture.boardId));
      expect(ack.ok).toBe(true);
      const snapshot = serverEventSchemas['presence.snapshot'].parse(ack.ok ? ack.data : null);
      expect(snapshot.room).toEqual({ kind: 'board', id: fixture.boardId });
      expect(snapshot.participants).toEqual([
        {
          connectionId: client.connectionId,
          userId: workspace.owner.userId,
          displayName: 'Тестовый пользователь',
        },
      ]);
    });

    it('answers forbidden to a member of another organization', async () => {
      const client = await connect(api, foreignWorkspace.owner.accessToken);
      const ack = await client.intent('room.join', joinIntent(fixture.boardId));
      expect(errorCodeOf(ack)).toBe('forbidden');
    });

    it('answers forbidden for a board that does not exist, as for a foreign one', async () => {
      const client = await connect(api, workspace.owner.accessToken);
      const ack = await client.intent('room.join', joinIntent(randomUUID()));
      expect(errorCodeOf(ack)).toBe('forbidden');
    });

    it('answers room_unavailable for a chat room', async () => {
      const client = await connect(api, workspace.owner.accessToken);
      const ack = await client.intent('room.join', {
        v,
        room: { kind: 'chat', id: fixture.boardId },
      });
      expect(errorCodeOf(ack)).toBe('room_unavailable');
    });

    it('answers forbidden for a canvas room that does not exist, as for a foreign one', async () => {
      const client = await connect(api, workspace.owner.accessToken);
      const ack = await client.intent('room.join', {
        v,
        room: { kind: 'canvas', id: randomUUID() },
      });
      expect(errorCodeOf(ack)).toBe('forbidden');
    });

    it.each([
      ['a wrong schema version', { v: 2, room: { kind: 'board', id: randomUUID() } }],
      ['an id that is not a uuid', { v, room: { kind: 'board', id: 'board-1' } }],
      ['an extra field', { v, room: { kind: 'board', id: randomUUID() }, admin: true }],
      ['null', null],
    ])('answers invalid_payload to %s', async (_label, payload) => {
      const client = await connect(api, workspace.owner.accessToken);
      expect(errorCodeOf(await client.intent('room.join', payload))).toBe('invalid_payload');
    });

    it('answers rate_limited to the join above the room limit and keeps the earlier ones', async () => {
      const client = await connect(api, workspace.owner.accessToken);
      const boardIds: string[] = [];
      for (let index = 0; index < MAX_ROOMS_PLUS_ONE; index += 1) {
        boardIds.push((await createBoard(workspace.owner.http, workspace.projectId)).id);
      }
      for (const boardId of boardIds.slice(0, MAX_ROOMS_PER_SOCKET)) {
        expect((await client.intent('room.join', joinIntent(boardId))).ok).toBe(true);
      }
      const last = boardIds[MAX_ROOMS_PER_SOCKET] ?? '';
      expect(errorCodeOf(await client.intent('room.join', joinIntent(last)))).toBe('rate_limited');
      const first = boardIds[0] ?? '';
      expect((await client.intent('room.join', joinIntent(first))).ok).toBe(true);
    });
  });

  describe('presence', () => {
    let fixture: BoardFixture;

    beforeAll(async () => {
      fixture = await seedBoard(workspace);
    });

    it('tells the others about a join, gives the newcomer the snapshot and tells about a leave', async () => {
      const first = await joined(api, workspace.owner, fixture.boardId);
      const second = await connect(api, member.accessToken);
      const ack = await second.intent('room.join', joinIntent(fixture.boardId));

      const snapshot = serverEventSchemas['presence.snapshot'].parse(ack.ok ? ack.data : null);
      expect(snapshot.participants.map((p) => p.connectionId).sort()).toEqual(
        [first.connectionId, second.connectionId].sort(),
      );
      const announced = await first.next('presence.joined');
      expect(announced.participant).toEqual({
        connectionId: second.connectionId,
        userId: member.userId,
        displayName: 'Тестовый пользователь',
      });
      expect(second.pending('presence.joined')).toBe(0);

      expect((await second.intent('room.leave', joinIntent(fixture.boardId))).ok).toBe(true);
      const left = await first.next('presence.left');
      expect(left.connectionId).toBe(second.connectionId);
    });

    it('tells the others when a participant disconnects', async () => {
      const first = await joined(api, workspace.owner, fixture.boardId);
      const second = await joined(api, member, fixture.boardId);
      await first.next('presence.joined');
      const secondId = second.connectionId;

      second.close();

      const left = await first.next('presence.left');
      expect(left).toEqual({
        v,
        room: { kind: 'board', id: fixture.boardId },
        connectionId: secondId,
      });
    });

    it('answers ok to a leave from a room the connection is not in, without an announcement', async () => {
      const watcher = await joined(api, workspace.owner, fixture.boardId);
      const stranger = await connect(api, member.accessToken);
      expect((await stranger.intent('room.leave', joinIntent(fixture.boardId))).ok).toBe(true);
      const marker = await connect(api, viewer.accessToken);
      await marker.intent('room.join', joinIntent(fixture.boardId));
      expect((await watcher.next('presence.joined')).participant.connectionId).toBe(
        marker.connectionId,
      );
    });
  });

  describe('card.move intent and broadcasts', () => {
    let fixture: BoardFixture;

    beforeAll(async () => {
      fixture = await seedBoard(workspace);
    });

    it('confirms the move with an ack and sends card.moved to the other client', async () => {
      const mover = await joined(api, workspace.owner, fixture.boardId);
      const watcher = await joined(api, member, fixture.boardId);
      const bystander = await connect(api, workspace.owner.accessToken);

      const ack = await mover.intent('card.move', moveIntent(fixture));

      expect(ack.ok).toBe(true);
      const moved = cardSchema.parse(ack.ok ? ack.data : null);
      expect(moved).toMatchObject({
        id: fixture.card.id,
        columnId: fixture.done.id,
        version: fixture.card.version + 1,
      });
      const event = await watcher.next('card.moved');
      expect(event).toEqual({ v, boardId: fixture.boardId, card: moved });
      expect((await mover.next('card.moved')).card).toEqual(moved);
      expect(bystander.pending('card.moved')).toBe(0);
    });

    it('answers conflict to a stale expectedVersion and moves nothing', async () => {
      const mover = await joined(api, workspace.owner, fixture.boardId);
      const ack = await mover.intent('card.move', moveIntent(fixture, { expectedVersion: 1 }));
      expect(errorCodeOf(ack)).toBe('conflict');
      expect(JSON.stringify(ack)).not.toMatch(/version|expected/i);
    });

    it('answers not_found to a card that does not exist', async () => {
      const mover = await joined(api, workspace.owner, fixture.boardId);
      const ack = await mover.intent('card.move', moveIntent(fixture, { cardId: randomUUID() }));
      expect(errorCodeOf(ack)).toBe('not_found');
    });

    it('answers invalid_payload to an intent that does not match the contract', async () => {
      const mover = await joined(api, workspace.owner, fixture.boardId);
      const withoutVersion = moveIntent(fixture, { expectedVersion: undefined });
      expect(errorCodeOf(await mover.intent('card.move', withoutVersion))).toBe('invalid_payload');
      const extra = moveIntent(fixture, { organizationId: randomUUID() });
      expect(errorCodeOf(await mover.intent('card.move', extra))).toBe('invalid_payload');
    });

    it('answers forbidden to a viewer: the right to read does not include the right to move', async () => {
      const reader = await joined(api, viewer, fixture.boardId);
      const current = await workspace.owner.http.get(
        `/boards/${fixture.boardId}/cards/${fixture.card.id}`,
      );
      const card = cardSchema.parse(current.body);
      const ack = await reader.intent('card.move', moveIntent({ ...fixture, card }));
      expect(errorCodeOf(ack)).toBe('forbidden');
    });

    it('answers forbidden to a connection that did not join the room of the board', async () => {
      const outsider = await connect(api, workspace.owner.accessToken);
      expect(errorCodeOf(await outsider.intent('card.move', moveIntent(fixture)))).toBe(
        'forbidden',
      );
    });

    it('checks the permission at every intent: a revoked membership stops the moves', async () => {
      const added = await workspace.addMember('member');
      const mover = await joined(api, added, fixture.boardId);
      await api.prisma.membership.deleteMany({ where: { userId: added.userId } });
      const ack = await mover.intent('card.move', moveIntent(fixture, { cardId: randomUUID() }));
      expect(errorCodeOf(ack)).toBe('forbidden');
    });

    it('broadcasts a move made over REST as well', async () => {
      const watcher = await joined(api, workspace.owner, fixture.boardId);
      const current = cardSchema.parse(
        (await workspace.owner.http.get(`/boards/${fixture.boardId}/cards/${fixture.card.id}`))
          .body,
      );
      const target = fixture.todo.id;
      const response = await workspace.owner.http
        .post(`/boards/${fixture.boardId}/cards/${fixture.card.id}/move`)
        .send({ toColumnId: target, expectedVersion: current.version });
      expect(response.status).toBeLessThan(300);
      const event = await watcher.next('card.moved');
      expect(event.card).toMatchObject({ id: fixture.card.id, columnId: target });
    });

    it('broadcasts the other domain events as signals with identifiers', async () => {
      const own = await seedBoard(workspace);
      const watcher = await joined(api, workspace.owner, own.boardId);
      const { http } = workspace.owner;

      const created = await createCard(http, own.boardId, own.todo.id, { title: 'Новая' });
      expect(await watcher.next('card.created')).toEqual({
        v,
        boardId: own.boardId,
        cardId: created.id,
      });

      await http
        .patch(`/boards/${own.boardId}/cards/${created.id}`)
        .send({ title: 'Другая', expectedVersion: created.version });
      expect(await watcher.next('card.updated')).toEqual({
        v,
        boardId: own.boardId,
        cardId: created.id,
      });

      await http.delete(`/boards/${own.boardId}/cards/${created.id}`);
      expect(await watcher.next('card.deleted')).toEqual({
        v,
        boardId: own.boardId,
        cardId: created.id,
      });

      const column = await createColumn(http, own.boardId, {
        name: 'Ревью',
        afterColumnId: own.done.id,
      });
      expect(await watcher.next('column.created')).toEqual({
        v,
        boardId: own.boardId,
        columnId: column.id,
      });

      await http.patch(`/boards/${own.boardId}/columns/${column.id}`).send({ name: 'Проверка' });
      expect(await watcher.next('column.updated')).toEqual({
        v,
        boardId: own.boardId,
        columnId: column.id,
      });

      await http.delete(`/boards/${own.boardId}/columns/${column.id}`);
      expect(await watcher.next('column.deleted')).toEqual({
        v,
        boardId: own.boardId,
        columnId: column.id,
      });

      await http.patch(`/boards/${own.boardId}`).send({ name: 'Переименована' });
      expect(await watcher.next('board.renamed')).toEqual({ v, boardId: own.boardId });

      await http.delete(`/boards/${own.boardId}`);
      expect(await watcher.next('board.deleted')).toEqual({ v, boardId: own.boardId });
    });
  });

  describe('cursors', () => {
    let fixture: BoardFixture;

    beforeAll(async () => {
      fixture = await seedBoard(workspace);
    });

    function cursorIntent(boardId: string, x: number, y = 0) {
      return { v, room: { kind: 'board', id: boardId }, x, y };
    }

    it('sends the first position at once and the last position of a burst after it, not to the sender', async () => {
      const mover = await joined(api, workspace.owner, fixture.boardId);
      const watcher = await joined(api, member, fixture.boardId);

      const acks = await Promise.all(
        Array.from({ length: BURST_LENGTH }, (_unused, x) =>
          mover.intent('cursor.move', cursorIntent(fixture.boardId, x, x * 2)),
        ),
      );
      expect(acks.every((ack) => ack.ok)).toBe(true);

      const first = await watcher.next('cursor.moved');
      const last = await watcher.next('cursor.moved');
      expect(first).toMatchObject({ connectionId: mover.connectionId, x: 0, y: 0 });
      expect(first.cursorTtlMs).toBe(CURSOR_TTL_MS);
      expect(last).toMatchObject({ x: BURST_LENGTH - 1, y: (BURST_LENGTH - 1) * 2 });
      expect(mover.pending('cursor.moved')).toBe(0);
    });

    it('answers forbidden to a cursor in a room the connection is not in', async () => {
      const client = await connect(api, workspace.owner.accessToken);
      const ack = await client.intent('cursor.move', cursorIntent(fixture.boardId, 1));
      expect(errorCodeOf(ack)).toBe('forbidden');
    });

    it.each([
      ['NaN', Number.NaN],
      ['a coordinate above the limit', 1_000_001],
      ['a string', '5'],
    ])('answers invalid_payload to %s', async (_label, x) => {
      const client = await joined(api, workspace.owner, fixture.boardId);
      const ack = await client.intent('cursor.move', cursorIntent(fixture.boardId, x as number));
      expect(errorCodeOf(ack)).toBe('invalid_payload');
    });
  });

  describe('token expiry during the session', () => {
    it('answers unauthorized to an intent after the token expired and closes the connection', async () => {
      let nowMs = Date.now();
      const clockApi = await createApiTestApp({
        listen: true,
        overrides: (builder) =>
          builder.overrideProvider(CLOCK).useValue({ now: () => new Date(nowMs) }),
      });
      try {
        const clockWorkspace = await seedWorkspace(clockApi);
        const fixture = await seedBoard(clockWorkspace);
        const client = await TestClient.connected(
          baseUrlOf(clockApi),
          clockWorkspace.owner.accessToken,
        );
        clients.push(client);
        expect((await client.intent('room.join', joinIntent(fixture.boardId))).ok).toBe(true);

        nowMs += (ACCESS_TOKEN_TTL_SECONDS + 1) * 1000;
        const closed = client.disconnected();
        const ack = await client.intent('room.join', joinIntent(fixture.boardId));

        expect(errorCodeOf(ack)).toBe('unauthorized');
        await expect(closed).resolves.toBe('io server disconnect');
      } finally {
        await clockApi.app.close();
      }
    });

    it('closes an idle connection when the token expires, with no intent sent', async () => {
      const token = await api.app.get<AccessTokenIssuer>(ACCESS_TOKEN_ISSUER).issue({
        userId: workspace.owner.userId,
        issuedAt: new Date(),
        ttlSeconds: SHORT_TOKEN_TTL_SECONDS,
      });
      const fixture = await seedBoard(workspace);
      const client = await connect(api, token);
      expect((await client.intent('room.join', joinIntent(fixture.boardId))).ok).toBe(true);

      await expect(client.disconnected()).resolves.toBe('io server disconnect');

      expect(await client.next('session.closed')).toEqual({ v, code: 'unauthorized' });
    });
  });

  describe('membership lost during the session', () => {
    let recheckApi: ApiTestApp;
    let recheckWorkspace: TestWorkspace;
    let fixture: BoardFixture;

    beforeAll(async () => {
      recheckApi = await createApiTestApp({
        listen: true,
        overrides: (builder) =>
          builder
            .overrideProvider(SUBSCRIPTION_RECHECK_INTERVAL_MS)
            .useValue(SHORT_RECHECK_INTERVAL_MS),
      });
      recheckWorkspace = await seedWorkspace(recheckApi);
      fixture = await seedBoard(recheckWorkspace);
    });

    afterAll(async () => {
      await recheckApi.app.close();
    });

    async function joinedAsMember(role: 'member' | 'viewer') {
      const added = await recheckWorkspace.addMember(role);
      const client = await TestClient.connected(baseUrlOf(recheckApi), added.accessToken);
      clients.push(client);
      expect((await client.intent('room.join', joinIntent(fixture.boardId))).ok).toBe(true);
      return { added, client };
    }

    it('leaves the room and closes the connection of a removed member without any intent', async () => {
      const watcher = await TestClient.connected(
        baseUrlOf(recheckApi),
        recheckWorkspace.owner.accessToken,
      );
      clients.push(watcher);
      await watcher.intent('room.join', joinIntent(fixture.boardId));
      const { added, client } = await joinedAsMember('member');
      await watcher.next('presence.joined');

      const connectionId = client.connectionId;
      await recheckApi.prisma.membership.deleteMany({ where: { userId: added.userId } });

      await expect(client.disconnected()).resolves.toBe('io server disconnect');
      expect(await client.next('session.closed')).toEqual({ v, code: 'forbidden' });
      expect(await watcher.next('presence.left')).toMatchObject({ connectionId });
    });

    it('keeps the connection of a member whose role was lowered to viewer and refuses the move', async () => {
      const { added, client } = await joinedAsMember('member');
      await recheckApi.prisma.membership.updateMany({
        where: { userId: added.userId },
        data: { role: 'viewer' },
      });

      const ack = await client.intent('card.move', moveIntent(fixture));
      expect(errorCodeOf(ack)).toBe('forbidden');

      expect(client.socket.connected).toBe(true);
      expect(client.pending('session.closed')).toBe(0);
    });
  });

  describe('membership lost between recheck ticks', () => {
    it('answers forbidden to a cursor intent, leaves the room and closes the connection', async () => {
      let nowMs = Date.now();
      const clockApi = await createApiTestApp({
        listen: true,
        overrides: (builder) =>
          builder.overrideProvider(CLOCK).useValue({ now: () => new Date(nowMs) }),
      });
      try {
        const clockWorkspace = await seedWorkspace(clockApi);
        const fixture = await seedBoard(clockWorkspace);
        const added = await clockWorkspace.addMember('member');
        const client = await TestClient.connected(baseUrlOf(clockApi), added.accessToken);
        clients.push(client);
        expect((await client.intent('room.join', joinIntent(fixture.boardId))).ok).toBe(true);
        await clockApi.prisma.membership.deleteMany({ where: { userId: added.userId } });

        nowMs += CURSOR_MEMBERSHIP_FRESH_MS + 1;
        const closed = client.disconnected();
        const ack = await client.intent('cursor.move', {
          v,
          room: { kind: 'board', id: fixture.boardId },
          x: 1,
          y: 2,
        });

        expect(errorCodeOf(ack)).toBe('forbidden');
        await expect(closed).resolves.toBe('io server disconnect');
        expect(await client.next('session.closed')).toEqual({ v, code: 'forbidden' });
      } finally {
        await clockApi.app.close();
      }
    });
  });

  describe('two API instances on one Redis', () => {
    let fixture: BoardFixture;

    beforeAll(async () => {
      fixture = await seedBoard(workspace);
    });

    it('delivers moves, cursors and presence between clients of different instances', async () => {
      const onFirst = await joined(api, workspace.owner, fixture.boardId);
      const onSecond = await connect(secondApi, member.accessToken);
      const ack = await onSecond.intent('room.join', joinIntent(fixture.boardId));

      const snapshot = serverEventSchemas['presence.snapshot'].parse(ack.ok ? ack.data : null);
      expect(snapshot.participants.map((p) => p.connectionId).sort()).toEqual(
        [onFirst.connectionId, onSecond.connectionId].sort(),
      );
      expect((await onFirst.next('presence.joined')).participant.connectionId).toBe(
        onSecond.connectionId,
      );

      expect(
        (
          await onFirst.intent('cursor.move', {
            v,
            room: { kind: 'board', id: fixture.boardId },
            x: 7,
            y: 9,
          })
        ).ok,
      ).toBe(true);
      expect(await onSecond.next('cursor.moved')).toMatchObject({
        connectionId: onFirst.connectionId,
        x: 7,
        y: 9,
      });

      const moved = await onFirst.intent('card.move', moveIntent(fixture));
      expect(moved.ok).toBe(true);
      expect((await onSecond.next('card.moved')).card).toMatchObject({
        id: fixture.card.id,
        columnId: fixture.done.id,
      });

      const created = await createCard(
        agentWithToken(secondApi, workspace.owner.accessToken),
        fixture.boardId,
        fixture.todo.id,
      );
      expect(await onFirst.next('card.created')).toEqual({
        v,
        boardId: fixture.boardId,
        cardId: created.id,
      });

      const secondId = onSecond.connectionId;
      onSecond.close();
      expect((await onFirst.next('presence.left')).connectionId).toBe(secondId);
    });
  });
});
