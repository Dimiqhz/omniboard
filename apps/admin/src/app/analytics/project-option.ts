export interface ProjectOption {
  readonly id: string;
  readonly key: string;
  readonly name: string;
}

export class InvalidProjectListError extends Error {
  constructor() {
    super('The project list response does not match the expected shape');
    this.name = 'InvalidProjectListError';
  }
}

interface ProjectRecord extends ProjectOption {
  readonly organizationId: string;
}

function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === 'object' && value !== null;
}

function isProjectRecord(value: unknown): value is ProjectRecord {
  return (
    isRecord(value) &&
    typeof value['id'] === 'string' &&
    typeof value['organizationId'] === 'string' &&
    typeof value['key'] === 'string' &&
    typeof value['name'] === 'string'
  );
}

/**
 * Extracts the current organization's projects from `GET /projects`, which returns all the user's
 * organizations. A malformed response throws `InvalidProjectListError` rather than yielding an
 * empty list.
 */
export function parseProjectOptions(body: unknown, organizationId: string): ProjectOption[] {
  const items = isRecord(body) ? body['items'] : undefined;
  if (!Array.isArray(items) || !items.every(isProjectRecord)) throw new InvalidProjectListError();
  return items
    .filter((item) => item.organizationId === organizationId)
    .map(({ id, key, name }) => ({ id, key, name }));
}
