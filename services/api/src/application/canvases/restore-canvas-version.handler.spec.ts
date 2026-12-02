import { describe, expect, it } from 'vitest';
import type { CanvasUnitOfWork, CanvasVersionRecord } from '../canvas-unit-of-work.port.js';
import type { CanvasEdge } from '../../domain/canvas/canvas-edge.js';
import type { CanvasNode } from '../../domain/canvas/canvas-node.js';
import { CanvasResetEvent } from '../../domain/canvas/canvas-reset.event.js';
import { NotFoundError } from '../../domain/errors/not-found.error.js';
import {
  CANVAS_TEST_ACTOR_ID,
  createCanvasTestKit,
  seedCanvas,
} from '../testing/canvas-test-kit.fake.js';
import { FIXED_CLOCK_START } from '../testing/fixed-clock.fake.js';
import { SequentialIdGenerator } from '../testing/sequential-id-generator.fake.js';
import { RestoreCanvasVersionCommand } from './restore-canvas-version.command.js';
import { RestoreCanvasVersionHandler } from './restore-canvas-version.handler.js';

const CANVAS_ID = 'c0c0c0c0-c0c0-4c0c-8c0c-c0c0c0c0c0c0';
const OTHER_CANVAS_ID = 'c1c1c1c1-c1c1-4c1c-8c1c-c1c1c1c1c1c1';
const VERSION_ID = 'e1e1e1e1-e1e1-4e1e-8e1e-e1e1e1e1e1e1';
const FOREIGN_VERSION_ID = 'e2e2e2e2-e2e2-4e2e-8e2e-e2e2e2e2e2e2';

function service(id: string, label: string): CanvasNode {
  return {
    id,
    kind: 'service',
    position: { x: 0, y: 0 },
    size: null,
    label,
    description: '',
    technology: '',
    parentId: null,
  };
}

const OLD_NODE = service('a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 'Старый сервис');
const OLD_NODE_2 = service('a3a3a3a3-a3a3-4a3a-8a3a-a3a3a3a3a3a3', 'Старая очередь');
const OLD_EDGE: CanvasEdge = {
  id: 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1',
  source: OLD_NODE.id,
  target: OLD_NODE_2.id,
  label: 'AMQP',
};
const CURRENT_NODE = service('a2a2a2a2-a2a2-4a2a-8a2a-a2a2a2a2a2a2', 'Новый сервис');

function setup() {
  const kit = createCanvasTestKit();
  seedCanvas(kit, { id: CANVAS_ID, revision: 9, nodes: [CURRENT_NODE] });
  seedCanvas(kit, { id: OTHER_CANVAS_ID, revision: 1 });
  const base = {
    label: 'Версия',
    automatic: false,
    createdBy: null,
    createdAt: FIXED_CLOCK_START,
  };
  kit.store.versions.push(
    {
      ...base,
      id: 'e0e0e0e0-e0e0-4e0e-8e0e-e0e0e0e0e0e0',
      canvasId: CANVAS_ID,
      number: 1,
      revision: 2,
      document: { nodes: [], edges: [] },
    },
    {
      ...base,
      id: VERSION_ID,
      canvasId: CANVAS_ID,
      number: 2,
      revision: 4,
      document: { nodes: [OLD_NODE, OLD_NODE_2], edges: [OLD_EDGE] },
    },
    {
      ...base,
      id: FOREIGN_VERSION_ID,
      canvasId: OTHER_CANVAS_ID,
      number: 1,
      revision: 1,
      document: { nodes: [service('a9a9a9a9-a9a9-4a9a-8a9a-a9a9a9a9a9a9', 'Чужой')], edges: [] },
    },
  );
  const handler = new RestoreCanvasVersionHandler(kit.unitOfWork, kit.ids, kit.clock, kit.eventBus);
  return { kit, handler };
}

function restore(versionId: string, canvasId = CANVAS_ID) {
  return new RestoreCanvasVersionCommand(canvasId, versionId, CANVAS_TEST_ACTOR_ID);
}

describe('RestoreCanvasVersionHandler', () => {
  it('queues its run under the canvas id', async () => {
    const { kit } = setup();
    const keys: (string | undefined)[] = [];
    const recording: CanvasUnitOfWork = {
      run: (work, queueKey) => {
        keys.push(queueKey);
        return kit.unitOfWork.run(work, queueKey);
      },
    };

    await new RestoreCanvasVersionHandler(recording, kit.ids, kit.clock, kit.eventBus).execute(
      restore(VERSION_ID),
    );

    expect(keys).toEqual([CANVAS_ID]);
  });

  it('replaces the document with the version and raises the revision by one', async () => {
    const { kit, handler } = setup();

    const view = await handler.execute(restore(VERSION_ID));

    expect(view.canvas).toMatchObject({ id: CANVAS_ID, revision: 10 });
    expect(view.document).toEqual({ nodes: [OLD_NODE, OLD_NODE_2], edges: [OLD_EDGE] });
    expect(kit.store.canvases.get(CANVAS_ID)?.document()).toEqual(view.document);
  });

  it('first saves the state being replaced as "До отката к версии N"', async () => {
    const { kit, handler } = setup();

    await handler.execute(restore(VERSION_ID));

    const snapshot = kit.store.versions.find(
      (version) => version.id === SequentialIdGenerator.idAt(1),
    );
    expect(snapshot).toMatchObject({
      canvasId: CANVAS_ID,
      number: 3,
      label: 'До отката к версии 2',
      revision: 9,
      createdBy: CANVAS_TEST_ACTOR_ID,
      document: { nodes: [CURRENT_NODE], edges: [] },
    });
  });

  it('leaves the restored version itself in place', async () => {
    const { kit, handler } = setup();

    await handler.execute(restore(VERSION_ID));

    expect(
      kit.store.versions.find((version) => version.id === VERSION_ID)?.document.nodes,
    ).toHaveLength(2);
  });

  it('publishes one reset event with the new revision and document after the commit', async () => {
    const { kit, handler } = setup();

    await handler.execute(restore(VERSION_ID));

    expect(kit.unitOfWork.committedRuns).toBe(1);
    expect(kit.eventBus.published).toEqual([
      new CanvasResetEvent(CANVAS_ID, 10, [OLD_NODE, OLD_NODE_2], [OLD_EDGE]),
    ]);
  });

  it('can be undone by restoring the "до отката" snapshot', async () => {
    const { kit, handler } = setup();
    await handler.execute(restore(VERSION_ID));

    const view = await handler.execute(restore(SequentialIdGenerator.idAt(1)));

    expect(view.canvas.revision).toBe(11);
    expect(view.document.nodes).toEqual([CURRENT_NODE]);
    expect(kit.store.versions.at(-1)?.label).toBe('До отката к версии 3');
  });

  it('answers not found for a version of another canvas and changes nothing', async () => {
    const { kit, handler } = setup();
    const before = kit.store.canvases.get(CANVAS_ID);

    await expect(handler.execute(restore(FOREIGN_VERSION_ID))).rejects.toThrow(NotFoundError);

    expect(kit.store.canvases.get(CANVAS_ID)).toBe(before);
    expect(kit.store.versions).toHaveLength(3);
    expect(kit.eventBus.published).toEqual([]);
  });

  it('answers not found for a version or a canvas that does not exist', async () => {
    const { kit, handler } = setup();
    const missing = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';

    await expect(handler.execute(restore(missing))).rejects.toThrow(NotFoundError);
    await expect(handler.execute(restore(VERSION_ID, missing))).rejects.toThrow(NotFoundError);

    expect(kit.store.versions).toHaveLength(3);
    expect(kit.eventBus.published).toEqual([]);
  });

  it('marks the snapshot taken before the restore as automatic', async () => {
    const { kit, handler } = setup();

    await handler.execute(restore(VERSION_ID));

    expect(
      kit.store.versions.find((version) => version.id === SequentialIdGenerator.idAt(1))?.automatic,
    ).toBe(true);
  });

  it('restores although the canvas already keeps 200 saved versions', async () => {
    const { kit, handler } = setup();
    for (let number = 3; number <= 200; number += 1) {
      kit.store.versions.push({
        id: SequentialIdGenerator.idAt(1000 + number),
        canvasId: CANVAS_ID,
        number,
        label: 'Версия',
        revision: 1,
        document: { nodes: [], edges: [] },
        automatic: false,
        createdBy: null,
        createdAt: FIXED_CLOCK_START,
      });
    }

    const view = await handler.execute(restore(VERSION_ID));

    expect(view.canvas.revision).toBe(10);
    expect(view.document.nodes).toEqual([OLD_NODE, OLD_NODE_2]);
    const mine = kit.store.versions.filter((version) => version.canvasId === CANVAS_ID);
    expect(mine).toHaveLength(201);
    expect(mine.filter((version) => !version.automatic)).toHaveLength(200);
  });

  it('keeps at most 20 automatic versions, pushing out the oldest and never a saved one', async () => {
    const { kit, handler } = setup();
    const savedBefore = kit.store.versions.filter((version) => version.canvasId === CANVAS_ID);

    for (let run = 0; run < 25; run += 1) await handler.execute(restore(VERSION_ID));

    const mine = kit.store.versions.filter((version) => version.canvasId === CANVAS_ID);
    const automatic = mine.filter((version) => version.automatic);
    expect(automatic).toHaveLength(20);
    expect(automatic.map((version) => version.number)).toEqual(
      Array.from({ length: 20 }, (_unused, index) => 8 + index),
    );
    expect(mine.filter((version) => !version.automatic)).toEqual(savedBefore);
  });

  it('can restore the version that the snapshot of this very restore pushes out', async () => {
    const { kit, handler } = setup();
    for (let run = 0; run < 20; run += 1) await handler.execute(restore(VERSION_ID));
    const oldestAutomatic = kit.store.versions.find((version) => version.automatic);
    if (oldestAutomatic === undefined) throw new Error('no automatic version was taken');

    const view = await handler.execute(restore(oldestAutomatic.id));

    expect(view.canvas.revision).toBe(30);
    expect(view.document).toEqual(oldestAutomatic.document);
    expect(kit.store.versions.some((version) => version.id === oldestAutomatic.id)).toBe(false);
  });

  it('puts an evicted automatic version back when the restore fails afterwards', async () => {
    const { kit, handler } = setup();
    for (let run = 0; run < 20; run += 1) await handler.execute(restore(VERSION_ID));
    const before = [...kit.store.versions];
    const failing: CanvasUnitOfWork = {
      run: (work, queueKey) =>
        kit.unitOfWork.run(async (repositories) => {
          await work(repositories);
          throw new Error('commit failed');
        }, queueKey),
    };

    await expect(
      new RestoreCanvasVersionHandler(failing, kit.ids, kit.clock, kit.eventBus).execute(
        restore(VERSION_ID),
      ),
    ).rejects.toThrow('commit failed');

    const byNumber = (versions: readonly CanvasVersionRecord[]) =>
      [...versions].sort(
        (left, right) => left.canvasId.localeCompare(right.canvasId) || left.number - right.number,
      );
    expect(byNumber(kit.store.versions)).toEqual(byNumber(before));
  });
});
