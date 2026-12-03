import {
  canvasDocumentSchema,
  type CanvasDocument,
  type MembershipRole,
  type Permission,
} from '@omniboard/contracts';
import { formatInvoiceNumber } from '../../domain/billing/invoice-number.js';
import { DEMO_PLAN_CATALOG } from '../../domain/billing/plan-catalog.js';
import { normalizeRoleName } from '../../domain/access/role-name.js';
import type { DemoActor, DemoHistory } from './demo-history.js';
import {
  DEMO_CUSTOM_ROLE,
  DEMO_ORGANIZATION_PROFILE,
  DEMO_PEOPLE,
  DEMO_PROJECTS,
  demoEmailOf,
  type DemoCanvasBlueprint,
  type DemoEmailLocal,
} from './demo-vocabulary.js';
import { generateDemoHistory } from './generate-demo-history.js';
import { createSeededRandom } from './seeded-random.js';

const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;
const MINUTE_MS = 60_000;
const BILLING_MONTHS = 3;
const FIRST_MESSAGE_HOUR = 9;
const MESSAGE_GAP_MINUTES = 37;
const NODE_COLUMN_WIDTH = 320;
const NODE_ROW_HEIGHT = 180;
const ACTOR_ID_SEED = 20_261_210;
const CANVAS_ID_SEED = 20_261_211;
const MESSAGE_ID_SEED = 20_261_212;
const FIRST_CANVAS_VERSION_NUMBER = 1;
const FIRST_CANVAS_REVISION = 1;

export interface DemoMemberPlan {
  readonly email: string;
  readonly displayName: string;
  readonly role: MembershipRole;
  readonly holdsCustomRole: boolean;
}

export interface DemoChatMessagePlan {
  readonly id: string;
  readonly clientMessageId: string;
  readonly authorEmail: string;
  readonly body: string;
  readonly createdAt: Date;
}

export interface DemoCanvasPlan {
  readonly name: string;
  readonly revision: number;
  readonly document: CanvasDocument;
  readonly version: {
    readonly number: number;
    readonly label: string;
    readonly authorEmail: string;
    readonly createdAt: Date;
  };
}

export interface DemoProjectPlan {
  readonly key: string;
  readonly name: string;
  readonly boardName: string;
  readonly history: DemoHistory;
  readonly ci: { readonly provider: 'github' | 'gitlab'; readonly repository: string };
  readonly channel: { readonly name: string; readonly messages: readonly DemoChatMessagePlan[] };
  readonly canvas: DemoCanvasPlan | null;
}

export interface DemoInvoicePlan {
  readonly number: string;
  readonly seats: number;
  readonly amountKopecks: number;
  readonly periodStart: Date;
  readonly periodEnd: Date;
  readonly issuedAt: Date;
}

export interface DemoOrganizationPlan {
  readonly organization: {
    readonly slug: string;
    readonly name: string;
    readonly plan: 'team';
    readonly seatCount: number;
    readonly billingPeriodStart: Date;
  };
  readonly customRole: {
    readonly name: string;
    readonly nameNormalized: string;
    readonly permissions: readonly Permission[];
  };
  readonly members: readonly DemoMemberPlan[];
  readonly projects: readonly DemoProjectPlan[];
  readonly invoices: readonly DemoInvoicePlan[];
}

function startOfUtcDay(at: Date): Date {
  return new Date(Math.floor(at.getTime() / DAY_MS) * DAY_MS);
}

function buildMembers(): DemoMemberPlan[] {
  return DEMO_PEOPLE.map((person) => ({
    email: demoEmailOf(person),
    displayName: person.displayName,
    role: person.role,
    holdsCustomRole: person.emailLocal === DEMO_CUSTOM_ROLE.holderEmailLocal,
  }));
}

function buildBoardTeam(): DemoActor[] {
  const rng = createSeededRandom(ACTOR_ID_SEED);
  return DEMO_PEOPLE.filter((person) => person.role !== 'viewer').map((person) => ({
    id: rng.uuid(),
    email: demoEmailOf(person),
    displayName: person.displayName,
  }));
}

function buildCanvas(blueprint: DemoCanvasBlueprint, anchor: Date): DemoCanvasPlan {
  const rng = createSeededRandom(CANVAS_ID_SEED);
  const nodeIds = blueprint.nodes.map(() => rng.uuid());
  const nodes = blueprint.nodes.map((node, index) => ({
    id: nodeIds[index] ?? '',
    kind: node.kind,
    position: { x: node.column * NODE_COLUMN_WIDTH, y: node.row * NODE_ROW_HEIGHT },
    size: null,
    label: node.label,
    description: node.description,
    technology: node.technology,
    parentId: null,
  }));
  const edges = blueprint.edges.map((edge) => ({
    id: rng.uuid(),
    source: nodeIds[edge.fromNodeIndex] ?? '',
    target: nodeIds[edge.toNodeIndex] ?? '',
    label: edge.label,
  }));
  return {
    name: blueprint.name,
    revision: FIRST_CANVAS_REVISION,
    document: canvasDocumentSchema.parse({ nodes, edges }),
    version: {
      number: FIRST_CANVAS_VERSION_NUMBER,
      label: blueprint.versionLabel,
      authorEmail: demoEmailOf(DEMO_PEOPLE[0]),
      createdAt: new Date(anchor.getTime() - 2 * DAY_MS + FIRST_MESSAGE_HOUR * HOUR_MS),
    },
  };
}

function buildMessages(
  messages: readonly { readonly authorEmailLocal: DemoEmailLocal; readonly body: string }[],
  anchor: Date,
  projectIndex: number,
): DemoChatMessagePlan[] {
  const rng = createSeededRandom(MESSAGE_ID_SEED + projectIndex);
  const dayStart = anchor.getTime() - DAY_MS;
  return messages.map((message, index) => ({
    id: rng.uuid(),
    clientMessageId: rng.uuid(),
    authorEmail: demoEmailOf({ emailLocal: message.authorEmailLocal }),
    body: message.body,
    createdAt: new Date(
      dayStart + FIRST_MESSAGE_HOUR * HOUR_MS + index * MESSAGE_GAP_MINUTES * MINUTE_MS,
    ),
  }));
}

function monthStartUtc(first: Date, monthsLater: number): Date {
  return new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + monthsLater, 1));
}

function buildInvoices(firstPeriodStart: Date, seats: number): DemoInvoicePlan[] {
  return Array.from({ length: BILLING_MONTHS }, (_, index) => {
    const periodStart = monthStartUtc(firstPeriodStart, index);
    return {
      number: formatInvoiceNumber(index + 1),
      seats,
      amountKopecks: seats * DEMO_PLAN_CATALOG.team.seatPriceKopecks,
      periodStart,
      periodEnd: monthStartUtc(firstPeriodStart, index + 1),
      issuedAt: periodStart,
    };
  });
}

/** Demo organization as plain data; a pure function of `now`, stable within one UTC day. */
export function buildDemoOrganization(now: Date): DemoOrganizationPlan {
  const anchor = startOfUtcDay(now);
  const team = buildBoardTeam();
  const { seatCount } = DEMO_ORGANIZATION_PROFILE;
  const billingPeriodStart = monthStartUtc(anchor, -(BILLING_MONTHS - 1));
  return {
    organization: { ...DEMO_ORGANIZATION_PROFILE, billingPeriodStart },
    customRole: {
      name: DEMO_CUSTOM_ROLE.name,
      nameNormalized: normalizeRoleName(DEMO_CUSTOM_ROLE.name),
      permissions: DEMO_CUSTOM_ROLE.permissions,
    },
    members: buildMembers(),
    projects: DEMO_PROJECTS.map((project, projectIndex) => ({
      key: project.key,
      name: project.name,
      boardName: project.boardName,
      history: generateDemoHistory(project.historySeed, anchor, undefined, team),
      ci: project.ci,
      channel: {
        name: project.channelName,
        messages: buildMessages(project.messagesOldestFirst, anchor, projectIndex),
      },
      canvas: project.canvas === null ? null : buildCanvas(project.canvas, anchor),
    })),
    invoices: buildInvoices(billingPeriodStart, seatCount),
  };
}
