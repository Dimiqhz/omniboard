import { Inject, Injectable } from '@nestjs/common';
import { CommandBus } from '@nestjs/cqrs';
import {
  type ChatMessage,
  type ClientIntents,
  type IntentAck,
  REALTIME_SCHEMA_VERSION,
} from '@omniboard/contracts';
import { AuthorizeAction } from '../../application/authorization/authorize-action.js';
import { SendChatMessageCommand } from '../../application/chat/send-chat-message.command.js';
import { CLOCK, type Clock } from '../../application/clock.port.js';
import { emitServerEvent } from './emit-server-event.js';
import { failAck, okAck } from './intent-ack.js';
import { type RealtimeSocket, roomName } from './socket-data.js';
import { TypingThrottle } from './typing-throttle.js';

const v = REALTIME_SCHEMA_VERSION;

/**
 * Chat intents of the gateway. The gateway has checked the token and payload shape; permissions are
 * checked per intent here and in the use case.
 */
@Injectable()
export class ChatIntents {
  private readonly throttles = new WeakMap<RealtimeSocket, TypingThrottle>();

  constructor(
    private readonly commands: CommandBus,
    private readonly authorize: AuthorizeAction,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  /**
   * The use case checks `chat:update`, the rate limit and references; the ack carries the stored
   * message.
   */
  async send(socket: RealtimeSocket, intent: ClientIntents['chat.send']): Promise<IntentAck> {
    const { channelId, clientMessageId, body, mentions, cardIds } = intent;
    const message = await this.commands.execute<SendChatMessageCommand, ChatMessage>(
      new SendChatMessageCommand(socket.data.userId, channelId, {
        clientMessageId,
        body,
        mentions,
        cardIds,
      }),
    );
    return okAck(message);
  }

  /**
   * Requires `chat:update` and a joined room; throttled intents per channel are acknowledged and
   * dropped.
   */
  async typing(socket: RealtimeSocket, intent: ClientIntents['chat.typing']): Promise<IntentAck> {
    const { channelId } = intent;
    const room = roomName({ kind: 'chat', id: channelId });
    if (!socket.rooms.has(room)) return failAck('forbidden');
    if (!this.throttleOf(socket).tryPass(channelId, this.clock.now().getTime())) return okAck();
    await this.authorize.execute(
      socket.data.userId,
      { kind: 'channel', id: channelId },
      'chat:update',
    );
    emitServerEvent(socket.to(room), 'chat.typing', {
      v,
      channelId,
      userId: socket.data.userId,
      displayName: socket.data.displayName,
    });
    return okAck();
  }

  /** Discards the channel's typing throttle state after the connection leaves its room. */
  forgetChannel(socket: RealtimeSocket, channelId: string): void {
    this.throttles.get(socket)?.forget(channelId);
  }

  private throttleOf(socket: RealtimeSocket): TypingThrottle {
    let throttle = this.throttles.get(socket);
    if (throttle === undefined) {
      throttle = new TypingThrottle();
      this.throttles.set(socket, throttle);
    }
    return throttle;
  }
}
