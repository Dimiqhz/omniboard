import type { MemberListQuery, MemberPage } from '@omniboard/contracts';

export interface MemberDirectory {
  /** Returns one page of the organization's members; `query` must already be validated. */
  list(organizationId: string, query: MemberListQuery): Promise<MemberPage>;
}

export const MEMBER_DIRECTORY = Symbol('MEMBER_DIRECTORY');
