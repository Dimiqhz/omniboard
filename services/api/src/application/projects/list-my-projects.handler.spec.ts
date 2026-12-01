import type { ProjectSummary } from '@omniboard/contracts';
import { describe, expect, it } from 'vitest';
import { InMemoryProjectReadModel } from '../testing/in-memory-project-read-model.fake.js';
import { ListMyProjectsHandler } from './list-my-projects.handler.js';
import { ListMyProjectsQuery } from './list-my-projects.query.js';

const USER = '9b2e4c70-1a35-4d86-b7f3-0c8e6a21d594';
const OTHER_USER = '5f1c0e9a-7b24-4d3e-8a61-2c9d4b7e0f13';
const PROJECT: ProjectSummary = {
  id: '22222222-2222-4222-8222-222222222222',
  organizationId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  key: 'OMNI',
  name: 'OmniBoard',
  boards: [{ id: '33333333-3333-4333-8333-333333333333', name: 'Спринт 12' }],
};

describe('ListMyProjectsHandler', () => {
  it('returns the projects of the caller, scoped by the caller id', async () => {
    const projects = new InMemoryProjectReadModel();
    projects.projectsByUser.set(USER, [PROJECT]);
    const handler = new ListMyProjectsHandler(projects);

    expect(await handler.execute(new ListMyProjectsQuery(USER))).toEqual({ items: [PROJECT] });
    expect(await handler.execute(new ListMyProjectsQuery(OTHER_USER))).toEqual({ items: [] });
  });
});
