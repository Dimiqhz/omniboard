import { randomUUID } from 'node:crypto';
import {
  REALTIME_SCHEMA_VERSION,
  chatMessageSchema,
  serverEventSchemas,
  type IntentAck,
} from '@omniboard/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHAT_SEND_LIMIT } from '../../src/application/chat/chat-send-limit.js';
import { createApiTestApp, type ApiTestApp } from './support/create-api-test-app.js';
import {
  createChannel,
  openDirectChannel,
  postMessage,
  sendIntent,
} from './support/chat-requests.js';
import { baseUrlOf, TestClient } from './support/realtime-clients.js';
import {
  seedWorkspace,
  type TestMember,
  type TestWorkspace,
} from './support/workspace-fixtures.js';

const v = REALTIME_SCHEMA_VERSION;

function chatRoom(channelId: string) {
  return { v, room: { kind: 'chat', id: channelId } };
}

function errorCodeOf(ack: IntentAck): string | undefined {
  return ack.ok ? undefined : ack.error.code;
}

function messageOf(ack: IntentAck) {
  if (!ack.ok) throw new Error(`expected an ok ack, got ${ack.error.code}`);
  return chatMessageSchema.parse(ack.data);
}

describe('Chat over Socket.IO (e2e)', () => {
  let api: ApiTestApp;
  let secondApi: ApiTestApp;
  let workspace: TestWorkspace;
  let foreignWorkspace: TestWorkspace;
  let anna: TestMember;
  let boris: TestMember;
  let vera: TestMember;
  let channelId: string;
  const clients: TestClient[] = [];

  async function connect(who: TestMember, on: ApiTestApp = api): Promise<TestClient> {
    const client = await TestClient.connected(baseUrlOf(on), who.accessToken);
    clients.push(client);
    return client;
  }

  async function joined(who: TestMember, id: string = channelId, on: ApiTestApp = api) {
    const client = await connect(who, on);
    expect(await client.intent('room.join', chatRoom(id))).toMatchObject({ ok: true });
    return client;
  }

  beforeAll(async () => {
    api = await createApiTestApp({ listen: true });
    secondApi = await createApiTestApp({ listen: true });
    workspace = await seedWorkspace(api);
    foreignWorkspace = await seedWorkspace(api);
    anna = workspace.owner;
    boris = await workspace.addMember('member');
    vera = await workspace.addMember('viewer');
    channelId = (await createChannel(anna.http, workspace.projectId, 'общий')).id;
  });

  afterAll(async () => {
    for (const client of clients) client.close();
    await api.app.close();
    await secondApi.app.close();
  });

  describe('room.join for a chat room', () => {
    it('lets every role of the organization in, with the presence snapshot', async () => {
      const client = await connect(vera);

      const ack = await client.intent('room.join', chatRoom(channelId));

      expect(ack).toMatchObject({ ok: true });
      const snapshot = serverEventSchemas['presence.snapshot'].parse(ack.ok ? ack.data : null);
      expect(snapshot.room).toEqual({ kind: 'chat', id: channelId });
      expect(snapshot.participants.map((p) => p.userId)).toContain(vera.userId);
    });

    it('answers room_unavailable for a channel of another organization and for one that does not exist, alike', async () => {
      const foreignChannel = await createChannel(
        foreignWorkspace.owner.http,
        foreignWorkspace.projectId,
      );
      const client = await connect(anna);

      const foreign = await client.intent('room.join', chatRoom(foreignChannel.id));
      const missing = await client.intent('room.join', chatRoom(randomUUID()));

      expect(errorCodeOf(foreign)).toBe('room_unavailable');
      expect(missing).toEqual(foreign);
    });

    it('answers room_unavailable to a colleague who is not in the pair of a direct channel', async () => {
      const direct = await openDirectChannel(anna.http, boris.userId);
      const client = await connect(vera);

      expect(errorCodeOf(await client.intent('room.join', chatRoom(direct.id)))).toBe(
        'room_unavailable',
      );
    });

    it('lets the two people of a direct channel in', async () => {
      const direct = await openDirectChannel(anna.http, boris.userId);

      await joined(anna, direct.id);
      await joined(boris, direct.id);
    });

    it('does not accept a cursor in a chat room', async () => {
      const client = await joined(anna);

      const ack = await client.intent('cursor.move', {
        v,
        room: { kind: 'chat', id: channelId },
        x: 1,
        y: 2,
      });

      expect(errorCodeOf(ack)).toBe('room_unavailable');
    });
  });

  describe('chat.send', () => {
    it('acknowledges with the stored message and delivers it to the room, to the sender too', async () => {
      const sender = await joined(boris);
      const reader = await joined(anna);

      const ack = await sender.intent(
        'chat.send',
        sendIntent(channelId, { body: 'Выкатываем в пятницу' }),
      );

      const stored = messageOf(ack);
      expect(stored).toMatchObject({
        channelId,
        authorId: boris.userId,
        body: 'Выкатываем в пятницу',
        mentions: [],
        cardIds: [],
      });
      for (const client of [reader, sender]) {
        const event = await client.next('chat.message');
        expect(event).toEqual({ v, channelId, message: stored });
      }
    });

    it('numbers the messages of a channel one after another', async () => {
      const shared = await seedWorkspace(api);
      const own = (await createChannel(shared.owner.http, shared.projectId)).id;
      const sender = await joined(shared.owner, own);

      const first = messageOf(await sender.intent('chat.send', sendIntent(own)));
      const second = messageOf(await sender.intent('chat.send', sendIntent(own)));

      expect([first.seq, second.seq]).toEqual([1, 2]);
    });

    it('answers a resend of the same clientMessageId with the same message and announces nothing twice', async () => {
      const shared = await seedWorkspace(api);
      const colleague = await shared.addMember('member');
      const own = (await createChannel(shared.owner.http, shared.projectId)).id;
      const sender = await joined(shared.owner, own);
      const reader = await joined(colleague, own);
      const clientMessageId = randomUUID();

      const first = messageOf(
        await sender.intent('chat.send', sendIntent(own, { clientMessageId })),
      );
      const again = messageOf(
        await sender.intent(
          'chat.send',
          sendIntent(own, { clientMessageId, body: 'другой текст' }),
        ),
      );
      const marker = messageOf(await sender.intent('chat.send', sendIntent(own)));

      expect(again).toEqual(first);
      expect((await reader.next('chat.message')).message.seq).toBe(1);
      expect((await reader.next('chat.message')).message.seq).toBe(marker.seq);
      expect(marker.seq).toBe(2);
      expect(reader.pending('chat.message')).toBe(0);
    });

    it('sends chat.activity to every other member, connected anywhere, with the mention flag', async () => {
      const shared = await seedWorkspace(api);
      const mentioned = await shared.addMember('member');
      const other = await shared.addMember('viewer');
      const own = (await createChannel(shared.owner.http, shared.projectId)).id;
      const author = await joined(shared.owner, own);
      const onMentioned = await connect(mentioned);
      const onOther = await connect(other, secondApi);

      const stored = messageOf(
        await author.intent('chat.send', sendIntent(own, { mentions: [mentioned.userId] })),
      );

      expect(await onMentioned.next('chat.activity')).toEqual({
        v,
        channelId: own,
        seq: stored.seq,
        isMention: true,
      });
      expect(await onOther.next('chat.activity')).toEqual({
        v,
        channelId: own,
        seq: stored.seq,
        isMention: false,
      });
      expect(onMentioned.pending('chat.message')).toBe(0);
      expect(onOther.pending('chat.message')).toBe(0);
      expect(author.pending('chat.activity')).toBe(0);
    });

    it('does not send chat.activity of a direct channel to anyone but the pair', async () => {
      const shared = await seedWorkspace(api);
      const first = await shared.addMember('member');
      const second = await shared.addMember('member');
      const bystander = await shared.addMember('member');
      const direct = await openDirectChannel(first.http, second.userId);
      const author = await connect(first);
      const peer = await connect(second);
      const onlooker = await connect(bystander);

      const stored = messageOf(await author.intent('chat.send', sendIntent(direct.id)));
      const marker = await createChannel(shared.owner.http, shared.projectId);
      await postMessage(api, shared.owner.userId, marker.id);

      expect((await peer.next('chat.activity')).seq).toBe(stored.seq);
      expect((await onlooker.next('chat.activity')).channelId).toBe(marker.id);
      expect(onlooker.pending('chat.activity')).toBe(0);
    });

    it.each([
      ['a body with U+0000', { body: 'a\u0000b' }],
      ['a blank body', { body: '  \n ' }],
      ['a body over 4000 characters', { body: 'я'.repeat(4001) }],
      ['an unknown field', { authorId: randomUUID() }],
      ['a clientMessageId that is not a uuid', { clientMessageId: 'one' }],
      ['mentions that are not uuids', { mentions: ['anna'] }],
      ['more than 10 cards', { cardIds: Array.from({ length: 11 }, () => randomUUID()) }],
      ['another schema version', { v: 2 }],
    ])('answers invalid_payload for %s and stores nothing', async (_label, fields) => {
      const sender = await joined(boris);
      const before = await api.prisma.chatMessage.count({ where: { channelId } });

      const ack = await sender.intent('chat.send', sendIntent(channelId, fields));

      expect(errorCodeOf(ack)).toBe('invalid_payload');
      expect(await api.prisma.chatMessage.count({ where: { channelId } })).toBe(before);
    });

    it('answers invalid_payload for a mention of a person outside the organization and burns no position', async () => {
      const shared = await seedWorkspace(api);
      const own = (await createChannel(shared.owner.http, shared.projectId)).id;
      const sender = await joined(shared.owner, own);

      const ack = await sender.intent(
        'chat.send',
        sendIntent(own, { mentions: [foreignWorkspace.owner.userId] }),
      );

      expect(errorCodeOf(ack)).toBe('invalid_payload');
      expect(messageOf(await sender.intent('chat.send', sendIntent(own))).seq).toBe(1);
    });

    it('answers forbidden to a viewer', async () => {
      const sender = await joined(vera);

      expect(errorCodeOf(await sender.intent('chat.send', sendIntent(channelId)))).toBe(
        'forbidden',
      );
    });

    it('answers forbidden for a channel of another organization', async () => {
      const sender = await connect(anna);
      const foreign = await createChannel(foreignWorkspace.owner.http, foreignWorkspace.projectId);

      expect(errorCodeOf(await sender.intent('chat.send', sendIntent(foreign.id)))).toBe(
        'forbidden',
      );
    });

    it('answers rate_limited after the limit and delivers nothing more', async () => {
      const shared = await seedWorkspace(api);
      const own = (await createChannel(shared.owner.http, shared.projectId)).id;
      const sender = await joined(shared.owner, own);
      for (let n = 0; n < CHAT_SEND_LIMIT; n += 1) {
        expect(await sender.intent('chat.send', sendIntent(own))).toMatchObject({ ok: true });
      }

      const refused = await sender.intent('chat.send', sendIntent(own));

      expect(errorCodeOf(refused)).toBe('rate_limited');
      expect(await api.prisma.chatMessage.count({ where: { channelId: own } })).toBe(
        CHAT_SEND_LIMIT,
      );
    });
  });

  describe('chat.typing', () => {
    it('reaches the others in the room and not the sender', async () => {
      const shared = await seedWorkspace(api);
      const colleague = await shared.addMember('member');
      const own = (await createChannel(shared.owner.http, shared.projectId)).id;
      const typist = await joined(shared.owner, own);
      const watcher = await joined(colleague, own);

      expect(await typist.intent('chat.typing', { v, channelId: own })).toEqual({ ok: true });

      expect(await watcher.next('chat.typing')).toEqual({
        v,
        channelId: own,
        userId: shared.owner.userId,
        displayName: 'Тестовый пользователь',
      });
      expect(typist.pending('chat.typing')).toBe(0);
    });

    it('lets one typing per channel through in the interval and acknowledges the rest', async () => {
      const shared = await seedWorkspace(api);
      const colleague = await shared.addMember('member');
      const own = (await createChannel(shared.owner.http, shared.projectId)).id;
      const typist = await joined(shared.owner, own);
      const watcher = await joined(colleague, own);

      for (let n = 0; n < 5; n += 1) {
        expect(await typist.intent('chat.typing', { v, channelId: own })).toEqual({ ok: true });
      }
      await typist.intent('chat.send', sendIntent(own));
      await watcher.next('chat.message');

      expect(watcher.pending('chat.typing')).toBe(1);
    });

    it('answers forbidden when the connection has not joined the room', async () => {
      const typist = await connect(boris);

      expect(await typist.intent('chat.typing', { v, channelId })).toMatchObject({
        ok: false,
        error: { code: 'forbidden' },
      });
    });

    it('answers forbidden to a viewer who has joined: typing is writing', async () => {
      const viewerClient = await joined(vera);
      const watcher = await joined(anna);

      expect(errorCodeOf(await viewerClient.intent('chat.typing', { v, channelId }))).toBe(
        'forbidden',
      );
      expect(watcher.pending('chat.typing')).toBe(0);
    });

    it('answers invalid_payload for a channel id that is not a uuid', async () => {
      const typist = await joined(boris);

      expect(errorCodeOf(await typist.intent('chat.typing', { v, channelId: 'general' }))).toBe(
        'invalid_payload',
      );
    });

    it('lets the typing through again after leaving and rejoining the room', async () => {
      const shared = await seedWorkspace(api);
      const colleague = await shared.addMember('member');
      const own = (await createChannel(shared.owner.http, shared.projectId)).id;
      const typist = await joined(shared.owner, own);
      const watcher = await joined(colleague, own);
      await typist.intent('chat.typing', { v, channelId: own });
      await watcher.next('chat.typing');

      await typist.intent('room.leave', chatRoom(own));
      await typist.intent('room.join', chatRoom(own));
      await typist.intent('chat.typing', { v, channelId: own });

      expect((await watcher.next('chat.typing')).channelId).toBe(own);
    });
  });
});
