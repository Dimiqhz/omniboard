import { useAppSelector } from '../store/hooks';

export interface SelfUser {
  readonly id: string;
  readonly displayName: string;
}

const NOBODY: SelfUser = { id: '', displayName: '' };

/** Returns the current user, or an empty record before sign-in. */
export function useSelfUser(): SelfUser {
  return useAppSelector((state) =>
    state.session.status === 'authenticated' ? state.session.user : NOBODY,
  );
}
