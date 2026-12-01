import { randomUUID } from 'node:crypto';
import { CommandBus } from '@nestjs/cqrs';
import {
  REALTIME_SCHEMA_VERSION,
  channelSummarySchema,
  type ChannelSummary,
  type ChatMessage,
} from '@omniboard/contracts';
import { SendChatMessageCommand } from '../../../src/application/chat/send-chat-message.command.js';
import type { FixtureApp, TestAgent } from './workspace-fixtures.js';

export interface MessageFields {
  readonly body?: string;
  readonly mentions?: readonly string[];
  readonly cardIds?: readonly string[];
  readonly clientMessageId?: string;
}

/** Creates a project channel through the API and checks the response shape. */
export async function createChannel(
  http: TestAgent,
  projectId: string,
  name = `канал-${randomUUID().slice(0, 8)}`,
): Promise<ChannelSummary> {
  const response = await http.post(`/projects/${projectId}/channels`).send({ name });
  if (response.status !== 201) {
    throw new Error(`POST channels answered ${String(response.status)}, expected 201`);
  }
  return channelSummarySchema.parse(response.body);
}

/** Opens the direct channel with `userId` through the API and checks the response shape. */
export async function openDirectChannel(http: TestAgent, userId: string): Promise<ChannelSummary> {
  const response = await http.post('/channels/direct').send({ userId });
  if (response.status !== 200) {
    throw new Error(`POST channels/direct answered ${String(response.status)}, expected 200`);
  }
  return channelSummarySchema.parse(response.body);
}

/** Posts a message through the use case, as the `chat.send` intent does, without a socket. */
export function postMessage(
  api: FixtureApp,
  principalId: string,
  channelId: string,
  fields: MessageFields = {},
): Promise<ChatMessage> {
  return api.app.get(CommandBus).execute<SendChatMessageCommand, ChatMessage>(
    new SendChatMessageCommand(principalId, channelId, {
      clientMessageId: fields.clientMessageId ?? randomUUID(),
      body: fields.body ?? 'Привет',
      mentions: [...(fields.mentions ?? [])],
      cardIds: [...(fields.cardIds ?? [])],
    }),
  );
}

/** Builds a `chat.send` payload, with a fresh `clientMessageId` unless one is given. */
export function sendIntent(
  channelId: string,
  fields: MessageFields & Record<string, unknown> = {},
): Record<string, unknown> {
  const { body, mentions, cardIds, clientMessageId, ...rest } = fields;
  return {
    v: REALTIME_SCHEMA_VERSION,
    channelId,
    clientMessageId: clientMessageId ?? randomUUID(),
    body: body ?? 'Привет',
    mentions: mentions ?? [],
    cardIds: cardIds ?? [],
    ...rest,
  };
}
