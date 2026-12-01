import { AuthorizeAction } from '../authorization/authorize-action.js';
import { InMemoryChatDirectory } from './in-memory-chat-directory.fake.js';
import { InMemoryChatStore } from './in-memory-chat-store.fake.js';
import { FixedClock } from './fixed-clock.fake.js';
import { InMemoryRateLimiter } from './in-memory-rate-limiter.fake.js';
import { InMemoryResourceScopeResolver } from './in-memory-resource-scope-resolver.fake.js';
import { RecordingEventBus } from './recording-event-bus.fake.js';
import { SequentialIdGenerator } from './sequential-id-generator.fake.js';

export const CHAT_ORGANIZATION_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
export const CHAT_PROJECT_ID = '22222222-2222-4222-8222-222222222222';
export const CHAT_CHANNEL_ID = '33333333-3333-4333-8333-333333333333';
export const ANNA_ID = '9b2e4c70-1a35-4d86-b7f3-0c8e6a21d594';
export const BORIS_ID = 'c4d81f06-5e72-4a39-9b10-7f3a2e6d8c45';
export const VERA_ID = '1f0e7d3a-6b52-4c98-8e14-a5d29b7c3f60';

/**
 * Creates an organization with a project channel and three people: Anna (owner), Boris (member),
 * Vera (viewer).
 */
export function createChatTestKit() {
  const store = new InMemoryChatStore();
  const directory = new InMemoryChatDirectory();
  const resolver = new InMemoryResourceScopeResolver();
  const rateLimiter = new InMemoryRateLimiter();
  const eventBus = new RecordingEventBus();
  const ids = new SequentialIdGenerator();
  const clock = new FixedClock();
  const authorize = new AuthorizeAction(resolver);

  directory.organizationByProject.set(CHAT_PROJECT_ID, CHAT_ORGANIZATION_ID);
  directory.addMember(CHAT_ORGANIZATION_ID, ANNA_ID, 'owner');
  directory.addMember(CHAT_ORGANIZATION_ID, BORIS_ID, 'member');
  directory.addMember(CHAT_ORGANIZATION_ID, VERA_ID, 'viewer');
  resolver.addMembership(CHAT_ORGANIZATION_ID, ANNA_ID, 'owner');
  resolver.addMembership(CHAT_ORGANIZATION_ID, BORIS_ID, 'member');
  resolver.addMembership(CHAT_ORGANIZATION_ID, VERA_ID, 'viewer');
  resolver.addResource({ kind: 'channel', id: CHAT_CHANNEL_ID }, CHAT_ORGANIZATION_ID);
  store.channels.set(CHAT_CHANNEL_ID, {
    id: CHAT_CHANNEL_ID,
    organizationId: CHAT_ORGANIZATION_ID,
    projectId: CHAT_PROJECT_ID,
    kind: 'project',
    name: 'общий',
    lastSeq: 0,
  });

  return {
    store,
    directory,
    resolver,
    rateLimiter,
    eventBus,
    ids,
    clock,
    authorize,
  };
}

export type ChatTestKit = ReturnType<typeof createChatTestKit>;
