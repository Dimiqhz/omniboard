import type { ProjectMember, ProjectSummary } from '@omniboard/contracts';

/**
 * Client-facing reads about projects; every list is bounded by the limits of
 * `@omniboard/contracts`.
 */
export interface ProjectReadModel {
  /**
   * Projects of all the user's organizations with their non-archived boards, ordered by name. At
   * most `PROJECTS_MAX` projects and `PROJECT_BOARDS_MAX` boards per project.
   */
  listForUser(userId: string): Promise<readonly ProjectSummary[]>;

  /**
   * Members of the project's organization ordered by display name, at most `PROJECT_MEMBERS_MAX`,
   * never with email. The caller must already have checked access to the project.
   */
  listMembers(projectId: string): Promise<readonly ProjectMember[]>;
}

export const PROJECT_READ_MODEL = Symbol('PROJECT_READ_MODEL');
