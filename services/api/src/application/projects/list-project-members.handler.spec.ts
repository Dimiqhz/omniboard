import type { ProjectMember } from '@omniboard/contracts';
import { describe, expect, it } from 'vitest';
import { NotFoundError } from '../../domain/errors/not-found.error.js';
import { AuthorizeAction } from '../authorization/authorize-action.js';
import { InMemoryProjectReadModel } from '../testing/in-memory-project-read-model.fake.js';
import { InMemoryResourceScopeResolver } from '../testing/in-memory-resource-scope-resolver.fake.js';
import { ListProjectMembersHandler } from './list-project-members.handler.js';
import { ListProjectMembersQuery } from './list-project-members.query.js';

const ORG_A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const ORG_B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const PROJECT_A = '22222222-2222-4222-8222-222222222222';
const PROJECT_B = '33333333-3333-4333-8333-333333333333';
const MISSING_PROJECT = '44444444-4444-4444-8444-444444444444';
const VIEWER = '9b2e4c70-1a35-4d86-b7f3-0c8e6a21d594';
const OUTSIDER = '5f1c0e9a-7b24-4d3e-8a61-2c9d4b7e0f13';

const MEMBERS: ProjectMember[] = [
  { id: VIEWER, displayName: 'Анна Ковалёва', role: 'viewer' },
  { id: '7a0d3c55-2b91-4e68-8d14-6c5f9e2a1b30', displayName: 'Игорь Седов', role: 'owner' },
];

function setup() {
  const resolver = new InMemoryResourceScopeResolver();
  resolver.addResource({ kind: 'project', id: PROJECT_A }, ORG_A);
  resolver.addResource({ kind: 'project', id: PROJECT_B }, ORG_B);
  resolver.addMembership(ORG_A, VIEWER, 'viewer');
  const projects = new InMemoryProjectReadModel();
  projects.membersByProject.set(PROJECT_A, MEMBERS);
  projects.membersByProject.set(PROJECT_B, [{ ...MEMBERS[0] } as ProjectMember]);
  const handler = new ListProjectMembersHandler(new AuthorizeAction(resolver), projects);
  return { handler };
}

describe('ListProjectMembersHandler', () => {
  it('lists the members of the project organization for any member, a viewer included', async () => {
    const { handler } = setup();

    const response = await handler.execute(new ListProjectMembersQuery(VIEWER, PROJECT_A));

    expect(response).toEqual({ items: MEMBERS });
  });

  it('exposes only id, display name and role of each member', async () => {
    const { handler } = setup();

    const response = await handler.execute(new ListProjectMembersQuery(VIEWER, PROJECT_A));

    for (const item of response.items) {
      expect(Object.keys(item).sort()).toEqual(['displayName', 'id', 'role']);
    }
  });

  it.each([
    ['of another organization', PROJECT_B],
    ['that does not exist', MISSING_PROJECT],
  ])('answers not found for a project %s, the same way for both', async (_label, projectId) => {
    const { handler } = setup();

    const outcome = await handler
      .execute(new ListProjectMembersQuery(VIEWER, projectId))
      .catch((error: unknown) => error);

    expect(outcome).toBeInstanceOf(NotFoundError);
    expect((outcome as NotFoundError).message).toBe('Project does not exist.');
  });

  it('answers not found to a user without any membership', async () => {
    const { handler } = setup();

    await expect(handler.execute(new ListProjectMembersQuery(OUTSIDER, PROJECT_A))).rejects.toThrow(
      NotFoundError,
    );
  });

  it('lets a failure of the access check through instead of reading as not found', async () => {
    const resolver = new InMemoryResourceScopeResolver();
    resolver.findMemberPermissions = () => Promise.reject(new Error('database down'));
    const handler = new ListProjectMembersHandler(
      new AuthorizeAction(resolver),
      new InMemoryProjectReadModel(),
    );

    await expect(handler.execute(new ListProjectMembersQuery(VIEWER, PROJECT_A))).rejects.toThrow(
      'database down',
    );
  });
});
