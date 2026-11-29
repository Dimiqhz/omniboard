import { describe, expect, it } from 'vitest';
import { buildOrganizationSlug } from './organization-slug.js';

describe('buildOrganizationSlug', () => {
  it('joins the Latin words of the name with dashes and appends the suffix', () => {
    expect(buildOrganizationSlug('  Northern Loop, Inc. ', 'a1b2c3d4')).toBe(
      'northern-loop-inc-a1b2c3d4',
    );
  });

  it('falls back to "org" for a name without Latin letters or digits', () => {
    expect(buildOrganizationSlug('Северный контур', 'a1b2c3d4')).toBe('org-a1b2c3d4');
  });

  it('keeps digits and drops accents', () => {
    expect(buildOrganizationSlug('Café 24', 'a1b2c3d4')).toBe('cafe-24-a1b2c3d4');
  });

  it('cuts a long name to 40 characters without a trailing dash', () => {
    const slug = buildOrganizationSlug(`${'a'.repeat(39)} bbbb`, 'a1b2c3d4');

    expect(slug).toBe(`${'a'.repeat(39)}-a1b2c3d4`);
  });

  it('only produces lower-case letters, digits and dashes whatever the name holds', () => {
    expect(buildOrganizationSlug('../../etc/passwd <script>', 'a1b2c3d4')).toMatch(/^[a-z0-9-]+$/);
  });
});
