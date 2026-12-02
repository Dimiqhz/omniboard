import { randomUUID } from 'node:crypto';
import {
  type Canvas,
  type CanvasEdge,
  type CanvasNode,
  type CanvasOperation,
  canvasSchema,
  canvasViewSchema,
  type CanvasView,
  REALTIME_SCHEMA_VERSION,
} from '@omniboard/contracts';
import type { TestingModuleBuilder } from '@nestjs/testing';
import { RATE_LIMITER, type RateLimiter } from '../../../src/application/auth/rate-limiter.port.js';
import type { TestAgent } from './workspace-fixtures.js';

const v = REALTIME_SCHEMA_VERSION;
const CREATED = 201;
const OK = 200;

const unlimitedRateLimiter: RateLimiter = {
  consume: () => Promise.resolve({ isAllowed: true, retryAfterSeconds: 0 }),
};

export function withoutRateLimits(builder: TestingModuleBuilder): TestingModuleBuilder {
  return builder.overrideProvider(RATE_LIMITER).useValue(unlimitedRateLimiter);
}

export function nodeOf(overrides: Partial<CanvasNode> = {}): CanvasNode {
  return {
    id: randomUUID(),
    kind: 'service',
    position: { x: 100, y: 200 },
    size: null,
    label: 'Сервис заказов',
    description: '',
    technology: 'NestJS',
    parentId: null,
    ...overrides,
  };
}

export function groupOf(overrides: Partial<CanvasNode> = {}): CanvasNode {
  return nodeOf({
    kind: 'group',
    size: { width: 400, height: 300 },
    label: 'Контур оплаты',
    technology: '',
    ...overrides,
  });
}

export function edgeOf(source: string, target: string, label = 'REST'): CanvasEdge {
  return { id: randomUUID(), source, target, label };
}

export function createNodeOp(node: CanvasNode): CanvasOperation {
  return { type: 'node.create', opId: randomUUID(), node };
}

export function createEdgeOp(edge: CanvasEdge): CanvasOperation {
  return { type: 'edge.create', opId: randomUUID(), edge };
}

export function updateNodeOp(
  nodeId: string,
  patch: Extract<CanvasOperation, { type: 'node.update' }>['patch'],
): CanvasOperation {
  return { type: 'node.update', opId: randomUUID(), nodeId, patch };
}

export function deleteNodeOp(nodeId: string): CanvasOperation {
  return { type: 'node.delete', opId: randomUUID(), nodeId };
}

export function joinCanvasIntent(canvasId: string) {
  return { v, room: { kind: 'canvas', id: canvasId } };
}

export function operationIntent(canvasId: string, operation: unknown) {
  return { v, canvasId, operation };
}

export function selectionIntent(canvasId: string, nodeIds: readonly string[]) {
  return { v, room: { kind: 'canvas', id: canvasId }, nodeIds };
}

export async function createCanvas(
  http: TestAgent,
  projectId: string,
  name = 'Архитектура платформы',
): Promise<Canvas> {
  const response = await http.post(`/projects/${projectId}/canvases`).send({ name });
  if (response.status !== CREATED) {
    throw new Error(
      `POST canvases answered ${String(response.status)}, expected ${String(CREATED)}`,
    );
  }
  return canvasSchema.parse(response.body);
}

export async function getCanvasView(http: TestAgent, canvasId: string): Promise<CanvasView> {
  const response = await http.get(`/canvases/${canvasId}`);
  if (response.status !== OK) {
    throw new Error(`GET canvas answered ${String(response.status)}, expected ${String(OK)}`);
  }
  return canvasViewSchema.parse(response.body);
}
