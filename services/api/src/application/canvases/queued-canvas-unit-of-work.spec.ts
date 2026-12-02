import { describe, expect, it } from 'vitest';
import { createCanvasTestKit } from '../testing/canvas-test-kit.fake.js';
import { QueuedCanvasUnitOfWork } from './queued-canvas-unit-of-work.js';

const CANVAS_ID = 'c0c0c0c0-c0c0-4c0c-8c0c-c0c0c0c0c0c0';
const OTHER_CANVAS_ID = 'c1c1c1c1-c1c1-4c1c-8c1c-c1c1c1c1c1c1';

interface Gate {
  readonly opened: Promise<void>;
  readonly open: () => void;
}

function createGate(): Gate {
  let open: () => void = () => undefined;
  const opened = new Promise<void>((resolve) => {
    open = resolve;
  });
  return { opened, open };
}

function settle(): Promise<void> {
  return new Promise((resolve) => setImmediate(resolve));
}

function setup() {
  const kit = createCanvasTestKit();
  const queued = new QueuedCanvasUnitOfWork(kit.unitOfWork);
  const log: string[] = [];
  const gated = (name: string, gate: Gate) => async () => {
    log.push(`start ${name}`);
    await gate.opened;
    log.push(`end ${name}`);
    return name;
  };
  return { queued, log, gated };
}

describe('QueuedCanvasUnitOfWork', () => {
  it('starts a run of a canvas only after the earlier run of the same canvas has ended, in call order', async () => {
    const { queued, log, gated } = setup();
    const firstGate = createGate();
    const secondGate = createGate();
    const thirdGate = createGate();

    const first = queued.run(gated('first', firstGate), CANVAS_ID);
    const second = queued.run(gated('second', secondGate), CANVAS_ID);
    const third = queued.run(gated('third', thirdGate), CANVAS_ID);
    await settle();
    expect(log).toEqual(['start first']);

    firstGate.open();
    await settle();
    expect(log).toEqual(['start first', 'end first', 'start second']);

    secondGate.open();
    thirdGate.open();
    expect(await Promise.all([first, second, third])).toEqual(['first', 'second', 'third']);
    expect(log).toEqual([
      'start first',
      'end first',
      'start second',
      'end second',
      'start third',
      'end third',
    ]);
  });

  it('runs different canvases at the same time', async () => {
    const { queued, log, gated } = setup();
    const gate = createGate();

    const runs = [
      queued.run(gated('a', gate), CANVAS_ID),
      queued.run(gated('b', gate), OTHER_CANVAS_ID),
    ];
    await settle();
    expect(log).toEqual(['start a', 'start b']);

    gate.open();
    expect(await Promise.all(runs)).toEqual(['a', 'b']);
  });

  it('does not queue a run that names no canvas', async () => {
    const { queued, log, gated } = setup();
    const gate = createGate();

    const runs = [queued.run(gated('a', gate)), queued.run(gated('b', gate))];
    await settle();
    expect(log).toEqual(['start a', 'start b']);

    gate.open();
    await Promise.all(runs);
  });

  it('rethrows the error of a run and lets the next run of the canvas go on', async () => {
    const { queued, log, gated } = setup();
    const gate = createGate();
    const failure = new Error('boom');

    const failing = queued.run(() => Promise.reject(failure), CANVAS_ID);
    const following = queued.run(gated('following', gate), CANVAS_ID);
    gate.open();

    await expect(failing).rejects.toBe(failure);
    expect(await following).toBe('following');
    expect(log).toEqual(['start following', 'end following']);
  });

  it('runs a canvas again at once after its queue has drained', async () => {
    const { queued, log, gated } = setup();
    const gate = createGate();
    gate.open();

    await queued.run(gated('first', gate), CANVAS_ID);
    await queued.run(gated('second', gate), CANVAS_ID);

    expect(log).toEqual(['start first', 'end first', 'start second', 'end second']);
  });
});
