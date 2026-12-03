import { rankBetween } from '../../domain/rank/fractional-rank.js';
import type { DemoActor, DemoCard, DemoColumn, DemoEvent, DemoHistory } from './demo-history.js';
import {
  DEMO_COLUMN_NAMES,
  DEMO_PEOPLE,
  DEMO_TASK_DESCRIPTIONS,
  DEMO_TASK_OBJECTS,
  DEMO_TASK_VERBS,
  demoEmailOf,
} from './demo-vocabulary.js';
import { createSeededRandom, type SeededRandom } from './seeded-random.js';

export const DEMO_HISTORY_DAYS = 90;

const SECOND_MS = 1000;
const MINUTE_MS = 60_000;
const HOUR_MS = 3_600_000;
const DAY_MS = 86_400_000;
const WORK_START_HOUR = 9;
const WORK_END_HOUR = 18;
const WEEKDAYS_PER_WEEK = 5;
const MONDAY_OFFSET = 6;
const WEEK_DAYS = 7;
const MIN_ACTORS = 5;
const MAX_ACTORS = 8;
const DOING_LIMIT = 8;
const REVIEW_LIMIT = 5;
const PULLS_PER_DAY = 2;
const ARCHIVE_AFTER_DAYS = 14;
const ARCHIVE_CHANCE_PER_DAY = 0.08;
const REOPEN_CHANCE_PER_DAY = 0.03;
const REWORK_CHANCE = 0.12;
const UPDATE_CHANCE_PER_DAY = 0.12;
const UNASSIGNED_CHANCE = 0.1;
const ASSIGNEE_ACTS_CHANCE = 0.8;
const RANDOM_PULL_CHANCE = 0.25;
const MAX_WORK_DAYS = 6;
const MIN_EVENT_GAP_MS = MINUTE_MS;
const REOPEN_WITHIN_DAYS = 10;

/**
 * Working-day phases in simulation order. Each phase only adds cards to a column or only removes
 * them, so the simulated WIP counts match the real counts at those times.
 */
const PHASE_HOURS = {
  review: [9, 11],
  work: [11, 14],
  reopen: [14, 15],
  pull: [15, 18],
} as const satisfies Record<string, readonly [number, number]>;
const DEMO_RANKS = ['G', 'V', 'k', 'z'] as const;

type Stage = keyof typeof DEMO_COLUMN_NAMES;
const STAGES: readonly Stage[] = ['backlog', 'doing', 'review', 'done'];

/** State of a card while the history is being played forward. */
interface CardState {
  readonly id: string;
  readonly createdAt: number;
  title: string;
  description: string;
  stage: Stage;
  enteredAt: number;
  lastEventAt: number;
  lastMoveDay: number;
  assigneeId: string | null;
  /** Planned duration of the current stay in the stage, in days of work, then days of review. */
  plannedStayDays: number;
  version: number;
  archivedAt: number | null;
}

interface Simulation {
  readonly rng: SeededRandom;
  readonly actors: readonly DemoActor[];
  readonly columnIds: Readonly<Record<Stage, string>>;
  readonly cards: CardState[];
  readonly events: DemoEvent[];
  readonly nextTitle: () => string;
  readonly nowMs: number;
}

function startOfUtcDay(at: Date): number {
  return Math.floor(at.getTime() / DAY_MS) * DAY_MS;
}

function isWeekday(dayStart: number): boolean {
  const sinceMonday = (new Date(dayStart).getUTCDay() + MONDAY_OFFSET) % WEEK_DAYS;
  return sinceMonday < WEEKDAYS_PER_WEEK;
}

function makeActors(rng: SeededRandom): DemoActor[] {
  const count = rng.int(MIN_ACTORS, MAX_ACTORS);
  return rng
    .shuffle(DEMO_PEOPLE)
    .slice(0, count)
    .map((person) => ({
      id: rng.uuid(),
      email: demoEmailOf(person),
      displayName: person.displayName,
    }));
}

/** Every verb and object combination once, in random order, so no two cards share a title. */
function titleStream(rng: SeededRandom): () => string {
  const titles = rng.shuffle(
    DEMO_TASK_VERBS.flatMap((verb) => DEMO_TASK_OBJECTS.map((object) => `${verb} ${object}`)),
  );
  let index = 0;
  return () => {
    const title = titles[index % titles.length] ?? '';
    index += 1;
    return title;
  };
}

/**
 * A moment of the working day at least a gap after `notBefore` and not after `now`; `null` if the
 * day leaves no room.
 */
function drawTime(
  sim: Simulation,
  dayStart: number,
  notBefore: number,
  hours: readonly [number, number] = [WORK_START_HOUR, WORK_END_HOUR],
): number | null {
  const low = Math.max(dayStart + hours[0] * HOUR_MS, notBefore + MIN_EVENT_GAP_MS);
  const high = Math.min(dayStart + hours[1] * HOUR_MS, sim.nowMs);
  if (low > high) return null;
  const moment = low + sim.rng.next() * (high - low);
  return Math.floor(moment / SECOND_MS) * SECOND_MS;
}

function record(
  sim: Simulation,
  event: Omit<DemoEvent, 'id' | 'occurredAt'> & { occurredAt: number },
): void {
  sim.events.push({ ...event, id: sim.rng.uuid(), occurredAt: new Date(event.occurredAt) });
}

function actorOf(sim: Simulation, card: CardState): string {
  const assignee = card.assigneeId;
  if (assignee !== null && sim.rng.chance(ASSIGNEE_ACTS_CHANCE)) return assignee;
  return sim.rng.pick(sim.actors).id;
}

function createCard(sim: Simulation, at: number): void {
  const author = sim.rng.pick(sim.actors).id;
  const card: CardState = {
    id: sim.rng.uuid(),
    createdAt: at,
    title: sim.nextTitle(),
    description: sim.rng.chance(0.5) ? sim.rng.pick(DEMO_TASK_DESCRIPTIONS) : '',
    stage: 'backlog',
    enteredAt: at,
    lastEventAt: at,
    lastMoveDay: -1,
    assigneeId: null,
    plannedStayDays: 0,
    version: 1,
    archivedAt: null,
  };
  sim.cards.push(card);
  record(sim, {
    cardId: card.id,
    type: 'created',
    fromColumnId: null,
    toColumnId: sim.columnIds.backlog,
    actorId: author,
    changedFields: [],
    occurredAt: at,
  });
}

function moveCard(
  sim: Simulation,
  card: CardState,
  to: Stage,
  at: number,
  day: number,
  actorId: string,
): void {
  record(sim, {
    cardId: card.id,
    type: 'moved',
    fromColumnId: sim.columnIds[card.stage],
    toColumnId: sim.columnIds[to],
    actorId,
    changedFields: [],
    occurredAt: at,
  });
  card.stage = to;
  card.enteredAt = at;
  card.lastEventAt = at;
  card.lastMoveDay = day;
  card.version += 1;
}

function inStage(sim: Simulation, stage: Stage): CardState[] {
  return sim.cards.filter((card) => card.stage === stage && card.archivedAt === null);
}

/**
 * Whether a card may move today: it has not moved today and has spent the planned time in its
 * stage.
 */
function isDue(card: CardState, day: number, at: number): boolean {
  return card.lastMoveDay !== day && at >= card.enteredAt + card.plannedStayDays * DAY_MS;
}

function reviewDay(sim: Simulation, dayStart: number, day: number): void {
  for (const card of inStage(sim, 'review')) {
    const at = drawTime(sim, dayStart, card.lastEventAt, PHASE_HOURS.review);
    if (at === null || !isDue(card, day, at)) continue;
    const rework = sim.rng.chance(REWORK_CHANCE) && inStage(sim, 'doing').length < DOING_LIMIT;
    const reviewer = sim.rng.pick(sim.actors.filter((actor) => actor.id !== card.assigneeId));
    moveCard(sim, card, rework ? 'doing' : 'done', at, day, reviewer.id);
    card.plannedStayDays = rework ? 0.5 + sim.rng.next() * 2 : 0;
  }
}

function workDay(sim: Simulation, dayStart: number, day: number): void {
  for (const card of inStage(sim, 'doing')) {
    const at = drawTime(sim, dayStart, card.lastEventAt, PHASE_HOURS.work);
    if (at === null || !isDue(card, day, at) || inStage(sim, 'review').length >= REVIEW_LIMIT) {
      continue;
    }
    moveCard(sim, card, 'review', at, day, actorOf(sim, card));
    card.plannedStayDays = 0.4 + sim.rng.next() * 1.6;
  }
}

function pullDay(sim: Simulation, dayStart: number, day: number): void {
  for (let pulled = 0; pulled < PULLS_PER_DAY; pulled += 1) {
    const waiting = inStage(sim, 'backlog').filter((card) => card.lastMoveDay !== day);
    if (waiting.length === 0 || inStage(sim, 'doing').length >= DOING_LIMIT) return;
    const card = sim.rng.chance(RANDOM_PULL_CHANCE) ? sim.rng.pick(waiting) : waiting[0];
    if (card === undefined) return;
    const at = drawTime(sim, dayStart, card.lastEventAt, PHASE_HOURS.pull);
    if (at === null) return;
    card.assigneeId = sim.rng.chance(UNASSIGNED_CHANCE) ? null : sim.rng.pick(sim.actors).id;
    moveCard(sim, card, 'doing', at, day, card.assigneeId ?? sim.rng.pick(sim.actors).id);
    card.plannedStayDays = 1 + sim.rng.next() ** 2 * MAX_WORK_DAYS;
  }
}

function reopenDay(sim: Simulation, dayStart: number, day: number): void {
  for (const card of inStage(sim, 'done')) {
    const isRecent = dayStart - card.enteredAt <= REOPEN_WITHIN_DAYS * DAY_MS;
    if (
      !isRecent ||
      !sim.rng.chance(REOPEN_CHANCE_PER_DAY) ||
      inStage(sim, 'doing').length >= DOING_LIMIT
    ) {
      continue;
    }
    const at = drawTime(sim, dayStart, card.lastEventAt, PHASE_HOURS.reopen);
    if (at === null || card.lastMoveDay === day) continue;
    moveCard(sim, card, 'doing', at, day, sim.rng.pick(sim.actors).id);
    card.plannedStayDays = 0.5 + sim.rng.next() * 2;
  }
}

function updateDay(sim: Simulation, dayStart: number): void {
  const fieldSets = [['description'], ['title'], ['title', 'description']] as const;
  for (const card of [...inStage(sim, 'doing'), ...inStage(sim, 'review')]) {
    if (!sim.rng.chance(UPDATE_CHANCE_PER_DAY)) continue;
    const at = drawTime(sim, dayStart, card.lastEventAt);
    if (at === null) continue;
    record(sim, {
      cardId: card.id,
      type: 'updated',
      fromColumnId: null,
      toColumnId: null,
      actorId: actorOf(sim, card),
      changedFields: sim.rng.pick(fieldSets),
      occurredAt: at,
    });
    card.lastEventAt = at;
    card.version += 1;
  }
}

/** Archiving is not an event: the card only gets `archivedAt`, as in the API. */
function archiveDay(sim: Simulation, dayStart: number): void {
  for (const card of inStage(sim, 'done')) {
    const isOldEnough = dayStart - card.enteredAt >= ARCHIVE_AFTER_DAYS * DAY_MS;
    if (!isOldEnough || !sim.rng.chance(ARCHIVE_CHANCE_PER_DAY)) continue;
    const at = drawTime(sim, dayStart, card.lastEventAt);
    if (at !== null) card.archivedAt = at;
  }
}

function arrivalsDay(sim: Simulation, dayStart: number, isFirstDay: boolean): void {
  const count = isFirstDay
    ? sim.rng.int(6, 10)
    : isWeekday(dayStart)
      ? sim.rng.int(0, 3)
      : Number(sim.rng.chance(0.15));
  const hours: readonly [number, number] = isFirstDay
    ? [WORK_START_HOUR - 1, WORK_START_HOUR]
    : [WORK_START_HOUR, WORK_END_HOUR];
  for (let created = 0; created < count; created += 1) {
    const at = drawTime(sim, dayStart, dayStart, hours);
    if (at !== null) createCard(sim, at);
  }
}

function playDay(sim: Simulation, dayStart: number, day: number): void {
  arrivalsDay(sim, dayStart, day === 0);
  if (isWeekday(dayStart)) {
    reviewDay(sim, dayStart, day);
    workDay(sim, dayStart, day);
    pullDay(sim, dayStart, day);
    reopenDay(sim, dayStart, day);
    updateDay(sim, dayStart);
  }
  archiveDay(sim, dayStart);
}

function makeColumns(rng: SeededRandom): { columns: DemoColumn[]; ids: Record<Stage, string> } {
  const limits: Record<Stage, number | null> = {
    backlog: null,
    doing: DOING_LIMIT,
    review: REVIEW_LIMIT,
    done: null,
  };
  const ids = { backlog: rng.uuid(), doing: rng.uuid(), review: rng.uuid(), done: rng.uuid() };
  const columns = STAGES.map((stage, index) => ({
    id: ids[stage],
    name: DEMO_COLUMN_NAMES[stage],
    rank: DEMO_RANKS[index] ?? 'z',
    wipLimit: limits[stage],
  }));
  return { columns, ids };
}

/** Ranks within each column follow the order in which cards entered it. */
function toDemoCards(sim: Simulation): DemoCard[] {
  const ranks = new Map<string, string>();
  for (const stage of STAGES) {
    let previous: string | null = null;
    const entered = sim.cards
      .filter((card) => card.stage === stage)
      .toSorted((left, right) => left.enteredAt - right.enteredAt || (left.id < right.id ? -1 : 1));
    for (const card of entered) {
      previous = rankBetween(previous, null);
      ranks.set(card.id, previous);
    }
  }
  return sim.cards.map((card) => ({
    id: card.id,
    columnId: sim.columnIds[card.stage],
    title: card.title,
    description: card.description,
    rank: ranks.get(card.id) ?? '',
    version: card.version,
    createdAt: new Date(card.createdAt),
    updatedAt: new Date(card.archivedAt ?? card.lastEventAt),
    archivedAt: card.archivedAt === null ? null : new Date(card.archivedAt),
    assigneeId: card.assigneeId,
  }));
}

function byTimeThenId(left: DemoEvent, right: DemoEvent): number {
  const byTime = left.occurredAt.getTime() - right.occurredAt.getTime();
  if (byTime !== 0) return byTime;
  return left.id < right.id ? -1 : left.id > right.id ? 1 : 0;
}

/**
 * Simulates a small team's board day by day over the last `days` days up to `now`, respecting WIP
 * limits. Deterministic: the same `(seed, now, days)` gives the same history, with no clock or
 * unseeded randomness.
 */
export function generateDemoHistory(
  seed: number,
  now: Date,
  days = DEMO_HISTORY_DAYS,
  team?: readonly DemoActor[],
): DemoHistory {
  const rng = createSeededRandom(seed);
  const actors = team ?? makeActors(rng);
  const { columns, ids } = makeColumns(rng);
  const sim: Simulation = {
    rng,
    actors,
    columnIds: ids,
    cards: [],
    events: [],
    nextTitle: titleStream(rng),
    nowMs: Math.floor(now.getTime() / SECOND_MS) * SECOND_MS,
  };
  const firstDayStart = startOfUtcDay(now) - (days - 1) * DAY_MS;
  for (let day = 0; day < days; day += 1) {
    playDay(sim, firstDayStart + day * DAY_MS, day);
  }
  return { actors, columns, cards: toDemoCards(sim), events: sim.events.toSorted(byTimeThenId) };
}
