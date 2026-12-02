/** `channel` is a chat channel: either a project's or a private one between two people. */
export type ResourceKind = 'organization' | 'project' | 'board' | 'channel' | 'canvas';

/** The target of an action; its organization is derived from it, never supplied by the caller. */
export interface ResourceRef {
  readonly kind: ResourceKind;
  readonly id: string;
}
