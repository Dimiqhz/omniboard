import type { IEvent, IEventBus } from '@nestjs/cqrs';

/** Records every published event instead of dispatching it. */
export class RecordingEventBus implements IEventBus {
  readonly published: IEvent[] = [];

  publish(event: IEvent): void {
    this.published.push(event);
  }

  publishAll(events: IEvent[]): void {
    this.published.push(...events);
  }
}
