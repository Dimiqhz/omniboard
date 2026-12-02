import { Canvas } from '../../domain/canvas/canvas.js';
import type { CanvasEdge } from '../../domain/canvas/canvas-edge.js';
import type { CanvasNode } from '../../domain/canvas/canvas-node.js';
import { FixedClock } from './fixed-clock.fake.js';
import { InMemoryCanvasReadModel } from './in-memory-canvas-read-model.fake.js';
import { InMemoryCanvasStore } from './in-memory-canvas-store.fake.js';
import { InMemoryCanvasUnitOfWork } from './in-memory-canvas-unit-of-work.fake.js';
import { RecordingEventBus } from './recording-event-bus.fake.js';
import { SequentialIdGenerator } from './sequential-id-generator.fake.js';

export const CANVAS_TEST_PROJECT_ID = '11111111-1111-4111-8111-111111111111';
export const CANVAS_TEST_ACTOR_ID = '9b2e4c70-1a35-4d86-b7f3-0c8e6a21d594';

const SEED_TIME = new Date('2026-11-01T08:00:00.000Z');

/**
 * A consistent set of fakes for handler tests, with the project `CANVAS_TEST_PROJECT_ID` present.
 */
export interface CanvasTestKit {
  readonly store: InMemoryCanvasStore;
  readonly unitOfWork: InMemoryCanvasUnitOfWork;
  readonly readModel: InMemoryCanvasReadModel;
  readonly ids: SequentialIdGenerator;
  readonly clock: FixedClock;
  readonly eventBus: RecordingEventBus;
}

export function createCanvasTestKit(): CanvasTestKit {
  const store = new InMemoryCanvasStore();
  store.projectIds.add(CANVAS_TEST_PROJECT_ID);
  return {
    store,
    unitOfWork: new InMemoryCanvasUnitOfWork(store),
    readModel: new InMemoryCanvasReadModel(store),
    ids: new SequentialIdGenerator(),
    clock: new FixedClock(),
    eventBus: new RecordingEventBus(),
  };
}

/** Puts a canvas directly into the store, bypassing handlers and events. */
export function seedCanvas(
  kit: CanvasTestKit,
  input: {
    id: string;
    name?: string;
    revision?: number;
    nodes?: readonly CanvasNode[];
    edges?: readonly CanvasEdge[];
  },
): Canvas {
  const canvas = new Canvas({
    id: input.id,
    projectId: CANVAS_TEST_PROJECT_ID,
    name: input.name ?? 'Схема платежей',
    revision: input.revision ?? 0,
    nodes: input.nodes ?? [],
    edges: input.edges ?? [],
    createdAt: SEED_TIME,
    updatedAt: SEED_TIME,
  });
  kit.store.canvases.set(input.id, canvas);
  return canvas;
}
