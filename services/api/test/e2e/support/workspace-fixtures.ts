import { randomUUID } from 'node:crypto';
import type { MembershipRole } from '@omniboard/contracts';
import request from 'supertest';
import {
  ACCESS_TOKEN_ISSUER,
  type AccessTokenIssuer,
} from '../../../src/application/auth/access-token-issuer.port.js';
import { ACCESS_TOKEN_TTL_SECONDS } from '../../../src/application/auth/session-lifetimes.js';
import type { ApiTestApp } from './create-api-test-app.js';

/**
 * The part of the test app the fixtures use, so an app started with `startApi` can be passed too.
 */
export type FixtureApp = Pick<ApiTestApp, 'app' | 'prisma' | 'server'>;

/** A supertest agent that sends the same default headers (`Authorization`) with every call. */
export type TestAgent = ReturnType<typeof request.agent>;

export interface TestMember {
  readonly userId: string;
  readonly role: MembershipRole;
  readonly accessToken: string;
  /** Sends requests as this member, e.g. `http.get('/boards/…')`. */
  readonly http: TestAgent;
}

export interface TestWorkspace {
  readonly organizationId: string;
  readonly projectId: string;
  /** The member with the owner role, used as the default actor in kanban specs. */
  readonly owner: TestMember;
  /** Adds a user with this role to the workspace's organization. */
  addMember(role: MembershipRole): Promise<TestMember>;
}

/**
 * A user known to the API without a password (a seed user); tests sign its tokens with the issuer.
 */
async function seedUser(api: FixtureApp): Promise<string> {
  const user = await api.prisma.user.create({
    data: { email: `user-${randomUUID()}@example.com`, displayName: 'Тестовый пользователь' },
  });
  return user.id;
}

/** A genuine access JWT for the user, from the same issuer the application signs with. */
export function issueAccessToken(api: FixtureApp, userId: string): Promise<string> {
  return api.app.get<AccessTokenIssuer>(ACCESS_TOKEN_ISSUER).issue({
    userId,
    issuedAt: new Date(),
    ttlSeconds: ACCESS_TOKEN_TTL_SECONDS,
  });
}

export function agentWithToken(api: FixtureApp, accessToken: string): TestAgent {
  return request.agent(api.server).set('Authorization', `Bearer ${accessToken}`);
}

async function seedMember(
  api: FixtureApp,
  organizationId: string,
  role: MembershipRole,
): Promise<TestMember> {
  const userId = await seedUser(api);
  await api.prisma.membership.create({ data: { organizationId, userId, role } });
  const accessToken = await issueAccessToken(api, userId);
  return { userId, role, accessToken, http: agentWithToken(api, accessToken) };
}

export interface WorkspacePlan {
  readonly plan: 'free' | 'team' | 'business';
  readonly seatCount: number;
}

/** A plan with no board limit and enough member seats, for specs that are not about billing. */
const ROOMY_PLAN: WorkspacePlan = { plan: 'business', seatCount: 100 };

/**
 * Creates a project in its own organization with an owner, isolating each spec file from the
 * others. The plan has generous limits unless the spec tests plan limits.
 */
export async function seedWorkspace(
  api: FixtureApp,
  plan: WorkspacePlan = ROOMY_PLAN,
): Promise<TestWorkspace> {
  const organization = await api.prisma.organization.create({
    data: { name: 'Организация', slug: `e2e-${randomUUID()}`, ...plan },
  });
  const project = await api.prisma.project.create({
    data: { organizationId: organization.id, key: 'E2E', name: 'Проект' },
  });
  const owner = await seedMember(api, organization.id, 'owner');
  return {
    organizationId: organization.id,
    projectId: project.id,
    owner,
    addMember: (role) => seedMember(api, organization.id, role),
  };
}
