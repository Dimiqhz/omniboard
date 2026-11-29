export type ResourceKind = 'project' | 'board';

/** The target of an action; its organization is derived from it, never supplied by the caller. */
export interface ResourceRef {
  readonly kind: ResourceKind;
  readonly id: string;
}
