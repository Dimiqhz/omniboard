import type { MembershipRole } from '@omniboard/contracts';
import type { ChatDirectory, SharedOrganization } from '../chat/chat-directory.port.js';
import type { ChatChannel } from '../../domain/chat/chat-channel.js';

/** In-memory people, projects and cards that chat looks up, set up by the test. */
export class InMemoryChatDirectory implements ChatDirectory {
  readonly organizationByProject = new Map<string, string>();
  /** Maps organization id to member id to role. */
  readonly roles = new Map<string, Map<string, MembershipRole>>();
  /** Maps project id to card ids. */
  readonly cardsByProject = new Map<string, Set<string>>();
  /** Maps organization id to the card ids of all its projects. */
  readonly cardsByOrganization = new Map<string, Set<string>>();
  /** Maps direct channel id to the pair. */
  readonly pairs = new Map<string, readonly string[]>();

  addMember(organizationId: string, userId: string, role: MembershipRole): void {
    const members = this.roles.get(organizationId) ?? new Map<string, MembershipRole>();
    members.set(userId, role);
    this.roles.set(organizationId, members);
  }

  addCard(organizationId: string, projectId: string, cardId: string): void {
    this.organizationByProject.set(projectId, organizationId);
    this.cardsByProject.set(
      projectId,
      (this.cardsByProject.get(projectId) ?? new Set()).add(cardId),
    );
    this.cardsByOrganization.set(
      organizationId,
      (this.cardsByOrganization.get(organizationId) ?? new Set()).add(cardId),
    );
  }

  findProjectOrganizationId(projectId: string): Promise<string | null> {
    return Promise.resolve(this.organizationByProject.get(projectId) ?? null);
  }

  findSharedOrganization(userId: string, peerId: string): Promise<SharedOrganization | null> {
    const shared = [...this.roles.entries()]
      .filter(([, members]) => members.has(userId) && members.has(peerId))
      .sort(([a], [b]) => a.localeCompare(b))[0];
    const role = shared?.[1].get(userId);
    return Promise.resolve(
      shared === undefined || role === undefined ? null : { organizationId: shared[0], role },
    );
  }

  filterChannelMembers(
    channel: ChatChannel,
    userIds: readonly string[],
  ): Promise<readonly string[]> {
    const members = this.memberIdsOf(channel);
    return Promise.resolve(userIds.filter((id) => members.includes(id)));
  }

  filterLinkableCards(
    channel: ChatChannel,
    cardIds: readonly string[],
  ): Promise<readonly string[]> {
    const cards =
      channel.projectId === null
        ? this.cardsByOrganization.get(channel.organizationId)
        : this.cardsByProject.get(channel.projectId);
    return Promise.resolve(cardIds.filter((id) => cards?.has(id) === true));
  }

  listChannelMemberIds(channel: ChatChannel): Promise<readonly string[]> {
    return Promise.resolve(this.memberIdsOf(channel));
  }

  private memberIdsOf(channel: ChatChannel): readonly string[] {
    return channel.kind === 'direct'
      ? (this.pairs.get(channel.id) ?? [])
      : [...(this.roles.get(channel.organizationId)?.keys() ?? [])];
  }
}
