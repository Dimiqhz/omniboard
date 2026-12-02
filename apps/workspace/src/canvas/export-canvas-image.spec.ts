import type { Rect } from '@xyflow/react';
import {
  EXPORT_EXCLUDE_ATTRIBUTE,
  EXPORT_MARGIN,
  EXPORT_MAX_SIDE,
  EXPORT_MIN_SIDE,
  exportCanvasImage,
  exportFileName,
} from './export-canvas-image';

interface RenderOptions {
  readonly width: number;
  readonly height: number;
  readonly backgroundColor?: string;
  readonly style: { readonly width: string; readonly height: string; readonly transform: string };
  readonly filter: (node: Node) => boolean;
}

const library = vi.hoisted(() => ({
  toPng: vi.fn<(node: HTMLElement, options: unknown) => Promise<string>>(),
  toSvg: vi.fn<(node: HTMLElement, options: unknown) => Promise<string>>(),
}));
vi.mock('html-to-image', () => library);

const BOUNDS: Rect = { x: -120, y: 40, width: 640, height: 360 };
const TRANSFORM = /^translate\((-?[\d.e+-]+)px, (-?[\d.e+-]+)px\) scale\(([\d.e+-]+)\)$/;

let downloads: { download: string; href: string }[] = [];
let viewport: HTMLElement;

beforeEach(() => {
  downloads = [];
  viewport = document.createElement('div');
  library.toPng.mockReset().mockResolvedValue('data:image/png;base64,AAAA');
  library.toSvg.mockReset().mockResolvedValue('data:image/svg+xml;charset=utf-8,svg');
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function click(
    this: HTMLAnchorElement,
  ) {
    downloads.push({ download: this.download, href: this.href });
  });
});
afterEach(() => {
  vi.restoreAllMocks();
});

function lastOptions(render: typeof library.toPng): RenderOptions {
  return render.mock.calls.at(-1)?.[1] as RenderOptions;
}

function parseTransform(options: RenderOptions) {
  const match = TRANSFORM.exec(options.style.transform);
  if (match === null) throw new Error(`unexpected transform ${options.style.transform}`);
  return { x: Number(match[1]), y: Number(match[2]), zoom: Number(match[3]) };
}

describe('exportFileName', () => {
  it('добавляет расширение формата к названию схемы', () => {
    expect(exportFileName('Платёжный контур', 'png')).toBe('Платёжный контур.png');
    expect(exportFileName('Платёжный контур', 'svg')).toBe('Платёжный контур.svg');
  });

  it.each([
    ['a/b\\c:d*e?f"g<h>i|j', 'a b c d e f g h i j.png'],
    ['  много   пробелов  ', 'много пробелов.png'],
    ['../../etc/passwd', 'etc passwd.png'],
    ['строка\nс\u0000управляющими', 'строка с управляющими.png'],
    ['...', 'схема.png'],
    ['', 'схема.png'],
  ])('очищает название %j от символов, запрещённых в именах файлов', (name, expected) => {
    expect(exportFileName(name, 'png')).toBe(expected);
  });

  it('обрезает слишком длинное название', () => {
    expect(exportFileName('я'.repeat(300), 'svg')).toHaveLength(100 + '.svg'.length);
  });
});

describe('exportCanvasImage', () => {
  it('PNG: снимает область вида и скачивает файл с именем схемы', async () => {
    const fileName = await exportCanvasImage({
      format: 'png',
      viewportElement: viewport,
      bounds: BOUNDS,
      canvasName: 'Платёжный контур',
    });

    expect(fileName).toBe('Платёжный контур.png');
    expect(library.toPng).toHaveBeenCalledTimes(1);
    expect(library.toSvg).not.toHaveBeenCalled();
    expect(library.toPng.mock.calls[0]?.[0]).toBe(viewport);
    expect(downloads).toEqual([
      { download: 'Платёжный контур.png', href: 'data:image/png;base64,AAAA' },
    ]);
  });

  it('SVG: использует векторный снимок', async () => {
    await exportCanvasImage({
      format: 'svg',
      viewportElement: viewport,
      bounds: BOUNDS,
      canvasName: 'Схема',
    });

    expect(library.toSvg).toHaveBeenCalledTimes(1);
    expect(library.toPng).not.toHaveBeenCalled();
    expect(downloads.map(({ download }) => download)).toEqual(['Схема.svg']);
  });

  it('подбирает размер изображения по границам узлов с полем и вмещает в него все узлы', async () => {
    await exportCanvasImage({
      format: 'png',
      viewportElement: viewport,
      bounds: BOUNDS,
      canvasName: 'Схема',
    });

    const options = lastOptions(library.toPng);
    expect(options.width).toBe(BOUNDS.width + 2 * EXPORT_MARGIN);
    expect(options.height).toBe(BOUNDS.height + 2 * EXPORT_MARGIN);
    expect(options.style.width).toBe(`${String(options.width)}px`);
    expect(options.style.height).toBe(`${String(options.height)}px`);
    const { x, y, zoom } = parseTransform(options);
    expect(BOUNDS.x * zoom + x).toBeGreaterThanOrEqual(0);
    expect(BOUNDS.y * zoom + y).toBeGreaterThanOrEqual(0);
    expect((BOUNDS.x + BOUNDS.width) * zoom + x).toBeLessThanOrEqual(options.width);
    expect((BOUNDS.y + BOUNDS.height) * zoom + y).toBeLessThanOrEqual(options.height);
  });

  it('для огромной схемы ограничивает сторону изображения и уменьшает масштаб, а узлы всё равно вмещаются', async () => {
    const huge: Rect = { x: -500_000, y: -500_000, width: 1_000_000, height: 20_000 };

    await exportCanvasImage({
      format: 'svg',
      viewportElement: viewport,
      bounds: huge,
      canvasName: 'Схема',
    });

    const options = lastOptions(library.toSvg);
    expect(options.width).toBe(EXPORT_MAX_SIDE);
    const { x, zoom } = parseTransform(options);
    expect(zoom).toBeLessThan(1);
    expect(huge.x * zoom + x).toBeGreaterThanOrEqual(-1e-6);
    expect((huge.x + huge.width) * zoom + x).toBeLessThanOrEqual(options.width + 1e-6);
  });

  it('не делает изображение меньше минимальной стороны, даже для одного узла', async () => {
    await exportCanvasImage({
      format: 'png',
      viewportElement: viewport,
      bounds: { x: 0, y: 0, width: 10, height: 10 },
      canvasName: 'Схема',
    });

    const options = lastOptions(library.toPng);
    expect(options.width).toBe(EXPORT_MIN_SIDE);
    expect(options.height).toBe(EXPORT_MIN_SIDE);
  });

  it('исключает из снимка элементы с пометкой сеанса: курсоры и имена участников', async () => {
    await exportCanvasImage({
      format: 'png',
      viewportElement: viewport,
      bounds: BOUNDS,
      canvasName: 'Схема',
    });

    const { filter } = lastOptions(library.toPng);
    const cursor = document.createElement('div');
    cursor.setAttribute(EXPORT_EXCLUDE_ATTRIBUTE, '');
    expect(filter(cursor)).toBe(false);
    expect(filter(document.createElement('div'))).toBe(true);
    expect(filter(document.createTextNode('текст'))).toBe(true);
  });

  it('берёт фон из токена темы, если он задан на элементе', async () => {
    viewport.style.setProperty('--ob-color-bg-sunken', ' #101317 ');
    document.body.append(viewport);

    await exportCanvasImage({
      format: 'png',
      viewportElement: viewport,
      bounds: BOUNDS,
      canvasName: 'Схема',
    });

    expect(lastOptions(library.toPng).backgroundColor).toBe('#101317');
    viewport.remove();
  });

  it('при сбое библиотеки отдаёт ошибку и не скачивает файл', async () => {
    library.toPng.mockRejectedValue(new Error('tainted canvas'));

    await expect(
      exportCanvasImage({
        format: 'png',
        viewportElement: viewport,
        bounds: BOUNDS,
        canvasName: 'Схема',
      }),
    ).rejects.toThrow('tainted canvas');
    expect(downloads).toEqual([]);
  });
});
