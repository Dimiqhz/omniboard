import { useCallback, useState } from 'react';
import { useReactFlow, useStoreApi, type XYPosition } from '@xyflow/react';
import { MAX_CANVAS_NODES, type CanvasNodeKind } from '@omniboard/contracts';
import { Button } from '../shared/ui/button';
import { useToast } from '../shared/ui/toast-context';
import { CANVAS_NODE_KIND_LABELS, CANVAS_NODE_KIND_ORDER } from './canvas-kinds';
import { exportCanvasImage, type CanvasImageFormat } from './export-canvas-image';
import { CANVAS_SNAP_GRID } from './to-flow-elements';
import type { CanvasOperations } from './use-canvas-operations';

const VIEWPORT_SELECTOR = '.react-flow__viewport';
const CASCADE_STEPS = 8;

export interface CanvasToolbarProps {
  readonly canvasName: string;
  readonly nodeCount: number;
  readonly operations: CanvasOperations;
  readonly onSelectNode: (nodeId: string) => void;
}

function snapToGrid(value: number, step: number): number {
  return Math.round(value / step) * step;
}

function useCreationPoint(nodeCount: number): () => XYPosition {
  const store = useStoreApi();
  const { screenToFlowPosition } = useReactFlow();
  return useCallback(() => {
    const area = store.getState().domNode?.getBoundingClientRect();
    const centre = screenToFlowPosition({
      x: (area?.left ?? 0) + (area?.width ?? 0) / 2,
      y: (area?.top ?? 0) + (area?.height ?? 0) / 2,
    });
    const [stepX, stepY] = CANVAS_SNAP_GRID;
    const cascade = nodeCount % CASCADE_STEPS;
    return {
      x: snapToGrid(centre.x, stepX) + cascade * stepX,
      y: snapToGrid(centre.y, stepY) + cascade * stepY,
    };
  }, [store, screenToFlowPosition, nodeCount]);
}

/** Canvas toolbar: adds nodes at the center of the visible area and exports to PNG and SVG. */
export function CanvasToolbar({
  canvasName,
  nodeCount,
  operations,
  onSelectNode,
}: CanvasToolbarProps) {
  const store = useStoreApi();
  const reactFlow = useReactFlow();
  const { showToast } = useToast();
  const creationPoint = useCreationPoint(nodeCount);
  const [exporting, setExporting] = useState(false);
  const isFull = nodeCount >= MAX_CANVAS_NODES;

  const addNode = (kind: CanvasNodeKind) => {
    onSelectNode(operations.createNode(kind, creationPoint()));
  };

  const exportAs = async (format: CanvasImageFormat) => {
    const viewportElement = store.getState().domNode?.querySelector<HTMLElement>(VIEWPORT_SELECTOR);
    if (viewportElement === null || viewportElement === undefined) {
      showToast({ text: 'Схема ещё не отрисована.', tone: 'danger' });
      return;
    }
    setExporting(true);
    try {
      const bounds = reactFlow.getNodesBounds(reactFlow.getNodes());
      await exportCanvasImage({ format, viewportElement, bounds, canvasName });
    } catch {
      showToast({ text: 'Не удалось сохранить изображение схемы.', tone: 'danger' });
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="ob-canvas-toolbar">
      <div role="group" aria-label="Добавить на схему" className="ob-canvas-toolbar__group">
        {CANVAS_NODE_KIND_ORDER.map((kind) => (
          <Button
            key={kind}
            size="sm"
            disabled={isFull}
            onClick={() => {
              addNode(kind);
            }}
          >
            {CANVAS_NODE_KIND_LABELS[kind]}
          </Button>
        ))}
      </div>
      <div role="group" aria-label="Экспорт" className="ob-canvas-toolbar__group">
        {(['png', 'svg'] as const).map((format) => (
          <Button
            key={format}
            size="sm"
            disabled={nodeCount === 0 || exporting}
            onClick={() => {
              void exportAs(format);
            }}
          >
            {`Экспорт ${format.toUpperCase()}`}
          </Button>
        ))}
      </div>
    </div>
  );
}
