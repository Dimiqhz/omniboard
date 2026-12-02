import { describe, expect, it } from 'vitest';
import type { CanvasUnitOfWork } from '../canvas-unit-of-work.port.js';
import type { CanvasNode } from '../../domain/canvas/canvas-node.js';
import { InvalidNameError } from '../../domain/errors/invalid-name.error.js';
import { LimitExceededError } from '../../domain/errors/limit-exceeded.error.js';
import { NotFoundError } from '../../domain/errors/not-found.error.js';
import {
  CANVAS_TEST_ACTOR_ID,
  createCanvasTestKit,
  seedCanvas,
} from '../testing/canvas-test-kit.fake.js';
import { FIXED_CLOCK_START } from '../testing/fixed-clock.fake.js';
import { SequentialIdGenerator } from '../testing/sequential-id-generator.fake.js';
import { SaveCanvasVersionCommand } from './save-canvas-version.command.js';
import { SaveCanvasVersionHandler } from './save-canvas-version.handler.js';

const CANVAS_ID = 'c0c0c0c0-c0c0-4c0c-8c0c-c0c0c0c0c0c0';
const OTHER_CANVAS_ID = 'c1c1c1c1-c1c1-4c1c-8c1c-c1c1c1c1c1c1';
const NODE: CanvasNode = {
  id: 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1',
  kind: 'database',
  position: { x: 5, y: 6 },
  size: null,
  label: 'Основная БД',
  description: '',
  technology: 'PostgreSQL',
  parentId: null,
};

function setup() {
  const kit = createCanvasTestKit();
  seedCanvas(kit, { id: CANVAS_ID, revision: 7, nodes: [NODE] });
  seedCanvas(kit, { id: OTHER_CANVAS_ID });
  return { kit, handler: new SaveCanvasVersionHandler(kit.unitOfWork, kit.ids, kit.clock) };
}

function save(label: string, canvasId = CANVAS_ID) {
  return new SaveCanvasVersionCommand(canvasId, { label }, CANVAS_TEST_ACTOR_ID);
}

describe('SaveCanvasVersionHandler', () => {
  it('queues its run under the canvas id', async () => {
    const { kit } = setup();
    const keys: (string | undefined)[] = [];
    const recording: CanvasUnitOfWork = {
      run: (work, queueKey) => {
        keys.push(queueKey);
        return kit.unitOfWork.run(work, queueKey);
      },
    };

    await new SaveCanvasVersionHandler(recording, kit.ids, kit.clock).execute(
      save('Перед релизом'),
    );

    expect(keys).toEqual([CANVAS_ID]);
  });

  it('snapshots the current document and revision as version 1', async () => {
    const { kit, handler } = setup();

    const dto = await handler.execute(save('  Перед релизом  '));

    expect(dto).toEqual({
      id: SequentialIdGenerator.idAt(1),
      canvasId: CANVAS_ID,
      number: 1,
      label: 'Перед релизом',
      revision: 7,
      createdBy: CANVAS_TEST_ACTOR_ID,
      createdAt: FIXED_CLOCK_START.toISOString(),
    });
    expect(kit.store.versions).toHaveLength(1);
    expect(kit.store.versions[0]?.document).toEqual({ nodes: [NODE], edges: [] });
  });

  it('keeps the document out of the answer', async () => {
    const { handler } = setup();

    const dto = await handler.execute(save('Снимок'));

    expect(dto).not.toHaveProperty('document');
  });

  it('numbers versions per canvas and never reuses a number', async () => {
    const { handler } = setup();

    const first = await handler.execute(save('Первая'));
    const second = await handler.execute(save('Вторая'));
    const other = await handler.execute(save('Чужая нумерация', OTHER_CANVAS_ID));

    expect([first.number, second.number, other.number]).toEqual([1, 2, 1]);
  });

  it('freezes the document: later changes do not reach the stored snapshot', async () => {
    const { kit, handler } = setup();
    await handler.execute(save('Снимок'));

    const canvas = kit.store.canvases.get(CANVAS_ID);
    if (canvas === undefined) throw new Error('seeded canvas is missing');
    const next = canvas.apply(
      { type: 'node.delete', opId: 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', nodeId: NODE.id },
      CANVAS_TEST_ACTOR_ID,
      FIXED_CLOCK_START,
    );
    kit.store.canvases.set(CANVAS_ID, next.canvas);

    expect(kit.store.versions[0]?.document.nodes).toEqual([NODE]);
  });

  it('does not change the canvas', async () => {
    const { kit, handler } = setup();
    const before = kit.store.canvases.get(CANVAS_ID);

    await handler.execute(save('Снимок'));

    expect(kit.store.canvases.get(CANVAS_ID)).toBe(before);
    expect(kit.eventBus.published).toEqual([]);
  });

  it('answers not found for a canvas that does not exist', async () => {
    const { kit, handler } = setup();

    await expect(
      handler.execute(save('Снимок', 'dddddddd-dddd-4ddd-8ddd-dddddddddddd')),
    ).rejects.toThrow(NotFoundError);

    expect(kit.store.versions).toEqual([]);
  });

  it('rejects a label that is empty after trimming', async () => {
    const { kit, handler } = setup();

    await expect(handler.execute(save('   '))).rejects.toThrow(InvalidNameError);

    expect(kit.store.versions).toEqual([]);
  });

  it('refuses the version after the 200th and stores nothing', async () => {
    const { kit, handler } = setup();
    for (let index = 0; index < 200; index += 1)
      await handler.execute(save(`Версия ${String(index)}`));

    await expect(handler.execute(save('Лишняя'))).rejects.toThrow(LimitExceededError);

    expect(kit.store.versions).toHaveLength(200);
  });
});
