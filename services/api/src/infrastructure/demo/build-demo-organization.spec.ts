import { MEMBERSHIP_ROLES } from '@omniboard/contracts';
import { describe, expect, it } from 'vitest';
import { parseEmail } from '../../domain/identity/email-address.js';
import { buildDemoOrganization } from './build-demo-organization.js';

const NOW = new Date('2026-12-03T10:15:00.000Z');
const SAME_DAY_LATER = new Date('2026-12-03T22:40:00.000Z');
const START_OF_NOW_DAY = new Date('2026-12-03T00:00:00.000Z');

describe('buildDemoOrganization', () => {
  const plan = buildDemoOrganization(NOW);

  it('describes one paid organization with three monthly invoices', () => {
    expect(plan.organization.plan).toBe('team');
    expect(plan.organization.seatCount).toBeGreaterThanOrEqual(plan.members.length);
    expect(plan.invoices.map((invoice) => invoice.number)).toEqual([
      'DEMO-000001',
      'DEMO-000002',
      'DEMO-000003',
    ]);
    expect(plan.invoices.every((invoice) => invoice.amountKopecks > 0)).toBe(true);
  });

  it('has eight members and every system role is held by someone', () => {
    expect(plan.members).toHaveLength(8);
    expect(new Set(plan.members.map((member) => member.role))).toEqual(new Set(MEMBERSHIP_ROLES));
  });

  it('gives the custom role to one viewer only', () => {
    const holders = plan.members.filter((member) => member.holdsCustomRole);

    expect(holders).toHaveLength(1);
    expect(holders[0]?.role).toBe('viewer');
    expect(plan.customRole.nameNormalized).toBe('аналитик');
  });

  it('uses addresses the API accepts and names without placeholders', () => {
    for (const member of plan.members) {
      expect(parseEmail(member.email)).toBe(member.email);
      expect(member.displayName).not.toMatch(/John Doe|Lorem/iu);
    }
    expect(new Set(plan.members.map((member) => member.email)).size).toBe(8);
  });

  it('has three projects, each with a board of cards and events of past days', () => {
    expect(plan.projects.map((project) => project.key)).toEqual(['PLT', 'MOB', 'INF']);
    for (const { history } of plan.projects) {
      expect(history.columns.map((column) => column.name)).toEqual([
        'Бэклог',
        'В работе',
        'Проверка',
        'Готово',
      ]);
      expect(history.cards.length).toBeGreaterThan(20);
      expect(history.events.length).toBeGreaterThan(history.cards.length);
      const lastEvent = history.events.at(-1);
      expect(lastEvent?.occurredAt.getTime()).toBeLessThan(START_OF_NOW_DAY.getTime());
    }
  });

  it('lets only people who may change a board act on it', () => {
    const viewerEmails = new Set(
      plan.members.filter((member) => member.role === 'viewer').map((member) => member.email),
    );

    for (const { history } of plan.projects) {
      expect(history.actors.length).toBeGreaterThan(0);
      expect(history.actors.some((actor) => viewerEmails.has(actor.email))).toBe(false);
    }
  });

  it('has a canvas with nodes and connections between them', () => {
    const canvases = plan.projects.flatMap((project) => (project.canvas ? [project.canvas] : []));
    expect(canvases.length).toBeGreaterThanOrEqual(1);
    for (const { document } of canvases) {
      const nodeIds = new Set(document.nodes.map((node) => node.id));
      expect(document.nodes.length).toBeGreaterThan(1);
      expect(document.edges.length).toBeGreaterThan(0);
      expect(
        document.edges.every((edge) => nodeIds.has(edge.source) && nodeIds.has(edge.target)),
      ).toBe(true);
    }
  });

  it('has at least three channels with messages from several authors', () => {
    const channels = plan.projects.map((project) => project.channel);
    expect(channels.length).toBeGreaterThanOrEqual(3);
    for (const channel of channels) {
      expect(new Set(channel.messages.map((message) => message.authorEmail)).size).toBeGreaterThan(
        1,
      );
    }
  });

  it('gives every chat message of every channel its own id and client id', () => {
    const messages = plan.projects.flatMap((project) => project.channel.messages);
    expect(new Set(messages.map((message) => message.id)).size).toBe(messages.length);
    expect(new Set(messages.map((message) => message.clientMessageId)).size).toBe(messages.length);
  });

  it('connects every project to a pipeline provider by repository only, with no token', () => {
    for (const { ci } of plan.projects) {
      expect(ci.repository).toMatch(/^[\w.-]+(\/[\w.-]+)+$/u);
    }
    expect(JSON.stringify(plan)).not.toMatch(/token/iu);
  });

  it('describes the same rows for any moment of one UTC day', () => {
    const later = buildDemoOrganization(SAME_DAY_LATER);

    expect(later.projects.map((project) => project.history.cards.length)).toEqual(
      plan.projects.map((project) => project.history.cards.length),
    );
    expect(later.projects.map((project) => project.history.events.length)).toEqual(
      plan.projects.map((project) => project.history.events.length),
    );
  });
});
