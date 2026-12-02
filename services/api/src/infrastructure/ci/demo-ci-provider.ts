import type { PipelineStatus } from '@omniboard/contracts';
import type { CiConnectionRecord } from '../../application/ci/ci-connection-repository.port.js';
import type {
  CiProvider,
  CiRunsSnapshot,
  ProviderRun,
} from '../../application/ci/ci-provider.port.js';
import type { Clock } from '../../application/clock.port.js';
import { createSeededRandom, type SeededRandom } from '../demo/seeded-random.js';

const RUN_COUNT = 14;
const FNV_OFFSET_BASIS = 0x81_1c_9d_c5;
const FNV_PRIME = 0x01_00_01_93;
const MINUTE_MS = 60_000;
const SHA_LENGTH = 40;
const HEX_BASE = 16;
const FIRST_RUN_ID = 4200;
const MAX_CARD_NUMBER = 60;

const BRANCH_PREFIXES = ['feature', 'fix', 'chore'] as const;
const BRANCH_TOPICS = [
  'filter-by-assignee',
  'wip-limit-badge',
  'invite-link',
  'canvas-export',
  'refresh-rotation',
  'cfd-chart',
  'role-matrix',
  'webhook-retry',
] as const;
const MESSAGES = [
  'добавить фильтр по исполнителю',
  'исправить подсчёт WIP в колонке',
  'ссылка-приглашение с проверкой срока',
  'экспорт схемы в PNG',
  'ротация refresh-токена при повторном использовании',
  'диаграмма накопительного потока',
  'матрица прав по разделам',
  'повторная доставка вебхука',
  'обновить зависимости',
] as const;
/** Weighted pool: most runs pass, a few fail or are cancelled. */
const FINISHED_STATUSES: readonly PipelineStatus[] = [
  'success',
  'success',
  'success',
  'success',
  'success',
  'success',
  'failed',
  'failed',
  'canceled',
];
const DURATION_RANGE_SECONDS = { min: 45, max: 900 } as const;
const GAP_RANGE_MINUTES = { min: 25, max: 360 } as const;

/** FNV-1a hash of provider and repository, so the same repository always seeds the same runs. */
function seedOf(connection: CiConnectionRecord): number {
  let hash = FNV_OFFSET_BASIS;
  for (const character of `${connection.provider}:${connection.repository}`) {
    hash = Math.imul(hash ^ (character.codePointAt(0) ?? 0), FNV_PRIME) >>> 0;
  }
  return hash;
}

function statusOfRun(index: number, random: SeededRandom): PipelineStatus {
  if (index === 0 && random.chance(0.4)) return 'running';
  return random.pick(FINISHED_STATUSES);
}

function demoRun(
  index: number,
  startedAtMs: number,
  projectKey: string,
  random: SeededRandom,
): ProviderRun {
  const status = statusOfRun(index, random);
  const isOnMain = random.chance(0.3);
  const cardNumber = random.int(1, MAX_CARD_NUMBER);
  const topic = random.pick(BRANCH_TOPICS);
  const branch = isOnMain
    ? 'main'
    : `${random.pick(BRANCH_PREFIXES)}/${projectKey.toLowerCase()}-${String(cardNumber)}-${topic}`;
  const hasKeyInMessage = isOnMain || random.chance(0.5);
  const text = random.pick(MESSAGES);
  const isFinished = status !== 'running';
  const sha = Array.from({ length: SHA_LENGTH }, () =>
    random.int(0, HEX_BASE - 1).toString(HEX_BASE),
  ).join('');
  return {
    id: String(FIRST_RUN_ID - index),
    status,
    durationSeconds: isFinished
      ? random.int(DURATION_RANGE_SECONDS.min, DURATION_RANGE_SECONDS.max)
      : null,
    branch,
    commitSha: sha,
    commitMessage: hasKeyInMessage ? `${projectKey}-${String(cardNumber)}: ${text}` : text,
    webUrl: null,
    startedAt: new Date(startedAtMs).toISOString(),
  };
}

/**
 * Generates plausible runs when no provider token is configured; only the times depend on the
 * clock, everything else on the repository alone.
 */
export class DemoCiProvider implements CiProvider {
  constructor(private readonly clock: Clock) {}

  listRuns(connection: CiConnectionRecord): Promise<CiRunsSnapshot> {
    const random = createSeededRandom(seedOf(connection));
    const now = this.clock.now();
    let startedAtMs = now.getTime() - random.int(2, 40) * MINUTE_MS;
    const runs: ProviderRun[] = [];
    for (let index = 0; index < RUN_COUNT; index += 1) {
      runs.push(demoRun(index, startedAtMs, connection.projectKey, random));
      startedAtMs -= random.int(GAP_RANGE_MINUTES.min, GAP_RANGE_MINUTES.max) * MINUTE_MS;
    }
    return Promise.resolve({ source: 'demo', fetchedAt: now.toISOString(), runs });
  }
}
