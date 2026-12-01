import { describe, expect, it } from 'vitest';
import { ChatMessageSent } from '../../domain/chat/chat-message-sent.event.js';
import { ForbiddenError } from '../../domain/errors/forbidden.error.js';
import { InvalidChatPayloadError } from '../../domain/errors/invalid-chat-payload.error.js';
import { NotFoundError } from '../../domain/errors/not-found.error.js';
import { RateLimitedError } from '../../domain/errors/rate-limited.error.js';
import {
  ANNA_ID,
  BORIS_ID,
  CHAT_CHANNEL_ID,
  CHAT_ORGANIZATION_ID,
  CHAT_PROJECT_ID,
  createChatTestKit,
  VERA_ID,
} from '../testing/chat-test-kit.fake.js';
import { FIXED_CLOCK_START } from '../testing/fixed-clock.fake.js';
import { CHAT_SEND_LIMIT } from './chat-send-limit.js';
import { SendChatMessageCommand } from './send-chat-message.command.js';
import { SendChatMessageHandler } from './send-chat-message.handler.js';

const CARD_ID = 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1';
const FOREIGN_CARD_ID = 'f2f2f2f2-f2f2-4f2f-8f2f-f2f2f2f2f2f2';
const OUTSIDER_ID = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
const OTHER_CHANNEL_ID = '44444444-4444-4444-8444-444444444444';

function clientMessageId(n: number): string {
  return `00000000-0000-4000-9000-${String(n).padStart(12, '0')}`;
}

function setup() {
  const kit = createChatTestKit();
  kit.directory.addCard(CHAT_ORGANIZATION_ID, CHAT_PROJECT_ID, CARD_ID);
  kit.directory.addCard(
    CHAT_ORGANIZATION_ID,
    '55555555-5555-4555-8555-555555555555',
    FOREIGN_CARD_ID,
  );
  const handler = new SendChatMessageHandler(
    kit.store,
    kit.directory,
    kit.rateLimiter,
    kit.ids,
    kit.clock,
    kit.eventBus,
    kit.authorize,
  );
  const send = (
    principalId: string,
    n: number,
    extra: { body?: string; mentions?: string[]; cardIds?: string[]; channelId?: string } = {},
  ) =>
    handler.execute(
      new SendChatMessageCommand(principalId, extra.channelId ?? CHAT_CHANNEL_ID, {
        clientMessageId: clientMessageId(n),
        body: extra.body ?? 'Привет',
        mentions: extra.mentions ?? [],
        cardIds: extra.cardIds ?? [],
      }),
    );
  return { kit, send };
}

describe('SendChatMessageHandler', () => {
  it('stores messages with consecutive positions and the time of the clock', async () => {
    const { send } = setup();

    const first = await send(ANNA_ID, 1);
    const second = await send(BORIS_ID, 2);

    expect([first.seq, second.seq]).toEqual([1, 2]);
    expect(first).toMatchObject({
      channelId: CHAT_CHANNEL_ID,
      authorId: ANNA_ID,
      body: 'Привет',
      createdAt: FIXED_CLOCK_START.toISOString(),
    });
  });

  it('moves the read position of the author to the new message', async () => {
    const { kit, send } = setup();

    await send(ANNA_ID, 1);
    await send(BORIS_ID, 2);

    expect(kit.store.readPositions.get(`${CHAT_CHANNEL_ID}:${BORIS_ID}`)).toBe(2);
    expect(kit.store.readPositions.get(`${CHAT_CHANNEL_ID}:${ANNA_ID}`)).toBe(1);
  });

  it('announces a new message to everyone but the author, once', async () => {
    const { kit, send } = setup();

    const message = await send(ANNA_ID, 1, { mentions: [BORIS_ID] });

    expect(kit.eventBus.published).toHaveLength(1);
    const [event] = kit.eventBus.published;
    expect(event).toBeInstanceOf(ChatMessageSent);
    expect((event as ChatMessageSent).message.id).toBe(message.id);
    expect([...(event as ChatMessageSent).recipientIds].sort()).toEqual([BORIS_ID, VERA_ID].sort());
  });

  describe('a resend with the same clientMessageId', () => {
    it('returns the stored message without a new position or announcement', async () => {
      const { kit, send } = setup();
      const first = await send(ANNA_ID, 1);

      const again = await send(ANNA_ID, 1, { body: 'другой текст' });

      expect(again).toEqual(first);
      expect(kit.store.messages).toHaveLength(1);
      expect(kit.eventBus.published).toHaveLength(1);
      expect(kit.store.channels.get(CHAT_CHANNEL_ID)?.lastSeq).toBe(1);
    });

    it('is a separate message for another author', async () => {
      const { send } = setup();
      await send(ANNA_ID, 1);

      const other = await send(BORIS_ID, 1);

      expect(other.seq).toBe(2);
    });

    it('is refused when the id was used for another channel', async () => {
      const { kit, send } = setup();
      kit.resolver.addResource({ kind: 'channel', id: OTHER_CHANNEL_ID }, CHAT_ORGANIZATION_ID);
      kit.store.channels.set(OTHER_CHANNEL_ID, {
        id: OTHER_CHANNEL_ID,
        organizationId: CHAT_ORGANIZATION_ID,
        projectId: CHAT_PROJECT_ID,
        kind: 'project',
        name: 'релизы',
        lastSeq: 0,
      });
      await send(ANNA_ID, 1);

      await expect(send(ANNA_ID, 1, { channelId: OTHER_CHANNEL_ID })).rejects.toThrow(
        InvalidChatPayloadError,
      );
    });
  });

  describe('mentions and cards', () => {
    it('stores them, once each', async () => {
      const { send } = setup();

      const message = await send(ANNA_ID, 1, {
        mentions: [BORIS_ID, BORIS_ID],
        cardIds: [CARD_ID],
      });

      expect(message.mentions).toEqual([BORIS_ID]);
      expect(message.cardIds).toEqual([CARD_ID]);
    });

    it.each([
      ['a person outside the organization', { mentions: [OUTSIDER_ID] }],
      ['one outsider among members', { mentions: [BORIS_ID, OUTSIDER_ID] }],
      ['a card of another project', { cardIds: [FOREIGN_CARD_ID] }],
      ['a card that does not exist', { cardIds: ['99999999-9999-4999-8999-999999999999'] }],
    ])('refuses %s and stores nothing', async (_label, extra) => {
      const { kit, send } = setup();

      await expect(send(ANNA_ID, 1, extra)).rejects.toThrow(InvalidChatPayloadError);

      expect(kit.store.messages).toEqual([]);
      expect(kit.store.channels.get(CHAT_CHANNEL_ID)?.lastSeq).toBe(0);
      expect(kit.eventBus.published).toEqual([]);
    });
  });

  it('refuses a body the domain does not accept', async () => {
    const { kit, send } = setup();

    await expect(send(ANNA_ID, 1, { body: 'a\u0000b' })).rejects.toThrow(InvalidChatPayloadError);
    await expect(send(ANNA_ID, 2, { body: '   ' })).rejects.toThrow(InvalidChatPayloadError);

    expect(kit.store.messages).toEqual([]);
  });

  describe('permissions', () => {
    it('refuses a viewer', async () => {
      const { kit, send } = setup();

      await expect(send(VERA_ID, 1)).rejects.toThrow(ForbiddenError);

      expect(kit.store.messages).toEqual([]);
    });

    it('refuses a person of another organization the same way as a missing channel', async () => {
      const { send } = setup();

      const outsider = await send(OUTSIDER_ID, 1).catch((error: unknown) => error);
      const missing = await send(ANNA_ID, 2, { channelId: OTHER_CHANNEL_ID }).catch(
        (error: unknown) => error,
      );

      expect(outsider).toBeInstanceOf(ForbiddenError);
      expect(missing).toBeInstanceOf(ForbiddenError);
    });

    it('refuses a channel that the resolver knows but the store does not', async () => {
      const { kit, send } = setup();
      kit.store.channels.delete(CHAT_CHANNEL_ID);

      await expect(send(ANNA_ID, 1)).rejects.toThrow(NotFoundError);
    });
  });

  describe('direct channels', () => {
    const DIRECT_ID = '66666666-6666-4666-8666-666666666666';

    it('lets only the pair talk and mention each other', async () => {
      const { kit, send } = setup();
      kit.resolver.addResource({ kind: 'channel', id: DIRECT_ID }, CHAT_ORGANIZATION_ID, [
        ANNA_ID,
        BORIS_ID,
      ]);
      kit.store.channels.set(DIRECT_ID, {
        id: DIRECT_ID,
        organizationId: CHAT_ORGANIZATION_ID,
        projectId: null,
        kind: 'direct',
        name: null,
        lastSeq: 0,
      });
      kit.directory.pairs.set(DIRECT_ID, [ANNA_ID, BORIS_ID]);

      await expect(
        send(ANNA_ID, 1, { channelId: DIRECT_ID, mentions: [BORIS_ID] }),
      ).resolves.toMatchObject({
        seq: 1,
      });
      await expect(send(ANNA_ID, 2, { channelId: DIRECT_ID, mentions: [VERA_ID] })).rejects.toThrow(
        InvalidChatPayloadError,
      );
      await expect(send(VERA_ID, 3, { channelId: DIRECT_ID })).rejects.toThrow(ForbiddenError);
      expect(kit.eventBus.published).toHaveLength(1);
      expect((kit.eventBus.published[0] as ChatMessageSent).recipientIds).toEqual([BORIS_ID]);
    });
  });

  describe('rate limit', () => {
    it('refuses the message after the limit and stores nothing more', async () => {
      const { kit, send } = setup();
      for (let n = 1; n <= CHAT_SEND_LIMIT; n += 1) await send(ANNA_ID, n);

      await expect(send(ANNA_ID, CHAT_SEND_LIMIT + 1)).rejects.toThrow(RateLimitedError);

      expect(kit.store.messages).toHaveLength(CHAT_SEND_LIMIT);
    });

    it('counts each person separately', async () => {
      const { kit, send } = setup();
      for (let n = 1; n <= CHAT_SEND_LIMIT; n += 1) await send(ANNA_ID, n);

      await expect(send(BORIS_ID, 1)).resolves.toMatchObject({ authorId: BORIS_ID });
      expect(
        [...kit.rateLimiter.counts.keys()].every((key) => key.startsWith('chat-send:user:')),
      ).toBe(true);
    });

    it('lets messages through while the limiter is down', async () => {
      const { kit, send } = setup();
      kit.rateLimiter.isBroken = true;

      await expect(send(ANNA_ID, 1)).resolves.toMatchObject({ seq: 1 });
    });
  });

  it('stores nothing and announces nothing when the store fails', async () => {
    const { kit, send } = setup();
    kit.store.failAppend = true;

    await expect(send(ANNA_ID, 1)).rejects.toThrow('append failed');

    expect(kit.eventBus.published).toEqual([]);
    expect(kit.store.messages).toEqual([]);
  });
});
