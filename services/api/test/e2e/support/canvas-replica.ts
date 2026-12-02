import type { CanvasChangeset, CanvasEdge, CanvasNode, CanvasView } from '@omniboard/contracts';

type Document = CanvasView['document'];

/**
 * Client-side replica: the initial document plus changesets applied strictly in revision order, for
 * comparison with a reload via GET.
 */
export class CanvasReplica {
  private readonly nodes = new Map<string, CanvasNode>();
  private readonly edges = new Map<string, CanvasEdge>();
  private appliedRevision: number;

  constructor(start: CanvasView) {
    this.appliedRevision = start.canvas.revision;
    for (const node of start.document.nodes) this.nodes.set(node.id, node);
    for (const edge of start.document.edges) this.edges.set(edge.id, edge);
  }

  get revision(): number {
    return this.appliedRevision;
  }

  apply(changeset: CanvasChangeset): void {
    if (changeset.revision !== this.appliedRevision + 1) {
      throw new Error(
        `changeset ${String(changeset.revision)} after revision ${String(this.appliedRevision)}`,
      );
    }
    for (const id of changeset.removedEdgeIds) this.edges.delete(id);
    for (const id of changeset.removedNodeIds) this.nodes.delete(id);
    for (const node of changeset.upsertedNodes) this.nodes.set(node.id, node);
    for (const edge of changeset.upsertedEdges) this.edges.set(edge.id, edge);
    this.appliedRevision = changeset.revision;
  }

  document(): Document {
    return sortedDocument({ nodes: [...this.nodes.values()], edges: [...this.edges.values()] });
  }
}

export function sortedDocument(document: Document): Document {
  const byId = (first: { id: string }, second: { id: string }) => first.id.localeCompare(second.id);
  return { nodes: [...document.nodes].sort(byId), edges: [...document.edges].sort(byId) };
}
