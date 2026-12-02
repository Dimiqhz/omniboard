import { InvalidProjectKeyError } from '../errors/invalid-project-key.error.js';
import { normalizeName } from '../name/normalize-name.js';

/**
 * Must mirror `PROJECT_NAME_MAX_LENGTH` and `PROJECT_KEY_PATTERN` in `packages/contracts`, which
 * the domain must not import.
 */
export const PROJECT_NAME_MAX_LENGTH = 120;
export const PROJECT_KEY_PATTERN = /^[A-Z]{2,10}$/;
const PROJECT_NAME_SUBJECT = 'Project name';

export const FIRST_BOARD_NAME = 'Основная';
export const FIRST_BOARD_COLUMN_NAMES: readonly string[] = [
  'Бэклог',
  'В работе',
  'Ревью',
  'Готово',
];

export interface NewProject {
  readonly id: string;
  readonly organizationId: string;
  readonly key: string;
  readonly name: string;
}

/** Immutable project with a valid key and a trimmed name. */
export class Project {
  private constructor(
    readonly id: string,
    readonly organizationId: string,
    readonly key: string,
    readonly name: string,
  ) {}

  static create(input: NewProject): Project {
    if (!PROJECT_KEY_PATTERN.test(input.key)) {
      throw new InvalidProjectKeyError('Project key must be 2 to 10 capital Latin letters.');
    }
    const name = normalizeName(input.name, PROJECT_NAME_MAX_LENGTH, PROJECT_NAME_SUBJECT);
    return new Project(input.id, input.organizationId, input.key, name);
  }
}
