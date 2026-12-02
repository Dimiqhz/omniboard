import { describe, expect, it } from 'vitest';
import { isRepositoryOwnerAllowed, repositoryOwner } from './repository-owner.js';

describe('repositoryOwner', () => {
  it.each([
    ['Acme/app', 'acme'],
    ['acme/team/sub/app', 'acme'],
  ])('takes the first segment of %s in lower case', (repository, owner) => {
    expect(repositoryOwner(repository)).toBe(owner);
  });
});

describe('isRepositoryOwnerAllowed', () => {
  it('allows a repository of a listed owner whatever the case', () => {
    expect(isRepositoryOwnerAllowed('Acme/app', ['acme'])).toBe(true);
  });

  it('refuses a repository of an owner that is not listed', () => {
    expect(isRepositoryOwnerAllowed('rival/app', ['acme'])).toBe(false);
  });

  it('refuses an owner that only starts like a listed one', () => {
    expect(isRepositoryOwnerAllowed('acme-corp/app', ['acme'])).toBe(false);
  });

  it('refuses everything when nothing is listed', () => {
    expect(isRepositoryOwnerAllowed('acme/app', [])).toBe(false);
  });
});
