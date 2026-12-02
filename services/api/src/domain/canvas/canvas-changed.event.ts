import type { CanvasChangeset } from './canvas-changeset.js';

/** An operation was committed; its changeset goes to everyone in the canvas room. */
export class CanvasChangedEvent {
  constructor(readonly changeset: CanvasChangeset) {}
}
