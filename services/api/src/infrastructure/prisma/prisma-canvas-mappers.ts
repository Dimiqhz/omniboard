import { canvasDocumentSchema } from '@omniboard/contracts';
import { Canvas, type CanvasDocument } from '../../domain/canvas/canvas.js';
import type { CanvasEdge } from '../../domain/canvas/canvas-edge.js';
import type { CanvasNode } from '../../domain/canvas/canvas-node.js';
import type { CanvasVersionRecord } from '../../application/canvas-unit-of-work.port.js';
import { CorruptCanvasDocumentError } from './corrupt-canvas-document.error.js';
import type {
  Canvas as CanvasRow,
  CanvasVersion as CanvasVersionRow,
  Prisma,
} from './generated/client.js';

/**
 * The only place where canvas rows become domain entities; stored jsonb is untrusted and validated
 * with the contract schema.
 */
export function parseStoredDocument(stored: Prisma.JsonValue, owner: string): CanvasDocument {
  const parsed = canvasDocumentSchema.safeParse(stored);
  if (!parsed.success) {
    throw new CorruptCanvasDocumentError(`The stored document of ${owner} is not valid.`);
  }
  return parsed.data;
}

export function toCanvas(row: CanvasRow): Canvas {
  const { nodes, edges } = parseStoredDocument(row.document, `canvas ${row.id}`);
  return new Canvas({
    id: row.id,
    projectId: row.projectId,
    name: row.name,
    revision: row.revision,
    nodes,
    edges,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  });
}

export function toCanvasVersionRecord(row: CanvasVersionRow): CanvasVersionRecord {
  return {
    id: row.id,
    canvasId: row.canvasId,
    number: row.number,
    label: row.label,
    revision: row.revision,
    document: parseStoredDocument(row.document, `canvas version ${row.id}`),
    automatic: row.automatic,
    createdBy: row.createdBy,
    createdAt: row.createdAt,
  };
}

function nodeToJson(node: CanvasNode): Prisma.InputJsonObject {
  return {
    id: node.id,
    kind: node.kind,
    position: { x: node.position.x, y: node.position.y },
    size: node.size === null ? null : { width: node.size.width, height: node.size.height },
    label: node.label,
    description: node.description,
    technology: node.technology,
    parentId: node.parentId,
  };
}

function edgeToJson(edge: CanvasEdge): Prisma.InputJsonObject {
  return { id: edge.id, source: edge.source, target: edge.target, label: edge.label };
}

export function documentToJson(document: CanvasDocument): Prisma.InputJsonObject {
  return { nodes: document.nodes.map(nodeToJson), edges: document.edges.map(edgeToJson) };
}
