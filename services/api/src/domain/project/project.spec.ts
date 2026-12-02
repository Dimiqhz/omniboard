import {
  PROJECT_KEY_PATTERN as CONTRACT_PROJECT_KEY_PATTERN,
  PROJECT_NAME_MAX_LENGTH as CONTRACT_PROJECT_NAME_MAX_LENGTH,
} from '@omniboard/contracts';
import { describe, expect, it } from 'vitest';
import { InvalidNameError } from '../errors/invalid-name.error.js';
import { InvalidProjectKeyError } from '../errors/invalid-project-key.error.js';
import { PROJECT_KEY_PATTERN, PROJECT_NAME_MAX_LENGTH, Project } from './project.js';

const input = { id: 'p1', organizationId: 'o1', key: 'OMNI', name: '  OmniBoard  ' };

describe('Project', () => {
  it('trims the name and keeps the key', () => {
    const project = Project.create(input);

    expect(project).toMatchObject({
      id: 'p1',
      organizationId: 'o1',
      key: 'OMNI',
      name: 'OmniBoard',
    });
  });

  it.each(['A', 'ABCDEFGHIJK', 'omni', 'OM1', 'ОМНИ', ' OMNI', ''])('refuses the key %j', (key) => {
    expect(() => Project.create({ ...input, key })).toThrow(InvalidProjectKeyError);
  });

  it('refuses an empty name and a name over the limit', () => {
    expect(() => Project.create({ ...input, name: '   ' })).toThrow(InvalidNameError);
    expect(() =>
      Project.create({ ...input, name: 'x'.repeat(PROJECT_NAME_MAX_LENGTH + 1) }),
    ).toThrow(InvalidNameError);
  });

  it('uses the limits validated at the HTTP boundary', () => {
    expect(PROJECT_NAME_MAX_LENGTH).toBe(CONTRACT_PROJECT_NAME_MAX_LENGTH);
    expect(PROJECT_KEY_PATTERN.source).toBe(CONTRACT_PROJECT_KEY_PATTERN.source);
  });
});
