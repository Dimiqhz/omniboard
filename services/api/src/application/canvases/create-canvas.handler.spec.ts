import { describe, expect, it } from 'vitest';
import { LimitExceededError } from '../../domain/errors/limit-exceeded.error.js';
import { MAX_PROJECT_CANVASES } from '../../domain/canvas/canvas-limits.js';
import { InvalidNameError } from '../../domain/errors/invalid-name.error.js';
import { NotFoundError } from '../../domain/errors/not-found.error.js';
import { FIXED_CLOCK_START } from '../testing/fixed-clock.fake.js';
import { CANVAS_TEST_PROJECT_ID, createCanvasTestKit } from '../testing/canvas-test-kit.fake.js';
import { SequentialIdGenerator } from '../testing/sequential-id-generator.fake.js';
import { CreateCanvasCommand } from './create-canvas.command.js';
import { CreateCanvasHandler } from './create-canvas.handler.js';

function setup() {
  const kit = createCanvasTestKit();
  return { kit, handler: new CreateCanvasHandler(kit.unitOfWork, kit.ids, kit.clock) };
}

describe('CreateCanvasHandler', () => {
  it('creates an empty canvas at revision 0 in the project', async () => {
    const { kit, handler } = setup();

    const dto = await handler.execute(
      new CreateCanvasCommand(CANVAS_TEST_PROJECT_ID, { name: '  Схема платежей  ' }),
    );

    expect(dto).toEqual({
      id: SequentialIdGenerator.idAt(1),
      projectId: CANVAS_TEST_PROJECT_ID,
      name: 'Схема платежей',
      revision: 0,
      createdAt: FIXED_CLOCK_START.toISOString(),
      updatedAt: FIXED_CLOCK_START.toISOString(),
    });
    expect(kit.store.canvases.get(dto.id)?.document()).toEqual({ nodes: [], edges: [] });
  });

  it('answers not found for a project that does not exist and stores nothing', async () => {
    const { kit, handler } = setup();

    await expect(
      handler.execute(
        new CreateCanvasCommand('dddddddd-dddd-4ddd-8ddd-dddddddddddd', { name: 'Схема' }),
      ),
    ).rejects.toThrow(NotFoundError);

    expect(kit.store.canvases.size).toBe(0);
  });

  it('rejects a name that is empty after trimming', async () => {
    const { kit, handler } = setup();

    await expect(
      handler.execute(new CreateCanvasCommand(CANVAS_TEST_PROJECT_ID, { name: '   ' })),
    ).rejects.toThrow(InvalidNameError);

    expect(kit.store.canvases.size).toBe(0);
  });

  it('refuses another canvas in a project that holds the most it may and stores nothing', async () => {
    const { kit, handler } = setup();
    for (let index = 0; index < MAX_PROJECT_CANVASES; index += 1) {
      await handler.execute(
        new CreateCanvasCommand(CANVAS_TEST_PROJECT_ID, { name: `Схема ${String(index)}` }),
      );
    }

    await expect(
      handler.execute(new CreateCanvasCommand(CANVAS_TEST_PROJECT_ID, { name: 'Лишняя' })),
    ).rejects.toThrow(LimitExceededError);

    expect(kit.store.canvases.size).toBe(MAX_PROJECT_CANVASES);
  });
});
