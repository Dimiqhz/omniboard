import type { CanvasPeer } from './presence.slice';
import {
  BACKEND_GROUP,
  BILLING,
  GATEWAY,
  GATEWAY_TO_BILLING,
  ORDERS_DB,
  makeEdge,
  makeGroup,
  makeNode,
} from '../test/canvas-fixtures';
import { uuid } from '../test/board-fixtures';
import {
  CANVAS_SNAP_GRID,
  LABELLED_EDGE_TYPE,
  absolutePosition,
  toFlowEdges,
  toFlowNodes,
  type FlowNodeOptions,
} from './to-flow-elements';

const NO_VIEW: FlowNodeOptions = {
  peers: [],
  selectedIds: new Set(),
  measured: {},
  dragged: {},
};

const peer = (overrides: Partial<CanvasPeer> = {}): CanvasPeer => ({
  connectionId: 'conn-1',
  userId: uuid(31),
  displayName: 'Иван Петров',
  cursor: null,
  selectedNodeIds: [],
  ...overrides,
});

describe('toFlowNodes', () => {
  it('отдаёт каждому виду узла свой тип React Flow', () => {
    const kinds = ['service', 'database', 'queue', 'external', 'note'] as const;
    const nodes = kinds.map((kind, index) => makeNode(uuid(300 + index), { kind }));

    expect(
      toFlowNodes([...nodes, makeGroup(BACKEND_GROUP)], NO_VIEW).map(({ type }) => type),
    ).toEqual([...kinds, 'group']);
  });

  it('ставит родителей раньше детей и привязывает ребёнка к группе через parentId и extent parent', () => {
    const child = makeNode(BILLING, { parentId: BACKEND_GROUP });
    const group = makeGroup(BACKEND_GROUP);
    const other = makeNode(GATEWAY);

    const flowNodes = toFlowNodes([child, other, group], NO_VIEW);

    expect(flowNodes.map(({ id }) => id)).toEqual([BACKEND_GROUP, BILLING, GATEWAY]);
    expect(flowNodes[1]).toMatchObject({ parentId: BACKEND_GROUP, extent: 'parent' });
    expect(flowNodes[0]).not.toHaveProperty('parentId');
  });

  it('считает узел с несуществующим родителем корневым, а не роняет React Flow', () => {
    const [orphan] = toFlowNodes([makeNode(BILLING, { parentId: BACKEND_GROUP })], NO_VIEW);

    expect(orphan).not.toHaveProperty('parentId');
    expect(orphan).not.toHaveProperty('extent');
  });

  it('задаёт размер группы стилем, а остальным узлам размер оставляет по содержимому', () => {
    const [group, service] = toFlowNodes(
      [makeGroup(BACKEND_GROUP, { size: { width: 500, height: 320 } }), makeNode(GATEWAY)],
      NO_VIEW,
    );

    expect(group?.style).toEqual({ width: 500, height: 320 });
    expect(service).not.toHaveProperty('style');
  });

  it('переносит текст узла в данные без разметки и подписывает узел для скринридера', () => {
    const [node] = toFlowNodes(
      [makeNode(GATEWAY, { label: '<b>Шлюз</b>', technology: 'Nginx', description: 'Вход' })],
      NO_VIEW,
    );

    expect(node?.data).toMatchObject({
      kind: 'service',
      label: '<b>Шлюз</b>',
      technology: 'Nginx',
      description: 'Вход',
    });
    expect(node?.ariaLabel).toBe('Сервис: <b>Шлюз</b>');
  });

  it('подсвечивает узлы выделением участников: имя и цвет по пользователю, а не по соединению', () => {
    const first = peer({ connectionId: 'conn-1', selectedNodeIds: [GATEWAY, ORDERS_DB] });
    const second = peer({ connectionId: 'conn-2', selectedNodeIds: [GATEWAY] });

    const flowNodes = toFlowNodes([makeNode(GATEWAY), makeNode(ORDERS_DB), makeNode(BILLING)], {
      ...NO_VIEW,
      peers: [first, second],
    });

    const [gateway, orders, billing] = flowNodes;
    expect(gateway?.data.highlights.map(({ connectionId }) => connectionId)).toEqual([
      'conn-1',
      'conn-2',
    ]);
    expect(gateway?.data.highlights[0]).toMatchObject({ name: 'Иван Петров' });
    expect(gateway?.data.highlights[0]?.colorIndex).toBe(gateway?.data.highlights[1]?.colorIndex);
    expect(orders?.data.highlights).toHaveLength(1);
    expect(billing?.data.highlights).toEqual([]);
  });

  it('применяет локальное выделение, измеренный размер и положение перетаскиваемого узла', () => {
    const [node] = toFlowNodes([makeNode(GATEWAY, { position: { x: 10, y: 20 } })], {
      ...NO_VIEW,
      selectedIds: new Set([GATEWAY]),
      measured: { [GATEWAY]: { width: 180, height: 64 } },
      dragged: { [GATEWAY]: { x: 40, y: 60 } },
    });

    expect(node).toMatchObject({
      selected: true,
      measured: { width: 180, height: 64 },
      position: { x: 40, y: 60 },
    });
  });
});

describe('toFlowEdges', () => {
  it('переносит подпись и выделение связи и рисует её собственным типом со стрелкой', () => {
    const [edge] = toFlowEdges(
      [makeEdge(GATEWAY_TO_BILLING, GATEWAY, BILLING, 'REST')],
      new Set([GATEWAY_TO_BILLING]),
    );

    expect(edge).toMatchObject({
      id: GATEWAY_TO_BILLING,
      source: GATEWAY,
      target: BILLING,
      label: 'REST',
      type: LABELLED_EDGE_TYPE,
      selected: true,
    });
    expect(edge?.markerEnd).toBeDefined();
  });
});

describe('absolutePosition', () => {
  it('складывает положения вдоль цепочки групп', () => {
    const outer = makeGroup(BACKEND_GROUP, { position: { x: 100, y: 200 } });
    const inner = makeGroup(ORDERS_DB, { parentId: BACKEND_GROUP, position: { x: 10, y: 20 } });
    const leaf = makeNode(BILLING, { parentId: ORDERS_DB, position: { x: 1, y: 2 } });

    expect(absolutePosition([leaf, inner, outer], BILLING)).toEqual({ x: 111, y: 222 });
  });

  it('не зацикливается на цикле родителей и возвращает нуль для неизвестного узла', () => {
    const first = makeGroup(BACKEND_GROUP, { parentId: ORDERS_DB, position: { x: 5, y: 5 } });
    const second = makeGroup(ORDERS_DB, { parentId: BACKEND_GROUP, position: { x: 7, y: 7 } });

    expect(absolutePosition([first, second], BACKEND_GROUP)).toEqual({ x: 12, y: 12 });
    expect(absolutePosition([], GATEWAY)).toEqual({ x: 0, y: 0 });
  });
});

describe('CANVAS_SNAP_GRID', () => {
  it('задаёт положительный шаг по обеим осям', () => {
    expect(CANVAS_SNAP_GRID.every((step) => step > 0)).toBe(true);
  });
});
