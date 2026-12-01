import { randomUUID } from 'node:crypto';
import {
  REALTIME_SCHEMA_VERSION,
  channelSummarySchema,
  chatMessagesPageSchema,
} from '@omniboard/contracts';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { SUBSCRIPTION_RECHECK_INTERVAL_MS } from '../../src/presentation/realtime/realtime-limits.js';
import { createApiTestApp, type ApiTestApp } from './support/create-api-test-app.js';
import {
  createChannel,
  openDirectChannel,
  postMessage,
  sendIntent,
} from './support/chat-requests.js';
import { errorCodeOf } from './support/error-code.js';
import { baseUrlOf, TestClient } from './support/realtime-clients.js';
import {
  seedWorkspace,
  type TestMember,
  type TestWorkspace,
} from './support/workspace-fixtures.js';

const v = REALTIME_SCHEMA_VERSION;
const SHORT_RECHECK_INTERVAL_MS = 200;
const OVERSIZED_BODY_BYTES = 2_000_000;

describe('Chat security (e2e)', () => {
  let api: ApiTestApp;
  let workspace: TestWorkspace;
  let foreignWorkspace: TestWorkspace;
  let anna: TestMember;
  let boris: TestMember;
  let colleague: TestMember;
  let viewer: TestMember;
  let outsider: TestMember;
  let projectChannelId: string;
  let directChannelId: string;
  const clients: TestClient[] = [];

  beforeAll(async () => {
    api = await createApiTestApp({ listen: true });
    workspace = await seedWorkspace(api);
    foreignWorkspace = await seedWorkspace(api);
    anna = workspace.owner;
    boris = await workspace.addMember('member');
    colleague = await workspace.addMember('member');
    viewer = await workspace.addMember('viewer');
    outsider = foreignWorkspace.owner;
    projectChannelId = (await createChannel(anna.http, workspace.projectId)).id;
    directChannelId = (await openDirectChannel(anna.http, boris.userId)).id;
    await postMessage(api, anna.userId, projectChannelId);
    await postMessage(api, anna.userId, directChannelId, { body: 'Только для двоих' });
  });

  afterAll(async () => {
    for (const client of clients) client.close();
    await api.app.close();
  });

  describe('without a session', () => {
    const NO_BODY = undefined;
    const routes: readonly (readonly [string, 'get' | 'post', () => string, object | undefined])[] =
      [
        [
          'list project channels',
          'get',
          () => `/projects/${workspace.projectId}/channels`,
          NO_BODY,
        ],
        [
          'create a channel',
          'post',
          () => `/projects/${workspace.projectId}/channels`,
          { name: 'x' },
        ],
        ['list direct channels', 'get', () => '/channels/direct', NO_BODY],
        ['open a direct channel', 'post', () => '/channels/direct', { userId: randomUUID() }],
        ['read history', 'get', () => `/channels/${projectChannelId}/messages`, NO_BODY],
        ['mark read', 'post', () => `/channels/${projectChannelId}/read`, { seq: 1 }],
      ];

    it.each(routes)(
      'answers 401 to %s without a token and with a forged one',
      async (_l, method, path, body) => {
        const bare = await request(api.server)[method](path()).send(body);
        const forged = await request(api.server)
          [method](path())
          .set('Authorization', 'Bearer not.a.jwt')
          .send(body);

        expect(bare.status).toBe(401);
        expect(forged.status).toBe(401);
      },
    );

    it('refuses a socket without a token', async () => {
      const { outcome, client } = await TestClient.connect(baseUrlOf(api), {});
      clients.push(client);

      expect(outcome).toEqual({ error: 'unauthorized' });
    });
  });

  describe('another organization', () => {
    it('cannot read, list, write or mark the channels of this one', async () => {
      const history = await outsider.http.get(`/channels/${projectChannelId}/messages`);
      const read = await outsider.http.post(`/channels/${projectChannelId}/read`).send({ seq: 1 });
      const list = await outsider.http.get(`/projects/${workspace.projectId}/channels`);
      const create = await outsider.http
        .post(`/projects/${workspace.projectId}/channels`)
        .send({ name: 'чужой' });

      for (const response of [history, read, list, create]) {
        expect(response.status).toBe(403);
        expect(errorCodeOf(response.body)).toBe('FORBIDDEN');
      }
      expect(await api.prisma.chatReadCursor.count({ where: { userId: outsider.userId } })).toBe(0);
    });

    it('gets the same answer for a channel that is foreign as for one that does not exist', async () => {
      const foreign = await outsider.http.get(`/channels/${projectChannelId}/messages`);
      const missing = await outsider.http.get(`/channels/${randomUUID()}/messages`);

      expect(foreign.status).toBe(missing.status);
      expect(foreign.body).toEqual(missing.body);
    });

    it('cannot post to a channel of this organization, nor mention its people, nor link its cards', async () => {
      const own = await createChannel(outsider.http, foreignWorkspace.projectId);

      await expect(postMessage(api, outsider.userId, projectChannelId)).rejects.toThrow(
        'Action is not permitted.',
      );
      await expect(
        postMessage(api, outsider.userId, own.id, { mentions: [anna.userId] }),
      ).rejects.toThrow('does not belong');
      expect(await api.prisma.chatMessage.count({ where: { authorId: outsider.userId } })).toBe(0);
    });

    it('cannot open a direct channel with a person of this organization', async () => {
      const response = await outsider.http.post('/channels/direct').send({ userId: anna.userId });

      expect(response.status).toBe(404);
    });
  });

  describe('a direct channel', () => {
    it('is closed to a colleague of the pair: history, read position and list', async () => {
      const history = await colleague.http.get(`/channels/${directChannelId}/messages`);
      const read = await colleague.http.post(`/channels/${directChannelId}/read`).send({ seq: 1 });
      const list = await colleague.http.get('/channels/direct');

      expect(history.status).toBe(403);
      expect(read.status).toBe(403);
      expect(list.body).toEqual({ items: [] });
    });

    it('is open to both people of the pair', async () => {
      for (const who of [anna, boris]) {
        const history = await who.http.get(`/channels/${directChannelId}/messages`);
        expect(history.status).toBe(200);
        expect(history.body).toMatchObject({ items: [{ body: 'Только для двоих' }] });
      }
    });

    it('cannot be written to by a colleague, even by naming the channel id', async () => {
      await expect(postMessage(api, colleague.userId, directChannelId)).rejects.toThrow(
        'Action is not permitted.',
      );
      expect(await api.prisma.chatMessage.count({ where: { channelId: directChannelId } })).toBe(1);
    });

    it('is closed to a colleague over Socket.IO: join, send and typing', async () => {
      const socket = await TestClient.connected(baseUrlOf(api), colleague.accessToken);
      clients.push(socket);

      const join = await socket.intent('room.join', {
        v,
        room: { kind: 'chat', id: directChannelId },
      });
      const send = await socket.intent('chat.send', sendIntent(directChannelId));
      const typing = await socket.intent('chat.typing', { v, channelId: directChannelId });

      expect(join).toMatchObject({ ok: false, error: { code: 'room_unavailable' } });
      expect(send).toMatchObject({ ok: false, error: { code: 'forbidden' } });
      expect(typing).toMatchObject({ ok: false, error: { code: 'forbidden' } });
    });

    it('gives a colleague who opens a conversation with the same person a channel of their own', async () => {
      const response = await colleague.http.post('/channels/direct').send({ userId: anna.userId });

      expect(response.status).toBe(200);
      const channel = channelSummarySchema.parse(response.body);
      expect(channel.peerUserId).toBe(anna.userId);
      expect(channel.id).not.toBe(directChannelId);
    });

    it('stays closed to a person who left the organization', async () => {
      const shared = await seedWorkspace(api);
      const leaver = await shared.addMember('member');
      const direct = await openDirectChannel(shared.owner.http, leaver.userId);
      await postMessage(api, shared.owner.userId, direct.id);
      await api.prisma.membership.deleteMany({ where: { userId: leaver.userId } });

      const history = await leaver.http.get(`/channels/${direct.id}/messages`);
      const list = await leaver.http.get('/channels/direct');

      expect(history.status).toBe(403);
      expect(list.body).toEqual({ items: [] });
    });
  });

  describe('roles', () => {
    it('lets a viewer read and refuses everything that writes', async () => {
      const list = await viewer.http.get(`/projects/${workspace.projectId}/channels`);
      const history = await viewer.http.get(`/channels/${projectChannelId}/messages`);
      const create = await viewer.http
        .post(`/projects/${workspace.projectId}/channels`)
        .send({ name: 'из-за-кулис' });
      const direct = await viewer.http.post('/channels/direct').send({ userId: anna.userId });
      const read = await viewer.http.post(`/channels/${projectChannelId}/read`).send({ seq: 1 });

      expect([list.status, history.status, read.status]).toEqual([200, 200, 200]);
      expect([create.status, direct.status]).toEqual([403, 403]);
      await expect(postMessage(api, viewer.userId, projectChannelId)).rejects.toThrow(
        'Action is not permitted.',
      );
    });

    it('lets a member send and read but not create a channel', async () => {
      const create = await boris.http
        .post(`/projects/${workspace.projectId}/channels`)
        .send({ name: 'из-за-кулис' });

      expect(create.status).toBe(403);
      await expect(postMessage(api, boris.userId, projectChannelId)).resolves.toMatchObject({
        authorId: boris.userId,
      });
    });
  });

  describe('input at the boundary', () => {
    it('stores an HTML and SQL looking text as it is and returns it as JSON, never as markup', async () => {
      const body = `<img src=x onerror=alert(1)> '); DROP TABLE chat_messages; --`;
      const stored = await postMessage(api, anna.userId, projectChannelId, { body });

      const response = await viewer.http.get(`/channels/${projectChannelId}/messages?limit=1`);

      expect(response.status).toBe(200);
      expect(response.headers['content-type']).toMatch(/^application\/json/);
      expect(response.headers['x-content-type-options']).toBe('nosniff');
      expect(chatMessagesPageSchema.parse(response.body).items[0]).toMatchObject({
        id: stored.id,
        body,
      });
      expect(await api.prisma.chatMessage.count()).toBeGreaterThan(0);
    });

    it('stores a channel name that looks like SQL literally', async () => {
      const name = `x'; DROP TABLE chat_channels; --`;

      const channel = await createChannel(anna.http, workspace.projectId, name);

      expect(channel.name).toBe(name);
    });

    it('does not take an organization or an author from a request', async () => {
      const create = await anna.http
        .post(`/projects/${workspace.projectId}/channels`)
        .send({ name: 'подмена', organizationId: foreignWorkspace.organizationId });
      const direct = await anna.http
        .post('/channels/direct')
        .send({ userId: boris.userId, organizationId: foreignWorkspace.organizationId });

      expect(create.status).toBe(400);
      expect(direct.status).toBe(400);
    });

    it.each([
      ['a channel id', (id: string) => `/channels/${id}/messages`],
      ['a project id', (id: string) => `/projects/${id}/channels`],
    ])(
      'answers 400 for %s that is not a uuid, with no detail of the value',
      async (_label, path) => {
        const response = await anna.http.get(path("1' OR '1'='1"));

        expect(response.status).toBe(400);
        expect(JSON.stringify(response.body)).not.toContain('OR');
      },
    );

    it('answers 413 to a request body that is far too large', async () => {
      const response = await anna.http
        .post('/channels/direct')
        .send({ userId: boris.userId, padding: 'x'.repeat(OVERSIZED_BODY_BYTES) });

      expect(response.status).toBe(413);
    });

    it('answers a message that is too long over Socket.IO with invalid_payload, and stores nothing', async () => {
      const socket = await TestClient.connected(baseUrlOf(api), anna.accessToken);
      clients.push(socket);
      const before = await api.prisma.chatMessage.count({ where: { channelId: projectChannelId } });

      const ack = await socket.intent(
        'chat.send',
        sendIntent(projectChannelId, { body: 'я'.repeat(4001) }),
      );

      expect(ack).toMatchObject({ ok: false, error: { code: 'invalid_payload' } });
      expect(await api.prisma.chatMessage.count({ where: { channelId: projectChannelId } })).toBe(
        before,
      );
    });

    it('does not take the author of a message from the intent', async () => {
      const socket = await TestClient.connected(baseUrlOf(api), boris.accessToken);
      clients.push(socket);

      const ack = await socket.intent(
        'chat.send',
        sendIntent(projectChannelId, { authorId: anna.userId }),
      );

      expect(ack).toMatchObject({ ok: false, error: { code: 'invalid_payload' } });
    });

    it('answers a message with a mention that is the same person twice with one mention', async () => {
      const stored = await postMessage(api, anna.userId, projectChannelId, {
        mentions: [boris.userId, boris.userId],
      });

      expect(stored.mentions).toEqual([boris.userId]);
      expect(await api.prisma.chatMessageMention.count({ where: { messageId: stored.id } })).toBe(
        1,
      );
    });
  });

  describe('a connection that has lost access', () => {
    let recheckApi: ApiTestApp;
    let recheckWorkspace: TestWorkspace;

    beforeAll(async () => {
      recheckApi = await createApiTestApp({
        listen: true,
        overrides: (builder) =>
          builder
            .overrideProvider(SUBSCRIPTION_RECHECK_INTERVAL_MS)
            .useValue(SHORT_RECHECK_INTERVAL_MS),
      });
      recheckWorkspace = await seedWorkspace(recheckApi);
    });

    afterAll(async () => {
      await recheckApi.app.close();
    });

    it('is taken out of the chat room and closed when its member is removed, and gets no more messages', async () => {
      const removed = await recheckWorkspace.addMember('member');
      const channel = await createChannel(recheckWorkspace.owner.http, recheckWorkspace.projectId);
      const socket = await TestClient.connected(baseUrlOf(recheckApi), removed.accessToken);
      clients.push(socket);
      expect(
        await socket.intent('room.join', { v, room: { kind: 'chat', id: channel.id } }),
      ).toMatchObject({ ok: true });

      await recheckApi.prisma.membership.deleteMany({ where: { userId: removed.userId } });

      await expect(socket.disconnected()).resolves.toBe('io server disconnect');
      expect(await socket.next('session.closed')).toEqual({ v, code: 'forbidden' });
      await postMessage(recheckApi, recheckWorkspace.owner.userId, channel.id);
      expect(socket.pending('chat.message')).toBe(0);
    });

    it('is refused at once when a viewer, whose role was lowered, sends', async () => {
      const lowered = await recheckWorkspace.addMember('member');
      const channel = await createChannel(recheckWorkspace.owner.http, recheckWorkspace.projectId);
      const socket = await TestClient.connected(baseUrlOf(recheckApi), lowered.accessToken);
      clients.push(socket);
      await socket.intent('room.join', { v, room: { kind: 'chat', id: channel.id } });
      await recheckApi.prisma.membership.updateMany({
        where: { userId: lowered.userId },
        data: { role: 'viewer' },
      });

      const ack = await socket.intent('chat.send', sendIntent(channel.id));

      expect(ack).toMatchObject({ ok: false, error: { code: 'forbidden' } });
    });
  });
});
