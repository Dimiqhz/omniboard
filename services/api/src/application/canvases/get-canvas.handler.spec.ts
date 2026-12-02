import { describe, expect, it } from 'vitest';
import { NotFoundError } from '../../domain/errors/not-found.error.js';
import { createCanvasTestKit, seedCanvas } from '../testing/canvas-test-kit.fake.js';
import { GetCanvasHandler } from './get-canvas.handler.js';
import { GetCanvasQuery } from './get-canvas.query.js';

const CANVAS_ID = 'c0c0c0c0-c0c0-4c0c-8c0c-c0c0c0c0c0c0';

describe('GetCanvasHandler', () => {
  it('returns the canvas with its document and revision', async () => {
    const kit = createCanvasTestKit();
    seedCanvas(kit, { id: CANVAS_ID, revision: 3, name: 'Схема платежей' });

    const view = await new GetCanvasHandler(kit.readModel).execute(new GetCanvasQuery(CANVAS_ID));

    expect(view.canvas).toMatchObject({ id: CANVAS_ID, name: 'Схема платежей', revision: 3 });
    expect(view.document).toEqual({ nodes: [], edges: [] });
  });

  it('answers not found for a canvas that does not exist', async () => {
    const kit = createCanvasTestKit();

    await expect(
      new GetCanvasHandler(kit.readModel).execute(new GetCanvasQuery(CANVAS_ID)),
    ).rejects.toThrow(NotFoundError);
  });
});
