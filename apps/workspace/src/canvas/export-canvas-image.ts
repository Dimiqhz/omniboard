import { getViewportForBounds, type Rect } from '@xyflow/react';
import { toPng, toSvg } from 'html-to-image';

export type CanvasImageFormat = 'png' | 'svg';

export const EXPORT_MARGIN = 40;
export const EXPORT_MIN_SIDE = 256;
export const EXPORT_MAX_SIDE = 4096;
const EXPORT_MIN_ZOOM = 0.001;
const EXPORT_MAX_ZOOM = 2;
const EXPORT_PADDING_RATIO = 0.05;
const MAX_FILE_NAME_LENGTH = 100;
const FALLBACK_FILE_NAME = 'схема';
const FORBIDDEN_FILE_NAME_CHARACTERS = /[\\/:*?"<>|\p{Cc}]/gu;
const BACKGROUND_VARIABLE = '--ob-color-bg-sunken';

/** Attribute of elements left out of the exported image, such as participant cursors and tags. */
export const EXPORT_EXCLUDE_ATTRIBUTE = 'data-export-exclude';

export interface ExportCanvasImageOptions {
  readonly format: CanvasImageFormat;
  readonly viewportElement: HTMLElement;
  readonly bounds: Rect;
  readonly canvasName: string;
}

function clampSide(value: number): number {
  return Math.max(EXPORT_MIN_SIDE, Math.min(EXPORT_MAX_SIDE, Math.ceil(value)));
}

/**
 * File name from the canvas title, without characters forbidden in file names, with the format's
 * extension.
 */
export function exportFileName(canvasName: string, format: CanvasImageFormat): string {
  const base = canvasName
    .replace(FORBIDDEN_FILE_NAME_CHARACTERS, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_FILE_NAME_LENGTH)
    .replace(/^[.\s]+|[.\s]+$/g, '');
  return `${base === '' ? FALLBACK_FILE_NAME : base}.${format}`;
}

function downloadDataUrl(dataUrl: string, fileName: string): void {
  const link = document.createElement('a');
  link.href = dataUrl;
  link.download = fileName;
  document.body.append(link);
  link.click();
  link.remove();
}

function backgroundOf(element: HTMLElement): string | undefined {
  const value = getComputedStyle(element).getPropertyValue(BACKGROUND_VARIABLE).trim();
  return value === '' ? undefined : value;
}

/** Renders the area covered by the nodes to PNG or SVG and downloads it under the canvas name. */
export async function exportCanvasImage({
  format,
  viewportElement,
  bounds,
  canvasName,
}: ExportCanvasImageOptions): Promise<string> {
  const width = clampSide(bounds.width + 2 * EXPORT_MARGIN);
  const height = clampSide(bounds.height + 2 * EXPORT_MARGIN);
  const viewport = getViewportForBounds(
    bounds,
    width,
    height,
    EXPORT_MIN_ZOOM,
    EXPORT_MAX_ZOOM,
    EXPORT_PADDING_RATIO,
  );
  const render = format === 'png' ? toPng : toSvg;
  const dataUrl = await render(viewportElement, {
    width,
    height,
    backgroundColor: backgroundOf(viewportElement),
    style: {
      width: `${String(width)}px`,
      height: `${String(height)}px`,
      transform: `translate(${String(viewport.x)}px, ${String(viewport.y)}px) scale(${String(viewport.zoom)})`,
    },
    filter: (node) => !(node instanceof Element && node.hasAttribute(EXPORT_EXCLUDE_ATTRIBUTE)),
  });
  const fileName = exportFileName(canvasName, format);
  downloadDataUrl(dataUrl, fileName);
  return fileName;
}
