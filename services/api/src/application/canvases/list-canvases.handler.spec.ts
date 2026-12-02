import { CANVAS_PAGE_DEFAULT_LIMIT, CANVAS_PAGE_MAX_LIMIT } from '@omniboard/contracts';
import { describe, expect, it, vi } from 'vitest';
import { NotFoundError } from '../../domain/errors/not-found.error.js';
import {
  CANVAS_TEST_PROJECT_ID,
  createCanvasTestKit,
  seedCanvas,
} from '../testing/canvas-test-kit.fake.js';
import { SequentialIdGenerator } from '../testing/sequential-id-generator.fake.js';
import { ListCanvasesHandler } from './list-canvases.handler.js';
import { ListCanvasesQuery } from './list-canvases.query.js';

function setup(count = 3) {
  const kit = createCanvasTestKit();
  for (let index = 1; index <= count; index += 1) {
    seedCanvas(kit, { id: SequentialIdGenerator.idAt(index), name: `Схема ${String(index)}` });
  }
  return { kit, handler: new ListCanvasesHandler(kit.readModel) };
}

describe('ListCanvasesHandler', () => {
  it('returns the canvases of the project without their documents', async () => {
    const { handler } = setup();

    const page = await handler.execute(new ListCanvasesQuery(CANVAS_TEST_PROJECT_ID));

    expect(page.items.map((canvas) => canvas.name)).toEqual(['Схема 1', 'Схема 2', 'Схема 3']);
    expect(page.items[0]).not.toHaveProperty('document');
    expect(page.nextCursor).toBeNull();
  });

  it('pages with a cursor', async () => {
    const { handler } = setup();

    const first = await handler.execute(
      new ListCanvasesQuery(CANVAS_TEST_PROJECT_ID, undefined, 2),
    );
    const second = await handler.execute(
      new ListCanvasesQuery(CANVAS_TEST_PROJECT_ID, first.nextCursor ?? undefined, 2),
    );

    expect(first.items).toHaveLength(2);
    expect(first.nextCursor).not.toBeNull();
    expect(second.items.map((canvas) => canvas.name)).toEqual(['Схема 3']);
    expect(second.nextCursor).toBeNull();
  });

  it.each([
    [undefined, CANVAS_PAGE_DEFAULT_LIMIT],
    [0, CANVAS_PAGE_DEFAULT_LIMIT],
    [-5, CANVAS_PAGE_DEFAULT_LIMIT],
    [2.5, CANVAS_PAGE_DEFAULT_LIMIT],
    [7, 7],
    [10_000, CANVAS_PAGE_MAX_LIMIT],
  ])('asks the read model for a bounded page when the limit is %s', async (limit, expected) => {
    const { kit, handler } = setup();
    const listCanvases = vi.spyOn(kit.readModel, 'listCanvases');

    await handler.execute(new ListCanvasesQuery(CANVAS_TEST_PROJECT_ID, undefined, limit));

    expect(listCanvases).toHaveBeenCalledWith(CANVAS_TEST_PROJECT_ID, undefined, expected);
  });

  it('answers not found for a project that does not exist', async () => {
    const { handler } = setup();

    await expect(
      handler.execute(new ListCanvasesQuery('dddddddd-dddd-4ddd-8ddd-dddddddddddd')),
    ).rejects.toThrow(NotFoundError);
  });
});
