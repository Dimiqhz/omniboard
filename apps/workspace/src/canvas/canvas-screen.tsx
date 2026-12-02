import { useEffect, useState } from 'react';
import { ReactFlowProvider } from '@xyflow/react';
import type { CanvasDocument } from '@omniboard/contracts';
import { Link } from '../app/link';
import { ROUTES } from '../app/routes';
import { Button } from '../shared/ui/button';
import { useAppDispatch, useAppSelector } from '../store/hooks';
import { CanvasFlow } from './canvas-flow';
import { describeOperationRejection, describeSnapshotFailure } from './canvas-errors';
import {
  canvasClosed,
  canvasOpened,
  selectCanvasDocument,
  selectCanvasEntry,
  type CanvasSyncEntry,
} from './canvas-sync.slice';
import { CanvasToolbar } from './canvas-toolbar';
import { NodeInspector } from './node-inspector';
import { CanvasParticipants } from './presence-layer';
import { selectCanvasPeers } from './presence.slice';
import { useCanvasOperations } from './use-canvas-operations';
import { useFlowViewState } from './use-flow-view-state';
import { VersionsPanel } from './versions-panel';
import './canvas.css';

export interface CanvasScreenProps {
  readonly canvasId: string;
}

function CanvasMessage({ children }: { readonly children: string }) {
  return (
    <section className="ob-canvas-list" aria-labelledby="ob-canvas-message-title">
      <h1 id="ob-canvas-message-title" className="ob-canvas-list__title">
        Схема
      </h1>
      <p role="status">{children}</p>
      <Link to={ROUTES.canvas}>Все схемы</Link>
    </section>
  );
}

function onlyItem<Item>(items: ReadonlySet<string>, find: (id: string) => Item | undefined) {
  const [id] = items;
  return items.size === 1 && id !== undefined ? (find(id) ?? null) : null;
}

interface CanvasEditorProps {
  readonly canvasId: string;
  readonly entry: CanvasSyncEntry;
  readonly document: CanvasDocument;
}

function CanvasEditor({ canvasId, entry, document }: CanvasEditorProps) {
  const peers = useAppSelector((state) => selectCanvasPeers(state, canvasId));
  const operations = useCanvasOperations(canvasId);
  const view = useFlowViewState();
  const [isVersionsOpen, setVersionsOpen] = useState(false);
  const [dismissedOpId, setDismissedOpId] = useState<string | null>(null);
  const { selectedNodeIds, selectedEdgeIds } = view.state;
  const name = entry.name ?? 'Схема';
  const selectedNode =
    selectedEdgeIds.size === 0
      ? onlyItem(selectedNodeIds, (id) => document.nodes.find((node) => node.id === id))
      : null;
  const selectedEdge =
    selectedNodeIds.size === 0
      ? onlyItem(selectedEdgeIds, (id) => document.edges.find((edge) => edge.id === id))
      : null;
  const rejection = entry.lastRejection;

  return (
    <section className="ob-canvas-screen" aria-labelledby="ob-canvas-title">
      <header className="ob-canvas-screen__header">
        <Link to={ROUTES.canvas} className="ob-canvas-screen__back">
          Все схемы
        </Link>
        <h1 id="ob-canvas-title" className="ob-canvas-screen__title">
          {name}
        </h1>
        <CanvasParticipants peers={peers} />
        <Button
          aria-pressed={isVersionsOpen}
          onClick={() => {
            setVersionsOpen((isOpen) => !isOpen);
          }}
        >
          Версии
        </Button>
      </header>
      <CanvasToolbar
        canvasName={name}
        nodeCount={document.nodes.length}
        operations={operations}
        onSelectNode={view.selectNode}
      />
      {entry.phase === 'syncing' && (
        <p role="status" className="ob-canvas-notice">
          Соединение потеряно. Восстанавливаем схему…
        </p>
      )}
      {rejection !== null && rejection.opId !== dismissedOpId && (
        <div role="alert" className="ob-canvas-notice ob-canvas-notice--error">
          <p>{describeOperationRejection(rejection.code)}</p>
          <Button
            size="sm"
            onClick={() => {
              setDismissedOpId(rejection.opId);
            }}
          >
            Закрыть
          </Button>
        </div>
      )}
      <div className="ob-canvas-screen__work">
        <div className="ob-canvas-screen__flow">
          <CanvasFlow
            canvasId={canvasId}
            document={document}
            peers={peers}
            view={view}
            operations={operations}
          />
        </div>
        {isVersionsOpen ? (
          <VersionsPanel canvasId={canvasId} />
        ) : (
          <NodeInspector
            node={selectedNode}
            edge={selectedEdge}
            document={document}
            operations={operations}
          />
        )}
      </div>
    </section>
  );
}

/**
 * The `/canvases/:id` route: opens the canvas in the sync slice and shows the editor once the
 * snapshot arrives.
 */
export function CanvasScreen({ canvasId }: CanvasScreenProps) {
  const dispatch = useAppDispatch();
  const entry = useAppSelector((state) => selectCanvasEntry(state, canvasId));
  const document = useAppSelector((state) => selectCanvasDocument(state, canvasId));

  useEffect(() => {
    dispatch(canvasOpened(canvasId));
    return () => {
      dispatch(canvasClosed(canvasId));
    };
  }, [dispatch, canvasId]);

  if (entry === null || entry.phase === 'loading') {
    const failure = entry?.snapshotFailure ?? null;
    return (
      <CanvasMessage>
        {failure === null ? 'Загружаем схему…' : describeSnapshotFailure(failure)}
      </CanvasMessage>
    );
  }
  return (
    <ReactFlowProvider>
      <CanvasEditor canvasId={canvasId} entry={entry} document={document} />
    </ReactFlowProvider>
  );
}
