const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CANVAS_PATH = /^\/canvases\/([^/]+)\/?$/;

export interface CanvasRoute {
  readonly canvasId: string;
}

/** Parses `/canvases/:id`; only a UUID is accepted as the id. */
export function parseCanvasRoute(pathname: string): CanvasRoute | null {
  const canvasId = CANVAS_PATH.exec(pathname)?.[1];
  if (canvasId === undefined || !UUID.test(canvasId)) return null;
  return { canvasId };
}

export function canvasPath(canvasId: string): string {
  return `/canvases/${canvasId}`;
}
