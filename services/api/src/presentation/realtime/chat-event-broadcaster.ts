import { Inject, Logger } from '@nestjs/common';
import { EventsHandler, type IEventHandler } from '@nestjs/cqrs';
import { REALTIME_SCHEMA_VERSION } from '@omniboard/contracts';
import { toChatMessageDto } from '../../application/chat/chat-message-dto.js';
import { ChatMessageSent } from '../../domain/chat/chat-message-sent.event.js';
import { type EventTarget, emitServerEvent } from './emit-server-event.js';
import { RealtimeGateway } from './realtime.gateway.js';
import { roomName, userRoomName } from './socket-data.js';

const v = REALTIME_SCHEMA_VERSION;

/** The part of the gateway needed here: a server that can address one or several rooms. */
export interface MultiRoomBroadcaster {
  readonly server: { to(rooms: string | string[]): EventTarget };
}

/**
 * Sends a stored message to its channel room, and a signal with its position and mention flag to
 * the personal room of every member except the author. A member with the channel open receives both
 * and deduplicates by `seq`.
 */
@EventsHandler(ChatMessageSent)
export class ChatEventBroadcaster implements IEventHandler<ChatMessageSent> {
  private readonly logger = new Logger(ChatEventBroadcaster.name);

  constructor(@Inject(RealtimeGateway) private readonly gateway: MultiRoomBroadcaster) {}

  handle({ message, recipientIds }: ChatMessageSent): void {
    try {
      const { channelId, seq } = message;
      emitServerEvent(
        this.gateway.server.to(roomName({ kind: 'chat', id: channelId })),
        'chat.message',
        { v, channelId, message: toChatMessageDto(message) },
      );
      const mentioned = new Set(message.mentions);
      const mentionedRooms = recipientIds.filter((id) => mentioned.has(id)).map(userRoomName);
      const otherRooms = recipientIds.filter((id) => !mentioned.has(id)).map(userRoomName);
      if (mentionedRooms.length > 0) {
        emitServerEvent(this.gateway.server.to(mentionedRooms), 'chat.activity', {
          v,
          channelId,
          seq,
          isMention: true,
        });
      }
      if (otherRooms.length > 0) {
        emitServerEvent(this.gateway.server.to(otherRooms), 'chat.activity', {
          v,
          channelId,
          seq,
          isMention: false,
        });
      }
    } catch (error) {
      this.logger.error({
        event: 'realtime_broadcast_failed',
        domainEvent: ChatMessageSent.name,
        errorClass: error instanceof Error ? error.constructor.name : typeof error,
      });
    }
  }
}
