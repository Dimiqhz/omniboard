import { describe, expect, it } from 'vitest';
import { ConfiguredCiRepositoryPolicy } from './configured-ci-repository-policy.js';

describe('ConfiguredCiRepositoryPolicy', () => {
  const policy = new ConfiguredCiRepositoryPolicy(new Set(['github']), ['acme']);

  it('allows a repository of a listed owner for a provider with a token', () => {
    expect(policy.isAllowed('github', 'acme/app')).toBe(true);
  });

  it('refuses a repository of another owner for a provider with a token', () => {
    expect(policy.isAllowed('github', 'rival/secret')).toBe(false);
  });

  it('refuses every repository of a provider with a token when no owner is listed', () => {
    expect(
      new ConfiguredCiRepositoryPolicy(new Set(['github']), []).isAllowed('github', 'acme/app'),
    ).toBe(false);
  });

  it('allows any repository of a provider without a token: its runs are demo data', () => {
    expect(policy.isAllowed('gitlab', 'rival/secret')).toBe(true);
  });
});
