import { NotFoundError } from './not-found.error.js';

/**
 * The proposed assignee is not a member of the board's organization. Answers 404 for both foreign
 * and nonexistent users to prevent account enumeration.
 */
export class AssigneeNotMemberError extends NotFoundError {}
