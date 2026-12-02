import { uuid } from '../test/board-fixtures';
import { canvasPath, parseCanvasRoute } from './canvas-location';
import { peerColorIndex } from './peer-color';

describe('parseCanvasRoute', () => {
  it('разбирает /canvases/:id с UUID, с косой чертой на конце и без', () => {
    expect(parseCanvasRoute(`/canvases/${uuid(5)}`)).toEqual({ canvasId: uuid(5) });
    expect(parseCanvasRoute(`/canvases/${uuid(5)}/`)).toEqual({ canvasId: uuid(5) });
  });

  it.each(['/canvases', '/canvases/1', `/canvases/${uuid(5)}/x`, `/boards/${uuid(5)}`, '/canvas'])(
    'не принимает %s',
    (pathname) => {
      expect(parseCanvasRoute(pathname)).toBeNull();
    },
  );

  it('строит адрес схемы, который разбирается обратно', () => {
    expect(parseCanvasRoute(canvasPath(uuid(9)))).toEqual({ canvasId: uuid(9) });
  });
});

describe('peerColorIndex', () => {
  it('даёт одному пользователю один цвет из четырёх токенов', () => {
    const indexes = Array.from({ length: 50 }, (_, n) => peerColorIndex(uuid(n)));

    expect(peerColorIndex(uuid(31))).toBe(peerColorIndex(uuid(31)));
    expect(indexes.every((index) => Number.isInteger(index) && index >= 0 && index < 4)).toBe(true);
    expect(new Set(indexes).size).toBeGreaterThan(1);
  });
});
