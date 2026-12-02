import { describe, expect, it } from 'vitest';

import { createProjectRequestSchema } from './create-project-request.js';
import {
  PROJECT_MEMBERS_MAX,
  projectMemberSchema,
  projectMembersResponseSchema,
} from './project-member.js';
import {
  PROJECTS_MAX,
  projectListResponseSchema,
  projectSummarySchema,
} from './project-summary.js';

const id = '5f1c0e9a-7b24-4d3e-8a61-2c9d4b7e0f13';
const member = { id, displayName: 'Анна Ковалёва', role: 'member' };
const project = {
  id,
  organizationId: id,
  key: 'OMNI',
  name: 'OmniBoard',
  boards: [{ id, name: 'Спринт 12' }],
};

describe('projectMemberSchema', () => {
  it('accepts id, display name and role', () => {
    expect(projectMemberSchema.parse(member)).toEqual(member);
  });

  it('refuses an email: the list never carries one', () => {
    expect(projectMemberSchema.safeParse({ ...member, email: 'anna@example.com' }).success).toBe(
      false,
    );
  });

  it('refuses an unknown role', () => {
    expect(projectMemberSchema.safeParse({ ...member, role: 'root' }).success).toBe(false);
  });

  it('bounds the list', () => {
    const items = Array.from({ length: PROJECT_MEMBERS_MAX + 1 }, () => member);
    expect(projectMembersResponseSchema.safeParse({ items }).success).toBe(false);
    expect(projectMembersResponseSchema.safeParse({ items: items.slice(1) }).success).toBe(true);
  });
});

describe('projectSummarySchema', () => {
  it('accepts a project with its boards', () => {
    expect(projectSummarySchema.parse(project)).toEqual(project);
  });

  it('accepts a project without boards', () => {
    expect(projectSummarySchema.safeParse({ ...project, boards: [] }).success).toBe(true);
  });

  it('bounds the list of projects', () => {
    const items = Array.from({ length: PROJECTS_MAX + 1 }, () => project);
    expect(projectListResponseSchema.safeParse({ items }).success).toBe(false);
  });
});

describe('createProjectRequestSchema', () => {
  it('accepts a name and a key of 2 to 10 capital Latin letters', () => {
    expect(createProjectRequestSchema.parse({ name: ' Платформа ', key: 'PLATFORM' })).toEqual({
      name: 'Платформа',
      key: 'PLATFORM',
    });
  });

  it.each(['A', 'ABCDEFGHIJK', 'omni', 'OM1', 'ОМНИ', 'OM-NI', ''])('refuses the key %j', (key) => {
    expect(createProjectRequestSchema.safeParse({ name: 'Платформа', key }).success).toBe(false);
  });

  it('refuses an empty name and an unknown field', () => {
    expect(createProjectRequestSchema.safeParse({ name: '  ', key: 'OMNI' }).success).toBe(false);
    expect(
      createProjectRequestSchema.safeParse({ name: 'Платформа', key: 'OMNI', role: 'owner' })
        .success,
    ).toBe(false);
  });

  it('takes an optional organization id that must be a UUID', () => {
    expect(
      createProjectRequestSchema.safeParse({ name: 'Платформа', key: 'OMNI', organizationId: id })
        .success,
    ).toBe(true);
    expect(
      createProjectRequestSchema.safeParse({
        name: 'Платформа',
        key: 'OMNI',
        organizationId: 'x',
      }).success,
    ).toBe(false);
  });
});
