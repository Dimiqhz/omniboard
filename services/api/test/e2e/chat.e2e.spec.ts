import { randomUUID } from 'node:crypto';
import {
  CHAT_HISTORY_MAX_LIMIT,
  PROJECT_CHANNELS_MAX,
  channelListResponseSchema,
  chatMessagesPageSchema,
  markChannelReadResponseSchema,
  type ChannelSummary,
} from '@omniboard/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { InvalidChatPayloadError } from '../../src/domain/errors/invalid-chat-payload.error.js';
import { createApiTestApp, type ApiTestApp } from './support/create-api-test-app.js';
import { createChannel, openDirectChannel, postMessage } from './support/chat-requests.js';
import { errorCodeOf } from './support/error-code.js';
import { createBoard, createCard, createColumn } from './support/kanban-requests.js';
import {
  seedWorkspace,
  type TestMember,
  type TestWorkspace,
} from './support/workspace-fixtures.js';

const PARALLEL_SENDERS = 5;
const MESSAGES_PER_SENDER = 4;

describe('Chat REST and storage (e2e)', () => {
  let api: ApiTestApp;
  let workspace: TestWorkspace;
  let foreignWorkspace: TestWorkspace;
  let admin: TestMember;
  let member: TestMember;
  let viewer: TestMember;

  beforeAll(async () => {
    api = await createApiTestApp();
    workspace = await seedWorkspace(api);
    foreignWorkspace = await seedWorkspace(api);
    admin = await workspace.addMember('admin');
    member = await workspace.addMember('member');
    viewer = await workspace.addMember('viewer');
  });

  afterAll(async () => {
    await api.app.close();
  });

  async function lastSeqOf(channelId: string): Promise<bigint> {
    const row = await api.prisma.chatChannel.findUniqueOrThrow({ where: { id: channelId } });
    return row.lastSeq;
  }

  describe('POST /projects/:projectId/channels', () => {
    it('lets an owner and an admin create a channel', async () => {
      const response = await admin.http
        .post(`/projects/${workspace.projectId}/channels`)
        .send({ name: '  релизы ' });

      expect(response.status).toBe(201);
      expect(response.body).toMatchObject({
        kind: 'project',
        projectId: workspace.projectId,
        name: 'релизы',
        peerUserId: null,
        lastSeq: 0,
        unread: 0,
        mentionCount: 0,
      });
      await expect(createChannel(workspace.owner.http, workspace.projectId)).resolves.toBeDefined();
    });

    it('stores the channel in the organization of the project', async () => {
      const channel = await createChannel(workspace.owner.http, workspace.projectId);

      const row = await api.prisma.chatChannel.findUniqueOrThrow({ where: { id: channel.id } });

      expect(row).toMatchObject({
        organizationId: workspace.organizationId,
        projectId: workspace.projectId,
        kind: 'project',
        directKey: null,
        lastSeq: 0n,
      });
    });

    it.each([
      ['a member', () => member],
      ['a viewer', () => viewer],
    ])('refuses %s with 403', async (_label, who) => {
      const response = await who()
        .http.post(`/projects/${workspace.projectId}/channels`)
        .send({ name: 'закрытый' });

      expect(response.status).toBe(403);
      expect(errorCodeOf(response.body)).toBe('FORBIDDEN');
    });

    it('answers 409 CHANNEL_NAME_TAKEN for a repeated name, and lets another project reuse it', async () => {
      await createChannel(workspace.owner.http, workspace.projectId, 'дубликат');

      const again = await workspace.owner.http
        .post(`/projects/${workspace.projectId}/channels`)
        .send({ name: 'дубликат' });

      expect(again.status).toBe(409);
      expect(errorCodeOf(again.body)).toBe('CHANNEL_NAME_TAKEN');
      await expect(
        createChannel(foreignWorkspace.owner.http, foreignWorkspace.projectId, 'дубликат'),
      ).resolves.toBeDefined();
    });

    it.each([
      ['an empty name', { name: '   ' }],
      ['a name over 80 characters', { name: 'я'.repeat(81) }],
      ['a name with a line break', { name: 'a\nb' }],
      ['an unknown field', { name: 'x', organizationId: randomUUID() }],
      ['no name', {}],
    ])('answers 400 for %s', async (_label, body) => {
      const response = await workspace.owner.http
        .post(`/projects/${workspace.projectId}/channels`)
        .send(body);

      expect(response.status).toBe(400);
      expect(errorCodeOf(response.body)).toBe('VALIDATION_FAILED');
    });

    it('answers 403 for a project of another organization and for one that does not exist', async () => {
      const foreign = await workspace.owner.http
        .post(`/projects/${foreignWorkspace.projectId}/channels`)
        .send({ name: 'чужой' });
      const missing = await workspace.owner.http
        .post(`/projects/${randomUUID()}/channels`)
        .send({ name: 'нет' });

      expect(foreign.status).toBe(403);
      expect(missing.status).toBe(403);
    });

    it('refuses the channel after the largest number of channels of a project', async () => {
      const crowded = await seedWorkspace(api);
      await api.prisma.chatChannel.createMany({
        data: Array.from({ length: PROJECT_CHANNELS_MAX }, (_, index) => ({
          organizationId: crowded.organizationId,
          projectId: crowded.projectId,
          kind: 'project' as const,
          name: `канал ${String(index)}`,
        })),
      });

      const response = await crowded.owner.http
        .post(`/projects/${crowded.projectId}/channels`)
        .send({ name: 'лишний' });

      expect(response.status).toBe(409);
      expect(errorCodeOf(response.body)).toBe('LIMIT_EXCEEDED');
    });
  });

  describe('GET /projects/:projectId/channels', () => {
    it('lists the channels of the project to every role, by name', async () => {
      const shared = await seedWorkspace(api);
      const reader = await shared.addMember('viewer');
      await createChannel(shared.owner.http, shared.projectId, 'б-канал');
      await createChannel(shared.owner.http, shared.projectId, 'а-канал');

      const response = await reader.http.get(`/projects/${shared.projectId}/channels`);

      expect(response.status).toBe(200);
      const list = channelListResponseSchema.parse(response.body);
      expect(list.items.map((item) => item.name)).toEqual(['а-канал', 'б-канал']);
    });

    it('shows unread messages and unread mentions of the caller, and only theirs', async () => {
      const shared = await seedWorkspace(api);
      const colleague = await shared.addMember('member');
      const channel = await createChannel(shared.owner.http, shared.projectId);
      await postMessage(api, shared.owner.userId, channel.id);
      await postMessage(api, shared.owner.userId, channel.id, { mentions: [colleague.userId] });
      await postMessage(api, shared.owner.userId, channel.id);

      const asColleague = channelListResponseSchema.parse(
        (await colleague.http.get(`/projects/${shared.projectId}/channels`)).body,
      );
      const asAuthor = channelListResponseSchema.parse(
        (await shared.owner.http.get(`/projects/${shared.projectId}/channels`)).body,
      );

      expect(asColleague.items[0]).toMatchObject({ lastSeq: 3, unread: 3, mentionCount: 1 });
      expect(asAuthor.items[0]).toMatchObject({ lastSeq: 3, unread: 0, mentionCount: 0 });
    });

    it('answers 403 for a project of another organization', async () => {
      const response = await workspace.owner.http.get(
        `/projects/${foreignWorkspace.projectId}/channels`,
      );

      expect(response.status).toBe(403);
    });

    it('answers 400 for an id that is not a uuid', async () => {
      const response = await workspace.owner.http.get('/projects/not-a-uuid/channels');

      expect(response.status).toBe(400);
    });
  });

  describe('positions of messages', () => {
    it('gives consecutive positions to simultaneous senders, without gaps or repeats', async () => {
      const shared = await seedWorkspace(api);
      const senders = await Promise.all(
        Array.from({ length: PARALLEL_SENDERS }, () => shared.addMember('member')),
      );
      const channel = await createChannel(shared.owner.http, shared.projectId);

      const stored = await Promise.all(
        senders.flatMap((sender) =>
          Array.from({ length: MESSAGES_PER_SENDER }, () =>
            postMessage(api, sender.userId, channel.id),
          ),
        ),
      );

      const total = PARALLEL_SENDERS * MESSAGES_PER_SENDER;
      expect(stored.map((message) => message.seq).sort((a, b) => a - b)).toEqual(
        Array.from({ length: total }, (_, index) => index + 1),
      );
      expect(await lastSeqOf(channel.id)).toBe(BigInt(total));
    });

    it('stores one message when the same clientMessageId arrives at once, and burns no position', async () => {
      const shared = await seedWorkspace(api);
      const channel = await createChannel(shared.owner.http, shared.projectId);
      const clientMessageId = randomUUID();

      const results = await Promise.all(
        Array.from({ length: 5 }, () =>
          postMessage(api, shared.owner.userId, channel.id, { clientMessageId }),
        ),
      );

      expect(new Set(results.map((message) => message.id)).size).toBe(1);
      expect(results.every((message) => message.seq === 1)).toBe(true);
      expect(await api.prisma.chatMessage.count({ where: { channelId: channel.id } })).toBe(1);
      expect(await lastSeqOf(channel.id)).toBe(1n);
      await expect(postMessage(api, shared.owner.userId, channel.id)).resolves.toMatchObject({
        seq: 2,
      });
    });

    it('stores nothing and burns no position when a mention is not a member', async () => {
      const shared = await seedWorkspace(api);
      const channel = await createChannel(shared.owner.http, shared.projectId);

      await expect(
        postMessage(api, shared.owner.userId, channel.id, {
          mentions: [foreignWorkspace.owner.userId],
        }),
      ).rejects.toThrow(InvalidChatPayloadError);

      expect(await api.prisma.chatMessage.count({ where: { channelId: channel.id } })).toBe(0);
      expect(await lastSeqOf(channel.id)).toBe(0n);
    });

    it('moves the read position of the author to the message, and stores mentions with their position', async () => {
      const shared = await seedWorkspace(api);
      const colleague = await shared.addMember('member');
      const channel = await createChannel(shared.owner.http, shared.projectId);

      const message = await postMessage(api, shared.owner.userId, channel.id, {
        mentions: [colleague.userId],
      });

      const cursor = await api.prisma.chatReadCursor.findUniqueOrThrow({
        where: { channelId_userId: { channelId: channel.id, userId: shared.owner.userId } },
      });
      const mentions = await api.prisma.chatMessageMention.findMany({
        where: { messageId: message.id },
      });
      expect(cursor.lastReadSeq).toBe(1n);
      expect(mentions).toEqual([
        { messageId: message.id, userId: colleague.userId, channelId: channel.id, seq: 1n },
      ]);
    });
  });

  describe('links to cards', () => {
    it('accepts a card of the project and refuses a card of another project or organization', async () => {
      const shared = await seedWorkspace(api);
      const otherProject = await api.prisma.project.create({
        data: { organizationId: shared.organizationId, key: 'OTH', name: 'Другой проект' },
      });
      const board = await createBoard(shared.owner.http, shared.projectId);
      const column = await createColumn(shared.owner.http, board.id);
      const card = await createCard(shared.owner.http, board.id, column.id);
      const otherBoard = await createBoard(shared.owner.http, otherProject.id);
      const otherColumn = await createColumn(shared.owner.http, otherBoard.id);
      const otherCard = await createCard(shared.owner.http, otherBoard.id, otherColumn.id);
      const foreignBoard = await createBoard(
        foreignWorkspace.owner.http,
        foreignWorkspace.projectId,
      );
      const foreignColumn = await createColumn(foreignWorkspace.owner.http, foreignBoard.id);
      const foreignCard = await createCard(
        foreignWorkspace.owner.http,
        foreignBoard.id,
        foreignColumn.id,
      );
      const channel = await createChannel(shared.owner.http, shared.projectId);

      const linked = await postMessage(api, shared.owner.userId, channel.id, {
        cardIds: [card.id],
      });

      expect(linked.cardIds).toEqual([card.id]);
      for (const refused of [otherCard.id, foreignCard.id, randomUUID()]) {
        await expect(
          postMessage(api, shared.owner.userId, channel.id, { cardIds: [card.id, refused] }),
        ).rejects.toThrow(InvalidChatPayloadError);
      }
      expect(await lastSeqOf(channel.id)).toBe(1n);
    });

    it('accepts a card of any project of the organization in a direct channel', async () => {
      const shared = await seedWorkspace(api);
      const colleague = await shared.addMember('member');
      const board = await createBoard(shared.owner.http, shared.projectId);
      const column = await createColumn(shared.owner.http, board.id);
      const card = await createCard(shared.owner.http, board.id, column.id);
      const direct = await openDirectChannel(shared.owner.http, colleague.userId);

      const message = await postMessage(api, colleague.userId, direct.id, { cardIds: [card.id] });

      expect(message.cardIds).toEqual([card.id]);
    });
  });

  describe('GET /channels/:channelId/messages', () => {
    let channel: ChannelSummary;
    const TOTAL = 12;

    beforeAll(async () => {
      channel = await createChannel(workspace.owner.http, workspace.projectId, 'история');
      for (let n = 1; n <= TOTAL; n += 1) {
        await postMessage(api, workspace.owner.userId, channel.id, {
          body: `сообщение ${String(n)}`,
        });
      }
    });

    async function page(query: string) {
      const response = await viewer.http.get(`/channels/${channel.id}/messages${query}`);
      expect(response.status).toBe(200);
      return chatMessagesPageSchema.parse(response.body);
    }

    it('returns the newest messages by ascending position', async () => {
      const result = await page('?limit=5');

      expect(result.items.map((message) => message.seq)).toEqual([8, 9, 10, 11, 12]);
      expect(result.hasMore).toBe(true);
    });

    it('pages back with before until the beginning', async () => {
      const older = await page('?before=8&limit=5');
      const oldest = await page('?before=4&limit=5');

      expect(older.items.map((message) => message.seq)).toEqual([3, 4, 5, 6, 7]);
      expect(older.hasMore).toBe(true);
      expect(oldest.items.map((message) => message.seq)).toEqual([1, 2, 3]);
      expect(oldest.hasMore).toBe(false);
    });

    it('pages forward with after, and says when the end is reached', async () => {
      const newer = await page('?after=9&limit=2');
      const newest = await page('?after=9&limit=50');

      expect(newer.items.map((message) => message.seq)).toEqual([10, 11]);
      expect(newer.hasMore).toBe(true);
      expect(newest.items.map((message) => message.seq)).toEqual([10, 11, 12]);
      expect(newest.hasMore).toBe(false);
    });

    it('returns the text as written, with the author and the time', async () => {
      const [first] = (await page('?before=2')).items;

      expect(first).toMatchObject({
        channelId: channel.id,
        seq: 1,
        authorId: workspace.owner.userId,
        body: 'сообщение 1',
      });
      expect(Number.isNaN(Date.parse(first?.createdAt ?? ''))).toBe(false);
    });

    it('returns an empty page for a position beyond the last message', async () => {
      expect(await page('?after=12')).toEqual({ items: [], hasMore: false });
    });

    it.each([
      ['both directions', '?before=5&after=2'],
      ['a limit over the maximum', `?limit=${String(CHAT_HISTORY_MAX_LIMIT + 1)}`],
      ['a limit of zero', '?limit=0'],
      ['a position of zero', '?before=0'],
      ['a position that is not a number', '?after=abc'],
      ['a position beyond the safe integers', '?before=9007199254740993'],
      ['an unknown parameter', '?offset=3'],
      ['an injection in a position', "?before=1' OR '1'='1"],
    ])('answers 400 for %s', async (_label, query) => {
      const response = await viewer.http.get(`/channels/${channel.id}/messages${query}`);

      expect(response.status).toBe(400);
      expect(errorCodeOf(response.body)).toBe('VALIDATION_FAILED');
    });
  });

  describe('POST /channels/:channelId/read', () => {
    async function readSetup() {
      const shared = await seedWorkspace(api);
      const reader = await shared.addMember('member');
      const channel = await createChannel(shared.owner.http, shared.projectId);
      for (let n = 0; n < 5; n += 1) await postMessage(api, shared.owner.userId, channel.id);
      return { shared, reader, channel };
    }

    it('moves the position forward and lowers the unread count', async () => {
      const { shared, reader, channel } = await readSetup();

      const response = await reader.http.post(`/channels/${channel.id}/read`).send({ seq: 3 });

      expect(response.status).toBe(200);
      expect(markChannelReadResponseSchema.parse(response.body)).toEqual({
        channelId: channel.id,
        lastReadSeq: 3,
      });
      const list = channelListResponseSchema.parse(
        (await reader.http.get(`/projects/${shared.projectId}/channels`)).body,
      );
      expect(list.items[0]).toMatchObject({ lastSeq: 5, unread: 2 });
    });

    it('never moves the position back, and answers where it is', async () => {
      const { reader, channel } = await readSetup();
      await reader.http.post(`/channels/${channel.id}/read`).send({ seq: 4 });

      const response = await reader.http.post(`/channels/${channel.id}/read`).send({ seq: 2 });

      expect(markChannelReadResponseSchema.parse(response.body).lastReadSeq).toBe(4);
    });

    it('refuses a position past the last message with 422 and keeps the old one', async () => {
      const { reader, channel } = await readSetup();
      await reader.http.post(`/channels/${channel.id}/read`).send({ seq: 2 });

      const response = await reader.http.post(`/channels/${channel.id}/read`).send({ seq: 6 });

      expect(response.status).toBe(422);
      expect(errorCodeOf(response.body)).toBe('VALIDATION_FAILED');
      const cursor = await api.prisma.chatReadCursor.findUniqueOrThrow({
        where: { channelId_userId: { channelId: channel.id, userId: reader.userId } },
      });
      expect(cursor.lastReadSeq).toBe(2n);
    });

    it('stays at the larger value when two reports arrive at once', async () => {
      const { reader, channel } = await readSetup();

      await Promise.all(
        [1, 5, 3, 4, 2].map((seq) =>
          reader.http.post(`/channels/${channel.id}/read`).send({ seq }),
        ),
      );

      const cursor = await api.prisma.chatReadCursor.findUniqueOrThrow({
        where: { channelId_userId: { channelId: channel.id, userId: reader.userId } },
      });
      expect(cursor.lastReadSeq).toBe(5n);
    });

    it.each([
      ['zero', { seq: 0 }],
      ['a negative number', { seq: -1 }],
      ['a fraction', { seq: 1.5 }],
      ['a string', { seq: '2' }],
      ['an unknown field', { seq: 1, userId: randomUUID() }],
      ['no seq', {}],
    ])('answers 400 for %s', async (_label, body) => {
      const { reader, channel } = await readSetup();

      const response = await reader.http.post(`/channels/${channel.id}/read`).send(body);

      expect(response.status).toBe(400);
    });
  });

  describe('direct channels', () => {
    it('opens one channel for a pair, whichever side opens it and however often', async () => {
      const shared = await seedWorkspace(api);
      const colleague = await shared.addMember('member');

      const [first, again, fromPeer] = await Promise.all([
        openDirectChannel(shared.owner.http, colleague.userId),
        openDirectChannel(shared.owner.http, colleague.userId),
        openDirectChannel(colleague.http, shared.owner.userId),
      ]);

      expect(again.id).toBe(first.id);
      expect(fromPeer.id).toBe(first.id);
      expect(first).toMatchObject({
        kind: 'direct',
        projectId: null,
        name: 'Тестовый пользователь',
        peerUserId: colleague.userId,
      });
      expect(fromPeer.peerUserId).toBe(shared.owner.userId);
      expect(await api.prisma.chatChannelMember.count({ where: { channelId: first.id } })).toBe(2);
    });

    it('lists only the direct channels of the caller, with their unread messages', async () => {
      const shared = await seedWorkspace(api);
      const anna = await shared.addMember('member');
      const boris = await shared.addMember('member');
      const direct = await openDirectChannel(anna.http, boris.userId);
      await postMessage(api, anna.userId, direct.id, { mentions: [boris.userId] });

      const asBoris = channelListResponseSchema.parse(
        (await boris.http.get('/channels/direct')).body,
      );
      const asOwner = channelListResponseSchema.parse(
        (await shared.owner.http.get('/channels/direct')).body,
      );

      expect(asBoris.items).toEqual([
        expect.objectContaining({
          id: direct.id,
          peerUserId: anna.userId,
          unread: 1,
          mentionCount: 1,
        }),
      ]);
      expect(asOwner.items).toEqual([]);
    });

    it('answers 404 for a person outside the organization and for one that does not exist, alike', async () => {
      const outside = await workspace.owner.http
        .post('/channels/direct')
        .send({ userId: foreignWorkspace.owner.userId });
      const missing = await workspace.owner.http
        .post('/channels/direct')
        .send({ userId: randomUUID() });

      expect(outside.status).toBe(404);
      expect(missing.status).toBe(404);
      expect(outside.body).toEqual(missing.body);
    });

    it('answers 422 for a conversation with oneself and 403 for a viewer', async () => {
      const self = await workspace.owner.http
        .post('/channels/direct')
        .send({ userId: workspace.owner.userId });
      const asViewer = await viewer.http
        .post('/channels/direct')
        .send({ userId: workspace.owner.userId });

      expect(self.status).toBe(422);
      expect(asViewer.status).toBe(403);
    });

    it('answers 400 for a userId that is not a uuid', async () => {
      const response = await workspace.owner.http.post('/channels/direct').send({ userId: 'anna' });

      expect(response.status).toBe(400);
    });
  });
});
