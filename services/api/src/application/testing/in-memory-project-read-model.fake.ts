import type { ProjectMember, ProjectSummary } from '@omniboard/contracts';
import type { ProjectReadModel } from '../projects/project-read-model.port.js';

export class InMemoryProjectReadModel implements ProjectReadModel {
  projectsByUser = new Map<string, readonly ProjectSummary[]>();
  membersByProject = new Map<string, readonly ProjectMember[]>();

  listForUser(userId: string): Promise<readonly ProjectSummary[]> {
    return Promise.resolve(this.projectsByUser.get(userId) ?? []);
  }

  listMembers(projectId: string): Promise<readonly ProjectMember[]> {
    return Promise.resolve(this.membersByProject.get(projectId) ?? []);
  }
}
