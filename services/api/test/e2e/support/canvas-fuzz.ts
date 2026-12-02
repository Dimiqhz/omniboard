import { randomUUID } from 'node:crypto';
import {
  createEdgeOp,
  createNodeOp,
  deleteNodeOp,
  edgeOf,
  groupOf,
  nodeOf,
  operationIntent,
  updateNodeOp,
} from './canvas-fixtures.js';

/** Deterministic generator (mulberry32), so a failing run can be reproduced from its seed. */
export function createRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = Math.imul(state ^ (state >>> 15), state | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4_294_967_296;
  };
}

type Random = () => number;
type Json = unknown;

const KEY_VOCABULARY = [
  'v',
  'canvasId',
  'operation',
  'type',
  'opId',
  'node',
  'edge',
  'nodeId',
  'edgeId',
  'position',
  'patch',
  'label',
  'parentId',
  'size',
  'x',
  'y',
  'id',
  'kind',
  'actorId',
  'constructor',
  'toString',
];

const STRINGS = [
  '',
  ' ',
  'a\u0000b',
  'a\nb',
  '‮',
  '😀'.repeat(70),
  'я'.repeat(121),
  'x'.repeat(10_000),
  '<img src=x onerror=alert(1)>',
  "'; DROP TABLE canvases; --",
  'node.create',
  'node.move',
  '__proto__',
  randomUUID(),
];

const NUMBERS = [
  0,
  -1,
  1,
  1.5,
  2 ** 31,
  2 ** 53,
  1e308,
  -1e308,
  1_000_001,
  -1_000_001,
  39,
  40,
  10_001,
];

function pick<Item>(random: Random, items: readonly Item[]): Item {
  return items[Math.floor(random() * items.length)] as Item;
}

function randomScalar(random: Random): Json {
  switch (Math.floor(random() * 6)) {
    case 0:
      return null;
    case 1:
      return random() < 0.5;
    case 2:
      return pick(random, NUMBERS);
    case 3:
      return pick(random, STRINGS);
    case 4:
      return Buffer.from([1, 2, 3]);
    default:
      return undefined;
  }
}

/** Any JSON-like value, nested at most `depth` levels. */
export function randomValue(random: Random, depth = 3): Json {
  const shape = depth <= 0 ? 0 : Math.floor(random() * 4);
  if (shape === 0 || shape === 1) return randomScalar(random);
  if (shape === 2) {
    return Array.from({ length: Math.floor(random() * 4) }, () => randomValue(random, depth - 1));
  }
  const entries = Array.from({ length: Math.floor(random() * 5) }, (): [string, Json] => [
    pick(random, KEY_VOCABULARY),
    randomValue(random, depth - 1),
  ]);
  return Object.fromEntries(entries);
}

function nested(depth: number): Json {
  return depth === 0 ? 'leaf' : { operation: nested(depth - 1) };
}

function validIntent(random: Random, canvasId: string): Json {
  const node = nodeOf();
  const other = nodeOf();
  const operations = [
    createNodeOp(node),
    createNodeOp(groupOf()),
    createEdgeOp(edgeOf(node.id, other.id)),
    updateNodeOp(node.id, { label: 'Новая метка', size: null }),
    deleteNodeOp(node.id),
    {
      type: 'node.move',
      opId: randomUUID(),
      nodeId: node.id,
      position: { x: 1, y: 2 },
      parentId: null,
    },
    { type: 'edge.update', opId: randomUUID(), edgeId: randomUUID(), patch: { label: 'gRPC' } },
    { type: 'edge.delete', opId: randomUUID(), edgeId: randomUUID() },
  ];
  return operationIntent(canvasId, pick(random, operations));
}

function mutate(random: Random, target: Json): Json {
  if (typeof target !== 'object' || target === null || Array.isArray(target)) {
    return randomValue(random, 2);
  }
  const entries = Object.entries(target);
  const [key] = entries.length === 0 ? [undefined] : pick(random, entries);
  if (key === undefined) return randomValue(random, 2);
  const action = random();
  if (action < 0.25) return Object.fromEntries(entries.filter(([name]) => name !== key));
  const copy = new Map<string, Json>(entries);
  if (action < 0.5) copy.set(key, randomValue(random, 2));
  else if (action < 0.75) copy.set(pick(random, KEY_VOCABULARY), randomValue(random, 1));
  else copy.set(key, mutate(random, copy.get(key)));
  return Object.fromEntries(copy);
}

/**
 * Payloads for `canvas.operation`: unrelated values, valid intents (unchanged or with one or two
 * mutations) and deep nesting.
 */
export function generateFuzzPayloads(random: Random, canvasId: string, count: number): Json[] {
  return Array.from({ length: count }, (): Json => {
    const kind = random();
    if (kind < 0.25) return randomValue(random, 4);
    if (kind < 0.4) return validIntent(random, canvasId);
    if (kind < 0.9) {
      const once = mutate(random, validIntent(random, canvasId));
      return random() < 0.4 ? mutate(random, once) : once;
    }
    return { v: 1, canvasId, operation: nested(Math.floor(random() * 40)) };
  });
}
