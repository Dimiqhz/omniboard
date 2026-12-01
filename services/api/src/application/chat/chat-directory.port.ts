import type { MembershipRole } from '@omniboard/contracts';
import type { ChatChannel } from '../../domain/chat/chat-channel.js';

export interface SharedOrganization {
  readonly organizationId: string;
  /** The asking user's role in that organization. */
  readonly role: MembershipRole;
}

/** What chat needs to know about people, projects and cards outside its own tables. */
export interface ChatDirectory {
  findProjectOrganizationId(projectId: string): Promise<string | null>;
  /**
   * An organization both people belong to (the same one every time), or `null` if they share none.
   */
  findSharedOrganization(userId: string, peerId: string): Promise<SharedOrganization | null>;
  /**
   * Returns those of `userIds` who belong to the channel: its pair, or the organization of a
   * project channel.
   */
  filterChannelMembers(
    channel: ChatChannel,
    userIds: readonly string[],
  ): Promise<readonly string[]>;
  /**
   * Returns those of `cardIds` that are live cards of the channel's project (of its organization
   * for a direct channel).
   */
  filterLinkableCards(channel: ChatChannel, cardIds: readonly string[]): Promise<readonly string[]>;
  /** All current members of the channel, at most `PROJECT_MEMBERS_MAX`. */
  listChannelMemberIds(channel: ChatChannel): Promise<readonly string[]>;
}

export const CHAT_DIRECTORY = Symbol('CHAT_DIRECTORY');
