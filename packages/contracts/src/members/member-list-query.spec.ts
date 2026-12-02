import { describe, expect, it } from 'vitest';

import {
  MEMBER_LIST_DEFAULT_LIMIT,
  MEMBER_LIST_MAX_LIMIT,
  MEMBER_SEARCH_MAX_LENGTH,
  memberListQuerySchema,
} from './member-list-query.js';

describe('memberListQuerySchema', () => {
  it('defaults to the first page sorted by name', () => {
    expect(memberListQuerySchema.parse({})).toEqual({
      page: 1,
      limit: MEMBER_LIST_DEFAULT_LIMIT,
      sort: 'name',
      order: 'asc',
    });
  });

  it('reads numbers from query-string values', () => {
    const parsed = memberListQuerySchema.parse({ page: '3', limit: '50', sort: 'joinedAt' });

    expect(parsed).toMatchObject({ page: 3, limit: 50, sort: 'joinedAt' });
  });

  it.each([
    ['a sort field outside the allow-list', { sort: 'passwordHash' }],
    ['a sort field that carries SQL', { sort: 'email;drop table users' }],
    ['an order outside asc and desc', { order: 'sideways' }],
    ['a limit over the maximum', { limit: String(MEMBER_LIST_MAX_LIMIT + 1) }],
    ['a zero limit', { limit: '0' }],
    ['a zero page', { page: '0' }],
    ['a fractional page', { page: '1.5' }],
    ['a search over the maximum length', { q: 'я'.repeat(MEMBER_SEARCH_MAX_LENGTH + 1) }],
    ['an unknown role', { role: 'superuser' }],
    ['an unknown parameter', { cursor: 'x' }],
  ])('rejects %s', (_label, query) => {
    expect(memberListQuerySchema.safeParse(query).success).toBe(false);
  });

  it('accepts a search of exactly the maximum length and keeps its % and _', () => {
    const q = '%_'.repeat(MEMBER_SEARCH_MAX_LENGTH / 2);

    expect(memberListQuerySchema.parse({ q }).q).toBe(q);
  });
});
