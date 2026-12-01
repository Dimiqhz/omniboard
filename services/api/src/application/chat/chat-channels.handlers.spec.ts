import { describe, expect, it } from 'vitest';
import { PROJECT_CHANNELS_MAX } from '../../domain/chat/chat-limits.js';
import { ChannelNameTakenError } from '../../domain/errors/channel-name-taken.error.js';
import { ForbiddenError } from '../../domain/errors/forbidden.error.js';
import { InvalidChatPayloadError } from '../../domain/errors/invalid-chat-payload.error.js';
import { InvalidNameError } from '../../domain/errors/invalid-name.error.js';
import { LimitExceededError } from '../../domain/errors/limit-exceeded.error.js';
import { NotFoundError } from '../../domain/errors/not-found.error.js';
import {
  ANNA_ID,
  BORIS_ID,
  CHAT_CHANNEL_ID,
  CHAT_ORGANIZATION_ID,
  CHAT_PROJECT_ID,
  createChatTestKit,
  VERA_ID,
} from '../testing/chat-test-kit.fake.js';
import { CreateChannelCommand } from './create-channel.command.js';
import { CreateChannelHandler } from './create-channel.handler.js';
import { GetChatHistoryHandler } from './get-chat-history.handler.js';
import { GetChatHistoryQuery } from './get-chat-history.query.js';
import { ListDirectChannelsHandler } from './list-direct-channels.handler.js';
import { ListDirectChannelsQuery } from './list-direct-channels.query.js';
import { ListProjectChannelsHandler } from './list-project-channels.handler.js';
import { ListProjectChannelsQuery } from './list-project-channels.query.js';
import { MarkChannelReadCommand } from './mark-channel-read.command.js';
import { MarkChannelReadHandler } from './mark-channel-read.handler.js';
import { OpenDirectChannelCommand } from './open-direct-channel.command.js';
import { OpenDirectChannelHandler } from './open-direct-channel.handler.js';

const OUTSIDER_ID = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';

function setup() {
  const kit = createChatTestKit();
  return {
    kit,
    createChannel: new CreateChannelHandler(kit.store, kit.directory, kit.ids),
    openDirect: new OpenDirectChannelHandler(kit.store, kit.directory, kit.ids),
    listProject: new ListProjectChannelsHandler(kit.store),
    listDirect: new ListDirectChannelsHandler(kit.store),
    markRead: new MarkChannelReadHandler(kit.store),
    history: new GetChatHistoryHandler(kit.store),
  };
}

function post(kit: ReturnType<typeof createChatTestKit>, count: number, mentions: string[] = []) {
  for (let seq = 1; seq <= count; seq += 1) {
    const channel = kit.store.channels.get(CHAT_CHANNEL_ID);
    if (channel === undefined) throw new Error('no channel');
    channel.lastSeq = seq;
    kit.store.messages.push({
      id: `00000000-0000-4000-a000-${String(seq).padStart(12, '0')}`,
      channelId: CHAT_CHANNEL_ID,
      seq,
      authorId: ANNA_ID,
      clientMessageId: `00000000-0000-4000-9000-${String(seq).padStart(12, '0')}`,
      body: `сообщение ${String(seq)}`,
      mentions: seq === count ? mentions : [],
      cardIds: [],
      createdAt: new Date('2026-11-26T09:00:00.000Z'),
    });
  }
}

describe('CreateChannelHandler', () => {
  it('creates a channel of the project in the organization of the project', async () => {
    const { kit, createChannel } = setup();

    const summary = await createChannel.execute(
      new CreateChannelCommand(CHAT_PROJECT_ID, { name: '  релизы ' }),
    );

    expect(summary).toMatchObject({
      kind: 'project',
      projectId: CHAT_PROJECT_ID,
      name: 'релизы',
      unread: 0,
    });
    expect(kit.store.channels.get(summary.id)?.organizationId).toBe(CHAT_ORGANIZATION_ID);
  });

  it('refuses a project that does not exist', async () => {
    const { createChannel } = setup();

    await expect(
      createChannel.execute(
        new CreateChannelCommand('77777777-7777-4777-8777-777777777777', { name: 'релизы' }),
      ),
    ).rejects.toThrow(NotFoundError);
  });

  it('refuses a name that is taken and a name that is not a name', async () => {
    const { createChannel } = setup();

    await expect(
      createChannel.execute(new CreateChannelCommand(CHAT_PROJECT_ID, { name: 'общий' })),
    ).rejects.toThrow(ChannelNameTakenError);
    await expect(
      createChannel.execute(new CreateChannelCommand(CHAT_PROJECT_ID, { name: ' \n ' })),
    ).rejects.toThrow(InvalidNameError);
  });

  it('refuses the channel after the largest number', async () => {
    const { kit, createChannel } = setup();
    for (let n = 1; kit.store.channels.size < PROJECT_CHANNELS_MAX; n += 1) {
      await createChannel.execute(
        new CreateChannelCommand(CHAT_PROJECT_ID, { name: `канал ${String(n)}` }),
      );
    }

    await expect(
      createChannel.execute(new CreateChannelCommand(CHAT_PROJECT_ID, { name: 'лишний' })),
    ).rejects.toThrow(LimitExceededError);
  });
});

describe('OpenDirectChannelHandler', () => {
  it('opens the channel of a pair and the same one again from either side', async () => {
    const { kit, openDirect } = setup();
    kit.store.displayNames.set(BORIS_ID, 'Борис Лебедев');

    const first = await openDirect.execute(new OpenDirectChannelCommand(ANNA_ID, BORIS_ID));
    const again = await openDirect.execute(new OpenDirectChannelCommand(ANNA_ID, BORIS_ID));
    const fromPeer = await openDirect.execute(new OpenDirectChannelCommand(BORIS_ID, ANNA_ID));

    expect(first).toMatchObject({
      kind: 'direct',
      projectId: null,
      name: 'Борис Лебедев',
      peerUserId: BORIS_ID,
    });
    expect(again.id).toBe(first.id);
    expect(fromPeer.id).toBe(first.id);
    expect(kit.store.channels.size).toBe(2);
  });

  it('refuses a person who is not a colleague like one who does not exist', async () => {
    const { openDirect } = setup();

    await expect(
      openDirect.execute(new OpenDirectChannelCommand(ANNA_ID, OUTSIDER_ID)),
    ).rejects.toThrow(NotFoundError);
  });

  it('refuses a conversation with oneself', async () => {
    const { openDirect } = setup();

    await expect(
      openDirect.execute(new OpenDirectChannelCommand(ANNA_ID, ANNA_ID)),
    ).rejects.toThrow(InvalidChatPayloadError);
  });

  it('refuses a viewer, who may not write', async () => {
    const { openDirect } = setup();

    await expect(
      openDirect.execute(new OpenDirectChannelCommand(VERA_ID, ANNA_ID)),
    ).rejects.toThrow(ForbiddenError);
  });
});

describe('listing channels', () => {
  it('counts unread messages and unread mentions of the caller', async () => {
    const { kit, listProject } = setup();
    post(kit, 5, [BORIS_ID]);
    kit.store.readPositions.set(`${CHAT_CHANNEL_ID}:${BORIS_ID}`, 2);

    const asBoris = await listProject.execute(
      new ListProjectChannelsQuery(BORIS_ID, CHAT_PROJECT_ID),
    );
    const asVera = await listProject.execute(
      new ListProjectChannelsQuery(VERA_ID, CHAT_PROJECT_ID),
    );

    expect(asBoris.items).toEqual([
      expect.objectContaining({ id: CHAT_CHANNEL_ID, lastSeq: 5, unread: 3, mentionCount: 1 }),
    ]);
    expect(asVera.items[0]).toMatchObject({ unread: 5, mentionCount: 0 });
  });

  it('lists only the direct channels of the caller', async () => {
    const { openDirect, listDirect } = setup();
    await openDirect.execute(new OpenDirectChannelCommand(ANNA_ID, BORIS_ID));

    expect((await listDirect.execute(new ListDirectChannelsQuery(ANNA_ID))).items).toHaveLength(1);
    expect((await listDirect.execute(new ListDirectChannelsQuery(BORIS_ID))).items).toHaveLength(1);
    expect((await listDirect.execute(new ListDirectChannelsQuery(VERA_ID))).items).toEqual([]);
  });
});

describe('MarkChannelReadHandler', () => {
  it('moves the position forward and answers where it is', async () => {
    const { kit, markRead } = setup();
    post(kit, 5);

    const result = await markRead.execute(new MarkChannelReadCommand(BORIS_ID, CHAT_CHANNEL_ID, 3));

    expect(result).toEqual({ channelId: CHAT_CHANNEL_ID, lastReadSeq: 3 });
  });

  it('never moves it back', async () => {
    const { kit, markRead } = setup();
    post(kit, 5);
    await markRead.execute(new MarkChannelReadCommand(BORIS_ID, CHAT_CHANNEL_ID, 4));

    const result = await markRead.execute(new MarkChannelReadCommand(BORIS_ID, CHAT_CHANNEL_ID, 2));

    expect(result.lastReadSeq).toBe(4);
  });

  it('refuses a position past the last message and keeps the old one', async () => {
    const { kit, markRead } = setup();
    post(kit, 5);

    await expect(
      markRead.execute(new MarkChannelReadCommand(BORIS_ID, CHAT_CHANNEL_ID, 6)),
    ).rejects.toThrow(InvalidChatPayloadError);

    expect(kit.store.readPositions.has(`${CHAT_CHANNEL_ID}:${BORIS_ID}`)).toBe(false);
  });

  it('refuses a channel that does not exist', async () => {
    const { markRead } = setup();

    await expect(
      markRead.execute(
        new MarkChannelReadCommand(BORIS_ID, '88888888-8888-4888-8888-888888888888', 1),
      ),
    ).rejects.toThrow(NotFoundError);
  });
});

describe('GetChatHistoryHandler', () => {
  const page = (limit: number, extra: { before?: number; after?: number } = {}) =>
    new GetChatHistoryQuery(CHAT_CHANNEL_ID, { limit, ...extra });

  it('returns the newest messages in ascending order', async () => {
    const { kit, history } = setup();
    post(kit, 10);

    const result = await history.execute(page(3));

    expect(result.items.map((m) => m.seq)).toEqual([8, 9, 10]);
    expect(result.hasMore).toBe(true);
  });

  it('pages back from a position, and says when the beginning is reached', async () => {
    const { kit, history } = setup();
    post(kit, 10);

    const older = await history.execute(page(5, { before: 4 }));

    expect(older.items.map((m) => m.seq)).toEqual([1, 2, 3]);
    expect(older.hasMore).toBe(false);
  });

  it('pages forward from a position', async () => {
    const { kit, history } = setup();
    post(kit, 10);

    const newer = await history.execute(page(4, { after: 3 }));

    expect(newer.items.map((m) => m.seq)).toEqual([4, 5, 6, 7]);
    expect(newer.hasMore).toBe(true);
  });

  it('returns an empty page for an empty channel and carries dates as ISO strings', async () => {
    const { kit, history } = setup();

    expect(await history.execute(page(50))).toEqual({ items: [], hasMore: false });

    post(kit, 1);
    expect((await history.execute(page(50))).items[0]?.createdAt).toBe('2026-11-26T09:00:00.000Z');
  });
});
