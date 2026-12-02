import { DomainError } from './domain-error.js';

/** The caller belongs to several organizations and did not specify which one the action is for. */
export class OrganizationRequiredError extends DomainError {
  readonly code = 'ORGANIZATION_REQUIRED';
}
