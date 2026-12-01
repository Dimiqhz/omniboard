export type ChatChannelKind = 'project' | 'direct';

/** A conversation: a named channel of a project, or the private one of a pair of people. */
export interface ChatChannel {
  readonly id: string;
  readonly organizationId: string;
  /** `null` for a direct channel. */
  readonly projectId: string | null;
  readonly kind: ChatChannelKind;
  /** `null` for a direct channel, which is shown under the other person's name. */
  readonly name: string | null;
  /** Position of the newest message; 0 while the channel is empty. */
  readonly lastSeq: number;
}
