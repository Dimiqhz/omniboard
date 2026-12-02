import { InMemoryAssigneeMembership } from './in-memory-assignee-membership.fake.js';
import { FixedClock } from './fixed-clock.fake.js';
import { InMemoryBoardReadModel } from './in-memory-board-read-model.fake.js';
import { InMemoryKanbanStore } from './in-memory-kanban-store.fake.js';
import { InMemoryKanbanUnitOfWork } from './in-memory-kanban-unit-of-work.fake.js';
import { RecordingEventBus } from './recording-event-bus.fake.js';
import { SequentialIdGenerator } from './sequential-id-generator.fake.js';

export const TEST_PROJECT_ID = '11111111-1111-4111-8111-111111111111';
export const TEST_BOARDS_ORGANIZATION_ID = '33333333-3333-4333-8333-333333333333';

const UNLIMITED_PLAN_START = new Date('2026-11-01T00:00:00.000Z');

/** A consistent set of fakes for handler tests; the project `TEST_PROJECT_ID` already exists. */
export interface KanbanTestKit {
  readonly store: InMemoryKanbanStore;
  readonly unitOfWork: InMemoryKanbanUnitOfWork;
  readonly readModel: InMemoryBoardReadModel;
  readonly ids: SequentialIdGenerator;
  readonly clock: FixedClock;
  readonly eventBus: RecordingEventBus;
  readonly assignees: InMemoryAssigneeMembership;
}

export function createKanbanTestKit(): KanbanTestKit {
  const store = new InMemoryKanbanStore();
  store.organizationOfProject.set(TEST_PROJECT_ID, TEST_BOARDS_ORGANIZATION_ID);
  store.organizationPlans.set(TEST_BOARDS_ORGANIZATION_ID, {
    plan: 'business',
    seatCount: 100,
    billingPeriodStart: UNLIMITED_PLAN_START,
  });
  return {
    store,
    unitOfWork: new InMemoryKanbanUnitOfWork(store),
    readModel: new InMemoryBoardReadModel(store),
    ids: new SequentialIdGenerator(),
    clock: new FixedClock(),
    eventBus: new RecordingEventBus(),
    assignees: new InMemoryAssigneeMembership(),
  };
}
