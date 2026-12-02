import { describe, expect, it } from 'vitest';
import { NotFoundError } from '../../domain/errors/not-found.error.js';
import { createCanvasTestKit, seedCanvas } from '../testing/canvas-test-kit.fake.js';
import { FIXED_CLOCK_START } from '../testing/fixed-clock.fake.js';
import { SequentialIdGenerator } from '../testing/sequential-id-generator.fake.js';
import { ListCanvasVersionsHandler } from './list-canvas-versions.handler.js';
import { ListCanvasVersionsQuery } from './list-canvas-versions.query.js';

const CANVAS_ID = 'c0c0c0c0-c0c0-4c0c-8c0c-c0c0c0c0c0c0';
const OTHER_CANVAS_ID = 'c1c1c1c1-c1c1-4c1c-8c1c-c1c1c1c1c1c1';

function setup() {
  const kit = createCanvasTestKit();
  seedCanvas(kit, { id: CANVAS_ID });
  seedCanvas(kit, { id: OTHER_CANVAS_ID });
  const record = (canvasId: string, number: number) => ({
    id: SequentialIdGenerator.idAt(number + (canvasId === CANVAS_ID ? 0 : 100)),
    canvasId,
    number,
    label: `Версия ${String(number)}`,
    revision: number,
    document: { nodes: [], edges: [] },
    automatic: false,
    createdBy: null,
    createdAt: FIXED_CLOCK_START,
  });
  kit.store.versions.push(
    record(CANVAS_ID, 1),
    record(CANVAS_ID, 2),
    record(CANVAS_ID, 3),
    record(OTHER_CANVAS_ID, 1),
  );
  return { kit, handler: new ListCanvasVersionsHandler(kit.readModel) };
}

describe('ListCanvasVersionsHandler', () => {
  it('lists the versions of this canvas only, newest first, without documents', async () => {
    const { handler } = setup();

    const page = await handler.execute(new ListCanvasVersionsQuery(CANVAS_ID));

    expect(page.items.map((version) => version.number)).toEqual([3, 2, 1]);
    expect(page.items.every((version) => version.canvasId === CANVAS_ID)).toBe(true);
    expect(page.items[0]).not.toHaveProperty('document');
    expect(page.nextCursor).toBeNull();
  });

  it('pages with a cursor', async () => {
    const { handler } = setup();

    const first = await handler.execute(new ListCanvasVersionsQuery(CANVAS_ID, undefined, 2));
    const second = await handler.execute(
      new ListCanvasVersionsQuery(CANVAS_ID, first.nextCursor ?? undefined, 2),
    );

    expect(first.items.map((version) => version.number)).toEqual([3, 2]);
    expect(second.items.map((version) => version.number)).toEqual([1]);
    expect(second.nextCursor).toBeNull();
  });

  it('answers not found for a canvas that does not exist', async () => {
    const { handler } = setup();

    await expect(
      handler.execute(new ListCanvasVersionsQuery('dddddddd-dddd-4ddd-8ddd-dddddddddddd')),
    ).rejects.toThrow(NotFoundError);
  });
});
