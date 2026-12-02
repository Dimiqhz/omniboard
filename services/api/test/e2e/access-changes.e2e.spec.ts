import { REALTIME_SCHEMA_VERSION, roleSchema } from '@omniboard/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { membersPath, rolesPath, seedMember, seedRole } from './support/access-fixtures.js';
import { createApiTestApp, type ApiTestApp } from './support/create-api-test-app.js';
import { createBoard, createCard, createColumn } from './support/kanban-requests.js';
import { baseUrlOf, TestClient } from './support/realtime-clients.js';
import {
  seedWorkspace,
  type TestMember,
  type TestWorkspace,
} from './support/workspace-fixtures.js';

const v = REALTIME_SCHEMA_VERSION;
const HTTP_OK = 200;
const HTTP_CREATED = 201;
const HTTP_NO_CONTENT = 204;
const HTTP_FORBIDDEN = 403;
const FORBIDDEN_CODE = 'forbidden';

interface BoardFixture {
  readonly boardId: string;
  readonly todo: { id: string };
  readonly done: { id: string };
  readonly card: { id: string; version: number };
}

/**
 * Access changes made through the API apply to the next REST request and the next intent of an open
 * socket. The gateway's periodic recheck runs every 15 s, so a closure within the test is caused by
 * the event.
 */
describe('a change of access takes effect at once (e2e)', () => {
  let api: ApiTestApp;
  let workspace: TestWorkspace;
  const clients: TestClient[] = [];

  beforeAll(async () => {
    api = await createApiTestApp({ listen: true });
    workspace = await seedWorkspace(api);
  });

  afterAll(async () => {
    for (const client of clients) client.close();
    await api.app.close();
  });

  async function seedBoard(): Promise<BoardFixture> {
    const { http } = workspace.owner;
    const board = await createBoard(http, workspace.projectId);
    const todo = await createColumn(http, board.id, { name: 'К выполнению' });
    const done = await createColumn(http, board.id, { name: 'Готово', afterColumnId: todo.id });
    const card = await createCard(http, board.id, todo.id);
    return { boardId: board.id, todo, done, card };
  }

  async function joined(who: TestMember, boardId: string): Promise<TestClient> {
    const client = await TestClient.connected(baseUrlOf(api), who.accessToken);
    clients.push(client);
    const ack = await client.intent('room.join', { v, room: { kind: 'board', id: boardId } });
    expect(ack).toMatchObject({ ok: true });
    return client;
  }

  function moveIntent(fixture: BoardFixture) {
    return {
      v,
      boardId: fixture.boardId,
      cardId: fixture.card.id,
      toColumnId: fixture.done.id,
      expectedVersion: fixture.card.version,
    };
  }

  function createCardRequest(who: TestMember, fixture: BoardFixture) {
    return who.http
      .post(`/boards/${fixture.boardId}/cards`)
      .send({ columnId: fixture.todo.id, title: 'Карточка', description: '' });
  }

  function setRole(userId: string, body: object) {
    return workspace.owner.http
      .patch(membersPath(workspace.organizationId, `/${userId}`))
      .send(body);
  }

  function errorCodeOfAck(ack: { ok: boolean; error?: { code: string } }): string | undefined {
    return ack.ok ? undefined : ack.error?.code;
  }

  it('turns a member into a viewer for the next REST request and the next intent of an open socket', async () => {
    const fixture = await seedBoard();
    const member = await workspace.addMember('member');
    expect((await createCardRequest(member, fixture)).status).toBe(HTTP_CREATED);
    const client = await joined(member, fixture.boardId);

    const changed = await setRole(member.userId, { role: 'viewer' });

    expect(changed.status).toBe(HTTP_OK);
    expect((await createCardRequest(member, fixture)).status).toBe(HTTP_FORBIDDEN);
    const ack = await client.intent('card.move', moveIntent(fixture));
    expect(errorCodeOfAck(ack)).toBe(FORBIDDEN_CODE);
    expect(client.pending('session.closed')).toBe(0);
    expect((await member.http.get(`/boards/${fixture.boardId}`)).status).toBe(HTTP_OK);
  });

  it('applies a custom role to the next REST request and the next intent', async () => {
    const fixture = await seedBoard();
    const member = await workspace.addMember('member');
    const client = await joined(member, fixture.boardId);
    const roleId = await seedRole(api, workspace.organizationId, `Читатель ${member.userId}`, [
      'board:view',
    ]);

    await setRole(member.userId, { customRoleId: roleId });

    expect((await createCardRequest(member, fixture)).status).toBe(HTTP_FORBIDDEN);
    expect(errorCodeOfAck(await client.intent('card.move', moveIntent(fixture)))).toBe(
      FORBIDDEN_CODE,
    );
  });

  it('takes the user out of the rooms of the organization and closes the socket when board:view goes', async () => {
    const fixture = await seedBoard();
    const member = await workspace.addMember('member');
    const client = await joined(member, fixture.boardId);
    const roleId = await seedRole(api, workspace.organizationId, `Без доски ${member.userId}`, [
      'chat:view',
    ]);
    const closed = client.disconnected();

    const changed = await setRole(member.userId, { customRoleId: roleId });

    expect(changed.status).toBe(HTTP_OK);
    expect(await client.next('session.closed')).toEqual({ v, code: 'forbidden' });
    await closed;
    expect(client.socket.connected).toBe(false);
  });

  it('closes the socket of a member who is removed from the organization', async () => {
    const fixture = await seedBoard();
    const member = await workspace.addMember('member');
    const client = await joined(member, fixture.boardId);
    const closed = client.disconnected();

    const removed = await workspace.owner.http.delete(
      membersPath(workspace.organizationId, `/${member.userId}`),
    );

    expect(removed.status).toBe(HTTP_NO_CONTENT);
    expect(await client.next('session.closed')).toEqual({ v, code: 'forbidden' });
    await closed;
  });

  it('closes every connection of the user, not only one', async () => {
    const fixture = await seedBoard();
    const member = await workspace.addMember('member');
    const first = await joined(member, fixture.boardId);
    const second = await joined(member, fixture.boardId);

    await workspace.owner.http.delete(membersPath(workspace.organizationId, `/${member.userId}`));

    expect(await first.next('session.closed')).toEqual({ v, code: 'forbidden' });
    expect(await second.next('session.closed')).toEqual({ v, code: 'forbidden' });
  });

  it('closes the sockets of the holders when the role loses board:view', async () => {
    const fixture = await seedBoard();
    const roleId = await seedRole(api, workspace.organizationId, `Роль доски ${fixture.boardId}`, [
      'board:view',
      'board:update',
    ]);
    const holder = await seedMember(api, workspace, { role: 'member', customRoleId: roleId });
    const client = await joined(holder, fixture.boardId);

    const response = await workspace.owner.http
      .patch(rolesPath(workspace.organizationId, `/${roleId}`))
      .send({ permissions: ['chat:view'] });

    expect(response.status).toBe(HTTP_OK);
    expect(roleSchema.parse(response.body).memberCount).toBe(1);
    expect(await client.next('session.closed')).toEqual({ v, code: 'forbidden' });
  });

  it('leaves the sockets of the holders open when the role only loses a write permission', async () => {
    const fixture = await seedBoard();
    const roleId = await seedRole(api, workspace.organizationId, `Роль записи ${fixture.boardId}`, [
      'board:view',
      'board:update',
    ]);
    const holder = await seedMember(api, workspace, { role: 'member', customRoleId: roleId });
    const client = await joined(holder, fixture.boardId);
    expect(errorCodeOfAck(await client.intent('card.move', moveIntent(fixture)))).toBeUndefined();

    await workspace.owner.http
      .patch(rolesPath(workspace.organizationId, `/${roleId}`))
      .send({ permissions: ['board:view'] });

    expect(client.pending('session.closed')).toBe(0);
    const card = await workspace.owner.http.get(
      `/boards/${fixture.boardId}/cards/${fixture.card.id}`,
    );
    const ack = await client.intent('card.move', {
      ...moveIntent(fixture),
      toColumnId: fixture.todo.id,
      expectedVersion: (card.body as { version: number }).version,
    });
    expect(errorCodeOfAck(ack)).toBe(FORBIDDEN_CODE);
  });

  it('does not touch the sockets of another user of the organization', async () => {
    const fixture = await seedBoard();
    const leaving = await workspace.addMember('member');
    const staying = await workspace.addMember('member');
    const stayingClient = await joined(staying, fixture.boardId);
    await joined(leaving, fixture.boardId);

    await workspace.owner.http.delete(membersPath(workspace.organizationId, `/${leaving.userId}`));
    const ack = await stayingClient.intent('card.move', moveIntent(fixture));

    expect(errorCodeOfAck(ack)).toBeUndefined();
    expect(stayingClient.pending('session.closed')).toBe(0);
  });

  it('does not let a removed member back in with the same token', async () => {
    const fixture = await seedBoard();
    const member = await workspace.addMember('member');
    await workspace.owner.http.delete(membersPath(workspace.organizationId, `/${member.userId}`));

    const { client, outcome } = await TestClient.connect(baseUrlOf(api), {
      token: member.accessToken,
    });
    clients.push(client);
    const ack =
      'connected' in outcome
        ? await client.intent('room.join', { v, room: { kind: 'board', id: fixture.boardId } })
        : undefined;

    expect(ack === undefined || errorCodeOfAck(ack) === FORBIDDEN_CODE).toBe(true);
    expect((await member.http.get(`/boards/${fixture.boardId}`)).status).toBe(HTTP_FORBIDDEN);
  });
});
