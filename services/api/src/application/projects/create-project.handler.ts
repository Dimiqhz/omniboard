import { Inject } from '@nestjs/common';
import { CommandHandler, EventBus, type ICommandHandler, type IEventBus } from '@nestjs/cqrs';
import type { ProjectSummary } from '@omniboard/contracts';
import { assertWithinPlanLimit } from '../../domain/billing/plan-limits.js';
import { Board } from '../../domain/board/board.js';
import { Column } from '../../domain/column/column.js';
import { ForbiddenError } from '../../domain/errors/forbidden.error.js';
import { NotFoundError } from '../../domain/errors/not-found.error.js';
import { OrganizationRequiredError } from '../../domain/errors/organization-required.error.js';
import { ProjectKeyTakenError } from '../../domain/errors/project-key-taken.error.js';
import { rankBetween } from '../../domain/rank/fractional-rank.js';
import {
  FIRST_BOARD_COLUMN_NAMES,
  FIRST_BOARD_NAME,
  Project,
} from '../../domain/project/project.js';
import {
  USER_ACCOUNT_REPOSITORY,
  type UserAccountRepository,
} from '../auth/user-account-repository.port.js';
import { AuthorizeAction } from '../authorization/authorize-action.js';
import { CLOCK, type Clock } from '../clock.port.js';
import { ID_GENERATOR, type IdGenerator } from '../id-generator.port.js';
import { KANBAN_UNIT_OF_WORK, type KanbanUnitOfWork } from '../kanban-unit-of-work.port.js';
import { CreateProjectCommand } from './create-project.command.js';

/**
 * Creates a project with its first board and four default columns in one transaction under the
 * organization lock, which serializes the key check and the plan's board limit. Requires
 * `projects:create` on the organization, checked by `AuthorizeAction`.
 */
@CommandHandler(CreateProjectCommand)
export class CreateProjectHandler implements ICommandHandler<CreateProjectCommand, ProjectSummary> {
  constructor(
    @Inject(KANBAN_UNIT_OF_WORK) private readonly unitOfWork: KanbanUnitOfWork,
    @Inject(USER_ACCOUNT_REPOSITORY) private readonly accounts: UserAccountRepository,
    private readonly authorize: AuthorizeAction,
    @Inject(ID_GENERATOR) private readonly ids: IdGenerator,
    @Inject(CLOCK) private readonly clock: Clock,
    @Inject(EventBus) private readonly eventBus: IEventBus,
  ) {}

  async execute(command: CreateProjectCommand): Promise<ProjectSummary> {
    const organizationId = command.organizationId ?? (await this.soleOrganizationOf(command));
    await this.authorize.execute(
      command.principalId,
      { kind: 'organization', id: organizationId },
      'projects:create',
    );
    const { summary, events } = await this.unitOfWork.run(
      async ({ organizations, usage, projects, boards, columns }) => {
        const organization = await organizations.lockById(organizationId);
        if (organization === null) throw new NotFoundError('Organization does not exist.');
        if (await projects.existsByKey(organizationId, command.key)) {
          throw new ProjectKeyTakenError('The organization already has a project with this key.');
        }
        assertWithinPlanLimit({
          plan: organization.plan,
          seatCount: organization.seatCount,
          resource: 'boards',
          used: await usage.countBoards(organizationId),
        });
        const project = Project.create({
          id: this.ids.next(),
          organizationId,
          key: command.key,
          name: command.name,
        });
        await projects.insert(project);
        const firstBoard = Board.create({
          id: this.ids.next(),
          projectId: project.id,
          name: FIRST_BOARD_NAME,
          now: this.clock.now(),
        });
        await boards.insert(firstBoard.board);
        const createdColumns = this.defaultColumns(firstBoard.board.id);
        for (const created of createdColumns) await columns.insert(created.column);
        return {
          summary: {
            id: project.id,
            organizationId,
            key: project.key,
            name: project.name,
            boards: [{ id: firstBoard.board.id, name: firstBoard.board.name }],
          },
          events: [...firstBoard.events, ...createdColumns.flatMap((created) => created.events)],
        };
      },
    );
    this.eventBus.publishAll([...events]);
    return summary;
  }

  private defaultColumns(boardId: string): ReturnType<typeof Column.create>[] {
    const created: ReturnType<typeof Column.create>[] = [];
    let previousRank: string | null = null;
    for (const name of FIRST_BOARD_COLUMN_NAMES) {
      const rank = rankBetween(previousRank, null);
      created.push(
        Column.create({
          id: this.ids.next(),
          boardId,
          name,
          wipLimit: null,
          rank,
          columnsInBoard: created.length,
        }),
      );
      previousRank = rank;
    }
    return created;
  }

  private async soleOrganizationOf(command: CreateProjectCommand): Promise<string> {
    const memberships = await this.accounts.listMemberships(command.principalId);
    const [only, ...others] = memberships;
    if (only === undefined) throw new ForbiddenError('Action is not permitted.');
    if (others.length > 0) {
      throw new OrganizationRequiredError('The caller belongs to several organizations.');
    }
    return only.organizationId;
  }
}
