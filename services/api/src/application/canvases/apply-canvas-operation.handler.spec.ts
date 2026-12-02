import { describe, expect, it } from 'vitest';
import type { CanvasUnitOfWork } from '../canvas-unit-of-work.port.js';
import { CanvasChangedEvent } from '../../domain/canvas/canvas-changed.event.js';
import type { CanvasNode } from '../../domain/canvas/canvas-node.js';
import { InvalidCanvasOperationError } from '../../domain/errors/invalid-canvas-operation.error.js';
import { NotFoundError } from '../../domain/errors/not-found.error.js';
import { FIXED_CLOCK_START } from '../testing/fixed-clock.fake.js';
import {
  CANVAS_TEST_ACTOR_ID,
  createCanvasTestKit,
  seedCanvas,
} from '../testing/canvas-test-kit.fake.js';
import { ApplyCanvasOperationCommand } from './apply-canvas-operation.command.js';
import { ApplyCanvasOperationHandler } from './apply-canvas-operation.handler.js';

const CANVAS_ID = 'c0c0c0c0-c0c0-4c0c-8c0c-c0c0c0c0c0c0';
const OTHER_CANVAS_ID = 'c1c1c1c1-c1c1-4c1c-8c1c-c1c1c1c1c1c1';
const NODE_ID = 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1';
const OP_1 = 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1';
const OP_2 = 'b2b2b2b2-b2b2-4b2b-8b2b-b2b2b2b2b2b2';
const NEW_NODE_ID = 'a2a2a2a2-a2a2-4a2a-8a2a-a2a2a2a2a2a2';

const SERVICE: CanvasNode = {
  id: NODE_ID,
  kind: 'service',
  position: { x: 0, y: 0 },
  size: null,
  label: 'Платёжный шлюз',
  description: '',
  technology: 'Go',
  parentId: null,
};

function setup() {
  const kit = createCanvasTestKit();
  seedCanvas(kit, { id: CANVAS_ID, nodes: [SERVICE] });
  seedCanvas(kit, { id: OTHER_CANVAS_ID });
  const handler = new ApplyCanvasOperationHandler(kit.unitOfWork, kit.clock, kit.eventBus);
  return { kit, handler };
}

function relabel(opId: string, label: string, canvasId = CANVAS_ID) {
  return new ApplyCanvasOperationCommand(
    canvasId,
    { type: 'node.update', opId, nodeId: NODE_ID, patch: { label } },
    CANVAS_TEST_ACTOR_ID,
  );
}

function changesetsPublished(events: readonly object[]) {
  return events.flatMap((event) => (event instanceof CanvasChangedEvent ? [event.changeset] : []));
}

function settle(): Promise<void> {
  return new Promise((resolve) => setImmediate(resolve));
}

describe('ApplyCanvasOperationHandler', () => {
  it('queues its run under the canvas id', async () => {
    const { kit } = setup();
    const keys: (string | undefined)[] = [];
    const recording: CanvasUnitOfWork = {
      run: (work, queueKey) => {
        keys.push(queueKey);
        return kit.unitOfWork.run(work, queueKey);
      },
    };

    await new ApplyCanvasOperationHandler(recording, kit.clock, kit.eventBus).execute(
      relabel(OP_1, 'Шлюз оплаты'),
    );

    expect(keys).toEqual([CANVAS_ID]);
  });

  it('stores the operation and returns the changeset numbered by the new revision', async () => {
    const { kit, handler } = setup();

    const changeset = await handler.execute(relabel(OP_1, 'Шлюз оплаты'));

    expect(changeset).toMatchObject({
      canvasId: CANVAS_ID,
      revision: 1,
      opId: OP_1,
      actorId: CANVAS_TEST_ACTOR_ID,
      upsertedNodes: [{ id: NODE_ID, label: 'Шлюз оплаты' }],
      removedNodeIds: [],
    });
    const stored = kit.store.canvases.get(CANVAS_ID);
    expect(stored?.revision).toBe(1);
    expect(stored?.nodes[0]?.label).toBe('Шлюз оплаты');
  });

  it('stamps the update time from the clock', async () => {
    const { kit, handler } = setup();
    kit.clock.advanceMs(60_000);

    await handler.execute(relabel(OP_1, 'Шлюз оплаты'));

    expect(kit.store.canvases.get(CANVAS_ID)?.updatedAt).toEqual(
      new Date(FIXED_CLOCK_START.getTime() + 60_000),
    );
  });

  it('publishes the changed event once, after the commit', async () => {
    const { kit, handler } = setup();

    const changeset = await handler.execute(relabel(OP_1, 'Шлюз оплаты'));

    expect(kit.unitOfWork.committedRuns).toBe(1);
    expect(kit.eventBus.published).toHaveLength(1);
    expect(changesetsPublished(kit.eventBus.published)).toEqual([changeset]);
  });

  it('numbers consecutive operations 1, 2, 3 and keeps both edits to different fields', async () => {
    const { kit, handler } = setup();

    const first = await handler.execute(relabel(OP_1, 'Шлюз оплаты'));
    const second = await handler.execute(
      new ApplyCanvasOperationCommand(
        CANVAS_ID,
        { type: 'node.update', opId: OP_2, nodeId: NODE_ID, patch: { technology: 'Rust' } },
        CANVAS_TEST_ACTOR_ID,
      ),
    );

    expect([first.revision, second.revision]).toEqual([1, 2]);
    expect(kit.store.canvases.get(CANVAS_ID)?.nodes[0]).toMatchObject({
      label: 'Шлюз оплаты',
      technology: 'Rust',
    });
  });

  it('answers not found for a canvas that does not exist and publishes nothing', async () => {
    const { kit, handler } = setup();

    await expect(
      handler.execute(relabel(OP_1, 'x', 'dddddddd-dddd-4ddd-8ddd-dddddddddddd')),
    ).rejects.toThrow(NotFoundError);

    expect(kit.eventBus.published).toEqual([]);
  });

  it('leaves the canvas as it was and publishes nothing when the operation is rejected', async () => {
    const { kit, handler } = setup();
    const before = kit.store.canvases.get(CANVAS_ID);

    await expect(
      handler.execute(
        new ApplyCanvasOperationCommand(
          CANVAS_ID,
          {
            type: 'node.create',
            opId: OP_1,
            node: { ...SERVICE, id: NEW_NODE_ID, parentId: NODE_ID },
          },
          CANVAS_TEST_ACTOR_ID,
        ),
      ),
    ).rejects.toThrow(InvalidCanvasOperationError);

    expect(kit.store.canvases.get(CANVAS_ID)).toBe(before);
    expect(before?.revision).toBe(0);
    expect(kit.eventBus.published).toEqual([]);
    expect(kit.unitOfWork.committedRuns).toBe(0);
  });

  it('does not touch another canvas', async () => {
    const { kit, handler } = setup();

    await handler.execute(relabel(OP_1, 'Шлюз оплаты'));

    expect(kit.store.canvases.get(OTHER_CANVAS_ID)?.revision).toBe(0);
  });

  describe('two operations at the same time', () => {
    it('queues the second behind the first under the canvas lock and numbers them in that order', async () => {
      const { kit, handler } = setup();
      let releaseFirst: () => void = () => undefined;
      const firstHeld = new Promise<void>((resolve) => {
        releaseFirst = resolve;
      });
      let granted = 0;
      kit.store.onLocked = async () => {
        granted += 1;
        if (granted === 1) await firstHeld;
      };

      const first = handler.execute(relabel(OP_1, 'Первая правка'));
      const second = handler.execute(relabel(OP_2, 'Вторая правка'));
      await settle();

      expect(granted).toBe(1);
      expect(kit.store.lockedCanvasIds).toEqual([CANVAS_ID]);

      releaseFirst();
      const [firstChangeset, secondChangeset] = await Promise.all([first, second]);

      expect(firstChangeset.revision).toBe(1);
      expect(secondChangeset.revision).toBe(2);
      expect(kit.store.lockedCanvasIds).toEqual([CANVAS_ID, CANVAS_ID]);
      expect(kit.store.canvases.get(CANVAS_ID)?.nodes[0]?.label).toBe('Вторая правка');
      expect(changesetsPublished(kit.eventBus.published).map((item) => item.revision)).toEqual([
        1, 2,
      ]);
    });

    it('lets the second proceed after the first is rejected', async () => {
      const { kit, handler } = setup();
      let releaseFirst: () => void = () => undefined;
      const firstHeld = new Promise<void>((resolve) => {
        releaseFirst = resolve;
      });
      let granted = 0;
      kit.store.onLocked = async () => {
        granted += 1;
        if (granted === 1) await firstHeld;
      };

      const rejected = handler.execute(
        new ApplyCanvasOperationCommand(
          CANVAS_ID,
          { type: 'node.delete', opId: OP_1, nodeId: NEW_NODE_ID },
          CANVAS_TEST_ACTOR_ID,
        ),
      );
      const accepted = handler.execute(relabel(OP_2, 'После отказа'));
      const rejection = expect(rejected).rejects.toThrow(NotFoundError);
      await settle();
      releaseFirst();

      await rejection;
      expect((await accepted).revision).toBe(1);
    });

    it('does not make operations on different canvases wait for each other', async () => {
      const { kit, handler } = setup();
      let release: () => void = () => undefined;
      const held = new Promise<void>((resolve) => {
        release = resolve;
      });
      let granted = 0;
      kit.store.onLocked = async () => {
        granted += 1;
        await held;
      };

      const first = handler.execute(relabel(OP_1, 'Первая', CANVAS_ID));
      const second = handler.execute(relabel(OP_2, 'Другая', OTHER_CANVAS_ID));
      await settle();

      expect(granted).toBe(2);
      release();
      await Promise.allSettled([first, second]);
    });
  });
});
