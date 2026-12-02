import { randomUUID } from 'node:crypto';
import type { MembershipRole, Permission } from '@omniboard/contracts';
import { normalizeRoleName } from '../../../src/domain/access/role-name.js';
import {
  agentWithToken,
  issueAccessToken,
  type FixtureApp,
  type TestMember,
  type TestWorkspace,
} from './workspace-fixtures.js';

export interface MemberSeed {
  readonly role: MembershipRole;
  readonly email?: string;
  readonly displayName?: string;
  readonly customRoleId?: string;
}

/**
 * Creates a user with this email and name as a member of the workspace's organization, with a
 * token.
 */
export async function seedMember(
  api: FixtureApp,
  workspace: Pick<TestWorkspace, 'organizationId'>,
  seed: MemberSeed,
): Promise<TestMember & { readonly email: string }> {
  const email = seed.email ?? `user-${randomUUID()}@example.com`;
  const user = await api.prisma.user.create({
    data: { email, displayName: seed.displayName ?? 'Тестовый пользователь' },
  });
  await api.prisma.membership.create({
    data: {
      organizationId: workspace.organizationId,
      userId: user.id,
      role: seed.role,
      customRoleId: seed.customRoleId ?? null,
    },
  });
  const accessToken = await issueAccessToken(api, user.id);
  return {
    userId: user.id,
    role: seed.role,
    accessToken,
    http: agentWithToken(api, accessToken),
    email,
  };
}

/** Creates a user who belongs to no organization but can sign in and accept an invitation. */
export async function seedLoneUser(
  api: FixtureApp,
  email: string,
): Promise<Pick<TestMember, 'userId' | 'accessToken' | 'http'>> {
  const user = await api.prisma.user.create({ data: { email, displayName: 'Приглашённый' } });
  const accessToken = await issueAccessToken(api, user.id);
  return { userId: user.id, accessToken, http: agentWithToken(api, accessToken) };
}

/** Inserts a role directly into the table, as a seed would, and returns its id. */
export async function seedRole(
  api: FixtureApp,
  organizationId: string,
  name: string,
  permissions: readonly Permission[],
): Promise<string> {
  const role = await api.prisma.organizationRole.create({
    data: {
      organizationId,
      name,
      nameNormalized: normalizeRoleName(name),
      permissions: [...permissions],
    },
  });
  return role.id;
}

export function membersPath(organizationId: string, suffix = ''): string {
  return `/organizations/${organizationId}/members${suffix}`;
}

export function rolesPath(organizationId: string, suffix = ''): string {
  return `/organizations/${organizationId}/roles${suffix}`;
}

export function invitationsPath(organizationId: string, suffix = ''): string {
  return `/organizations/${organizationId}/invitations${suffix}`;
}

/** A previously unused name, so tests do not collide with roles of earlier tests. */
export function uniqueRoleName(prefix = 'Роль'): string {
  return `${prefix} ${randomUUID().slice(0, 8)}`;
}
