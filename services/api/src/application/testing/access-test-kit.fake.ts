import type { Permission } from '@omniboard/contracts';
import { FixedClock } from './fixed-clock.fake.js';
import { InMemoryAccessStore, InMemoryAccessUnitOfWork } from './in-memory-access-store.fake.js';
import { RecordingEventBus } from './recording-event-bus.fake.js';
import { SequentialIdGenerator } from './sequential-id-generator.fake.js';

export const TEST_ORGANIZATION_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
export const OWNER_ID = '10000000-0000-4000-8000-000000000001';
export const SECOND_OWNER_ID = '10000000-0000-4000-8000-000000000002';
export const ADMIN_ID = '10000000-0000-4000-8000-000000000003';
export const MEMBER_ID = '10000000-0000-4000-8000-000000000004';
export const VIEWER_ID = '10000000-0000-4000-8000-000000000005';
export const OUTSIDER_ID = '10000000-0000-4000-8000-000000000006';
export const TEST_ROLE_ID = '20000000-0000-4000-8000-000000000001';

export interface AccessTestKit {
  readonly store: InMemoryAccessStore;
  readonly unitOfWork: InMemoryAccessUnitOfWork;
  readonly ids: SequentialIdGenerator;
  readonly clock: FixedClock;
  readonly eventBus: RecordingEventBus;
  /** Adds an organization role to the store. */
  addRole(permissions: readonly Permission[], name?: string, id?: string): string;
}

/**
 * Creates one organization with an owner, an admin, a member and a viewer; it has no second owner.
 */
export function createAccessTestKit(): AccessTestKit {
  const store = new InMemoryAccessStore();
  store.addOrganization(TEST_ORGANIZATION_ID);
  store.addMember(TEST_ORGANIZATION_ID, OWNER_ID, 'owner');
  store.addMember(TEST_ORGANIZATION_ID, ADMIN_ID, 'admin');
  store.addMember(TEST_ORGANIZATION_ID, MEMBER_ID, 'member');
  store.addMember(TEST_ORGANIZATION_ID, VIEWER_ID, 'viewer');
  store.addUser(OUTSIDER_ID, 'outsider@example.com');
  return {
    store,
    unitOfWork: new InMemoryAccessUnitOfWork(store),
    ids: new SequentialIdGenerator(),
    clock: new FixedClock(),
    eventBus: new RecordingEventBus(),
    addRole: (permissions, name = 'Аналитик', id = TEST_ROLE_ID) => {
      store.addRole(TEST_ORGANIZATION_ID, {
        id,
        name,
        nameNormalized: name.toLowerCase(),
        permissions,
        createdAt: new Date('2026-11-01T09:00:00.000Z'),
      });
      return id;
    },
  };
}
