import type { CardKeyLookup, NumberedCard } from '../ci/card-key-lookup.port.js';

/** `CardKeyLookup` over a list of cards per project. */
export class InMemoryCardKeyLookup implements CardKeyLookup {
  readonly cardsByProject = new Map<string, NumberedCard[]>();
  readonly requests: { projectId: string; numbers: readonly number[] }[] = [];

  findByNumbers(projectId: string, numbers: readonly number[]): Promise<readonly NumberedCard[]> {
    this.requests.push({ projectId, numbers });
    const cards = this.cardsByProject.get(projectId) ?? [];
    return Promise.resolve(cards.filter((card) => numbers.includes(card.number)));
  }
}
