/** `channel` is a chat channel, either of a project or the private one of two people. */
export type ResourceKind = 'project' | 'board' | 'channel';

/** The target of an action; its organization is derived from it, never supplied by the caller. */
export interface ResourceRef {
  readonly kind: ResourceKind;
  readonly id: string;
}
