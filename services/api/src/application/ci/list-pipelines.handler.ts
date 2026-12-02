import { Inject } from '@nestjs/common';
import { type IQueryHandler, QueryHandler } from '@nestjs/cqrs';
import type { PipelineRun, PipelinesResponse } from '@omniboard/contracts';
import { cardNumberOfKey, extractCardKeys } from '../../domain/ci/card-key.js';
import { NotFoundError } from '../../domain/errors/not-found.error.js';
import { CARD_KEY_LOOKUP, type CardKeyLookup } from './card-key-lookup.port.js';
import {
  CI_CONNECTION_REPOSITORY,
  type CiConnectionRepository,
} from './ci-connection-repository.port.js';
import { CI_PROVIDER, type CiProvider, type ProviderRun } from './ci-provider.port.js';
import { ListPipelinesQuery } from './list-pipelines.query.js';

const TEXT_SEPARATOR = '\n';

@QueryHandler(ListPipelinesQuery)
export class ListPipelinesHandler implements IQueryHandler<ListPipelinesQuery, PipelinesResponse> {
  constructor(
    @Inject(CI_CONNECTION_REPOSITORY) private readonly connections: CiConnectionRepository,
    @Inject(CI_PROVIDER) private readonly provider: CiProvider,
    @Inject(CARD_KEY_LOOKUP) private readonly cards: CardKeyLookup,
  ) {}

  async execute(query: ListPipelinesQuery): Promise<PipelinesResponse> {
    const connection = await this.connections.findByProjectId(query.projectId);
    if (connection === null) throw new NotFoundError('The project has no CI connection.');
    const snapshot = await this.provider.listRuns(connection);

    const keysByRun = snapshot.runs.map((run) => keysOf(run, connection.projectKey));
    const numbers = [...new Set(keysByRun.flat().map(cardNumberOfKey))];
    const found =
      numbers.length === 0 ? [] : await this.cards.findByNumbers(query.projectId, numbers);
    const cardsByNumber = new Map(found.map((card) => [card.number, card]));

    const runs = snapshot.runs.map((run, index): PipelineRun => {
      const cardKeys = keysByRun[index] ?? [];
      const cards = cardKeys.flatMap((key) => {
        const card = cardsByNumber.get(cardNumberOfKey(key));
        return card === undefined ? [] : [{ id: card.id, title: card.title }];
      });
      return { ...run, cardKeys, cards };
    });
    return { runs, source: snapshot.source, fetchedAt: snapshot.fetchedAt };
  }
}

function keysOf(run: ProviderRun, projectKey: string): string[] {
  return extractCardKeys(`${run.branch ?? ''}${TEXT_SEPARATOR}${run.commitMessage}`, projectKey);
}
