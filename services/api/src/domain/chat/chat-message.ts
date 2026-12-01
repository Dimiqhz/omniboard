/** A stored message; `seq` orders the messages of one channel, starting at 1 without gaps. */
export interface ChatMessage {
  readonly id: string;
  readonly channelId: string;
  readonly seq: number;
  readonly authorId: string;
  readonly clientMessageId: string;
  readonly body: string;
  readonly mentions: readonly string[];
  readonly cardIds: readonly string[];
  readonly createdAt: Date;
}
